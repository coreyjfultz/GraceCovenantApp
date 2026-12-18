import { useKeepAwake } from 'expo-keep-awake';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { PassageText } from '@/components/services/parts';
import { leadersLine, whenLabel } from '@/components/services/summary';
import { Button, Card, Empty, Icon, Loading, Row, Txt } from '@/components/ui';
import { PastorOnly } from '@/components/workshop/parts';
import { api } from '@/lib/data';
import { confirm } from '@/lib/dialogs';
import { formatDuration, formatTime } from '@/lib/format';
import { usePastoral, usePastoralSync } from '@/lib/pastoral/store';
import type { Service, ServicePart, ServiceRun } from '@/lib/pastoral/types';
import { PART_KINDS, personWords, totalMinutes } from '@/lib/services/plan';
import { radius, space, useTheme } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';

export default function LeadService() {
  const { colors } = useTheme();
  return (
    <>
      <Stack.Screen options={{ title: 'Leading' }} />
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <PastorOnly>
          <Lead />
        </PastorOnly>
      </View>
    </>
  );
}

/** Ticks once a second while leading. */
function useNow(on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

const secs = (from: string, to: number) => Math.max(0, Math.round((to - new Date(from).getTime()) / 1000));

function Lead() {
  useKeepAwake();
  usePastoralSync();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { services, ready, update } = usePastoral();
  const s = services.find((x) => x.id === id);
  const running = !!s?.run && !s.run.ended_at;
  const now = useNow(running);
  const { width } = useWindowDimensions();
  if (!ready) return <Loading />;
  if (!s) return <Empty icon="calendar-outline" title="This plan isn’t here" action={<Button title="Services" onPress={() => router.replace('/services')} />} />;
  if (!s.parts.length) return <Empty icon="list-outline" title="Nothing in the order yet" message="Add the parts of the service to the plan first." action={<Button title="Open the plan" onPress={() => router.back()} />} />;

  const setRun = (fn: (r: ServiceRun | null, x: Service) => ServiceRun | null) => update<Service>(s.id, (x) => ({ ...x, run: fn(x.run, x) }));
  const start = () => {
    const at = new Date().toISOString();
    setRun(() => ({ started_at: at, current: 0, part_started_at: at, seconds: {}, ended_at: null }));
  };
  /** Move to another part, adding the time spent to the one being left. */
  const go = (to: number) =>
    setRun((r, x) => {
      if (!r) return r;
      const at = new Date();
      const leaving = x.parts[r.current];
      const seconds = leaving ? { ...r.seconds, [leaving.id]: (r.seconds[leaving.id] ?? 0) + secs(r.part_started_at, at.getTime()) } : r.seconds;
      if (to >= x.parts.length) return { ...r, seconds, ended_at: at.toISOString() };
      return { ...r, seconds, current: Math.max(0, to), part_started_at: at.toISOString() };
    });

  if (!s.run) return <Start s={s} onStart={start} />;
  if (s.run.ended_at) return <Finished s={s} onAgain={async () => (await confirm('Lead it again from the start?', 'The times recorded for this service will be replaced.', 'Start again')) && start()} />;

  const run = s.run;
  const i = Math.min(run.current, s.parts.length - 1);
  const part = s.parts[i];
  const next = s.parts[i + 1];
  const inPart = secs(run.part_started_at, now) + (run.seconds[part.id] ?? 0);
  const elapsed = secs(run.started_at, now);
  const planned = totalMinutes(s.parts);
  // When it should end now: this part's remaining time (if any), then the rest as planned.
  const remaining = Math.max(0, part.minutes * 60 - inPart) + totalMinutes(s.parts.slice(i + 1)) * 60;
  const endsAt = new Date(now + remaining * 1000);
  const wide = width >= 900;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: 140, width: '100%', maxWidth: 1100, alignSelf: 'center' }}>
        <Clock elapsed={elapsed} planned={planned} endsAt={endsAt} />
        <View style={wide ? { flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' } : null}>
          <View style={wide ? { flex: 3 } : null}>
            <Current s={s} part={part} index={i} inPart={inPart} />
          </View>
          <View style={wide ? { flex: 2 } : { marginTop: space.xl }}>
            <Order s={s} current={i} run={run} now={now} onGo={go} />
          </View>
        </View>
      </ScrollView>
      <Controls index={i} next={next} onBack={() => go(i - 1)} onNext={() => go(i + 1)} />
    </View>
  );
}

