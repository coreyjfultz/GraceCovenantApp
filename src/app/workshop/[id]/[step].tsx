import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { PastorOnly } from '@/components/workshop/parts';
import { StepWorkPane } from '@/components/workshop/StepWork';
import { ToolsPanel, type OnClip } from '@/components/workshop/ToolsPanel';
import { hasExample, WorkedExample } from '@/components/workshop/WorkedExample';
import { Button, Empty, Loading, Segmented } from '@/components/ui';
import { space, useTheme } from '@/lib/theme';
import { openClipSheet, useWorkOnStep } from '@/lib/workshop/clipping';
import { notesSkeleton } from '@/lib/workshop/compile';
import { passageRef, stepWork, usePrepSync, usePreps } from '@/lib/workshop/preps';
import { getStep } from '@/lib/workshop/workbook';

const WIDE = 900;

export default function StepScreen() {
  const { colors } = useTheme();
  // Not <Screen>: on a computer the step uses the full width, with the tools beside your work.
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <PastorOnly>
        <StepView />
      </PastorOnly>
    </View>
  );
}

function StepView() {
  usePrepSync();
  const { id, step: stepParam } = useLocalSearchParams<{ id: string; step: string }>();
  const n = Number(stepParam);
  const step = getStep(n);
  const { byId, updateStep, update, ready } = usePreps();
  const { width } = useWindowDimensions();
  const { colors } = useTheme();
  const [pane, setPane] = useState<'work' | 'tools' | 'example'>('work');
  // On a wide screen the worked example takes the tools' place beside your work.
  const [example, setExample] = useState(false);
  // Notes typed beside a book (the pane in the app's layout) are saved to the step; coming back,
  // start the step's own fields afresh from what is saved.
  const [visit, setVisit] = useState(0);
  useFocusEffect(useCallback(() => setVisit((v) => v + 1), []));
  const p = byId[id];

  const target = p && !p.deleted && step ? { prepId: p.id, step: n, label: `Step ${n} · ${p.passage}` } : null;
  // Clips from anywhere in the app (a doctrine, a book, Strong's) come to this step.
  useWorkOnStep(target);
  // Every clip opens the clip sheet, to highlight just the words wanted.
  const onClip: OnClip = useCallback(
    (text, source, from) => {
      if (target) openClipSheet({ text, source, from, target });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [target?.prepId, target?.step, target?.label],
  );

  if (!ready) return <Loading />;
  if (!p || p.deleted || !step) return <Empty icon="document-outline" title="Step not found" action={<Button title="All preparations" onPress={() => router.replace('/workshop')} />} />;
  const passage = passageRef(p.passage);
  if (!passage) return <Empty title="This preparation has no passage" />;
  const unit = passageRef(p.unit);
  const work = stepWork(p, n);
  const wide = width >= WIDE;

  const tools = (
    <ToolsPanel
      passage={passage}
      unit={unit}
      initial={step.tools[0]}
      step={step}
      work={work}
      insights={p.insights}
      onInsights={(i) => update(p.id, (x) => ({ ...x, insights: i }))}
      onSuggestions={(s) => updateStep(p.id, n, (w) => ({ ...w, suggestions: s }))}
      onClip={onClip}
    />
  );
  const mine = (
    <StepWorkPane
      key={`${p.id}:${n}:${visit}`}
      prepId={p.id}
      step={step}
      work={work}
      onSkeleton={() => notesSkeleton(p)}
      onExample={() => (wide ? setExample((x) => !x) : setPane('example'))}
      exampleOpen={wide && example}
    />
  );
  const exampleView = <WorkedExample key={n} n={n} onClose={() => (wide ? setExample(false) : setPane('work'))} />;

  return (
    <>
      <Stack.Screen options={{ title: `Step ${n}. ${step.title}` }} />
      {wide ? (
        <View style={styles.wide}>
          <ScrollView style={{ flex: 11 }} contentContainerStyle={styles.col} keyboardShouldPersistTaps="handled">
            {mine}
          </ScrollView>
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <ScrollView style={{ flex: 9 }} contentContainerStyle={styles.col} keyboardShouldPersistTaps="handled">
            {example ? exampleView : tools}
          </ScrollView>
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          <View style={{ paddingHorizontal: space.lg, paddingTop: space.md }}>
            <Segmented
              value={pane}
              onChange={setPane}
              options={[
                { value: 'work', label: 'Your work' },
                ...(hasExample(n) ? [{ value: 'example' as const, label: 'Example' }] : []),
                { value: 'tools', label: 'Tools' },
              ]}
            />
          </View>
          <ScrollView contentContainerStyle={[styles.col, { maxWidth: 760, alignSelf: 'center', width: '100%' }]} keyboardShouldPersistTaps="handled">
            {pane === 'work' ? mine : pane === 'example' ? exampleView : tools}
          </ScrollView>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  wide: { flex: 1, flexDirection: 'row', width: '100%', maxWidth: 1500, alignSelf: 'center' },
  col: { padding: space.lg, paddingBottom: space.xxl * 2 },
  divider: { width: StyleSheet.hairlineWidth },
});
