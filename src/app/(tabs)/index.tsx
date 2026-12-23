import { router, type Href } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ClosetCard } from '@/components/closet/parts';
import { DeskCard } from '@/components/pastoral/parts';
import { ServeCard, SignedUpCard } from '@/components/serve/parts';
import { TasksCard } from '@/components/tasks/parts';
import { Card, Group, Icon, ListItem, Row, Screen, Section, Txt, type IconName } from '@/components/ui';
import { church } from '@/church.config';
import { openBible } from '@/lib/bible/state';
import { verseForDate } from '@/lib/dailyVerse';
import { api } from '@/lib/data';
import { availableDevotionals, currentPeriod, useDevotionalEntry } from '@/lib/devotionals';
import { LIVE_RED, useLiveNow } from '@/lib/live';
import { formatDate, formatLongDate, formatTime, formatTime24, parseLocalDate, WEEKDAYS } from '@/lib/format';
import { scheduleDailyVerseReminders } from '@/lib/notifications';
import { planDayForDate, usePlan, usePlanProgress } from '@/lib/plans';
import { usePrefs } from '@/lib/prefs';
import { useSession } from '@/lib/session';
import { fonts, radius, space, useTheme } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';

const QUICK: { label: string; icon: IconName; href: Href }[] = [
  { label: 'Sermons', icon: 'headset-outline', href: '/sermons' },
  { label: 'Give', icon: 'heart-outline', href: '/giving' },
  { label: 'Prayer', icon: 'hand-left-outline', href: '/prayer' },
  { label: 'Events', icon: 'calendar-outline', href: '/events' },
  { label: 'Serve', icon: 'people-outline', href: '/volunteer' },
  { label: 'Hymnal', icon: 'musical-notes-outline', href: '/hymnal' },
  { label: 'My Notes', icon: 'create-outline', href: '/notes' },
  { label: 'Resources', icon: 'link-outline', href: '/resources' },
];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default function Home() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { profile, isPastor } = useSession();
  const { prefs } = usePrefs();
  const today = new Date();
  const verse = verseForDate(today);

  const plan = usePlan('mcheyne');
  const planDay = plan ? planDayForDate(plan, today) : null;
  const progress = usePlanProgress('mcheyne');

  const period = currentPeriod();
  const devos = availableDevotionals();
  const devo = prefs.homeDevotional === 'none' ? undefined : devos.find((d) => d.id === prefs.homeDevotional) ?? devos[0];
  const devoPeriod = devo?.periods.includes(period) ? period : devo?.periods[0] ?? 'daily';
  const devoEntry = useDevotionalEntry(devo?.id, today, devoPeriod).value;

  const events = useAsync(() => api.listEvents(new Date().toISOString(), new Date(Date.now() + 30 * 86400000).toISOString()), [], ['events']);
  const sermons = useAsync(() => api.listSermons(), [], ['sermons']);
  const live = useLiveNow();
  const latest = sermons.data?.[0];

  useEffect(() => {
    if (prefs.dailyVerseReminder) scheduleDailyVerseReminders(true, prefs.dailyVerseTime);
  }, [prefs.dailyVerseReminder, prefs.dailyVerseTime]);

  const services = church.serviceTimes.filter((s) => s.day === today.getDay());
  const name = profile?.full_name && !profile.full_name.startsWith('You') ? `, ${profile.full_name.split(' ')[0]}` : '';

  return (
    <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: colors.background }}>
      <Screen refreshing={events.loading && !!events.data} onRefresh={() => { events.reload(); sermons.reload(); }}>
        <Txt variant="label" color={colors.accent}>{church.name}</Txt>
        <Txt variant="display" style={{ marginTop: 4 }}>{greeting()}{name}</Txt>
        <Txt variant="muted">{formatLongDate(today)}</Txt>

        {live.live && live.now ? (
          <Card style={{ marginTop: space.lg, borderColor: LIVE_RED, borderWidth: 2 }} onPress={() => router.push('/live')}>
            <Row>
              <View style={{ backgroundColor: LIVE_RED, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 }}>
                <Text style={[styles.kicker, { color: '#fff' }]}>LIVE NOW</Text>
              </View>
              <Txt variant="h3" style={{ flex: 1 }} numberOfLines={1}>{live.now.title}</Txt>
              <Icon name="play-circle" size={28} color={LIVE_RED} />
            </Row>
            <Txt variant="small" style={{ marginTop: 4 }}>Tap to watch the service.</Txt>
          </Card>
        ) : null}

        {verse ? (
          <Card accent style={{ marginTop: space.lg }} onPress={() => openBible(verse)}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text style={[styles.kicker, { color: colors.primaryText }]}>VERSE OF THE DAY</Text>
              <Pressable hitSlop={10} accessibilityLabel="Share verse" onPress={() => Share.share({ message: `“${verse.text}”\n— ${verse.reference} (KJV)` }).catch(() => {})}>
                <Icon name="share-outline" size={20} color={colors.primaryText} />
              </Pressable>
            </Row>
            <Text style={[styles.verse, { color: colors.primaryText }]}>“{verse.text}”</Text>
            <Text style={[styles.verseRef, { color: colors.primaryText }]}>{verse.reference}</Text>
          </Card>
        ) : null}

        {isPastor ? <DeskCard /> : null}
        <TasksCard />
        <ServeCard />
        <SignedUpCard />
        <ClosetCard />

        {services.length ? (
          <Card style={{ marginTop: space.md, flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
            <Icon name="time-outline" size={22} color={colors.accent} />
            <View style={{ flex: 1 }}>
              <Txt variant="h3">Today at {church.shortName}</Txt>
              <Txt variant="small">{services.map((s) => `${s.label} ${formatTime24(s.time)}`).join(' · ')}</Txt>
            </View>
          </Card>
        ) : null}

        {planDay ? (
          <Section title="Today’s Bible reading · M’Cheyne" action={<Pressable onPress={() => router.push({ pathname: '/plan/[id]', params: { id: 'mcheyne' } })}><Txt variant="small" color={colors.primary}>Open plan</Txt></Pressable>}>
            <Group>
              <View style={styles.readings}>
                {planDay.readings.map((r) => {
                  const done = progress.isDone(planDay.day, r.track);
                  return (
                    <Pressable
                      key={r.track}
                      onPress={() => openBible({ book: r.book, chapter: r.chapter, verse: r.startVerse, endVerse: r.endChapter ? undefined : r.endVerse })}
                      onLongPress={() => progress.toggle(planDay.day, r.track)}
                      style={[styles.reading, { backgroundColor: done ? colors.success + '18' : colors.cardAlt }]}>
                      <Pressable hitSlop={8} onPress={() => progress.toggle(planDay.day, r.track)} accessibilityRole="checkbox" accessibilityState={{ checked: done }} aria-checked={done}>
                        <Icon name={done ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={done ? colors.success : colors.textMuted} />
                      </Pressable>
                      <Txt variant="body" style={{ fontWeight: '600', flexShrink: 1 }} numberOfLines={1}>{r.label}</Txt>
                    </Pressable>
                  );
                })}
              </View>
            </Group>
          </Section>
        ) : null}

        {devo && devoEntry ? (
          <Section
            title={devoPeriod === 'morning' ? 'Morning devotional' : devoPeriod === 'evening' ? 'Evening devotional' : 'Today’s devotional'}
            action={<Pressable onPress={() => router.push('/settings')} hitSlop={8}><Txt variant="small" color={colors.primary}>Change</Txt></Pressable>}
          >
            <Card onPress={() => router.push({ pathname: '/devotional/[id]', params: { id: devo.id, period: devoPeriod } })}>
              <Txt variant="small">{devo.title} · {devo.author}</Txt>
              {devoEntry.scripture ? <Txt variant="serif" style={{ fontStyle: 'italic', marginTop: space.sm }} numberOfLines={3}>“{devoEntry.scripture}”</Txt> : null}
              {devoEntry.reference ? <Txt variant="small" color={colors.accent} style={{ marginTop: 4, fontWeight: '700' }}>{devoEntry.reference}</Txt> : null}
              <Txt variant="muted" numberOfLines={3} style={{ marginTop: space.sm }}>
                {typeof devoEntry.blocks[0] === 'string' ? devoEntry.blocks[0] : devoEntry.blocks[0]?.text}
              </Txt>
              <Txt variant="small" color={colors.primary} style={{ marginTop: space.sm, fontWeight: '600' }}>Continue reading →</Txt>
            </Card>
          </Section>
        ) : null}

        <View style={styles.grid}>
          {QUICK.map((q) => (
            <Pressable key={q.label} onPress={() => router.push(q.href)} style={({ pressed }) => [styles.quick, { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.8 : 1 }]}>
              <Icon name={q.icon} size={24} color={colors.primary} />
              <Txt variant="small" color={colors.text} style={{ marginTop: 6, fontWeight: '600' }}>{q.label}</Txt>
            </Pressable>
          ))}
        </View>

        <Section title="Coming up" action={<Pressable onPress={() => router.push('/calendar')}><Txt variant="small" color={colors.primary}>Calendar</Txt></Pressable>}>
          <Group>
            {(events.data ?? []).slice(0, 4).map((e, i, arr) => {
              const d = new Date(e.starts_at);
              return (
                <ListItem
                  key={e.id}
                  icon={e.signup_enabled ? 'create-outline' : 'calendar-outline'}
                  title={e.title}
                  subtitle={`${formatDate(d, { weekday: true })} · ${formatTime(d)}${e.location ? ` · ${e.location}` : ''}${e.my_signup ? ' · You’re signed up' : ''}`}
                  onPress={() => router.push({ pathname: '/events/[id]', params: { id: e.id } })}
                  last={i === arr.length - 1}
                />
              );
            })}
            {events.data && !events.data.length ? <ListItem title="No upcoming events" subtitle="Check back soon." /> : null}
            {!events.data ? <ListItem title="Loading…" /> : null}
          </Group>
          <Txt variant="small" style={{ marginTop: space.sm, paddingHorizontal: 4 }}>
            Every week: {church.serviceTimes.map((s) => `${WEEKDAYS[s.day].slice(0, 3)} ${formatTime24(s.time)} ${s.label}`).join(' · ')}
          </Txt>
        </Section>

        {latest ? (
          <Section title="Latest sermon">
            <Card onPress={() => router.push({ pathname: '/sermons/[id]', params: { id: latest.id } })} style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
              <View style={[styles.play, { backgroundColor: colors.primary }]}>
                <Icon name="play" size={20} color={colors.primaryText} />
              </View>
              <View style={{ flex: 1 }}>
                <Txt variant="h3">{latest.title}</Txt>
                <Txt variant="small">{[latest.scripture, latest.preacher, formatDate(parseLocalDate(latest.preached_on))].filter(Boolean).join(' · ')}</Txt>
              </View>
            </Card>
          </Section>
        ) : null}
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  kicker: { fontSize: 12, fontWeight: '700', letterSpacing: 1.2, opacity: 0.85 },
  verse: { fontFamily: fonts.serif, fontSize: 20, lineHeight: 30, marginTop: space.md },
  verseRef: { fontWeight: '700', marginTop: space.md, opacity: 0.9 },
  readings: { flexDirection: 'row', flexWrap: 'wrap', padding: space.sm, gap: space.sm },
  reading: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 12, borderRadius: radius.md, flexGrow: 1, flexBasis: '45%' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xl },
  quick: { flexBasis: '23%', flexGrow: 1, alignItems: 'center', paddingVertical: space.md, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth },
  play: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
