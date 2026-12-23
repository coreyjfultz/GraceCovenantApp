import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Allowed } from '@/components/MemberGate';
import { ReminderPicker } from '@/components/ReminderPicker';
import { FillPill, MemberPicker, statusWord, StatusIcon, whenLabel } from '@/components/serve/parts';
import { Button, Card, Chip, Field, Group, IconButton, Row, Screen, Section, Segmented, ToggleRow, Txt } from '@/components/ui';
import { api, type NewOpportunity, type VolunteerOpportunity } from '@/lib/data';
import { attempt, confirm, notify } from '@/lib/dialogs';
import { formatDate, localDateTimeToISO, parseLocalDate, toYMD } from '@/lib/format';
import { newId } from '@/lib/notes';
import { DEFAULT_REMIND_TIME, DEFAULT_REMINDERS } from '@/lib/reminders';
import { space, useTheme } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

type Repeat = 'once' | 'weekly' | 'biweekly' | 'monthly';
const MINISTRIES = ['Children', 'Hospitality', 'Facilities', 'Music', 'Sound & video', 'Ushers', 'Kitchen'];

/** The dates of a repeating need. */
function datesFor(first: string, repeat: Repeat, times: number) {
  const d0 = parseLocalDate(first);
  return Array.from({ length: repeat === 'once' ? 1 : times }, (_, i) => {
    const d = new Date(d0);
    if (repeat === 'weekly') d.setDate(d.getDate() + 7 * i);
    if (repeat === 'biweekly') d.setDate(d.getDate() + 14 * i);
    if (repeat === 'monthly') d.setMonth(d.getMonth() + i);
    return toYMD(d);
  });
}

export default function OpportunityForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const all = useAsync(() => api.listOpportunities(), [], ['volunteer']);
  const o = id ? all.data?.find((x) => x.id === id) : undefined;
  return (
    <Screen>
      <Stack.Screen options={{ title: id ? 'Manage a need' : 'New need' }} />
      <Allowed to="serving">
        {id && !o ? <Txt variant="muted">{all.loading ? 'Loading…' : 'This need isn’t here any more.'}</Txt> : <Editor key={o?.id ?? 'new'} o={o} />}
      </Allowed>
    </Screen>
  );
}

