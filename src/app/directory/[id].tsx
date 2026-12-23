import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Allowed } from '@/components/MemberGate';
import { Button, Card, Chip, Empty, ErrorNote, Field, Group, Icon, IconButton, ListItem, Loading, Note, Row, Screen, Section, Txt, type IconName } from '@/components/ui';
import { api, type Household, type Profile, type Relation } from '@/lib/data';
import {
  ageOf, draftMember, familySummary, fullName, parseHousehold, personRecord, RELATIONS, relationLabel, shortDate, sortMembers, STATUSES, statusLabel,
  suggestedName, surnameOf, useDirectory, weeksAgo, type DraftMember,
} from '@/lib/directory';
import { attempt, confirm, notify } from '@/lib/dialogs';
import { toYMD, WEEKDAYS } from '@/lib/format';
import { usePastoral } from '@/lib/pastoral/store';
import type { Person } from '@/lib/pastoral/types';
import { useSession } from '@/lib/session';
import { radius, space, useTheme } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

export default function FamilyScreen() {
  const { id, person, prayer } = useLocalSearchParams<{ id: string; person?: string; prayer?: string }>();
  return (
    <Screen>
      <Stack.Screen options={{ title: id === 'new' ? 'New family' : 'Family' }} />
      <Allowed to="directory">
        <Loader key={id} id={id} personId={person} addToPrayer={prayer === '1'} />
      </Allowed>
    </Screen>
  );
}

function Loader({ id, personId, addToPrayer }: { id: string; personId?: string; addToPrayer: boolean }) {
  const isNew = id === 'new';
  const dir = useDirectory(!isNew);
  const { people, ready } = usePastoral();
  if (isNew) {
    if (personId && !ready) return <Loading />;
    return <FamilyForm existing={null} fromPerson={people.find((p) => p.id === personId) ?? null} addToPrayer={addToPrayer} />;
  }
  if (dir.error && !dir.data) return <ErrorNote message={dir.error} onRetry={dir.reload} />;
  if (!dir.data) return <Loading />;
  const h = dir.data.find((x) => x.id === id);
  if (!h) return <Empty icon="home-outline" title="Not in the directory" message="This family may have been deleted." action={<Button title="Church directory" onPress={() => router.replace('/directory')} />} />;
  return <FamilyForm existing={h} fromPerson={null} addToPrayer={false} />;
}

