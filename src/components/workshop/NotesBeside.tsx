/**
 * The step you're working on (or your Bible study), beside whatever you are reading (a book, a
 * doctrine, Strong's, the Bible), so you can keep writing as you read. On a wide screen (a computer, a tablet held
 * sideways) it sits on the left of the study screens, and folds away to a thin strip.
 *
 * The root layout renders it beside the whole navigator, so it stays put as you follow links.
 */
import { router, usePathname } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardScroll } from '@/components/KeyboardScroll';

import { StudyPane } from '@/components/study/StudyPane';
import { StepWorkPane } from '@/components/workshop/StepWork';
import { WorkedExampleModal } from '@/components/workshop/WorkedExample';
import { IconButton, Txt } from '@/components/ui';
import { useStoredState } from '@/lib/storage';
import { space, useTheme } from '@/lib/theme';
import { useActiveStudy, type StudyTarget } from '@/lib/studies';
import { clipCopiedText, NOTES_BESIDE_WIDTH, STUDY, useActiveStep, useClipTarget, type ClipTarget } from '@/lib/workshop/clipping';
import { notesSkeleton } from '@/lib/workshop/compile';
import { stepWork, usePreps } from '@/lib/workshop/preps';
import { getStep } from '@/lib/workshop/workbook';

export function NotesBeside() {
  const { width } = useWindowDimensions();
  const pathname = usePathname();
  const to = useClipTarget();
  if (!to || width < NOTES_BESIDE_WIDTH || !STUDY.test(pathname)) return null;
  return to.kind === 'step' ? <StepBeside width={width} active={to.step} /> : <StudyBeside width={width} active={to.study} />;
}

const paneWidth = (width: number) => Math.round(Math.min(480, Math.max(320, width * 0.34)));

/** Your Bible study beside what you're reading. */
function StudyBeside({ width, active }: { width: number; active: StudyTarget }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useStoredState('study-notes-beside', true);
  const [, setActive] = useActiveStudy();
  const frame = { borderRightWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.card };
  const clip = Platform.OS === 'web' ? null : () => clipCopiedText({ kind: 'study', study: active, short: 'my study' });
  const openStudy = () => router.navigate({ pathname: '/study/[id]', params: { id: active.studyId } });

  if (!open) {
    return (
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel="Show my study" style={[styles.rail, frame, { paddingTop: insets.top + space.md }]}>
        <IconButton name="create-outline" size={20} color={colors.primary} label="Show my study" onPress={() => setOpen(true)} />
        <Txt variant="small" color={colors.primary} style={styles.railText}>Study</Txt>
        {clip ? <IconButton name="document-attach-outline" size={20} color={colors.primary} label="Clip what you copied to my study" onPress={clip} /> : null}
      </Pressable>
    );
  }
  return (
    <View style={[{ width: paneWidth(width) }, frame]}>
      <View style={[styles.head, { paddingTop: insets.top + space.sm, borderColor: colors.border }]}>
        <Pressable onPress={openStudy} style={{ flex: 1 }} accessibilityRole="button" accessibilityLabel="Open my study">
          <Txt variant="label" color={colors.accent} numberOfLines={1}>My study</Txt>
          <Txt variant="h3" numberOfLines={2}>{active.label}</Txt>
        </Pressable>
        {clip ? <IconButton name="document-attach-outline" size={20} color={colors.primary} label="Clip what you copied to my study" onPress={clip} /> : null}
        <IconButton name="open-outline" size={20} color={colors.primary} label="Open my study" onPress={openStudy} />
        <IconButton name="chevron-back" size={20} color={colors.textMuted} label="Fold my study away" onPress={() => setOpen(false)} />
        <IconButton name="close" size={20} color={colors.textMuted} label="Done studying for now" onPress={() => setActive(null)} />
      </View>
      <KeyboardScroll contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + 140 }} keyboardShouldPersistTaps="handled">
        <StudyPane key={active.studyId} studyId={active.studyId} compact />
      </KeyboardScroll>
    </View>
  );
}

function StepBeside({ width, active }: { width: number; active: ClipTarget }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useStoredState('workshop-notes-beside', true);
  const [, setActive] = useActiveStep();
  const [example, setExample] = useState(false);
  const { byId } = usePreps();
  const p = byId[active.prepId];
  const step = getStep(active.step);
  if (!p || p.deleted || !step) return null;

  const frame = { borderRightWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.card };
  // On a phone or tablet: highlight words on the page, Copy, then this. (A computer clips the highlighted text with the button that appears.)
  const clip = Platform.OS === 'web' ? null : () => clipCopiedText({ kind: 'step', step: active, short: `Step ${step.n}` });
  const openStep = () => router.navigate({ pathname: '/workshop/[id]/[step]', params: { id: p.id, step: String(step.n) } });

  if (!open) {
    return (
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`Show my notes for Step ${step.n}`} style={[styles.rail, frame, { paddingTop: insets.top + space.md }]}>
        <IconButton name="create-outline" size={20} color={colors.primary} label={`Show my notes for Step ${step.n}`} onPress={() => setOpen(true)} />
        <Txt variant="small" color={colors.primary} style={styles.railText}>Step {step.n}</Txt>
        {clip ? <IconButton name="document-attach-outline" size={20} color={colors.primary} label={`Clip what you copied to Step ${step.n}`} onPress={clip} /> : null}
      </Pressable>
    );
  }

  return (
    <View style={[{ width: paneWidth(width) }, frame]}>
      <View style={[styles.head, { paddingTop: insets.top + space.sm, borderColor: colors.border }]}>
        <Pressable onPress={openStep} style={{ flex: 1 }} accessibilityRole="button" accessibilityLabel={`Open Step ${step.n}`}>
          <Txt variant="label" color={colors.accent} numberOfLines={1}>{active.label}</Txt>
          <Txt variant="h3" numberOfLines={2}>{step.title}</Txt>
        </Pressable>
        {clip ? <IconButton name="document-attach-outline" size={20} color={colors.primary} label={`Clip what you copied to Step ${step.n}`} onPress={clip} /> : null}
        <IconButton name="open-outline" size={20} color={colors.primary} label={`Open Step ${step.n}`} onPress={openStep} />
        <IconButton name="chevron-back" size={20} color={colors.textMuted} label="Hide my notes" onPress={() => setOpen(false)} />
        <IconButton name="close" size={20} color={colors.textMuted} label="Done with this step for now" onPress={() => setActive(null)} />
      </View>
      <KeyboardScroll contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + 140 }} keyboardShouldPersistTaps="handled">
        <StepWorkPane key={`${p.id}:${step.n}`} compact prepId={p.id} step={step} work={stepWork(p, step.n)} onSkeleton={() => notesSkeleton(p)} onExample={() => setExample(true)} />
      </KeyboardScroll>
      {example ? <WorkedExampleModal n={step.n} onClose={() => setExample(false)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: space.lg, paddingRight: space.sm, paddingBottom: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  rail: { width: 48, alignItems: 'center', gap: 4 },
  railText: { fontWeight: '700', fontSize: 11 },
});
