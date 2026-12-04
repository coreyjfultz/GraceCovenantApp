import { Stack } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, TextInput, View } from 'react-native';

import { DayChips, DeskScreen } from '@/components/pastoral/parts';
import { Button, Card, Chip, Group, Loading, Note, Row, Section, ToggleRow, Txt } from '@/components/ui';
import { confirm, notify } from '@/lib/dialogs';
import { formatDate, formatTime24, parseLocalDate, WEEKDAYS } from '@/lib/format';
import { allowNotifications, desktop, useDeviceAlerts } from '@/lib/pastoral/alerts';
import { addDays, DEFAULT_SERMON, DEFAULT_TOPICS, parseSteps, stepRange, ymd } from '@/lib/pastoral/rhythm';
import { usePastoral, usePastoralSync } from '@/lib/pastoral/store';
import type { Rhythm } from '@/lib/pastoral/types';
import { radius, space, useTheme } from '@/lib/theme';

export default function RhythmScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Rhythm & notifications' }} />
      <DeskScreen>
        <RhythmView />
      </DeskScreen>
    </>
  );
}

const TIMES = ['05:30', '06:00', '06:30', '07:00', '07:30', '08:00', '08:30', '09:00'];
const WEEK = [1, 2, 3, 4, 5, 6, 0];

function RhythmView() {
  usePastoralSync();
  const { rhythm, setRhythm, ready } = usePastoral();
  const [alerts, setAlerts] = useDeviceAlerts();
  const [background, setBackground] = useState<boolean | null>(null);
  useEffect(() => {
    desktop?.getBackground().then(setBackground).catch(() => {});
  }, []);
  if (!ready) return <Loading />;
  const set = (patch: Partial<Rhythm>) => setRhythm((r) => ({ ...r, ...patch }));
  const today = ymd(new Date());
  const paused = !!rhythm.pause_until && rhythm.pause_until >= today;
  const device = desktop ? 'this computer' : Platform.OS === 'web' ? 'this browser' : 'this phone';

  const turnOn = async (on: boolean) => {
    if (on && !(await allowNotifications())) {
      return notify('Notifications are off', Platform.OS === 'web' ? 'Allow notifications for this site in the browser’s settings.' : 'Allow notifications for this app in your phone’s Settings.');
    }
    setAlerts(on);
    if (on && !rhythm.morning_on) set({ morning_on: true });
  };

  return (
    <>
      <Note icon="leaf-outline">
        These are helps, not rules. Nothing here counts the days you missed or marks anything overdue; each day only shows that day. Change any of it, take a day off, or pause it all for a while.
      </Note>

      <Section title={`Notifications on ${device}`}>
        <Group>
          <ToggleRow label={`Send notes to ${device}`} hint="Each phone or computer chooses for itself, so you can have them on one and not another" value={alerts} onChange={turnOn} last={!alerts} />
          {alerts ? <ToggleRow label="A note each morning" hint="Whom to pray for, the day’s subjects, the sermon, and anything to remember" value={rhythm.morning_on} onChange={(v) => set({ morning_on: v })} /> : null}
          {alerts && Platform.OS === 'web' ? <ToggleRow label="When a prayer request comes in" hint="Phones are told by the church server instead" value={rhythm.request_alerts} onChange={(v) => set({ request_alerts: v })} last={!desktop} /> : null}
          {alerts && desktop && background !== null ? (
            <ToggleRow
              label="Keep running in the background"
              hint="Closing the window keeps Grace Covenant in the tray by the clock, and it starts when you sign in to Windows, so notes arrive even with the window closed"
              value={background}
              onChange={async (v) => setBackground(await desktop!.setBackground(v))}
              last
            />
          ) : null}
        </Group>
        {alerts && rhythm.morning_on ? (
          <View style={{ marginTop: space.md }}>
            <Txt variant="small" style={{ marginBottom: space.sm }}>Morning note at</Txt>
            <Row wrap>
              {TIMES.map((t) => <Chip key={t} label={formatTime24(t)} selected={rhythm.morning_time === t} onPress={() => set({ morning_time: t })} />)}
            </Row>
          </View>
        ) : null}
        {Platform.OS === 'web' && !desktop ? <Txt variant="small" style={{ marginTop: space.sm }}>In a browser, notes arrive only while the app is open in a tab. The Windows app and the phone apps can send them with the app closed.</Txt> : null}
      </Section>

      <Section title="Day off">
        <Txt variant="small" style={{ marginBottom: space.sm }}>No morning note and no sermon nudges that day. (Reminders you set for that day still come.)</Txt>
        <DayChips value={rhythm.day_off} onChange={(d) => set({ day_off: d })} allowNone />
      </Section>

      <Section title="Pause everything">
        <Txt variant="small" style={{ marginBottom: space.sm }}>
          {paused ? `Quiet until ${formatDate(parseLocalDate(rhythm.pause_until!), { weekday: true })}.` : 'For holidays, illness, or a week that needs to be different. Nothing will nudge you until the day you choose.'}
        </Txt>
        <Row wrap>
          {paused ? <Chip label="Resume now" icon="play-outline" onPress={() => set({ pause_until: null })} /> : null}
          <Chip label="Until tomorrow" onPress={() => set({ pause_until: today })} />
          <Chip label="3 days" onPress={() => set({ pause_until: ymd(addDays(new Date(), 2)) })} />
          <Chip label="A week" onPress={() => set({ pause_until: ymd(addDays(new Date(), 6)) })} />
          <Chip label="Two weeks" onPress={() => set({ pause_until: ymd(addDays(new Date(), 13)) })} />
        </Row>
      </Section>

      <Section title="Praying for the congregation">
        <Txt variant="small" style={{ marginBottom: space.sm }}>The days your congregation list is spread across.</Txt>
        <Row wrap>
          {WEEK.map((d) => {
            const on = rhythm.prayer_days.includes(d);
            return (
              <Chip
                key={d}
                label={WEEKDAYS[d].slice(0, 3)}
                selected={on}
                onPress={() => {
                  const next = on ? rhythm.prayer_days.filter((x) => x !== d) : [...rhythm.prayer_days, d];
                  if (next.length) set({ prayer_days: next.sort((a, b) => a - b) });
                }}
              />
            );
          })}
        </Row>
        <Txt variant="small" style={{ marginTop: space.sm }}>After changing the days, use “Spread everyone evenly” on the Congregation page.</Txt>
      </Section>

      <Section title="Subjects for each day" action={<Button small variant="ghost" title="Suggested" onPress={async () => (await confirm('Use the suggested subjects?', 'Your own subjects for each day are replaced.', 'Use them')) && set({ topics: DEFAULT_TOPICS })} />}>
        <Txt variant="small" style={{ marginBottom: space.sm }}>One subject per line. They rotate through the week alongside the families.</Txt>
        {WEEK.map((d) => (
          <LinesField key={d} label={WEEKDAYS[d]} value={(rhythm.topics[d] ?? []).join('\n')} onSave={(text) => setRhythm((r) => ({ ...r, topics: r.topics.map((t, i) => (i === d ? text.split('\n').map((l) => l.trim()).filter(Boolean) : t)) }))} />
        ))}
      </Section>

      <Section title="The sermon week" action={<Button small variant="ghost" title="Suggested" onPress={async () => (await confirm('Use the suggested sermon week?', 'Your own week is replaced.', 'Use it')) && set({ sermon: DEFAULT_SERMON })} />}>
        <Group>
          <ToggleRow label="Suggest each day’s part of the preparation" hint="On the Pastor’s Desk and in the morning note. Turn it off and the Workshop is simply there when you want it." value={rhythm.sermon_on} onChange={(v) => set({ sermon_on: v })} last />
        </Group>
        {rhythm.sermon_on ? (
          <View style={{ marginTop: space.md, gap: space.md }}>
            <Txt variant="small">A shape for the week, for a sermon preached on Sunday. It follows the workbook’s order, and only ever suggests. If you fall behind it says nothing; when time is short it offers quick mode, which keeps the steps never to skip.</Txt>
            {WEEK.map((d) => (
              <SermonDayCard key={d} day={d} rhythm={rhythm} onSave={(focus, steps) => setRhythm((r) => ({ ...r, sermon: r.sermon.map((s, i) => (i === d ? { focus, steps } : s)) }))} />
            ))}
          </View>
        ) : null}
      </Section>
    </>
  );
}