function Start({ s, onStart }: { s: Service; onStart: () => void }) {
  const { colors } = useTheme();
  const leaders = leadersLine(s);
  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
      <Txt variant="label" color={colors.accent}>{whenLabel(s)}</Txt>
      <Txt variant="title">{s.title}</Txt>
      <Txt variant="muted" style={{ marginTop: 4 }}>{totalMinutes(s.parts)} minutes planned{s.theme ? ` · ${s.theme}` : ''}{leaders ? ` · ${leaders}` : ''}</Txt>
      <Card style={{ marginTop: space.lg }}>
        <Txt>The app shows each part as it comes, with its passage, hymn and who leads, and keeps time quietly. The screen stays on while you lead.</Txt>
        <Txt variant="small" style={{ marginTop: space.sm }}>The schedule is a guide, not a stopwatch. If earnest prayer is going on, let it go on.</Txt>
      </Card>
      <Button icon="play" title="Begin" style={{ marginTop: space.lg }} onPress={onStart} />
    </ScrollView>
  );
}

function Clock({ elapsed, planned, endsAt }: { elapsed: number; planned: number; endsAt: Date }) {
  const { colors } = useTheme();
  const pct = Math.min(1, elapsed / Math.max(60, planned * 60));
  return (
    <View style={{ marginBottom: space.lg }}>
      <Row>
        <Txt variant="small" color={colors.text} style={{ fontVariant: ['tabular-nums'], fontWeight: '600' }}>{formatDuration(elapsed)} of {planned} min</Txt>
        <Txt variant="small" style={{ marginLeft: 'auto' }}>Ends about {formatTime(endsAt)}</Txt>
      </Row>
      <View style={[styles.bar, { backgroundColor: colors.cardAlt }]}>
        <View style={{ width: `${pct * 100}%`, height: '100%', backgroundColor: colors.accent, borderRadius: radius.pill }} />
      </View>
    </View>
  );
}

