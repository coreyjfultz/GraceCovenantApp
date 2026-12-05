/**
 * Clipping into a sermon preparation from anywhere in the app.
 *
 * - The step a pastor last opened in the Workshop is "the step you're working on". Clips go
 *   there, even after following a doctrine, a commentary or a Strong's number to its own page.
 * - Every clip opens the clip sheet. It shows the text so the pastor can highlight just the words
 *   he wants (or trim it), then clip it to that step, or choose another.
 * - A "Clip to Step n" button appears over the study screens only when there is something to
 *   clip: on a computer while text is highlighted; on a phone or tablet once text has been copied
 *   (highlight, Copy, then tap it). Beside the notes pane (NotesBeside) there is also one at its top.
 */
import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect, usePathname } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { StepWorkPane } from '@/components/workshop/StepWork';
import { WorkedExample } from '@/components/workshop/WorkedExample';
import { Button, Icon, IconButton, Row, Txt } from '@/components/ui';

import { useSession } from '../session';
import { useStoredState } from '../storage';
import { radius, space, useTheme } from '../theme';
import { notesSkeleton } from './compile';
import { newClip, stepWork, type ClipSource, usePreps } from './preps';
import { getStep } from './workbook';

export type ClipTarget = { prepId: string; step: number; label: string };
export type ClipRequest = { text: string; source: string; from?: ClipSource; target?: ClipTarget };

// ─────────────── the step you're working on ───────────────

export function useActiveStep() {
  return useStoredState<ClipTarget | null>('workshop-active-step', null);
}

/** Call on the step screen: clips from anywhere go to this step until another is opened. */
export function useWorkOnStep(target: ClipTarget | null) {
  const [, setActive] = useActiveStep();
  const key = target ? `${target.prepId}:${target.step}:${target.label}` : '';
  useFocusEffect(
    useCallback(() => {
      if (target) setActive(target);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]),
  );
}

// ─────────────── where the page's text comes from ───────────────

let pageSource: { source: string; from?: ClipSource } | null = null;

/** Pages name themselves, so text copied from them is clipped with its source ("Strong's H157 · ʾāhab"). */
export function useClipSource(source: string | null | undefined, from?: ClipSource) {
  const fromKey = from ? JSON.stringify(from) : '';
  useFocusEffect(
    useCallback(() => {
      const mine = source ? { source, from: fromKey ? (JSON.parse(fromKey) as ClipSource) : undefined } : null;
      pageSource = mine;
      return () => {
        if (pageSource === mine) pageSource = null;
      };
    }, [source, fromKey]),
  );
}

// ─────────────── the sheet ───────────────

let request: ClipRequest | null = null;
const subs = new Set<() => void>();
const notify = () => subs.forEach((f) => f());

/** Open the clip sheet with this text. */
export function openClipSheet(r: ClipRequest) {
  request = { ...r, text: r.text.trim() };
  notify();
}
function closeClipSheet() {
  request = null;
  notify();
}
function useRequest() {
  const [, tick] = useState(0);
  useEffect(() => {
    const f = () => tick((n) => n + 1);
    subs.add(f);
    return () => {
      subs.delete(f);
    };
  }, []);
  return request;
}

/** Mounted once in the root layout; only pastors see any of it. */
export function ClipHost() {
  const { isPastor } = useSession();
  if (!isPastor) return null;
  return <Host />;
}

function Host() {
  const r = useRequest();
  const [done, setDone] = useState<string | null>(null);
  const [notes, setNotes] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(null), 2500);
    return () => clearTimeout(t);
  }, [done]);
  return (
    <>
      <ClipButton hidden={!!r || notes} onNotes={() => setNotes(true)} />
      {notes ? <NotesSheet onClose={() => setNotes(false)} /> : null}
      {r ? <Sheet key={`${r.text.length}:${r.source}`} r={r} onDone={setDone} /> : null}
      {done ? <Toast text={done} /> : null}
    </>
  );
}