function LinesField({ label, value, onSave, placeholder }: { label: string; value: string; onSave: (text: string) => void; placeholder?: string }) {
  const { colors } = useTheme();
  const [text, setText] = useState(value);
  const last = useRef(value);
  useEffect(() => {
    if (value !== last.current) setText(value);
    last.current = value;
  }, [value]);
  const save = () => {
    if (text !== value) onSave(text);
  };
  return (
    <View style={{ marginBottom: space.md }}>
      <Txt variant="small" style={{ fontWeight: '700', marginBottom: 4 }}>{label}</Txt>
      <TextInput
        value={text}
        onChangeText={setText}
        onBlur={save}
        multiline
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.card, color: colors.text, padding: 10, fontSize: 15, minHeight: 64, textAlignVertical: 'top' }}
        accessibilityLabel={`${label} subjects`}
      />
    </View>
  );
}

function SermonDayCard({ day, rhythm, onSave }: { day: number; rhythm: Rhythm; onSave: (focus: string, steps: number[]) => void }) {
  const { colors } = useTheme();
  const cur = rhythm.sermon[day] ?? { focus: '', steps: [] };
  const [focus, setFocus] = useState(cur.focus);
  const [steps, setSteps] = useState(cur.steps.join(', '));
  useEffect(() => {
    setFocus(cur.focus);
    setSteps(stepRange(cur.steps).replace(/^Steps? /, ''));
  }, [cur.focus, cur.steps]);
  const save = () => {
    const ns = parseSteps(steps);
    if (focus !== cur.focus || ns.join() !== cur.steps.join()) onSave(focus.trim(), ns);
  };
  const input = { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.background, color: colors.text, padding: 8, fontSize: 15 } as const;
  return (
    <Card style={{ padding: space.md, gap: 6 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Txt variant="h3">{WEEKDAYS[day]}{rhythm.day_off === day ? ' (day off)' : ''}</Txt>
        <Row gap={6}>
          <Txt variant="small">Steps</Txt>
          <TextInput value={steps} onChangeText={setSteps} onBlur={save} placeholder="none" placeholderTextColor={colors.textMuted} style={[input, { width: 110 }]} accessibilityLabel={`${WEEKDAYS[day]} steps`} />
        </Row>
      </Row>
      <TextInput value={focus} onChangeText={setFocus} onBlur={save} multiline placeholderTextColor={colors.textMuted} placeholder="What the day is for" style={[input, { minHeight: 48, textAlignVertical: 'top' }]} accessibilityLabel={`${WEEKDAYS[day]} focus`} />
    </Card>
  );
}
