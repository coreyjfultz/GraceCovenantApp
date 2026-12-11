import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';

import { ClipList, Photos, StatusPicker } from '@/components/workshop/parts';
import { hasExample } from '@/components/workshop/WorkedExample';
import { Button, Card, Icon, Note, Row, Txt } from '@/components/ui';
import { useDropTidy } from '@/lib/dragDrop';
import { confirm } from '@/lib/dialogs';
import { radius, space, useTheme } from '@/lib/theme';
import { usePreps, type StepWork } from '@/lib/workshop/preps';
import { PHASES, STEPS, type StepDef, type StepField } from '@/lib/workshop/workbook';

/** The pastor's own side of a step: status, guidance, the workbook's questions, clips and photos. */
/**
 * compact: beside a book or another page (no photos, no step-to-step buttons).
 * onExample: show the workbook's worked example (where it opens is up to the screen); exampleOpen: it is showing.
 */
export function StepWorkPane({ prepId, step, work, onSkeleton, compact, onExample, exampleOpen }: { prepId: string; step: StepDef; work: StepWork; onSkeleton: () => string; compact?: boolean; onExample?: () => void; exampleOpen?: boolean }) {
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
      {compact ? null : (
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
      )}

      {onExample && hasExample(n) ? (
        <Button
          small
          variant={exampleOpen ? 'primary' : 'secondary'}
          icon="school-outline"
          title={exampleOpen ? 'Hide the worked example' : 'Worked example: Romans 8:28'}
          onPress={onExample}
          style={{ alignSelf: 'flex-start' }}
        />
      ) : null}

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
              <AnswerBox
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
        <Txt variant="small">{compact ? (Platform.OS === 'web' ? 'Highlight words on the page and click the Clip button that appears. Clips collect here.' : 'To clip: highlight words on the page, choose Copy, then tap the clip button at the top of these notes. Clips collect here.') : Platform.OS === 'web' ? 'Drag any card from the tools (a verse, a commentary, a sermon, Claude’s suggestions) into a box above, or clip it with ⊕ and it collects here.' : 'Clip anything from the tools (a verse, a commentary, a sermon, Claude’s suggestions) and it collects here.'}</Txt>
      )}

      {compact ? null : (
        <>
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
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  input: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: 10, fontSize: 16, lineHeight: 22 },
});

/** An answer box. On a computer, cards dragged in from the tools land on a line of their own. */
function AnswerBox(props: Omit<TextInputProps, 'onChangeText'> & { onChangeText: (v: string) => void }) {
  const box = useRef<TextInputInstance>(null);
  useDropTidy(box, props.onChangeText);
  return <TextInput ref={box} {...props} />;
}
