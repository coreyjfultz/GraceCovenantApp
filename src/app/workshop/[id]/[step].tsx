import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardScroll } from '@/components/KeyboardScroll';

import { PastorOnly } from '@/components/workshop/parts';
import { StepWorkPane } from '@/components/workshop/StepWork';
import { ToolsPanel, type OnClip } from '@/components/workshop/ToolsPanel';
import { hasExample, WorkedExample } from '@/components/workshop/WorkedExample';
import { Button, Empty, IconButton, Loading, Segmented, Txt } from '@/components/ui';
import { useStoredState } from '@/lib/storage';
import { space, useTheme } from '@/lib/theme';
import { openClipSheet, useWorkOnStep } from '@/lib/workshop/clipping';
import { notesSkeleton } from '@/lib/workshop/compile';
import { passageRef, stepWork, usePrepSync, usePreps } from '@/lib/workshop/preps';
import { getStep, type ToolId } from '@/lib/workshop/workbook';

/**
 * Columns, chosen on each device (Columns, top right): your work, the Bible (the text and its
 * chapter) and the other tools side by side, in the order you like; or two (the Bible goes in
 * with the tools); or one at a time, as tabs. Automatic picks by the width of the screen.
 */
type Col = 'work' | 'bible' | 'tools';
const ORDER: Col[] = ['work', 'bible', 'tools'];
const COL_NAME: Record<Col, string> = { work: 'Your work', bible: 'The Bible', tools: 'Tools' };
const COL_FLEX: Record<Col, number> = { work: 11, bible: 8, tools: 9 };
const BIBLE: ToolId[] = ['text', 'context'];
type Count = 'auto' | '1' | '2' | '3';
const autoCount = (width: number) => (width >= 1200 ? 3 : width >= 760 ? 2 : 1);
const validOrder = (o: unknown): o is Col[] => Array.isArray(o) && o.length === 3 && ORDER.every((c) => o.includes(c));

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
  const [countPref, setCountPref] = useStoredState<Count>('workshop-columns', 'auto');
  const [orderPref, setOrder] = useStoredState<Col[]>('workshop-column-order', ORDER);
  const [layoutOpen, setLayoutOpen] = useState(false);
  const count = countPref === 'auto' ? autoCount(width) : Number(countPref);
  const order = validOrder(orderPref) ? orderPref : ORDER;
  const shown = order.filter((c) => count === 3 || c !== 'bible');
  // Move a column one place left (-1) or right (+1) among those shown.
  const move = (c: Col, dir: -1 | 1) => {
    const at = shown.indexOf(c);
    const other = shown[at + dir];
    if (!other) return;
    const next = [...order];
    const i = next.indexOf(c);
    const j = next.indexOf(other);
    [next[i], next[j]] = [next[j], next[i]];
    setOrder(next);
  };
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
  const wide = count > 1;

  const toolsProps = {
    passage,
    unit,
    step,
    work,
    insights: p.insights,
    onInsights: (i: NonNullable<typeof p.insights>) => update(p.id, (x) => ({ ...x, insights: i })),
    onSuggestions: (s: NonNullable<typeof work.suggestions>) => updateStep(p.id, n, (w) => ({ ...w, suggestions: s })),
    onClip,
  };
  // Every tool together: two columns, or one at a time.
  const tools = <ToolsPanel {...toolsProps} initial={step.tools[0]} />;
  const bibleCol = <ToolsPanel {...toolsProps} only={BIBLE} initial={step.tools.find((t) => BIBLE.includes(t)) ?? 'text'} />;
  const toolsCol = <ToolsPanel {...toolsProps} exclude={BIBLE} initial={step.tools.find((t) => !BIBLE.includes(t)) ?? 'commentary'} />;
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

  const column = (c: Col) => {
    if (c === 'work') return mine;
    if (c === 'bible') return bibleCol;
    return example ? exampleView : count === 3 ? toolsCol : tools;
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: `Step ${n}. ${step.title}`,
          headerRight: () => <IconButton name="grid-outline" label="Columns" color={colors.primary} onPress={() => setLayoutOpen(true)} />,
        }}
      />
      {wide ? (
        <View style={[styles.wide, { maxWidth: count === 3 ? 2400 : 1500 }]}>
          {shown.map((c, i) => (
            <View key={c} style={{ flex: COL_FLEX[c], flexDirection: 'row' }}>
              {i > 0 ? <View style={[styles.divider, { backgroundColor: colors.border }]} /> : null}
              <View style={{ flex: 1 }}>
                <View style={[styles.colHead, { borderBottomColor: colors.border }]}>
                  <Txt variant="label" style={{ flex: 1 }} numberOfLines={1}>{c === 'tools' && example ? 'Worked example' : COL_NAME[c]}</Txt>
                  {i > 0 ? <IconButton name="chevron-back" size={16} label={`Move ${COL_NAME[c]} left`} onPress={() => move(c, -1)} /> : null}
                  {i < shown.length - 1 ? <IconButton name="chevron-forward" size={16} label={`Move ${COL_NAME[c]} right`} onPress={() => move(c, 1)} /> : null}
                </View>
                <KeyboardScroll style={{ flex: 1 }} contentContainerStyle={styles.col} keyboardShouldPersistTaps="handled">
                  {column(c)}
                </KeyboardScroll>
              </View>
            </View>
          ))}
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
          <KeyboardScroll contentContainerStyle={[styles.col, { maxWidth: 760, alignSelf: 'center', width: '100%' }]} keyboardShouldPersistTaps="handled">
            {pane === 'work' ? mine : pane === 'example' ? exampleView : tools}
          </KeyboardScroll>
        </View>
      )}
      <ColumnsSheet
        visible={layoutOpen}
        count={countPref}
        auto={autoCount(width)}
        order={order}
        onCount={setCountPref}
        onMove={move}
        onClose={() => setLayoutOpen(false)}
      />
    </>
  );
}

