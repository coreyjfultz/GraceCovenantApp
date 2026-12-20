import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Allowed } from '@/components/MemberGate';
import { Button, Card, Chip, Empty, ErrorNote, Field, IconButton, Loading, Row, Screen, Section, Txt } from '@/components/ui';
import { api, type AttendanceService, type Household } from '@/lib/data';
import { attempt, confirm, notify } from '@/lib/dialogs';
import { byFamily, fullName, serviceLabel, shortDate, sortMembers, useDirectory } from '@/lib/directory';
import { radius, space, useTheme } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

export default function TakeAttendance() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Attendance' }} />
      <Allowed to="attendance">
        <Loader key={id} id={id} />
      </Allowed>
    </Screen>
  );
}

function Loader({ id }: { id: string }) {
  const rec = useAsync(() => api.getAttendance(id), [id]);
  const dir = useDirectory();
  // Leaving the page: the lists elsewhere catch up with what was marked here.
  useEffect(() => () => invalidate('attendance'), []);
  if ((rec.error && !rec.data) || (dir.error && !dir.data)) return <ErrorNote message={(rec.error ?? dir.error)!} onRetry={() => { rec.reload(); dir.reload(); }} />;
  if (rec.data === undefined || !dir.data) return <Loading />;
  if (!rec.data) return <Empty icon="checkbox-outline" title="Not found" message="This attendance record may have been deleted." action={<Button title="Attendance" onPress={() => router.replace('/attendance')} />} />;
  return <Taker record={rec.data} households={dir.data} />;
}

type Details = Pick<AttendanceService, 'visitors' | 'visitor_names' | 'headcount' | 'notes'>;

