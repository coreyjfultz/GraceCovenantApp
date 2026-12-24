import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';

import { DeskScreen, PersonRow, Pill, ReminderRow } from '@/components/pastoral/parts';
import { ServicesWeek, useOpenBulletin } from '@/components/services/summary';
import { STATUS_ICONS, useStatusColor } from '@/components/workshop/parts';
import { Button, Card, Chip, Group, Icon, ListItem, Loading, Note, Row, Section, Txt } from '@/components/ui';
import { getPassageText } from '@/lib/bible/source';
import { api, type PrayerRequest } from '@/lib/data';
import { attempt, confirm } from '@/lib/dialogs';
import { formatDate, formatLongDate, parseLocalDate, timeAgo, WEEKDAYS } from '@/lib/format';
import { useDeviceAlerts } from '@/lib/pastoral/alerts';
import { addDays, isDayOff, isPaused, peopleFor, PRAYERS, requestsFor, sermonWeek, stepRange, ymd } from '@/lib/pastoral/rhythm';
import { usePastoral, usePastoralSync } from '@/lib/pastoral/store';
import type { Person } from '@/lib/pastoral/types';
import { isWebsiteSermonId } from '@/lib/sermons/website';
import { useSession } from '@/lib/session';
import { readStored, writeStored } from '@/lib/storage';
import { space, useTheme } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';
import { sendOutline } from '@/lib/workshop/send';
import { stepWork, usePrepSync, usePreps } from '@/lib/workshop/preps';

export default function PastorsDesk() {
  return (
    <>
      <Stack.Screen options={{ title: 'Pastor’s Desk' }} />
      <DeskScreen maxWidth={1240}>
        <Today />
      </DeskScreen>
    </>
  );
}