function Sheet({ r, onDone }: { r: ClipRequest; onDone: (msg: string) => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [active] = useActiveStep();
  const { byId, updateStep } = usePreps();
  const target = [r.target, active].find((t) => t && byId[t.prepId] && !byId[t.prepId].deleted) ?? null;
  const [text, setText] = useState(r.text);
  const [source, setSource] = useState(r.source);
  const [sel, setSel] = useState({ start: 0, end: 0 });
  const picked = text.slice(Math.min(sel.start, sel.end), Math.max(sel.start, sel.end)).trim();

  const save = async (t: string) => {
    if (!t.trim()) return;
    if (!target) {
      closeClipSheet();
      router.push({ pathname: '/workshop/clip', params: { text: t, source, from: r.from ? JSON.stringify(r.from) : '' } });
      return;
    }
    await updateStep(target.prepId, target.step, (w) => ({ ...w, clips: [...w.clips, newClip(t, source.trim() || 'Clipped', r.from)], status: w.status === 'not-started' ? 'in-progress' : w.status }));
    closeClipSheet();
    onDone(`Clipped to ${target.label}`);
  };
  const elsewhere = (t: string) => {
    closeClipSheet();
    router.push({ pathname: '/workshop/clip', params: { text: t, source, from: r.from ? JSON.stringify(r.from) : '' } });
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={closeClipSheet}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={closeClipSheet} accessibilityLabel="Close" />
        <View style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border, paddingBottom: space.lg + insets.bottom }]}>
          <Row>
            <Icon name="document-attach-outline" size={20} color={colors.accent} />
            <View style={{ flex: 1 }}>
              <Txt variant="h3">{target ? `Clip to ${target.label}` : 'Clip into a sermon preparation'}</Txt>
              {target ? <Txt variant="small" numberOfLines={1}>{getStep(target.step)?.title}</Txt> : null}
            </View>
            <IconButton name="close" label="Close" onPress={closeClipSheet} />
          </Row>
          <Txt variant="small" style={{ marginTop: space.sm }}>
            {text ? 'Highlight the words you want (press and hold, then drag), or delete what you don’t need.' : 'Highlight text on the page and choose Copy, then tap Clip again. Or type or paste it here.'}
          </Txt>
          <ScrollView style={{ maxHeight: 340, marginTop: space.sm }} keyboardShouldPersistTaps="handled">
            <TextInput
              value={text}
              onChangeText={setText}
              onSelectionChange={(e) => setSel(e.nativeEvent.selection)}
              multiline
              scrollEnabled={false}
              placeholder="The words to clip"
              placeholderTextColor={colors.textMuted}
              style={[styles.text, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
              accessibilityLabel="Text to clip"
            />
          </ScrollView>
          <TextInput
            value={source}
            onChangeText={setSource}
            placeholder="Where it’s from"
            placeholderTextColor={colors.textMuted}
            style={[styles.source, { color: colors.text, borderColor: colors.border }]}
            accessibilityLabel="Where it’s from"
          />
          <Row wrap style={{ marginTop: space.md }}>
            {picked ? <Button icon="cut-outline" title="Clip the highlighted words" onPress={() => save(picked)} /> : null}
            <Button icon="document-attach-outline" variant={picked ? 'secondary' : 'primary'} title={!target ? 'Choose where…' : picked ? 'Clip it all' : 'Clip'} disabled={!text.trim()} onPress={() => save(text)} />
            {target ? <Button variant="ghost" title="Another step…" disabled={!text.trim()} onPress={() => elsewhere(picked || text)} /> : null}
          </Row>
        </View>
      </View>
    </Modal>
  );
}

// ─────────────── the floating button ───────────────

/** Screens where a pastor reads and studies. */
/** Below this width the step's notes open over the page instead of beside it (NotesBeside). */
export const NOTES_BESIDE_WIDTH = 900;

export const STUDY = /^\/(bible|library|commentary|devotional|doctrine|word|topics|sermons|plan|hymnal|workshop\/[^/]+\/study)(\/|$)/;
const STEP = /^\/workshop\/[^/]+\/\d+$/;

/** Clip what was copied (phones and tablets: highlight, Copy, then this) to the step. */
export async function clipCopiedText(target: ClipTarget) {
  const text = await Clipboard.getStringAsync().catch(() => '');
  openClipSheet({ text: text ?? '', source: pageSource?.source ?? '', from: pageSource?.from, target });
}

