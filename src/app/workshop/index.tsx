import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { PastorOnly } from '@/components/workshop/parts';
import { Button, Card, Empty, Field, Group, Icon, ListItem, Loading, Note, Row, Screen, Section, Txt } from '@/components/ui';
import { formatReference } from '@/lib/bible/books';
import { api } from '@/lib/data';
import { notify } from '@/lib/dialogs';
import { formatDate, parseLocalDate, toYMD } from '@/lib/format';
import { useStoredState } from '@/lib/storage';
import { space, useTheme } from '@/lib/theme';
import { blankPrep, nextStep, passageRef, prepStage, progress, usePrepSync, usePreps, type Prep } from '@/lib/workshop/preps';
import { hasStudyIndexes } from '@/lib/workshop/study';
import { FLOW } from '@/lib/workshop/workbook';

export default function Workshop() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Sermon Workshop' }} />
      <PastorOnly>
        <Preparations />
      </PastorOnly>
    </Screen>
  );
}

function Preparations() {
  usePrepSync();
  const { preps, save, ready } = usePreps();
  // From the Pastor's Desk: "I have the text" opens the form with Sunday's date.
  const params = useLocalSearchParams<{ new?: string; preach_on?: string }>();
  const [adding, setAdding] = useState(params.new === '1');
  const [passage, setPassage] = useState('');
  const [unit, setUnit] = useState('');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(params.preach_on ?? '');
  const [showDone, setShowDone] = useStoredState('workshop:completed-open', false);
  const { colors } = useTheme();
  const groups = useMemo(() => groupPreps(preps), [preps]);

  const create = async () => {
    const r = passageRef(passage);
    if (!r) return notify('Which passage?', 'Enter the text, e.g. “Romans 8:28” or “Psalm 23”.');
    const u = unit.trim() ? passageRef(unit) : null;
    if (unit.trim() && !u) return notify('Preaching unit', 'Enter the unit as a passage, e.g. “Romans 8:14–39”, or leave it empty.');
    if (date.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(date.trim())) return notify('Date', 'Use the form 2026-12-13, or leave it empty.');
    const p = blankPrep({ passage: formatReference(r), unit: u ? formatReference(u) : '', title: title.trim(), preach_on: date.trim() || null });
    await save(p);
    setAdding(false);
    setPassage('');
    setUnit('');
    setTitle('');
    setDate('');
    router.push({ pathname: '/workshop/[id]', params: { id: p.id } });
  };

  if (!ready) return <Loading />;
  return (
    <>
      <Txt variant="muted">
        Prepare a sermon step by step, with the workbook’s guidance and the library’s commentaries, sermons, confessions and doctrines beside your notes. Work on paper whenever you like: mark a step done on paper, or attach a photo of the page.
      </Txt>
      <Txt variant="small" style={{ marginTop: space.sm }}>{FLOW}</Txt>
      {api.mode === 'demo' ? <Note icon="flask-outline">Demo mode: preparations are kept on this device only. Claude works once the app is connected to Supabase.</Note> : null}
      {!hasStudyIndexes() ? <Note>The study indexes haven’t been built yet (npm run content:index), so “Sermons on it”, “In the library” and Doctrines will be empty.</Note> : null}

      <Section title="Working on" action={!adding ? <Button small title="New" icon="add" onPress={() => setAdding(true)} /> : undefined}>
        {adding ? (
          <Card>
            <Field label="Text" value={passage} onChangeText={setPassage} placeholder="Romans 8:28" autoFocus />
            <Field label="Preaching unit (optional)" value={unit} onChangeText={setUnit} placeholder="Romans 8:14–39" hint="The paragraph that governs the text’s meaning (Step 2)." />
            <Field label="Working title (optional)" value={title} onChangeText={setTitle} />
            <Field label="To be preached on (optional)" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" />
            <Row>
              <Button title="Start preparing" icon="arrow-forward" onPress={create} />
              <Button title="Cancel" variant="ghost" onPress={() => setAdding(false)} />
            </Row>
          </Card>
        ) : null}
        {!preps.length && !adding ? (
          <Empty icon="create-outline" title="No preparations yet" message="Start one from the text you will preach." action={<Button title="New preparation" icon="add" onPress={() => setAdding(true)} />} />
        ) : groups.working.length ? (
          <PrepGroup preps={groups.working} />
        ) : preps.length ? (
          <Txt variant="small" style={{ marginLeft: 4 }}>{groups.waiting.length ? 'Nothing under way. Open a passage below to begin.' : 'Nothing under way.'}</Txt>
        ) : null}
      </Section>

      <PrepList title="Not started yet" preps={groups.waiting} hint="Passages you have, waiting for their first step." />
      {preps.length ? (
        <Section>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: showDone }}
            onPress={() => setShowDone(!showDone)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 4 }}
          >
            <Icon name={showDone ? 'chevron-down' : 'chevron-forward'} size={16} color={colors.textMuted} />
            <Txt variant="label" style={{ flex: 1 }}>Completed ({groups.completed.length})</Txt>
            <Txt variant="small">{showDone ? 'Hide' : 'Show'}</Txt>
          </Pressable>
          {showDone ? (
            groups.completed.length ? (
              <PrepGroup preps={groups.completed} />
            ) : (
              <Txt variant="small" style={{ marginLeft: 4 }}>None yet. When a sermon is done, press Done beside it above, or Mark complete on the preparation, and it moves here.</Txt>
            )
          ) : null}
        </Section>
      ) : null}

      <Section title="Resources">
        <Group>
          <ListItem icon="ribbon-outline" title="Doctrines" subtitle="Each doctrine with where the confessions and the library treat it" onPress={() => router.push('/doctrine')} last />
        </Group>
      </Section>
      <View style={{ height: space.xl }} />
    </>
  );
}