function Today() {
  usePastoralSync();
  usePrepSync();
  const desk = usePastoral();
  const { people, rhythm, ready, setRhythm } = desk;
  const { profile, can } = useSession();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const [alertsOn] = useDeviceAlerts();
  const now = new Date();
  const requests = useAsync(() => api.listPrayerRequests('pastor'), [], ['prayer']);
  const openBulletin = useOpenBulletin();

  // Requests that came in since the last visit are marked "New".
  const [since, setSince] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!profile) return;
    const key = `pastoral-seen:${profile.id}`;
    readStored<string | null>(key, null).then((v) => {
      setSince(v);
      writeStored(key, new Date().toISOString());
    });
  }, [profile]);

  if (!ready) return <Loading />;
  const wide = width >= 1000;
  const paused = isPaused(rhythm, now);
  const dayOff = isDayOff(rhythm, now);

  return (
    <>
      <Txt variant="label" color={colors.accent}>Pastor’s Desk</Txt>
      <Txt variant="title">{formatLongDate(now)}</Txt>
      <Row wrap style={{ marginTop: space.md }}>
        <Chip icon="people-outline" label={`Congregation · ${people.filter((p) => !p.archived).length}`} onPress={() => router.push('/pastor/people')} />
        <Chip icon="home-outline" label="Directory" onPress={() => router.push('/directory')} />
        <Chip icon="people-circle-outline" label="Attendance" onPress={() => router.push('/attendance')} />
        {can('budget') ? <Chip icon="wallet-outline" label="Finances" onPress={() => router.push('/finance')} /> : null}
        <Chip icon="checkbox-outline" label="Tasks" onPress={() => router.push('/tasks')} />
        <Chip icon="alarm-outline" label="Reminders" onPress={() => router.push('/pastor/reminders')} />
        <Chip icon="options-outline" label="Rhythm & notifications" onPress={() => router.push('/pastor/rhythm')} />
        <Chip icon="calendar-number-outline" label="Services" onPress={() => router.push('/services')} />
        <Chip icon="newspaper-outline" label="Bulletin" onPress={openBulletin} />
        <Chip icon="create-outline" label="Sermon Workshop" onPress={() => router.push('/workshop')} />
        <Chip icon="megaphone-outline" label="Send sermon outline" onPress={() => router.push('/admin/sermon')} />
      </Row>
      {paused ? (
        <View style={{ marginTop: space.md, gap: space.sm }}>
          <Note icon="moon-outline">Quiet until {formatDate(parseLocalDate(rhythm.pause_until!), { weekday: true })}. Nothing will nudge you. Everything is here if you want it.</Note>
          <Button small variant="ghost" title="Resume now" onPress={() => setRhythm((r) => ({ ...r, pause_until: null }))} />
        </View>
      ) : dayOff ? (
        <View style={{ marginTop: space.md }}>
          <Note icon="cafe-outline">Your day off. No notes or nudges today; the list is here if you want it.</Note>
        </View>
      ) : !alertsOn || !rhythm.morning_on ? (
        <Pressable onPress={() => router.push('/pastor/rhythm')} style={{ marginTop: space.md }}>
          <Txt variant="small">
            Would a short note each morning help? <Txt variant="small" color={colors.primary} style={{ fontWeight: '600' }}>Turn it on under Rhythm & notifications.</Txt>
          </Txt>
        </Pressable>
      ) : null}

      <View style={wide ? { flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' } : null}>
        <View style={wide ? { flex: 1 } : null}>
          <PrayerColumn desk={desk} requests={requests.data ?? []} loading={!requests.data && requests.loading} since={since} me={profile?.id ?? ''} short={!wide} />
        </View>
        <View style={wide ? { flex: 1 } : null}>
          <ServicesWeek />
          {rhythm.sermon_on ? <SermonWeek /> : null}
          <TodayReminders />
        </View>
      </View>
    </>
  );
}

function PrayWithPaul({ day, short }: { day: number; short: boolean }) {
  const { colors } = useTheme();
  const [all, setAll] = useState(false);
  const p = PRAYERS[day];
  const { data } = useAsync(() => getPassageText('kjv', p.book, p.chapter, p.verse, p.endVerse), [day]);
  const clip = short && !all;
  return (
    <Card onPress={short ? () => setAll(!all) : undefined}>
      <Txt variant="small" color={colors.accent} style={{ fontWeight: '700' }}>Pray it for them · {p.label}</Txt>
      <Txt variant="serif" numberOfLines={clip ? 4 : undefined} style={{ marginTop: space.sm, fontStyle: 'italic', fontSize: 17, lineHeight: 26 }}>{data ? `“${data}”` : ' '}</Txt>
      {short ? <Txt variant="small" color={colors.primary} style={{ marginTop: 4, fontWeight: '600' }}>{clip ? 'Read it all' : 'Show less'}</Txt> : null}
    </Card>
  );
}

function PrayerColumn({ desk, requests, loading, since, me, short }: { desk: ReturnType<typeof usePastoral>; requests: PrayerRequest[]; loading: boolean; since: string | null | undefined; me: string; short: boolean }) {
  const { people, rhythm, togglePrayed, addPerson } = desk;
  const { colors } = useTheme();
  const now = new Date();
  const d = now.getDay();
  const { daily, onDay } = peopleFor(now, people);
  const topics = (rhythm.topics[d] ?? []).filter(Boolean);
  const { recent, older } = requestsFor(now, requests, people, rhythm.prayer_days);
  const linked = new Set(people.filter((p) => !p.archived && p.member_id).map((p) => p.member_id));
  const forPerson = (p: Person) => requests.filter((r) => r.status === 'open' && p.member_id && r.user_id === p.member_id);
  const isNew = (r: PrayerRequest) => since != null && r.created_at > since && r.user_id !== me;

  const RequestCard = ({ r }: { r: PrayerRequest }) => {
    const person = people.find((p) => !p.archived && p.member_id === r.user_id);
    return (
      <Card style={{ marginBottom: space.sm }}>
        <Row wrap gap={6}>
          <Txt variant="h3">{r.author_name ?? 'A member'}</Txt>
          {isNew(r) ? <Pill label="New" /> : null}
          {r.visibility === 'pastor' ? <Pill label="Private" color={colors.textMuted} /> : null}
          <Txt variant="small" style={{ marginLeft: 'auto' }}>{timeAgo(r.created_at)}</Txt>
        </Row>
        <Txt variant="serif" style={{ marginTop: 6, fontSize: 16, lineHeight: 24 }}>{r.body}</Txt>
        <Row wrap style={{ marginTop: space.sm }}>
          <Button small variant="ghost" icon="alarm-outline" title="Remind me to check on this" onPress={() => router.push({ pathname: '/pastor/reminders', params: { title: `Check on ${r.author_name ?? 'this request'}`, request_id: r.id, person_id: person?.id ?? '' } })} />
          <Button
            small
            variant="ghost"
            icon="sparkles-outline"
            title="Answered"
            onPress={async () => {
              if (!(await confirm('Mark this request answered?', 'It moves to the answered list. The member sees it too.', 'Answered'))) return;
              await attempt(() => api.markAnswered(r.id));
              invalidate('prayer');
            }}
          />
          {!person && r.author_name && !linked.has(r.user_id) ? (
            <Button small variant="ghost" icon="person-add-outline" title="Add to my list" onPress={() => addPerson({ name: r.author_name!, member_id: r.user_id })} />
          ) : null}
        </Row>
      </Card>
    );
  };

  return (
    <>
      <Section title="Pray">
        <PrayWithPaul day={d} short={short} />
        {topics.length ? (
          <Card style={{ marginTop: space.sm }}>
            <Txt variant="small" color={colors.accent} style={{ fontWeight: '700' }}>{WEEKDAYS[d]}’s subjects</Txt>
            {topics.map((t) => (
              <Txt key={t} style={{ marginTop: 6 }}>• {t}</Txt>
            ))}
          </Card>
        ) : null}
      </Section>

      {daily.length ? (
        <Section title="On your heart every day">
          <Group>
            {daily.map((p, i) => <PersonRow key={p.id} p={p} requests={forPerson(p)} onPrayed={() => togglePrayed(p)} last={i === daily.length - 1} />)}
          </Group>
        </Section>
      ) : null}

      <Section title={`${WEEKDAYS[d]}’s families`} action={<Button small variant="ghost" title="Congregation" onPress={() => router.push('/pastor/people')} />}>
        {onDay.length ? (
          <Group>
            {onDay.map((p, i) => <PersonRow key={p.id} p={p} requests={forPerson(p)} onPrayed={() => togglePrayed(p)} last={i === onDay.length - 1} />)}
          </Group>
        ) : people.length ? (
          <Txt variant="small">{rhythm.prayer_days.includes(d) ? `No one is on ${WEEKDAYS[d]}’s list.` : `${WEEKDAYS[d]} isn’t one of your prayer days for the congregation.`}</Txt>
        ) : (
          <Card>
            <Txt>Build your congregation list, and the families are spread across the week for you, so that each is prayed for by name once a week.</Txt>
            <Button small icon="people-outline" title="Start the list" style={{ marginTop: space.md, alignSelf: 'flex-start' }} onPress={() => router.push('/pastor/people')} />
          </Card>
        )}
      </Section>

      <Section title="Prayer requests" action={<Button small variant="ghost" title="Inbox" onPress={() => router.push('/admin/prayer')} />}>
        {loading ? <Loading /> : null}
        {recent.map((r) => <RequestCard key={r.id} r={r} />)}
        {older.length ? <Txt variant="small" style={{ marginVertical: space.sm }}>Asked longer ago, on today’s list</Txt> : null}
        {older.map((r) => <RequestCard key={r.id} r={r} />)}
        {!loading && !recent.length && !older.length ? <Txt variant="small">No open requests for today. Requests members send come here by themselves.</Txt> : null}
      </Section>
    </>
  );
}

function SermonWeek() {
  const { preps, update } = usePreps();
  const { rhythm } = usePastoral();
  const { colors } = useTheme();
  const color = useStatusColor();
  const now = new Date();
  const w = sermonWeek(now, preps, rhythm);
  const sermons = useAsync(() => api.listSermons(), [], ['sermons']);
  const sent = (date: string) => (sermons.data ?? []).find((x) => !isWebsiteSermonId(x.id) && x.preached_on === date && x.outline?.trim());
  const nextText = now.getDay() === 0 ? addDays(now, 7) : w.sunday;
  const open = (id: string, step?: number) =>
    step ? router.push({ pathname: '/workshop/[id]/[step]', params: { id, step: String(step) } }) : router.push({ pathname: '/workshop/[id]', params: { id } });

  return (
    <Section title="The sermon this week" action={<Button small variant="ghost" title="Workshop" onPress={() => router.push('/workshop')} />}>
      {w.day.focus ? <Txt variant="muted" style={{ marginBottom: space.sm }}>{w.day.focus}</Txt> : null}
      {w.items.map((it) => (
        <Card key={it.prep.id} style={{ marginBottom: space.sm }}>
          <Txt variant="h3">{it.prep.title || it.prep.passage}</Txt>
          <Txt variant="small">
            {it.prep.title ? `${it.prep.passage} · ` : ''}
            {it.daysLeft === 0 ? 'today' : `${formatDate(parseLocalDate(it.prep.preach_on!), { weekday: true })} · ${it.daysLeft === 1 ? 'tomorrow' : `in ${it.daysLeft} days`}`}
          </Txt>
          {it.daysLeft === 0 ? (
            <Txt style={{ marginTop: space.sm }}>The Lord’s Day. Preach, and leave the rest with Him.</Txt>
          ) : it.steps.length ? (
            <View style={{ marginTop: space.sm, gap: 4 }}>
              <Txt variant="small" style={{ fontWeight: '700' }}>If you can today: {stepRange(it.steps.map((s) => s.n))}</Txt>
              {it.steps.map((s) => {
                const st = stepWork(it.prep, s.n).status;
                return (
                  <Row key={s.n} gap={8}>
                    <Icon name={STATUS_ICONS[st]} size={16} color={color(st)} />
                    <Txt variant="small" color={colors.text} style={{ flex: 1 }} numberOfLines={1}>{`Step ${s.n}. ${s.title}`}</Txt>
                    <Button small variant="ghost" title="Open" onPress={() => open(it.prep.id, s.n)} />
                  </Row>
                );
              })}
            </View>
          ) : it.prep.quick ? (
            <Txt variant="small" style={{ marginTop: space.sm }}>Nothing for today in quick mode.</Txt>
          ) : null}
          {it.ahead && it.daysLeft > 0 ? <Txt variant="small" style={{ marginTop: space.sm }}>You’re ahead of the week. Go deeper where you like, or rest.</Txt> : null}
          {it.earlier.length && it.daysLeft > 0 ? (
            <Txt variant="small" style={{ marginTop: space.sm }}>Still open from earlier: {stepRange(it.earlier.map((s) => s.n))}. No hurry; pick up whatever will help.</Txt>
          ) : null}
          {it.short ? (
            <View style={{ marginTop: space.sm, gap: space.sm }}>
              <Note icon="hourglass-outline">Time is short? Quick mode keeps only the steps the workbook says never to skip, so you can preach from the text without rushing all twenty.</Note>
              <Button small variant="secondary" title="Use quick mode" onPress={() => update(it.prep.id, (p) => ({ ...p, quick: true }))} />
            </View>
          ) : null}
          {sent(it.prep.preach_on!) ? (
            <Row gap={6} style={{ marginTop: space.sm }}>
              <Icon name="checkmark-circle" size={16} color={colors.success} />
              <Txt variant="small" style={{ flex: 1 }}>Outline sent to members.</Txt>
            </Row>
          ) : null}
          <Row wrap style={{ marginTop: space.sm }}>
            <Button small variant="ghost" icon="arrow-forward" title="Open the preparation" onPress={() => open(it.prep.id)} />
            <Button small variant={sent(it.prep.preach_on!) ? 'ghost' : 'secondary'} icon="megaphone-outline" title={sent(it.prep.preach_on!) ? 'Update the outline' : 'Send outline to members'} onPress={() => sendOutline(it.prep)} />
          </Row>
        </Card>
      ))}
      {!w.items.length ? (
        <Card>
          <Txt variant="h3">No text yet for {formatDate(nextText, { weekday: true })}</Txt>
          <Txt variant="muted" style={{ marginTop: 4 }}>
            {(nextText.getTime() - now.getTime()) / 86400000 < 2
              ? 'If the week has slipped away, there is grace for that too. Choose a text you already know well, and use quick mode: it keeps only the steps never to skip.'
              : 'There’s no need to force it. Ask the Lord for the text He would have you preach, and read around it. When you have it, start a preparation.'}
          </Txt>
          <Button small icon="add" title="I have the text" style={{ marginTop: space.md, alignSelf: 'flex-start' }} onPress={() => router.push({ pathname: '/workshop', params: { new: '1', preach_on: ymd(nextText) } })} />
        </Card>
      ) : null}
      {w.others.length ? (
        <Group style={{ marginTop: space.sm }}>
          {w.others.map((p, i) => (
            <ListItem key={p.id} icon="document-text-outline" title={p.title || p.passage} subtitle={p.preach_on ? `To be preached ${formatDate(parseLocalDate(p.preach_on), { weekday: true })}` : 'No date yet'} onPress={() => open(p.id)} last={i === w.others.length - 1} />
          ))}
        </Group>
      ) : null}
    </Section>
  );
}

function TodayReminders() {
  const { reminders, people, toggleReminder } = usePastoral();
  const now = new Date();
  const today = ymd(now);
  const week = ymd(addDays(now, 7));
  const open = reminders.filter((r) => !r.done_at);
  const due = open.filter((r) => r.due <= today);
  const soon = open.filter((r) => r.due > today && r.due <= week);
  const person = (id: string | null) => people.find((p) => p.id === id) ?? null;
  const go = (id: string) => router.push({ pathname: '/pastor/reminders', params: { edit: id } });
  return (
    <Section title="Reminders" action={<Button small variant="ghost" icon="add" title="Add" onPress={() => router.push('/pastor/reminders')} />}>
      {due.length ? (
        <Group>
          {due.map((r, i) => <ReminderRow key={r.id} r={r} person={person(r.person_id)} onDone={() => toggleReminder(r)} onPress={() => go(r.id)} last={i === due.length - 1} />)}
        </Group>
      ) : (
        <Txt variant="small">Nothing to remember today.</Txt>
      )}
      {soon.length ? (
        <>
          <Txt variant="small" style={{ marginTop: space.md, marginBottom: space.sm }}>This week</Txt>
          <Group>
            {soon.map((r, i) => <ReminderRow key={r.id} r={r} person={person(r.person_id)} onDone={() => toggleReminder(r)} onPress={() => go(r.id)} last={i === soon.length - 1} />)}
          </Group>
        </>
      ) : null}
    </Section>
  );
}

