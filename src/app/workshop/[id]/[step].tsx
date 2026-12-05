import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';

import { ClipList, PastorOnly, Photos, StatusPicker } from '@/components/workshop/parts';
import { ToolsPanel, type OnClip } from '@/components/workshop/ToolsPanel';
import { Button, Card, Empty, Icon, Loading, Note, Row, Segmented, Txt } from '@/components/ui';
import { confirm } from '@/lib/dialogs';
import { radius, space, useTheme } from '@/lib/theme';
import { openClipSheet, useWorkOnStep } from '@/lib/workshop/clipping';
import { notesSkeleton } from '@/lib/workshop/compile';
import { passageRef, stepWork, usePrepSync, usePreps, type StepWork } from '@/lib/workshop/preps';
import { getStep, PHASES, STEPS, type StepDef, type StepField } from '@/lib/workshop/workbook';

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
  const [pane, setPane] = useState<'work' | 'tools'>('work');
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
  const mine = <StepWorkPane key={`${p.id}:${n}`} prepId={p.id} step={step} work={work} onSkeleton={() => notesSkeleton(p)} />;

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
            {tools}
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
                { value: 'tools', label: 'Tools' },
              ]}
            />
          </View>
          <ScrollView contentContainerStyle={[styles.col, { maxWidth: 760, alignSelf: 'center', width: '100%' }]} keyboardShouldPersistTaps="handled">
            {pane === 'work' ? mine : tools}
          </ScrollView>
        </View>
      )}
    </>
  );
}