type Info = Pick<Household, 'name' | 'address' | 'phone' | 'email' | 'notes' | 'archived'>;
const RELATION_ICON: Record<Relation, IconName> = { head: 'person', wife: 'person-outline', husband: 'person-outline', son: 'happy-outline', daughter: 'happy-outline', child: 'happy-outline', other: 'ellipse-outline' };
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function FamilyForm({ existing, fromPerson, addToPrayer }: { existing: Household | null; fromPerson: Person | null; addToPrayer: boolean }) {
  const { isPastor, can } = useSession();
  const { colors } = useTheme();
  const { people, update, addPerson } = usePastoral();

  const start = useMemo(() => {
    const info: Info = existing
      ? { name: existing.name, address: existing.address, phone: existing.phone, email: existing.email, notes: existing.notes, archived: existing.archived }
      : { name: fromPerson?.name ?? '', address: '', phone: '', email: '', notes: '', archived: false };
    const members: DraftMember[] = existing
      ? sortMembers(existing.members).map(({ household_id: _h, ...m }) => ({ ...m, key: m.id }))
      : fromPerson
        ? parseHousehold(fromPerson.household, fromPerson.name)
        : [draftMember('head'), draftMember('wife')];
    return { info, members };
  }, [existing, fromPerson]);

  const [info, setInfo] = useState(start.info);
  const [members, setMembers] = useState(start.members);
  const [removed, setRemoved] = useState<string[]>([]);
  const [open, setOpen] = useState<Set<string>>(() => new Set(existing ? [] : start.members.map((m) => m.key)));
  const [baseline, setBaseline] = useState(() => JSON.stringify(start));
  const [busy, setBusy] = useState(false);
  const dirty = removed.length > 0 || JSON.stringify({ info, members }) !== baseline;

  const surname = members.find((m) => m.relation === 'head')?.last_name.trim() || surnameOf({ name: info.name, members: [] });
  const linked = isPastor ? people.find((p) => (existing && p.household_id === existing.id) || (fromPerson && p.id === fromPerson.id)) : undefined;

  const change = (key: string, patch: Partial<DraftMember>) =>
    setMembers((list) =>
      list.map((m) => {
        if (m.key === key) return { ...m, ...patch };
        // One head of the household: choosing another makes the old one "Other".
        if (patch.relation === 'head' && m.relation === 'head') return { ...m, relation: 'other' };
        return m;
      }),
    );
  const add = (relation: Relation) => {
    const m = draftMember(relation, surname);
    setMembers((list) => [...list, m]);
    setOpen((s) => new Set(s).add(m.key));
  };
  const removeMember = async (m: DraftMember) => {
    if (m.id && !(await confirm(`Take ${m.first_name || 'them'} out of the family?`, 'Their attendance record goes too. If they moved out or died, “Moved out or died” keeps it.', 'Take out', true))) return;
    setMembers((list) => list.filter((x) => x.key !== m.key));
    if (m.id) setRemoved((r) => [...r, m.id!]);
  };
  const toggle = (key: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });

  const save = async () => {
    const live = members.filter((m) => m.first_name.trim());
    if (!live.length) return notify('Who is in the family?', 'Put in at least the head of the household’s first name.');
    const bad = live.find((m) => m.birth_date && !DATE.test(m.birth_date));
    if (bad) return notify('Birthday', `Write ${bad.first_name}’s birthday as year-month-day, like 1984-06-11, or leave it empty.`);
    const name = info.name.trim() || suggestedName(live);
    setBusy(true);
    const done = await attempt(async () => {
      const hid = await api.saveHousehold({ id: existing?.id, ...info, name });
      const saved: DraftMember[] = [];
      for (const [i, m] of sortMembers(live).entries()) {
        const { key: _k, ...rest } = m;
        const row = { ...rest, first_name: rest.first_name.trim(), last_name: rest.last_name.trim(), phone: rest.phone.trim(), email: rest.email.trim(), birth_date: rest.birth_date || null, sort: i };
        const mid = await api.saveHouseholdMember({ ...row, household_id: hid });
        saved.push({ ...row, id: mid, key: mid });
      }
      const gone = [...removed, ...members.filter((m) => m.id && !m.first_name.trim()).map((m) => m.id!)];
      for (const r of gone) await api.deleteHouseholdMember(r);
      return { hid, saved, name };
    });
    setBusy(false);
    if (!done) return;
    invalidate('directory', 'attendance');

    // The pastor's prayer list keeps the family's names (his notes stay his own).
    const summary = familySummary({ members: done.saved });
    if (isPastor) {
      if (linked) await update<Person>(linked.id, (p) => ({ ...p, household_id: done.hid, household: summary }));
      else if (addToPrayer) {
        const p = await addPerson({ name: done.name, household: summary, household_id: done.hid });
        notify('Added', `${done.name} will be prayed for on ${WEEKDAYS[p.day]}s.`);
      }
    }
    if (!existing) {
      router.replace({ pathname: '/directory/[id]', params: { id: done.hid } });
      return;
    }
    const nextInfo = { ...info, name };
    setInfo(nextInfo);
    setMembers(done.saved);
    setRemoved([]);
    setOpen(new Set());
    setBaseline(JSON.stringify({ info: nextInfo, members: done.saved }));
  };

  const hasHead = members.some((m) => m.relation === 'head');
  const hasSpouse = members.some((m) => m.relation === 'wife' || m.relation === 'husband');

  return (
    <>
      <Stack.Screen options={{ headerRight: dirty ? () => <Button small title="Save" loading={busy} onPress={save} style={{ marginRight: space.sm }} /> : undefined }} />
      {info.archived ? <Note icon="archive-outline">Moved away: kept in the directory, but off the attendance list.</Note> : null}
      {fromPerson ? <Note icon="sparkles-outline">Filled in from what you typed on your prayer list. Check each person’s place in the family, then save.</Note> : null}

      <Field label="Family name" value={info.name} onChangeText={(name) => setInfo({ ...info, name })} placeholder={suggestedName(members) || 'The Reed family'} hint={info.name.trim() ? undefined : 'Leave empty to use the head of the household’s surname.'} />

      <Section title="In the household" style={{ marginTop: space.sm }}>
        <View style={{ gap: space.sm }}>
          {members.map((m) => (
            <MemberCard key={m.key} m={m} open={open.has(m.key)} onToggle={() => toggle(m.key)} onChange={(patch) => change(m.key, patch)} onRemove={() => removeMember(m)} taken={members} />
          ))}
        </View>
        <Row wrap style={{ marginTop: space.md }}>
          {!hasHead ? <Button small variant="secondary" icon="person-add-outline" title="Add the head of the household" onPress={() => add('head')} /> : null}
          {hasHead && !hasSpouse ? <Button small variant="secondary" icon="person-add-outline" title="Add his wife" onPress={() => add('wife')} /> : null}
          <Button small variant="secondary" icon="add" title="Add a son" onPress={() => add('son')} />
          <Button small variant="secondary" icon="add" title="Add a daughter" onPress={() => add('daughter')} />
          <Button small variant="ghost" icon="add" title="Someone else" onPress={() => add('other')} />
        </Row>
        <Txt variant="small" style={{ marginTop: space.sm }}>Anyone left without a first name is left out when you save.</Txt>
      </Section>

      <Section title="Contact">
        <Field label="Address" value={info.address} onChangeText={(address) => setInfo({ ...info, address })} multiline style={{ minHeight: 64 }} placeholder="14 Oak Lane, Springfield" />
        <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}><Field label="Home phone" value={info.phone} onChangeText={(phone) => setInfo({ ...info, phone })} keyboardType="phone-pad" /></View>
          <View style={{ flex: 1 }}><Field label="Family email" value={info.email} onChangeText={(email) => setInfo({ ...info, email })} keyboardType="email-address" autoCapitalize="none" /></View>
        </Row>
        <Field label="Notes" value={info.notes} onChangeText={(notes) => setInfo({ ...info, notes })} multiline style={{ minHeight: 80 }} hint="Seen by everyone who keeps the directory. Prayer notes belong on your prayer list, where only you see them." />
      </Section>

      <Row wrap style={{ marginTop: space.sm }}>
        <Button title={existing ? 'Save changes' : 'Save family'} icon="checkmark" onPress={save} loading={busy} disabled={!dirty && !!existing} />
        {dirty && existing ? <Txt variant="small" color={colors.accent}>Not saved yet</Txt> : null}
      </Row>
      {!existing && addToPrayer && isPastor ? <Txt variant="small" style={{ marginTop: space.sm }}>Saving adds them to your prayer list too.</Txt> : null}

      {existing && isPastor ? (
        <Section title="Your prayer list">
          {linked ? (
            <Group>
              <ListItem icon="hand-left-outline" title={linked.name} subtitle={`Prayed for on ${WEEKDAYS[linked.day]}s${linked.archived ? ' (taken off the list)' : ''}`} onPress={() => router.push({ pathname: '/pastor/people/[id]', params: { id: linked.id } })} last />
            </Group>
          ) : (
            <Button
              small
              variant="secondary"
              icon="hand-left-outline"
              title="Add to my prayer list"
              style={{ alignSelf: 'flex-start' }}
              onPress={async () => {
                const p = await addPerson({ name: existing.name, household: familySummary(existing), household_id: existing.id });
                notify('Added', `${existing.name} will be prayed for on ${WEEKDAYS[p.day]}s.`);
              }}
            />
          )}
        </Section>
      ) : null}

      {existing && can('attendance') ? <FamilyAttendance h={existing} /> : null}

      {existing ? (
        <Row wrap style={{ marginTop: space.xl }}>
          <Button
            small
            variant="secondary"
            icon={info.archived ? 'arrow-undo-outline' : 'archive-outline'}
            title={info.archived ? 'Back in the directory' : 'Moved away (keep the record)'}
            onPress={async () => {
              const archived = !info.archived;
              if (await attempt(() => api.saveHousehold({ id: existing.id, ...info, archived }).then(() => true))) {
                setInfo({ ...info, archived });
                setBaseline((b) => b.replace(`"archived":${!archived}`, `"archived":${archived}`));
                invalidate('directory');
              }
            }}
          />
          <Button
            small
            variant="ghost"
            icon="trash-outline"
            title="Delete family"
            onPress={async () => {
              if (!(await confirm(`Delete ${existing.name}?`, 'Everyone in it and their attendance record are deleted. If they moved away, “Moved away” keeps the record instead.', 'Delete', true))) return;
              if (!(await attempt(() => api.deleteHousehold(existing.id).then(() => true)))) return;
              if (linked) await update<Person>(linked.id, (p) => ({ ...p, household_id: null }));
              invalidate('directory', 'attendance');
              router.replace('/directory');
            }}
          />
        </Row>
      ) : null}
    </>
  );
}