function Taker({ record, households }: { record: AttendanceService; households: Household[] }) {
  const { colors } = useTheme();
  const [present, setPresent] = useState(() => new Set(record.present));
  const [details, setDetails] = useState<Details>({ visitors: record.visitors, visitor_names: record.visitor_names, headcount: record.headcount, notes: record.notes });
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);

  // Visitors, the head count and notes save a moment after the last change.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(details);
  const saveDetails = (next: Details) => {
    setDetails(next);
    latest.current = next;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  };
  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const { date, kind, title } = record;
    api.saveAttendanceService({ id: record.id, date, kind, title, ...latest.current }).catch((e) => notify('Not saved', e instanceof Error ? e.message : String(e)));
  };
  useEffect(() => () => { if (timer.current) flush(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const mark = async (ids: string[], on: boolean) => {
    if (!ids.length) return;
    const before = new Set(present);
    setPresent((cur) => {
      const n = new Set(cur);
      ids.forEach((i) => (on ? n.add(i) : n.delete(i)));
      return n;
    });
    try {
      await api.setPresent(record.id, ids, on);
    } catch (e) {
      setPresent(before);
      notify('Not saved', e instanceof Error ? e.message : String(e));
    }
  };

  const families = useMemo(
    () => households.filter((h) => !h.archived).map((h) => ({ ...h, members: sortMembers(h.members.filter((m) => !m.archived)) })).filter((h) => h.members.length).sort(byFamily),
    [households],
  );
  const needle = q.trim().toLowerCase();
  const shown = needle ? families.filter((h) => `${h.name} ${h.members.map(fullName).join(' ')}`.toLowerCase().includes(needle)) : families;
  const count = families.reduce((t, h) => t + h.members.filter((m) => present.has(m.id)).length, 0);

  return (
    <>
      <Stack.Screen options={{ title: serviceLabel(record) }} />
      <Card>
        <Txt variant="small">{shortDate(record.date)} · {serviceLabel(record)}</Txt>
        <Row gap={space.lg} style={{ marginTop: space.sm, alignItems: 'flex-end' }}>
          <View>
            <Txt variant="display">{count}</Txt>
            <Txt variant="small">present</Txt>
          </View>
          {details.visitors ? (
            <View>
              <Txt variant="display" color={colors.textMuted}>+{details.visitors}</Txt>
              <Txt variant="small">visitors</Txt>
            </View>
          ) : null}
          <View>
            <Txt variant="display" color={colors.primary}>{count + details.visitors}</Txt>
            <Txt variant="small">in all</Txt>
          </View>
        </Row>
      </Card>

      <Field value={q} onChangeText={setQ} placeholder="Find a name" style={{ marginTop: space.lg, marginBottom: -space.sm }} />

      <View style={{ gap: space.sm }}>
        {shown.map((h) => {
          const here = h.members.filter((m) => present.has(m.id)).length;
          const all = here === h.members.length;
          return (
            <View key={h.id} style={[styles.family, { borderColor: here ? colors.success + '88' : colors.border, backgroundColor: colors.card }]}>
              <Row>
                <Txt variant="h3" style={{ flex: 1 }}>{h.name}</Txt>
                {h.members.length > 1 ? <Txt variant="small">{here} of {h.members.length}</Txt> : null}
                {h.members.length > 1 ? (
                  <Button small variant={all ? 'ghost' : 'secondary'} title={all ? 'None' : 'All here'} onPress={() => mark(h.members.map((m) => m.id), !all)} />
                ) : null}
              </Row>
              <Row wrap style={{ marginTop: space.sm }}>
                {h.members.map((m) => {
                  const on = present.has(m.id);
                  return <Chip key={m.id} icon={on ? 'checkmark' : 'ellipse-outline'} label={h.members.length > 1 ? m.first_name : fullName(m)} selected={on} onPress={() => mark([m.id], !on)} />;
                })}
              </Row>
            </View>
          );
        })}
        {!shown.length ? <Txt variant="small">{families.length ? `No one matches “${q}”.` : 'No families in the directory yet.'}</Txt> : null}
      </View>

      <Section title="Visitors">
        <Row>
          <IconButton name="remove-circle-outline" label="One fewer visitor" size={30} onPress={() => saveDetails({ ...details, visitors: Math.max(0, details.visitors - 1) })} />
          <Txt variant="title" style={{ minWidth: 40, textAlign: 'center' }}>{details.visitors}</Txt>
          <IconButton name="add-circle-outline" label="One more visitor" size={30} onPress={() => saveDetails({ ...details, visitors: details.visitors + 1 })} />
          <Txt variant="small" style={{ flex: 1 }}>Not in the directory</Txt>
        </Row>
        <Field label="Their names, if given" value={details.visitor_names} onChangeText={(visitor_names) => saveDetails({ ...details, visitor_names })} onBlur={flush} placeholder="The Morgans (from Ohio)" style={{ marginTop: space.md }} />
        {adding ? (
          <AddVisitors
            onDone={async (ids) => {
              setAdding(false);
              if (ids.length) await mark(ids, true);
            }}
          />
        ) : (
          <Button small variant="secondary" icon="person-add-outline" title="Put visitors in the directory" style={{ alignSelf: 'flex-start' }} onPress={() => setAdding(true)} />
        )}
      </Section>

      <Section title="Also">
        <Field
          label="Counted in the room (optional)"
          value={details.headcount === null ? '' : String(details.headcount)}
          onChangeText={(t) => saveDetails({ ...details, headcount: /^\d+$/.test(t.trim()) ? Number(t.trim()) : null })}
          onBlur={flush}
          keyboardType="number-pad"
          hint="If someone counted heads, children in the nursery included."
        />
        <Field label="Notes" value={details.notes} onChangeText={(notes) => saveDetails({ ...details, notes })} onBlur={flush} multiline style={{ minHeight: 70 }} placeholder="Snow; the Carters away visiting family" />
      </Section>

      <Button
        small
        variant="ghost"
        icon="trash-outline"
        title="Delete this attendance record"
        style={{ alignSelf: 'flex-start', marginTop: space.lg }}
        onPress={async () => {
          if (!(await confirm('Delete this attendance record?', `${shortDate(record.date)}, ${serviceLabel(record)}: who was marked present, and the visitors.`, 'Delete', true))) return;
          if (timer.current) clearTimeout(timer.current);
          timer.current = null;
          if (await attempt(() => api.deleteAttendanceService(record.id).then(() => true))) router.replace('/attendance');
        }}
      />
    </>
  );
}

/** A visiting family, put in the directory as visitors and marked present. */
function AddVisitors({ onDone }: { onDone: (ids: string[]) => void }) {
  const [last, setLast] = useState('');
  const [firsts, setFirsts] = useState('');
  const [busy, setBusy] = useState(false);
  const names = firsts.split(/\s*(?:,|&|\band\b)\s*/i).map((n) => n.trim()).filter(Boolean);
  const save = async () => {
    if (!names.length) return notify('Their names', 'Put in at least one first name.');
    setBusy(true);
    const ids = await attempt(async () => {
      const family = names.length > 1 && last.trim() ? `The ${last.trim()} family` : `${names[0]} ${last.trim()}`.trim();
      const hid = await api.saveHousehold({ name: family, address: '', phone: '', email: '', notes: 'Visited first on the day they were put in.', archived: false });
      const out: string[] = [];
      for (const [i, first] of names.entries()) {
        out.push(await api.saveHouseholdMember({ household_id: hid, first_name: first, last_name: last.trim(), relation: i === 0 ? 'head' : 'other', status: 'visitor', birth_date: null, phone: '', email: '', member_id: null, archived: false, sort: i }));
      }
      return out;
    });
    setBusy(false);
    if (!ids) return;
    invalidate('directory');
    onDone(ids);
  };
  return (
    <Card style={{ padding: space.md }}>
      <Field label="Last name" value={last} onChangeText={setLast} placeholder="Morgan" autoFocus />
      <Field label="First names" value={firsts} onChangeText={setFirsts} placeholder="David, Grace, Sam" hint="They go in the directory as visitors, marked present. The directory can say who is husband, wife or child later." />
      <Row>
        <Button title="Add and mark present" icon="checkmark" onPress={save} loading={busy} disabled={!names.length} />
        <Button title="Cancel" variant="ghost" onPress={() => onDone([])} />
      </Row>
    </Card>
  );
}

const styles = StyleSheet.create({
  family: { borderWidth: 1, borderRadius: radius.lg, padding: space.md },
});