/** The pastor's own side of a step: status, guidance, the workbook's questions, clips and photos. */
function StepWorkPane({ prepId, step, work, onSkeleton }: { prepId: string; step: StepDef; work: StepWork; onSkeleton: () => string }) {
  const { updateStep, byId } = usePreps();
  const { colors } = useTheme();
  const [guide, setGuide] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>(work.fields);
  const pending = useRef<Record<string, string> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const n = step.n;

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const changed = pending.current;
    pending.current = null;
    if (!changed) return;
    updateStep(prepId, n, (w) => ({ ...w, fields: { ...w.fields, ...changed }, status: w.status === 'not-started' ? 'in-progress' : w.status }));
  }, [prepId, n, updateStep]);

  // Save on leaving the step.
  useEffect(() => flush, [flush]);

  const edit = (fid: string, v: string) => {
    setFields((cur) => ({ ...cur, [fid]: v }));
    pending.current = { ...(pending.current ?? {}), [fid]: v };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  };

  const phase = PHASES.find((ph) => ph.id === step.phase);
  const visible = STEPS.filter((s) => !byId[prepId]?.quick || s.quick || s.n === n);
  const idx = visible.findIndex((s) => s.n === n);
  const prev = visible[idx - 1];
  const next = visible[idx + 1];
  const go = (s: StepDef) => {
    flush();
    router.replace({ pathname: '/workshop/[id]/[step]', params: { id: prepId, step: String(s.n) } });
  };

  const fieldGroups: { title?: string; fields: StepField[] }[] =
    n === 13
      ? [1, 2, 3, 4].map((i) => ({ title: `Division ${['I', 'II', 'III', 'IV'][i - 1]}`, fields: step.fields.filter((f) => f.id.startsWith(`d${i}`)) }))
      : [{ fields: step.fields }];

  return (
    <View style={{ gap: space.lg }}>
      <View style={{ gap: 4 }}>
        <Txt variant="label" color={colors.accent}>{phase?.title} · Step {n}{step.quick ? ' · never skip' : ''}</Txt>
        <Txt variant="title">{step.title}</Txt>
        <Row wrap gap={6}>
          {step.badges.map((b) => (
            <View key={b} style={[styles.badge, { borderColor: colors.border }]}>
              <Txt variant="small">{b}</Txt>
            </View>
          ))}
        </Row>
      </View>

      <StatusPicker value={work.status} onChange={(s) => updateStep(prepId, n, (w) => ({ ...w, status: s }))} />
      {work.status === 'paper' || work.status === 'skipped' ? (
        <Note icon={work.status === 'paper' ? 'document-text-outline' : 'play-skip-forward-outline'}>
          {work.status === 'paper' ? 'Done on paper. Attach a photo of the page below if you want it with the rest of your preparation.' : 'Skipped. The step stays here if you come back to it.'}
        </Note>
      ) : null}

      <Card>
        <Pressable onPress={() => setGuide((g) => !g)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }} accessibilityRole="button">
          <Icon name="book-outline" size={18} color={colors.primary} />
          <Txt variant="h3" style={{ flex: 1 }}>The workbook’s guidance</Txt>
          <Icon name={guide ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
        </Pressable>
        {guide ? (
          <View style={{ gap: space.md, marginTop: space.md }}>
            {step.guide.map((g) => (
              <View key={g.h} style={{ gap: 4 }}>
                <Txt variant="label">{g.h}</Txt>
                {g.t.map((t, i) => (
                  <Txt key={i} style={{ fontSize: 15 }}>{t}</Txt>
                ))}
              </View>
            ))}
            <Txt variant="small">Sources: {step.sources}</Txt>
          </View>
        ) : null}
      </Card>

      {n === 19 ? (
        <Button
          small
          variant="secondary"
          icon="construct-outline"
          title="Build a first draft from my work"
          onPress={async () => {
            flush();
            const cur = fields.notes?.trim();
            if (cur && !(await confirm('Replace your notes?', 'The draft is built from Steps 6–18 and will replace what is in the box.', 'Replace', true))) return;
            edit('notes', onSkeleton());
          }}
        />
      ) : null}

      {fieldGroups.map((g, gi) => (
        <View key={gi} style={{ gap: space.md }}>
          {g.title ? <Txt variant="h3" style={{ marginTop: gi ? space.md : 0 }}>{g.title}</Txt> : null}
          {g.fields.map((f) => (
            <View key={f.id} style={{ gap: 6 }}>
              <Txt variant="label" style={{ textTransform: 'none', letterSpacing: 0, fontSize: 14 }}>{n === 13 ? f.label.replace(/^Division \d+:\s*/, '') : f.label}</Txt>
              <TextInput
                value={fields[f.id] ?? ''}
                onChangeText={(v) => edit(f.id, v)}
                onBlur={flush}
                multiline={f.lines > 1}
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  { color: colors.text, backgroundColor: colors.card, borderColor: colors.border, minHeight: f.lines > 1 ? Math.min(24 + f.lines * 22, 340) : 44 },
                  f.lines > 1 && { textAlignVertical: 'top' },
                ]}
                accessibilityLabel={f.label}
              />
            </View>
          ))}
        </View>
      ))}

      {work.clips.length ? (
        <View style={{ gap: space.sm }}>
          <Txt variant="h3">Clipped for this step</Txt>
          <ClipList clips={work.clips} onRemove={(cid) => updateStep(prepId, n, (w) => ({ ...w, clips: w.clips.filter((c) => c.id !== cid) }))} />
        </View>
      ) : (
        <Txt variant="small">Clip anything from the tools (a verse, a commentary, a sermon, Claude’s suggestions) and it collects here.</Txt>
      )}

      <View style={{ gap: space.sm }}>
        <Txt variant="h3">Handwritten pages</Txt>
        <Photos prepId={prepId} photos={work.photos} onChange={(change) => updateStep(prepId, n, (w) => ({ ...w, photos: change(w.photos), status: w.status === 'not-started' ? 'paper' : w.status }))} />
      </View>

      <Row style={{ justifyContent: 'space-between', marginTop: space.lg }}>
        {prev ? <Button small variant="ghost" icon="arrow-back" title={`Step ${prev.n}`} onPress={() => go(prev)} /> : <View />}
        <Button small variant="ghost" icon="list-outline" title="Overview" onPress={() => { flush(); router.back(); }} />
        {next ? (
          <Button small icon="arrow-forward" title={`Step ${next.n}`} onPress={() => go(next)} />
        ) : (
          <Button small icon="print-outline" title="Compile" onPress={() => { flush(); router.push({ pathname: '/workshop/[id]/compile', params: { id: prepId } }); }} />
        )}
      </Row>
    </View>
  );
}

const styles = StyleSheet.create({
  wide: { flex: 1, flexDirection: 'row', width: '100%', maxWidth: 1500, alignSelf: 'center' },
  col: { padding: space.lg, paddingBottom: space.xxl * 2 },
  divider: { width: StyleSheet.hairlineWidth },
  badge: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  input: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: 10, fontSize: 16, lineHeight: 22 },
});