function ClipButton({ hidden, onNotes }: { hidden: boolean; onNotes: () => void }) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const [active] = useActiveStep();
  const { byId } = usePreps();
  const web = Platform.OS === 'web';
  const selection = useWebSelection(web);
  const [copied, forgetCopy] = useCopiedHere(!web, pathname);
  const valid = active && byId[active.prepId] && !byId[active.prepId].deleted ? active : null;
  const onStudy = STUDY.test(pathname);
  const onStep = STEP.test(pathname);
  if (hidden || !valid) return null;
  // Nothing sits over the page for good: on a computer the button appears while text is
  // highlighted; on a phone or tablet, once something has been copied on this page.
  const pill = web ? !!selection && (onStudy || onStep) : copied && onStudy;
  // Narrow phones and tablets have no room for the notes beside the page: a small button opens them over it.
  const notes = !web && onStudy && width < NOTES_BESIDE_WIDTH;
  if (!pill && !notes) return null;
  const bottom = (web ? 24 : 64) + insets.bottom;

  const clip = async () => {
    if (!web) {
      forgetCopy();
      return clipCopiedText(valid);
    }
    openClipSheet({ text: selection, source: pageSource?.source ?? '', from: pageSource?.from, target: valid });
  };

  return (
    <>
      {pill ? (
        <View pointerEvents="box-none" style={[styles.pillWrap, { bottom }]}>
          <View style={[styles.pill, { backgroundColor: colors.primary }]}>
            <Pressable
              onPress={clip}
              // Keep the highlighted text highlighted while clicking (web).
              {...(web ? ({ onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault() } as object) : {})}
              style={styles.pillMain}
              accessibilityRole="button"
              accessibilityLabel={`Clip to ${valid.label}`}>
              <Icon name="document-attach-outline" size={18} color={colors.primaryText} />
              <Txt variant="small" color={colors.primaryText} style={{ fontWeight: '700' }}>
                {web ? `Clip highlighted text to Step ${valid.step}` : `Clip what you copied to Step ${valid.step}`}
              </Txt>
            </Pressable>
            {!web ? <IconButton name="close" size={16} color={colors.primaryText} label="Not now" onPress={forgetCopy} /> : null}
          </View>
        </View>
      ) : null}
      {notes ? (
        <View style={[styles.notesButton, { bottom, backgroundColor: colors.primary }]}>
          <IconButton name="create-outline" size={22} color={colors.primaryText} label={`My notes for Step ${valid.step}`} onPress={onNotes} />
        </View>
      ) : null}
    </>
  );
}

/** Has text been copied on this page (phones and tablets)? Forgotten on leaving the page. */
function useCopiedHere(on: boolean, pathname: string) {
  const [copiedOn, setCopiedOn] = useState<string | null>(null);
  const path = useRef(pathname);
  useEffect(() => {
    path.current = pathname;
  }, [pathname]);
  useEffect(() => {
    if (!on) return;
    const sub = Clipboard.addClipboardListener(() => setCopiedOn(path.current));
    return () => sub.remove();
  }, [on]);
  return [copiedOn === pathname, () => setCopiedOn(null)] as const;
}

/** The step's notes over the page, on screens too narrow to show them beside it. */
function NotesSheet({ onClose }: { onClose: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [example, setExample] = useState(false);
  const [active] = useActiveStep();
  const { byId } = usePreps();
  const p = active ? byId[active.prepId] : null;
  const step = active ? getStep(active.step) : null;
  if (!active || !p || p.deleted || !step) return null;
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { height: '85%', backgroundColor: colors.background, borderColor: colors.border, paddingBottom: 0 }]}>
          <Row gap={space.sm} style={{ alignItems: 'center', marginBottom: space.sm }}>
            <View style={{ flex: 1 }}>
              <Txt variant="label" color={colors.accent} numberOfLines={1}>{active.label}</Txt>
              <Txt variant="h3" numberOfLines={1}>{step.title}</Txt>
            </View>
            <IconButton name="close" label="Close" onPress={onClose} />
          </Row>
          <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + space.xl }} keyboardShouldPersistTaps="handled">
            {example ? (
              <WorkedExample n={step.n} onClose={() => setExample(false)} />
            ) : (
              <StepWorkPane key={`${p.id}:${step.n}`} compact prepId={p.id} step={step} work={stepWork(p, step.n)} onSkeleton={() => notesSkeleton(p)} onExample={() => setExample(true)} />
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** The text highlighted on the page (web), ignoring text being typed in a field. */
function useWebSelection(on: boolean) {
  const [text, setText] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!on || typeof document === 'undefined') return;
    const read = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        const el = document.activeElement;
        if (el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')) return setText('');
        setText(window.getSelection()?.toString().trim() ?? '');
      }, 150);
    };
    document.addEventListener('selectionchange', read);
    return () => document.removeEventListener('selectionchange', read);
  }, [on]);
  return text;
}

function Toast({ text }: { text: string }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="none" style={[styles.pillWrap, { bottom: 90 + insets.bottom }]}>
      <View style={[styles.toast, { backgroundColor: colors.text }]}>
        <Icon name="checkmark-circle" size={18} color={colors.background} />
        <Txt variant="small" color={colors.background} style={{ fontWeight: '700' }}>{text}</Txt>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { width: '100%', maxWidth: 720, alignSelf: 'center', borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.lg },
  text: { borderWidth: 1, borderRadius: radius.md, padding: space.md, fontSize: 16, lineHeight: 24, minHeight: 120, textAlignVertical: 'top' },
  source: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: 8, fontSize: 14, marginTop: space.sm },
  pillWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.pill, paddingLeft: 14, paddingRight: 6, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 6 },
  pillMain: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingRight: 8 },
  notesButton: { position: 'absolute', right: space.lg, borderRadius: radius.pill, padding: 4, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 6 },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 10 },
});