function Editor({ o }: { o?: VolunteerOpportunity }) {
  const d = o ? new Date(o.starts_at) : null;
  const [f, setF] = useState({
    title: o?.title ?? '',
    ministry: o?.ministry ?? '',
    location: o?.location ?? '',
    description: o?.description ?? '',
    date: d ? toYMD(d) : toYMD(new Date()),
    time: d ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '10:00',
    slots: String(o?.slots ?? 2),
  });
  const [repeat, setRepeat] = useState<Repeat>('once');
  const [times, setTimes] = useState('8');
  const [later, setLater] = useState(false);
  const [reminders, setReminders] = useState(o?.reminders ?? DEFAULT_REMINDERS);
  const [remindTime, setRemindTime] = useState(o?.remind_time ?? DEFAULT_REMIND_TIME);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(f.date) && /^\d{1,2}:\d{2}$/.test(f.time);
  const dates = ok ? datesFor(f.date, repeat, Math.min(52, Math.max(1, Number(times) || 1))) : [];

  const save = async () => {
    if (!ok) return notify('When?', 'Use a date like 2026-03-15 and a time like 10:30.');
    setBusy(true);
    const fields = { title: f.title.trim(), ministry: f.ministry.trim() || null, location: f.location.trim() || null, description: f.description.trim() || null, slots: Math.max(1, Number(f.slots) || 1), reminders, remind_time: remindTime };
    const done = await attempt(async () => {
      if (o) {
        await api.saveOpportunity({ ...fields, id: o.id, starts_at: localDateTimeToISO(f.date, f.time), ends_at: o.ends_at ?? null, series_id: o.series_id ?? null, others: o.others ?? [] });
        if (later && o.series_id) await api.updateSeries(o.series_id, o.starts_at, fields);
      } else {
        const series_id = dates.length > 1 ? newId() : null;
        const list: NewOpportunity[] = dates.map((day) => ({ ...fields, starts_at: localDateTimeToISO(day, f.time), ends_at: null, series_id, others: [] }));
        await api.addOpportunities(list);
      }
      return true;
    });
    setBusy(false);
    if (!done) return;
    invalidate('volunteer');
    router.back();
  };

  return (
    <>
      <Field label="What’s needed" value={f.title} onChangeText={set('title')} placeholder="Nursery (Morning Worship)" />
      <Field label="Ministry" value={f.ministry} onChangeText={set('ministry')} placeholder="Children, Hospitality, Facilities…" style={{ marginBottom: 0 }} />
      <Row wrap style={{ marginTop: space.sm, marginBottom: space.lg }}>
        {MINISTRIES.map((m) => <Chip key={m} label={m} selected={f.ministry === m} onPress={() => set('ministry')(m)} />)}
      </Row>
      <Row gap={space.md}>
        <Field label={o ? 'Date' : 'First date'} value={f.date} onChangeText={set('date')} placeholder="YYYY-MM-DD" style={{ flex: 3, minWidth: 0 }} />
        <Field label="Time" value={f.time} onChangeText={set('time')} placeholder="10:30" style={{ flex: 2, minWidth: 0 }} />
      </Row>
      {!o ? (
        <>
          <Txt variant="label" style={{ marginBottom: 6 }}>Repeat</Txt>
          <Segmented value={repeat} onChange={setRepeat} options={[{ value: 'once', label: 'Once' }, { value: 'weekly', label: 'Weekly' }, { value: 'biweekly', label: 'Every 2 wks' }, { value: 'monthly', label: 'Monthly' }]} style={{ marginBottom: space.md }} />
          {repeat !== 'once' ? (
            <Field
              label="How many times"
              value={times}
              onChangeText={setTimes}
              keyboardType="number-pad"
              hint={dates.length ? `${dates.length} dates, ${formatDate(parseLocalDate(dates[0]))} to ${formatDate(parseLocalDate(dates[dates.length - 1]), { year: true })}. Add more later the same way.` : undefined}
            />
          ) : null}
        </>
      ) : null}
      <Field label="Where (optional)" value={f.location} onChangeText={set('location')} placeholder="Nursery, Fellowship Hall…" />
      <Field label="People needed" value={f.slots} onChangeText={set('slots')} keyboardType="number-pad" />
      <Field label="Details" value={f.description} onChangeText={set('description')} multiline placeholder="What to do, what to bring, who to ask" />
      <ReminderPicker value={reminders} time={remindTime} onChange={setReminders} onTime={setRemindTime} choices={['14d', '7d', '3d', '1d', '2h']} hint={dates.length > 1 ? 'Everyone serving gets these before each date.' : 'Everyone serving gets these, and anyone who hasn’t answered yet.'} />
      {o?.series_id ? (
        <Group style={{ marginBottom: space.lg }}>
          <ToggleRow label="Also change the later dates" hint="The name, ministry, place, details, number of people and reminders, for this date and every later one. Their dates and people stay as they are." value={later} onChange={setLater} last />
        </Group>
      ) : null}
      <Button title={o ? 'Save' : dates.length > 1 ? `Add ${dates.length} dates` : 'Add'} icon="checkmark" disabled={!f.title.trim() || busy} loading={busy} onPress={save} />

      {o ? <People o={o} /> : null}

      {o ? (
        <Section title="Remove">
          <Row wrap>
            <Button
              variant="ghost"
              icon="trash-outline"
              title="Delete this date"
              onPress={async () => {
                if (!(await confirm('Delete this date?', `${o.title}, ${whenLabel(o)}`, 'Delete', true))) return;
                if (await attempt(() => api.deleteOpportunity(o.id).then(() => true))) {
                  invalidate('volunteer');
                  router.back();
                }
              }}
            />
            {o.series_id ? (
              <Button
                variant="ghost"
                icon="trash-outline"
                title="Delete this and later dates"
                onPress={async () => {
                  if (!(await confirm('Delete this and every later date?', o.title, 'Delete', true))) return;
                  if (await attempt(() => api.deleteSeries(o.series_id!, o.starts_at).then(() => true))) {
                    invalidate('volunteer');
                    router.back();
                  }
                }}
              />
            ) : null}
          </Row>
        </Section>
      ) : null}
    </>
  );
}