/** Sooner sermons first; those without a date after, most recently touched first. */
const byDate = (a: Prep, b: Prep) => (a.preach_on ?? '9999').localeCompare(b.preach_on ?? '9999') || b.updated_at.localeCompare(a.updated_at);

function groupPreps(preps: Prep[]) {
  const g: Record<'working' | 'waiting' | 'completed', Prep[]> = { working: [], waiting: [], completed: [] };
  for (const p of preps) g[prepStage(p)].push(p);
  g.working.sort(byDate);
  g.waiting.sort(byDate);
  g.completed.sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''));
  return g;
}

function PrepList({ title, preps, hint }: { title: string; preps: Prep[]; hint?: string }) {
  if (!preps.length) return null;
  return (
    <Section title={title}>
      {hint ? <Txt variant="small" style={{ marginBottom: space.sm, marginLeft: 4 }}>{hint}</Txt> : null}
      <PrepGroup preps={preps} />
    </Section>
  );
}

function PrepGroup({ preps }: { preps: Prep[] }) {
  const { colors } = useTheme();
  const { save } = usePreps();
  const today = toYMD(new Date());
  return (
    <Group>
      {preps.map((p, i) => {
        const pr = progress(p);
        const next = nextStep(p);
        const when = p.preach_on ? formatDate(parseLocalDate(p.preach_on), { weekday: true }) : '';
        const stage = prepStage(p);
        // Every step finished, or its Sunday has come: offer to put it away.
        const ready = stage !== 'completed' && (!next || (!!p.preach_on && p.preach_on <= today));
        const detail =
          stage === 'completed'
            ? [when ? `preached ${when}` : '', p.completed_at ? `completed ${formatDate(new Date(p.completed_at))}` : ''].filter(Boolean).join(' · ')
            : stage === 'waiting'
              ? when || 'no date yet'
              : `${pr.done} of ${pr.total} steps${p.quick ? ' (quick)' : ''}${when ? ` · ${when}` : ''}${next ? ` · next: ${next.title}` : ' · ready to preach'}`;
        return (
          <ListItem
            key={p.id}
            icon={stage === 'completed' ? 'checkmark-circle-outline' : stage === 'waiting' ? 'bookmark-outline' : 'document-text-outline'}
            iconColor={stage === 'completed' ? colors.success : undefined}
            title={p.title || p.passage}
            subtitle={`${p.title ? `${p.passage} · ` : ''}${detail}`}
            onPress={() => router.push({ pathname: '/workshop/[id]', params: { id: p.id } })}
            right={ready ? <Button small variant="secondary" icon="checkmark-done-outline" title="Done" onPress={() => save({ ...p, completed_at: new Date().toISOString() })} /> : undefined}
            last={i === preps.length - 1}
          />
        );
      })}
    </Group>
  );
}