function MemberCard({ m, open, onToggle, onChange, onRemove, taken }: { m: DraftMember; open: boolean; onToggle: () => void; onChange: (patch: Partial<DraftMember>) => void; onRemove: () => void; taken: DraftMember[] }) {
  const { colors } = useTheme();
  const [linking, setLinking] = useState(false);
  const accounts = useAsync(() => (linking || m.member_id ? api.listMembers() : Promise.resolve([] as Profile[])), [linking, !!m.member_id], ['members']);
  const age = ageOf(m.birth_date);
  const name = fullName(m) || (m.relation === 'head' ? 'Head of the household' : `New ${relationLabel(m.relation).toLowerCase()}`);
  const account = accounts.data?.find((a) => a.id === m.member_id);
  const linkedElsewhere = new Set(taken.filter((x) => x.key !== m.key).map((x) => x.member_id).filter(Boolean));

  return (
    <View style={[styles.card, { borderColor: open ? colors.primary : colors.border, backgroundColor: colors.card, opacity: m.archived ? 0.6 : 1 }]}>
      <Pressable onPress={onToggle} style={styles.head} accessibilityRole="button" accessibilityLabel={`${name}, ${relationLabel(m.relation)}`} accessibilityState={{ expanded: open }}>
        <Icon name={RELATION_ICON[m.relation]} size={20} color={m.relation === 'head' ? colors.primary : colors.textMuted} />
        <View style={{ flex: 1 }}>
          <Txt variant="h3">{name}</Txt>
          <Txt variant="small">{[relationLabel(m.relation), statusLabel(m.status), age !== null ? `${age}` : '', m.archived ? 'moved out or died' : ''].filter(Boolean).join(' · ')}</Txt>
        </View>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
      </Pressable>
      {open ? (
        <View style={{ marginTop: space.md }}>
          <Row wrap style={{ marginBottom: space.md }}>
            {RELATIONS.map((r) => <Chip key={r.value} label={r.label} selected={m.relation === r.value} onPress={() => onChange({ relation: r.value })} />)}
          </Row>
          <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}><Field label="First name" value={m.first_name} onChangeText={(first_name) => onChange({ first_name })} autoFocus={!m.first_name && !m.id} /></View>
            <View style={{ flex: 1 }}><Field label="Last name" value={m.last_name} onChangeText={(last_name) => onChange({ last_name })} /></View>
          </Row>
          <Field
            label="Birthday"
            value={m.birth_date ?? ''}
            onChangeText={(t) => onChange({ birth_date: t.trim() || null })}
            placeholder="YYYY-MM-DD"
            keyboardType="numbers-and-punctuation"
            hint={m.birth_date ? (DATE.test(m.birth_date) && age !== null ? `${age} years old` : 'Year-month-day, like 1984-06-11') : 'Optional. Shows their age and puts them in the month’s birthdays.'}
          />
          <Txt variant="label" style={{ marginBottom: 6 }}>In the church</Txt>
          <Row wrap style={{ marginBottom: space.md }}>
            {STATUSES.map((s) => <Chip key={s.value} label={s.label} selected={m.status === s.value} onPress={() => onChange({ status: s.value })} />)}
          </Row>
          <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}><Field label="Mobile" value={m.phone} onChangeText={(phone) => onChange({ phone })} keyboardType="phone-pad" placeholder="Optional" /></View>
            <View style={{ flex: 1 }}><Field label="Email" value={m.email} onChangeText={(email) => onChange({ email })} keyboardType="email-address" autoCapitalize="none" placeholder="Optional" /></View>
          </Row>

          {m.member_id ? (
            <Row style={{ marginBottom: space.md }}>
              <Icon name="phone-portrait-outline" size={16} color={colors.success} />
              <Txt variant="small" style={{ flex: 1 }}>Uses the app as {account?.full_name || 'a member'}</Txt>
              <Button small variant="ghost" title="Unlink" onPress={() => onChange({ member_id: null })} />
            </Row>
          ) : linking ? (
            <Card style={{ marginBottom: space.md, padding: space.md }}>
              <Txt variant="label" style={{ marginBottom: space.sm }}>Their app account</Txt>
              {accounts.data ? (
                <Row wrap>
                  {accounts.data.filter((a) => a.approved && a.role !== 'guest' && !linkedElsewhere.has(a.id)).map((a) => (
                    <Chip key={a.id} label={a.full_name || a.email || 'Member'} onPress={() => { onChange({ member_id: a.id }); setLinking(false); }} />
                  ))}
                  <Button small variant="ghost" title="Cancel" onPress={() => setLinking(false)} />
                </Row>
              ) : (
                <Loading />
              )}
            </Card>
          ) : (
            <Button small variant="ghost" icon="link-outline" title="Link to their app account" style={{ alignSelf: 'flex-start', marginBottom: space.sm }} onPress={() => setLinking(true)} />
          )}

          <Row wrap>
            <Chip icon={m.archived ? 'checkmark' : undefined} label="Moved out or died" selected={m.archived} onPress={() => onChange({ archived: !m.archived })} />
            <View style={{ flex: 1 }} />
            <IconButton name="trash-outline" label={`Take ${m.first_name || 'them'} out of the family`} color={colors.danger} onPress={onRemove} />
          </Row>
        </View>
      ) : null}
    </View>
  );
}

/** How each person has been coming, from the last twelve weeks of attendance. */
function FamilyAttendance({ h }: { h: Household }) {
  const records = useAsync(() => api.listAttendance(weeksAgo(12), toYMD(new Date())), [], ['attendance']);
  if (!records.data) return null;
  const live = sortMembers(h.members.filter((m) => !m.archived));
  if (!records.data.length || !live.length) return null;
  return (
    <Section title="Attendance (last 12 weeks)">
      <Group>
        {live.map((m, i) => {
          const r = personRecord(m.id, records.data!);
          return (
            <ListItem
              key={m.id}
              title={fullName(m)}
              subtitle={r.lastHere ? `${r.here} of the last ${r.recent} Lord’s Day mornings · last here ${shortDate(r.lastHere)}` : 'Not marked present in the last 12 weeks'}
              last={i === live.length - 1}
            />
          );
        })}
      </Group>
    </Section>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