/** Who is serving: put people on (they're asked), write in names, take people off. */
function People({ o }: { o: VolunteerOpportunity }) {
  const { colors } = useTheme();
  const [picking, setPicking] = useState(false);
  const [name, setName] = useState('');
  const people = o.people ?? [];
  const others = o.others ?? [];
  const run = async (fn: () => Promise<void>) => {
    await attempt(fn);
    invalidate('volunteer');
  };
  const saveOthers = (list: string[]) =>
    run(() => api.saveOpportunity({ id: o.id, title: o.title, ministry: o.ministry ?? null, description: o.description ?? null, location: o.location ?? null, starts_at: o.starts_at, ends_at: o.ends_at ?? null, slots: o.slots, series_id: o.series_id ?? null, others: list }));
  return (
    <Section title="Who’s serving" action={<FillPill o={o} />}>
      {people.length || others.length ? (
        <Card>
          {people.map((p) => (
            <Row key={p.user_id} style={{ paddingVertical: 6 }}>
              <StatusIcon status={p.status} />
              <View style={{ flex: 1 }}>
                <Txt variant="h3">{p.name}</Txt>
                <Txt variant="small" color={p.status === 'declined' ? colors.danger : undefined}>{statusWord(p.status)}{p.assigned ? '' : ' · signed up'}</Txt>
              </View>
              <IconButton
                name="close"
                size={18}
                color={colors.textMuted}
                label={`Take ${p.name} off`}
                onPress={async () => {
                  if (await confirm(`Take ${p.name} off?`, o.title, 'Take off')) run(() => api.removeVolunteer(o.id, p.user_id));
                }}
              />
            </Row>
          ))}
          {others.map((n) => (
            <Row key={n} style={{ paddingVertical: 6 }}>
              <StatusIcon status="confirmed" />
              <View style={{ flex: 1 }}>
                <Txt variant="h3">{n}</Txt>
                <Txt variant="small">Written in · no app account</Txt>
              </View>
              <IconButton name="close" size={18} color={colors.textMuted} label={`Take ${n} off`} onPress={() => saveOthers(others.filter((x) => x !== n))} />
            </Row>
          ))}
        </Card>
      ) : (
        <Txt variant="small">No one yet. Members can sign up themselves, or put someone on here.</Txt>
      )}
      <Row wrap style={{ marginTop: space.md }}>
        <Button small icon="person-add-outline" title="Put someone on" onPress={() => setPicking(true)} />
      </Row>
      <Row style={{ marginTop: space.md, alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Field value={name} onChangeText={setName} placeholder="Or write in a name (no app account)" style={{ marginBottom: 0 }} />
        </View>
        <Button
          small
          variant="secondary"
          title="Add"
          disabled={!name.trim()}
          onPress={() => {
            saveOthers([...others, name.trim()]);
            setName('');
          }}
        />
      </Row>
      <Txt variant="small" style={{ marginTop: space.sm }}>
        Someone you put on is asked: it shows on their schedule in the app (and as a notification, where those are set up) until they answer.
      </Txt>
      <MemberPicker visible={picking} exclude={people.map((p) => p.user_id)} onPick={(p) => run(() => api.assignVolunteer(o.id, p.id))} onClose={() => setPicking(false)} />
    </Section>
  );
}
