import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { DayChips, DeskScreen, ReminderRow } from '@/components/pastoral/parts';
import { PrayerCard } from '@/components/PrayerCard';
import { Button, Chip, Empty, Field, Group, ListItem, Loading, Row, Section, Txt } from '@/components/ui';
import { api } from '@/lib/data';
import { ageOf, byFamily, familySummary, fullName, relationLabel, sortMembers, statusLabel, useDirectory } from '@/lib/directory';
import { confirm } from '@/lib/dialogs';
import { formatDate, parseLocalDate, WEEKDAYS } from '@/lib/format';
import { addDays, ymd } from '@/lib/pastoral/rhythm';
import { usePastoral, usePastoralSync } from '@/lib/pastoral/store';
import type { Person } from '@/lib/pastoral/types';
import { space } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';

const FOREVER = '9999-12-31';

export default function PersonScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'On my list' }} />
      <DeskScreen>
        <PersonView />
      </DeskScreen>
    </>
  );
}

function PersonView() {
  usePastoralSync();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { people, reminders, ready, update, remove, addReminder, toggleReminder, rhythm } = usePastoral();
  const p = people.find((x) => x.id === id);
  const [linking, setLinking] = useState(false);
  const members = useAsync(() => (linking || p?.member_id ? api.listMembers() : Promise.resolve([])), [linking, p?.member_id], ['members']);
  const requests = useAsync(() => (p?.member_id ? api.listPrayerRequests('pastor') : Promise.resolve([])), [p?.member_id], ['prayer']);
  const [choosing, setChoosing] = useState(false);
  const dir = useDirectory(!!p?.household_id || choosing);
  const family = p?.household_id ? dir.data?.find((h) => h.id === p.household_id) : undefined;
  const summary = family ? familySummary(family) : null;
  // The family was changed in the directory (by the pastor or an administrator): keep the list's line in step.
  useEffect(() => {
    if (p && summary !== null && summary !== p.household) update<Person>(p.id, (x) => ({ ...x, household: summary }));
  }, [p, summary, update]);

  if (!ready) return <Loading />;
  if (!p) return <Empty icon="person-outline" title="Not found" action={<Button title="Congregation" onPress={() => router.replace('/pastor/people')} />} />;
  const today = ymd(new Date());
  const set = (change: (x: Person) => Person) => update<Person>(p.id, change);
  const mine = reminders.filter((r) => r.person_id === p.id);
  const member = members.data?.find((m) => m.id === p.member_id);
  const theirs = (requests.data ?? []).filter((r) => r.user_id === p.member_id);
  const dailyOn = !!p.daily_until && p.daily_until >= today;
  const remind = (days: number) => addReminder({ title: `Check on ${p.name}`, due: ymd(addDays(new Date(), days)), person_id: p.id });

  return (
    <>
      <Details key={p.id} p={p} onSave={set} linked={!!p.household_id} />

      <Section title="Family">
        {p.household_id ? (
          family ? (
            <>
              <Group>
                {sortMembers(family.members.filter((m) => !m.archived)).map((m, i, all) => {
                  const age = ageOf(m.birth_date);
                  return (
                    <ListItem
                      key={m.id}
                      icon={m.relation === 'head' ? 'person' : m.relation === 'wife' || m.relation === 'husband' ? 'person-outline' : 'happy-outline'}
                      title={fullName(m)}
                      subtitle={[relationLabel(m.relation), age !== null ? String(age) : '', m.status === 'member' ? '' : statusLabel(m.status)].filter(Boolean).join(' · ')}
                      last={i === all.length - 1}
                    />
                  );
                })}
              </Group>
              <Row wrap style={{ marginTop: space.sm }}>
                <Button small variant="secondary" icon="create-outline" title="Edit the family" onPress={() => router.push({ pathname: '/directory/[id]', params: { id: family.id } })} />
                <Button small variant="ghost" title="Unlink" onPress={() => set((x) => ({ ...x, household_id: null }))} />
              </Row>
            </>
          ) : dir.data ? (
            <Row wrap>
              <Txt variant="small" style={{ flex: 1 }}>The family is no longer in the church directory.</Txt>
              <Button small variant="ghost" title="Unlink" onPress={() => set((x) => ({ ...x, household_id: null }))} />
            </Row>
          ) : dir.error ? (
            <Txt variant="small">{dir.error}</Txt>
          ) : (
            <Loading />
          )
        ) : choosing ? (
          dir.data ? (
            <>
              <Group>
                {dir.data
                  .filter((h) => !h.archived && !people.some((x) => x.household_id === h.id))
                  .sort(byFamily)
                  .map((h, i, all) => (
                    <ListItem
                      key={h.id}
                      title={h.name}
                      subtitle={familySummary(h) || null}
                      onPress={() => {
                        set((x) => ({ ...x, household_id: h.id, household: familySummary(h) }));
                        setChoosing(false);
                      }}
                      last={i === all.length - 1}
                    />
                  ))}
              </Group>
              <Button small variant="ghost" title="Cancel" style={{ alignSelf: 'flex-start', marginTop: space.sm }} onPress={() => setChoosing(false)} />
            </>
          ) : (
            <Loading />
          )
        ) : (
          <>
            <Txt variant="small" style={{ marginBottom: space.sm }}>
              Put them in the church directory as a family: the head of the household, his wife and their children, with birthdays. Administrators see the family and take attendance by it; your notes here stay private.
            </Txt>
            <Row wrap>
              <Button small icon="people-outline" title="Make a family record" onPress={() => router.push({ pathname: '/directory/[id]', params: { id: 'new', person: p.id } })} />
              <Button small variant="secondary" icon="link-outline" title="Link to a family in the directory" onPress={() => setChoosing(true)} />
            </Row>
          </>
        )}
      </Section>

      <Section title="Prayed for on">
        <DayChips value={p.day} onChange={(d) => d !== null && set((x) => ({ ...x, day: d }))} />
        {!rhythm.prayer_days.includes(p.day) ? <Txt variant="small" style={{ marginTop: space.sm }}>{WEEKDAYS[p.day]} isn’t one of your prayer days, but they will still come up then.</Txt> : null}
      </Section>

      <Section title="Every day for a while">
        <Txt variant="small" style={{ marginBottom: space.sm }}>
          {dailyOn ? (p.daily_until === FOREVER ? 'On your list every day until you stop it.' : `On your list every day until ${formatDate(parseLocalDate(p.daily_until!), { weekday: true })}.`) : 'For an illness, a loss, a hard season: they come up every day, then go back to their weekday.'}
        </Txt>
        <Row wrap>
          <Chip label="No" selected={!dailyOn} onPress={() => set((x) => ({ ...x, daily_until: null }))} />
          <Chip label="A week" onPress={() => set((x) => ({ ...x, daily_until: ymd(addDays(new Date(), 7)) }))} />
          <Chip label="Two weeks" onPress={() => set((x) => ({ ...x, daily_until: ymd(addDays(new Date(), 14)) }))} />
          <Chip label="A month" onPress={() => set((x) => ({ ...x, daily_until: ymd(addDays(new Date(), 30)) }))} />
          <Chip label="Until I stop it" selected={p.daily_until === FOREVER} onPress={() => set((x) => ({ ...x, daily_until: FOREVER }))} />
        </Row>
      </Section>

      <Section title="Remind me to check on them">
        <Row wrap>
          <Chip icon="alarm-outline" label="Tomorrow" onPress={() => remind(1)} />
          <Chip label="In 3 days" onPress={() => remind(3)} />
          <Chip label="Next week" onPress={() => remind(7)} />
          <Chip label="In 2 weeks" onPress={() => remind(14)} />
          <Chip label="Other…" onPress={() => router.push({ pathname: '/pastor/reminders', params: { title: `Check on ${p.name}`, person_id: p.id } })} />
        </Row>
        {mine.length ? (
          <Group style={{ marginTop: space.md }}>
            {mine.map((r, i) => (
              <ReminderRow key={r.id} r={r} onDone={() => toggleReminder(r)} onPress={() => router.push({ pathname: '/pastor/reminders', params: { edit: r.id } })} last={i === mine.length - 1} />
            ))}
          </Group>
        ) : null}
      </Section>

      <Section title="App account">
        {p.member_id ? (
          <Group>
            <ListItem icon="phone-portrait-outline" title={member?.full_name ?? 'Linked'} subtitle="Their prayer requests show with them" right={<Button small variant="ghost" title="Unlink" onPress={() => set((x) => ({ ...x, member_id: null }))} />} last />
          </Group>
        ) : linking ? (
          members.data ? (
            <Group>
              {members.data.filter((m) => m.approved && !people.some((x) => x.member_id === m.id)).map((m, i, all) => (
                <ListItem key={m.id} title={m.full_name || m.email || 'Member'} onPress={() => { set((x) => ({ ...x, member_id: m.id })); setLinking(false); }} last={i === all.length - 1} />
              ))}
            </Group>
          ) : (
            <Loading />
          )
        ) : (
          <Button small variant="secondary" icon="link-outline" title="Link to their app account" style={{ alignSelf: 'flex-start' }} onPress={() => setLinking(true)} />
        )}
        {theirs.length ? (
          <View style={{ marginTop: space.md }}>
            <Txt variant="label" style={{ marginBottom: space.sm }}>Their prayer requests</Txt>
            {theirs.slice(0, 10).map((r) => <PrayerCard key={r.id} p={r} />)}
          </View>
        ) : null}
      </Section>

      {p.last_prayed ? <Txt variant="small" style={{ marginTop: space.xl }}>You last marked that you prayed for them on {formatDate(parseLocalDate(p.last_prayed), { weekday: true })}.</Txt> : null}

      <Row wrap style={{ marginTop: space.xl }}>
        <Button small variant="secondary" icon={p.archived ? 'arrow-undo-outline' : 'archive-outline'} title={p.archived ? 'Put back on the list' : 'Take off the list (moved away)'} onPress={() => set((x) => ({ ...x, archived: !x.archived }))} />
        <Button
          small
          variant="ghost"
          icon="trash-outline"
          title="Delete"
          onPress={async () => {
            if (!(await confirm(`Delete ${p.name}?`, 'Their notes go too. Reminders about them are kept.', 'Delete', true))) return;
            await remove(p.id);
            router.back();
          }}
        />
      </Row>
    </>
  );
}

