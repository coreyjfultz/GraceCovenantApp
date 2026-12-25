import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Allowed } from '@/components/MemberGate';
import { Button, Card, Chip, ErrorNote, Field, Group, ListItem, Loading, Note, Row, Screen, Section, Txt } from '@/components/ui';
import { api, type AttendanceKind, type AttendanceService } from '@/lib/data';
import { attempt, notify } from '@/lib/dialogs';
import { fullName, KINDS, lastWeekday, likelyKind, notSeenLately, serviceLabel, shortDate, totalOf, useDirectory, WEDNESDAY, weeksAgo, type ServiceChoice } from '@/lib/directory';
import { parseLocalDate, toYMD } from '@/lib/format';
import { useSession } from '@/lib/session';
import { space, useTheme } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

export default function Attendance() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Attendance' }} />
      <Allowed to="attendance">
        <Overview />
      </Allowed>
    </Screen>
  );
}

const average = (list: AttendanceService[]) => (list.length ? Math.round(list.reduce((t, s) => t + totalOf(s), 0) / list.length) : null);

function Overview() {
  const { can } = useSession();
  const { colors } = useTheme();
  const today = toYMD(new Date());
  const records = useAsync(() => api.listAttendance(weeksAgo(26), today), [today], ['attendance']);
  const dir = useDirectory();
  const [date, setDate] = useState(today);
  const [kind, setKind] = useState<ServiceChoice>(likelyKind());
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);

  // Today, or the last day this kind of service was held.
  const midweek = kind === 'wednesday' || kind === 'prayer';
  const y = parseLocalDate(today);
  y.setDate(y.getDate() - 1);
  const lastDay = lastWeekday(midweek ? 3 : 0, y);
  const dates = [
    { value: today, label: `Today (${shortDate(today)})` },
    { value: lastDay, label: `Last ${midweek ? 'Wednesday' : 'Lord’s Day'} (${shortDate(lastDay)})` },
  ];
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && !isNaN(parseLocalDate(date).getTime());

  const start = async () => {
    if (!validDate) return notify('Date', 'Write the date as year-month-day, like 2026-12-20.');
    if (kind === 'other' && !title.trim()) return notify('Which service?', 'Give it a name, like “Christmas Eve”.');
    const t = kind === 'other' ? title.trim() : kind === 'wednesday' ? WEDNESDAY : '';
    const stored: AttendanceKind = kind === 'wednesday' ? 'other' : kind;
    setBusy(true);
    const id = await attempt(async () => {
      const found = (await api.listAttendance(date, date)).find((s) => s.kind === stored && s.title === t);
      return found?.id ?? api.saveAttendanceService({ date, kind: stored, title: t, visitors: 0, visitor_names: '', headcount: null, notes: '' });
    });
    setBusy(false);
    if (!id) return;
    invalidate('attendance');
    router.push({ pathname: '/attendance/[id]', params: { id } });
  };

  const list = records.data ?? [];
  const mornings = list.filter((s) => s.kind === 'lords-day-am');
  const recentAvg = average(mornings.slice(0, 4));
  const earlierAvg = average(mornings.slice(4, 8));
  const missing = dir.data ? notSeenLately(dir.data, list) : [];
  const shown = showAll ? list : list.slice(0, 10);

  return (
    <>
      <Txt variant="muted">Mark who was at each service from the church directory, with a count of visitors. Seen only by the pastor, administrators and anyone given the attendance role.</Txt>

      <Card style={{ marginTop: space.lg }}>
        <Txt variant="h2" style={{ marginBottom: space.md }}>Take attendance</Txt>
        <Txt variant="label" style={{ marginBottom: 6 }}>Service</Txt>
        <Row wrap style={{ marginBottom: space.md }}>
          {KINDS.map((k) => <Chip key={k.value} label={k.label} selected={kind === k.value} onPress={() => setKind(k.value)} />)}
        </Row>
        {kind === 'other' ? <Field label="Name of the service" value={title} onChangeText={setTitle} placeholder="Christmas Eve, Members’ meeting…" /> : null}
        <Txt variant="label" style={{ marginBottom: 6 }}>Day</Txt>
        <Row wrap style={{ marginBottom: space.sm }}>
          {dates.map((d) => <Chip key={d.value} label={d.label} selected={date === d.value} onPress={() => setDate(d.value)} />)}
        </Row>
        <Field value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" hint="Or type another day: year-month-day." />
        <Button title="Take attendance" icon="checkbox-outline" onPress={start} loading={busy} />
      </Card>

      {records.error && !records.data ? <ErrorNote message={records.error} onRetry={records.reload} /> : null}
      {!records.data ? <Loading /> : null}

      {recentAvg !== null ? (
        <Section title="Lord’s Day mornings">
          <Row gap={space.lg}>
            <View>
              <Txt variant="display">{recentAvg}</Txt>
              <Txt variant="small">average, last {Math.min(4, mornings.length)} weeks</Txt>
            </View>
            {earlierAvg !== null ? (
              <View>
                <Txt variant="display" color={colors.textMuted}>{earlierAvg}</Txt>
                <Txt variant="small">the {Math.min(4, mornings.length - 4)} weeks before</Txt>
              </View>
            ) : null}
          </Row>
          <Txt variant="small" style={{ marginTop: space.sm }}>Everyone marked present, with visitors.</Txt>
        </Section>
      ) : null}

      {missing.length ? (
        <Section title={`Not seen the last three Lord’s Days · ${missing.length}`}>
          <Group>
            {missing.map(({ person, household, lastHere }, i) => (
              <ListItem
                key={person.id}
                icon="alert-circle-outline"
                iconColor={colors.accent}
                title={fullName(person)}
                subtitle={`${household.name} · ${lastHere ? `last here ${shortDate(lastHere)}` : 'not marked present in the last six months'}`}
                onPress={can('directory') ? () => router.push({ pathname: '/directory/[id]', params: { id: household.id } }) : undefined}
                last={i === missing.length - 1}
              />
            ))}
          </Group>
          <Txt variant="small" style={{ marginTop: space.sm }}>Members and regular attenders, not visitors. A call or a visit may be welcome.</Txt>
        </Section>
      ) : null}

      {list.length ? (
        <Section title="Recent services" action={list.length > 10 ? <Button small variant="ghost" title={showAll ? 'Fewer' : 'All'} onPress={() => setShowAll(!showAll)} /> : undefined}>
          <Group>
            {shown.map((s, i) => (
              <ListItem
                key={s.id}
                title={serviceLabel(s)}
                subtitle={`${shortDate(s.date)} · ${s.present.length} present${s.visitors ? ` + ${s.visitors} visitor${s.visitors > 1 ? 's' : ''}` : ''}${s.headcount ? ` · counted ${s.headcount}` : ''}`}
                onPress={() => router.push({ pathname: '/attendance/[id]', params: { id: s.id } })}
                last={i === shown.length - 1}
              />
            ))}
          </Group>
        </Section>
      ) : records.data ? (
        <Note icon="checkbox-outline">No attendance taken yet. Choose the service above and press “Take attendance”.</Note>
      ) : null}

      {dir.data && !dir.data.length ? (
        <Note icon="home-outline">The church directory is empty, so there’s no one to mark yet. {can('directory') ? 'Add the families first.' : 'Ask the pastor or an administrator to add the families.'}</Note>
      ) : null}
      {can('directory') ? <Button small variant="ghost" icon="home-outline" title="Church directory" style={{ alignSelf: 'flex-start', marginTop: space.lg }} onPress={() => router.push('/directory')} /> : null}
    </>
  );
}
