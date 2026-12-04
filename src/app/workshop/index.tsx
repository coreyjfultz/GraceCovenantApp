import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { PastorOnly } from '@/components/workshop/parts';
import { Button, Card, Empty, Field, Group, ListItem, Loading, Note, Row, Screen, Section, Txt } from '@/components/ui';
import { formatReference } from '@/lib/bible/books';
import { api } from '@/lib/data';
import { notify } from '@/lib/dialogs';
import { formatDate, parseLocalDate } from '@/lib/format';
import { space } from '@/lib/theme';
import { blankPrep, nextStep, passageRef, progress, usePrepSync, usePreps } from '@/lib/workshop/preps';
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

      <Section title="Your preparations" action={!adding ? <Button small title="New" icon="add" onPress={() => setAdding(true)} /> : undefined}>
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
        ) : null}
        {preps.length ? (
          <Group>
            {preps.map((p, i) => {
              const pr = progress(p);
              const next = nextStep(p);
              const when = p.preach_on ? ` · ${formatDate(parseLocalDate(p.preach_on), { weekday: true })}` : '';
              return (
                <ListItem
                  key={p.id}
                  icon="document-text-outline"
                  title={p.title || p.passage}
                  subtitle={`${p.title ? `${p.passage} · ` : ''}${pr.done} of ${pr.total} steps${p.quick ? ' (quick)' : ''}${when}${next ? ` · next: ${next.title}` : ' · ready to preach'}`}
                  onPress={() => router.push({ pathname: '/workshop/[id]', params: { id: p.id } })}
                  last={i === preps.length - 1}
                />
              );
            })}
          </Group>
        ) : null}
      </Section>

      <Section title="Resources">
        <Group>
          <ListItem icon="ribbon-outline" title="Doctrines" subtitle="Each doctrine with where the confessions and the library treat it" onPress={() => router.push('/doctrine')} last />
        </Group>
      </Section>
      <View style={{ height: space.xl }} />
    </>
  );
}