function Current({ s, part, index, inPart }: { s: Service; part: ServicePart; index: number; inPart: number }) {
  const { colors } = useTheme();
  const kind = PART_KINDS.find((k) => k.kind === part.kind);
  const over = inPart - part.minutes * 60;
  const showRequests = part.kind === 'open' || (part.kind === 'assigned' && /request|sick|afflict/i.test(part.subject)) || (part.kind === 'prayer' && index === s.parts.length - 1);
  return (
    <View>
      <Row>
        <Icon name={(kind?.icon ?? 'ellipse-outline') as 'book-outline'} size={18} color={colors.accent} />
        <Txt variant="label" color={colors.accent}>{index + 1} of {s.parts.length} · {kind?.label}</Txt>
      </Row>
      <Txt variant="display" style={{ marginTop: 4 }}>{part.title}</Txt>
      <Row style={{ marginTop: 6 }}>
        <Txt style={{ fontVariant: ['tabular-nums'], fontWeight: '700', fontSize: 20 }} color={over > 60 ? colors.accent : colors.text}>{formatDuration(inPart)}</Txt>
        <Txt variant="muted">of {part.minutes} min</Txt>
        {over > 60 ? <Txt variant="small" color={colors.accent}>· a little over, and that’s fine</Txt> : null}
      </Row>

      {part.leader ? (
        <Card style={{ marginTop: space.lg }}>
          <Txt variant="small" color={colors.accent} style={{ fontWeight: '700' }}>{personWords(part.kind).by}</Txt>
          <Txt variant="title">{part.leader.name}</Txt>
          {part.subject ? <Txt variant="h3" style={{ marginTop: 4 }}>{part.subject}</Txt> : null}
        </Card>
      ) : part.kind === 'assigned' && part.subject ? (
        <Card style={{ marginTop: space.lg }}>
          <Txt variant="h3">{part.subject}</Txt>
          <Txt variant="small">No one was chosen: lead it yourself or call on a brother.</Txt>
        </Card>
      ) : null}

      {part.hymn ? (
        <Card style={{ marginTop: space.lg }}>
          <Txt variant="small" color={colors.accent} style={{ fontWeight: '700' }}>Hymn</Txt>
          <Txt variant="title">{part.hymn}</Txt>
        </Card>
      ) : null}

      {part.kind === 'confession' && part.reading ? (
        <Card style={{ marginTop: space.lg }}>
          <Txt variant="small" color={colors.accent} style={{ fontWeight: '700' }}>Chapter {part.reading.chapter}: {part.reading.chapterTitle} · Paragraph {part.reading.paragraph}</Txt>
          <Txt variant="serif" selectable style={{ marginTop: 6, fontSize: 20, lineHeight: 31 }}>{part.reading.text}</Txt>
          {part.reading.proofs ? <Txt variant="small" style={{ marginTop: space.sm }}>{part.reading.proofs}</Txt> : null}
        </Card>
      ) : null}

      {part.kind === 'catechism' && part.catechism ? (
        <Card style={{ marginTop: space.lg }}>
          <Txt variant="small" color={colors.accent} style={{ fontWeight: '700' }}>Keach’s Catechism · Question {part.catechism.n}</Txt>
          <Txt variant="serif" selectable style={{ marginTop: 6, fontSize: 20, lineHeight: 31, fontWeight: '700' }}>Q. {part.catechism.question}</Txt>
          <Txt variant="serif" selectable style={{ marginTop: 8, fontSize: 20, lineHeight: 31 }}>A. {part.catechism.answer}</Txt>
          {part.catechism.proofs ? <Txt variant="small" style={{ marginTop: space.sm }}>{part.catechism.proofs}</Txt> : null}
        </Card>
      ) : null}

      {part.kind === 'open' ? (
        <Card style={{ marginTop: space.lg }}>
          <Txt variant="serif" style={{ fontSize: 20, lineHeight: 30 }}>“We will now have an open season of prayer. Please feel free to pray as the Lord brings these matters to your heart.”</Txt>
          <Txt variant="small" style={{ marginTop: space.sm }}>Brief, earnest prayers make room for more voices. Silence is not failure: allow some space, then close when the season has reached its natural end.</Txt>
        </Card>
      ) : null}

      {part.passage ? (
        <View style={{ marginTop: space.lg }}>
          <Txt variant="h2" style={{ marginBottom: space.sm }}>{part.passage}</Txt>
          {part.kind === 'sermon' ? null : <PassageText passage={part.passage} large collapsed={false} />}
        </View>
      ) : null}

      {part.notes ? (
        <Card style={{ marginTop: space.lg }}>
          <Txt variant="small" color={colors.accent} style={{ fontWeight: '700' }}>{part.kind === 'scripture' && s.type === 'prayer' ? 'Your exhortation' : 'Your notes'}</Txt>
          <Txt variant="serif" selectable style={{ marginTop: 6, fontSize: 19, lineHeight: 30 }}>{part.notes}</Txt>
        </Card>
      ) : null}

      {showRequests ? <MeetingRequests s={s} /> : null}

      {part.purpose ? <Txt variant="small" style={{ marginTop: space.lg }}>{part.purpose}</Txt> : null}
    </View>
  );
}

/** The requests ticked for the meeting, and the other burdens. */
function MeetingRequests({ s }: { s: Service }) {
  const { colors } = useTheme();
  const { data } = useAsync(() => (s.request_ids.length ? api.listPrayerRequests('pastor') : Promise.resolve([])), [s.request_ids.join(',')], ['prayer']);
  const chosen = (data ?? []).filter((r) => s.request_ids.includes(r.id));
  if (!chosen.length && !s.burdens.trim()) return null;
  return (
    <Card style={{ marginTop: space.lg }}>
      <Txt variant="small" color={colors.accent} style={{ fontWeight: '700' }}>Requests and burdens</Txt>
      {chosen.map((r) => (
        <Txt key={r.id} style={{ marginTop: 6 }}>
          <Txt style={{ fontWeight: '700' }}>{r.author_name ?? 'A member'}{r.visibility === 'pastor' ? ' (private)' : ''}: </Txt>
          {r.body}
        </Txt>
      ))}
      {s.burdens.trim() ? <Txt style={{ marginTop: 6 }}>{s.burdens.trim()}</Txt> : null}
    </Card>
  );
}