/** Name, household and notes, saved as you type. */
function Details({ p, onSave, linked }: { p: Person; onSave: (change: (x: Person) => Person) => void; linked: boolean }) {
  const [v, setV] = useState({ name: p.name, household: p.household, notes: p.notes });
  const pending = useRef<Partial<Person> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const save = useRef(onSave);
  useEffect(() => {
    save.current = onSave;
  });
  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    const change = pending.current;
    pending.current = null;
    if (change) save.current((x) => ({ ...x, ...change, name: (change.name ?? x.name).trim() || x.name }));
  }, []);
  useEffect(() => flush, [flush]);
  const edit = (k: 'name' | 'household' | 'notes', value: string) => {
    setV((cur) => ({ ...cur, [k]: value }));
    pending.current = { ...(pending.current ?? {}), [k]: value };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 600);
  };
  return (
    <>
      <Field label="Name" value={v.name} onChangeText={(t) => edit('name', t)} onBlur={flush} />
      {linked ? null : <Field label="Household" value={v.household} onChangeText={(t) => edit('household', t)} onBlur={flush} placeholder="Tom and Anne; Ben (9), Lucy (6)" />}
      <Field label="Notes (private)" value={v.notes} onChangeText={(t) => edit('notes', t)} onBlur={flush} multiline placeholder="What to pray for, what is going on, what they asked you to remember" style={{ minHeight: 140 }} />
    </>
  );
}