/** How many columns on this device, and their order. */
function ColumnsSheet({
  visible, count, auto, order, onCount, onMove, onClose,
}: {
  visible: boolean; count: Count; auto: number; order: Col[];
  onCount: (c: Count) => void; onMove: (c: Col, dir: -1 | 1) => void; onClose: () => void;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const n = count === 'auto' ? auto : Number(count);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { backgroundColor: colors.background, paddingBottom: insets.bottom + space.lg }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: space.sm }}>
          <Txt variant="h2" style={{ flex: 1 }}>Columns</Txt>
          <IconButton name="close" label="Close" onPress={onClose} />
        </View>
        <Txt variant="muted" style={{ marginBottom: space.md }}>Kept on this device, so a phone, a tablet and a computer can each have their own.</Txt>
        <Segmented
          value={count}
          onChange={onCount}
          options={[
            { value: 'auto', label: `Automatic (${auto})` },
            { value: '1', label: '1' },
            { value: '2', label: '2' },
            { value: '3', label: '3' },
          ]}
        />
        <Txt variant="muted" style={{ marginTop: space.sm }}>
          {n === 1
            ? 'One at a time: your work, the example and the tools as tabs.'
            : n === 2
              ? 'Your work beside the tools; the Bible is one of the tools.'
              : 'Your work, the Bible (the text and its chapter) and the other tools side by side.'}
        </Txt>
        {n > 1 ? (
          <>
            <Txt variant="label" style={{ marginTop: space.lg, marginBottom: space.xs }}>Order, left to right</Txt>
            {order
              .filter((c) => n === 3 || c !== 'bible')
              .map((c, i, list) => (
                <View key={c} style={[styles.orderRow, { borderColor: colors.border, backgroundColor: colors.card }]}>
                  <Txt style={{ flex: 1, fontWeight: '600' }}>{COL_NAME[c]}</Txt>
                  {i > 0 ? <IconButton name="arrow-up" size={18} label={`Move ${COL_NAME[c]} left`} onPress={() => onMove(c, -1)} /> : null}
                  {i < list.length - 1 ? <IconButton name="arrow-down" size={18} label={`Move ${COL_NAME[c]} right`} onPress={() => onMove(c, 1)} /> : null}
                </View>
              ))}
          </>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wide: { flex: 1, flexDirection: 'row', width: '100%', maxWidth: 1500, alignSelf: 'center' },
  col: { padding: space.lg, paddingBottom: space.xxl * 2 },
  divider: { width: StyleSheet.hairlineWidth },
  colHead: { flexDirection: 'row', alignItems: 'center', paddingLeft: space.lg, paddingRight: space.sm, paddingVertical: 2, borderBottomWidth: StyleSheet.hairlineWidth },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: space.lg, width: '100%', maxWidth: 560, alignSelf: 'center' },
  orderRow: { flexDirection: 'row', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingLeft: space.md, marginTop: space.xs },
});