function Order({ s, current, run, now, onGo }: { s: Service; current: number; run: ServiceRun; now: number; onGo: (i: number) => void }) {
  const { colors } = useTheme();
  // Expected clock time of each later part: now, plus what is left of this one, plus the plan.
  const from = now + Math.max(0, s.parts[current].minutes * 60 - (secs(run.part_started_at, now) + (run.seconds[s.parts[current].id] ?? 0))) * 1000;
  const startsAt = (i: number) => from + totalMinutes(s.parts.slice(current + 1, i)) * 60000;
  return (
    <View>
      <Txt variant="label" style={{ marginBottom: space.sm }}>The order</Txt>
      <View style={[styles.group, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {s.parts.map((p, i) => {
          const done = i < current;
          const here = i === current;
          const when = i > current ? formatTime(new Date(startsAt(i))) : '';
          const took = run.seconds[p.id];
          return (
            <View key={p.id} style={[styles.orderRow, { borderBottomColor: colors.border, backgroundColor: here ? colors.primary + '14' : 'transparent', borderBottomWidth: i === s.parts.length - 1 ? 0 : StyleSheet.hairlineWidth }]}>
              <Icon name={done ? 'checkmark-circle' : here ? 'play-circle' : 'ellipse-outline'} size={18} color={done ? colors.success : here ? colors.primary : colors.textMuted} />
              <View style={{ flex: 1 }}>
                <Txt variant="h3" color={done ? colors.textMuted : colors.text} numberOfLines={1}>{p.title}</Txt>
                {[p.leader?.name, p.hymn, p.passage].filter(Boolean).length ? <Txt variant="small" numberOfLines={1}>{[p.leader?.name, p.hymn, p.passage].filter(Boolean).join(' · ')}</Txt> : null}
              </View>
              <Txt variant="small" style={{ fontVariant: ['tabular-nums'] }}>{done && took != null ? `${Math.round(took / 60)} min` : here ? 'now' : when}</Txt>
              {!here ? <Button small variant="ghost" title="Go" onPress={() => onGo(i)} /> : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

function Controls({ index, next, onBack, onNext }: { index: number; next?: ServicePart; onBack: () => void; onNext: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.controls, { backgroundColor: colors.card, borderTopColor: colors.border }]}>
      <View style={{ flexDirection: 'row', gap: space.md, width: '100%', maxWidth: 1100, alignSelf: 'center' }}>
        <Button variant="secondary" icon="arrow-back" title="Back" disabled={index === 0} onPress={onBack} />
        <Button style={{ flex: 1 }} icon={next ? 'arrow-forward' : 'checkmark'} title={next ? `Next: ${next.title}` : 'Finish'} onPress={onNext} />
      </View>
    </View>
  );
}

function Finished({ s, onAgain }: { s: Service; onAgain: () => void }) {
  const { colors } = useTheme();
  const run = s.run!;
  const total = Math.round((new Date(run.ended_at!).getTime() - new Date(run.started_at).getTime()) / 60000);
  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
      <Icon name="checkmark-circle" size={40} color={colors.success} />
      <Txt variant="title" style={{ marginTop: space.sm }}>{s.title}</Txt>
      <Txt variant="muted">It took {total} minutes; {totalMinutes(s.parts)} were planned.</Txt>
      <Card style={{ marginTop: space.lg }}>
        {s.parts.map((p) => {
          const sec = run.seconds[p.id];
          return (
            <Row key={p.id} style={{ marginTop: 4 }}>
              <Txt variant="small" color={colors.text} style={{ flex: 1 }} numberOfLines={1}>{p.title}{p.leader ? ` · ${p.leader.name}` : ''}</Txt>
              <Txt variant="small" style={{ fontVariant: ['tabular-nums'] }}>{sec ? `${Math.round(sec / 60)} min` : 'skipped'} / {p.minutes}</Txt>
            </Row>
          );
        })}
      </Card>
      <Row wrap style={{ marginTop: space.lg }}>
        <Button icon="create-outline" title="Notes for afterwards" onPress={() => router.replace({ pathname: '/services/[id]', params: { id: s.id } })} />
        <Button variant="ghost" title="Lead it again" onPress={onAgain} />
      </Row>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bar: { height: 6, borderRadius: radius.pill, marginTop: 6, overflow: 'hidden' },
  group: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  orderRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 8, paddingLeft: space.lg, paddingRight: space.sm },
  controls: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: space.lg, paddingBottom: space.xl, borderTopWidth: StyleSheet.hairlineWidth },
});
