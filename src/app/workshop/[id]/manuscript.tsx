/**
 * The writing desk: the sermon written out in full, with the preparation on one side and the
 * Bible, commentaries and library on the other, so a passage or a note goes into the manuscript
 * with a tap. On a computer the three sit side by side; on a phone they are tabs.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import ManuscriptEditor, { type EditorCommand } from '@/components/workshop/ManuscriptEditor';
import { PastorOnly } from '@/components/workshop/parts';
import { ToolsPanel } from '@/components/workshop/ToolsPanel';
import { Button, Empty, Icon, IconButton, Loading, Row, Segmented, Txt } from '@/components/ui';
import { notify } from '@/lib/dialogs';
import { useStoredState } from '@/lib/storage';
import { radius, space, useTheme } from '@/lib/theme';
import { compile, membersOutline } from '@/lib/workshop/compile';
import { MAX_MANUSCRIPT, quoteHtml } from '@/lib/workshop/manuscript';
import { seedManuscript } from '@/lib/workshop/manuscriptSeed';
import { passageRef, usePrepSync, usePreps, type Prep } from '@/lib/workshop/preps';

const THREE = 1200; // notes | page | tools
const TWO = 760; // page | notes or tools

type Side = 'notes' | 'tools';

export default function ManuscriptScreen() {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <PastorOnly>
        <Desk />
      </PastorOnly>
    </View>
  );
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** A note from the preparation, as paragraphs of the manuscript. */
const textHtml = (text: string) =>
  text
    .trim()
    .split(/\n{2,}/)
    .map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`)
    .join('');

function Desk() {
  usePrepSync();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { byId, update, ready } = usePreps();
  const { width } = useWindowDimensions();
  const { colors } = useTheme();
  const [cmd, setCmd] = useState<EditorCommand | null>(null);
  const [tab, setTab] = useState<'write' | Side>('write');
  const [side, setSide] = useStoredState<Side>('desk-side', 'notes');
  const [showNotes, setShowNotes] = useStoredState('desk-show-notes', true);
  const [showTools, setShowTools] = useStoredState('desk-show-tools', true);
  const p = byId[id];

  const insert = useCallback((html: string) => {
    setCmd((c) => ({ id: (c?.id ?? 0) + 1, html }));
    setTab('write');
  }, []);

  const save = useCallback(
    async (html: string) => {
      if (html.length > MAX_MANUSCRIPT) {
        notify('Too long to save', 'The manuscript is longer than the app can keep. Move some of it into a second preparation.');
        return;
      }
      await update(id, (x) => (x.manuscript === html ? x : { ...x, manuscript: html }));
    },
    [id, update],
  );

  if (!ready) return <Loading />;
  if (!p || p.deleted) return <Empty icon="document-outline" title="Preparation not found" action={<Button title="All preparations" onPress={() => router.replace('/workshop')} />} />;
  const passage = passageRef(p.passage);
  const three = width >= THREE;
  const two = !three && width >= TWO;

  const notes = <DeskNotes p={p} onInsert={insert} />;
  const tools = passage ? (
    <ToolsPanel
      passage={passage}
      unit={passageRef(p.unit)}
      initial="text"
      insights={p.insights}
      onInsights={(i) => update(p.id, (x) => ({ ...x, insights: i }))}
      onClip={(text, source) => insert(quoteHtml(text, source))}
    />
  ) : (
    <Txt variant="muted">Give this preparation a passage to open the Bible and commentaries here.</Txt>
  );
  const editor = <Editor key={p.id} p={p} onChange={save} command={cmd} />;

  const header = (
    <Stack.Screen
      options={{
        title: p.title || p.passage || 'Manuscript',
        headerRight: () => (
          <Row gap={0}>
            {three ? <IconButton name="list-outline" label={showNotes ? 'Hide my notes' : 'Show my notes'} color={showNotes ? colors.primary : colors.textMuted} onPress={() => setShowNotes(!showNotes)} /> : null}
            {three ? <IconButton name="library-outline" label={showTools ? 'Hide the Bible and books' : 'Show the Bible and books'} color={showTools ? colors.primary : colors.textMuted} onPress={() => setShowTools(!showTools)} /> : null}
            <IconButton name="print-outline" label="Print, PDF or Word" color={colors.primary} onPress={() => router.push({ pathname: '/workshop/[id]/print', params: { id: p.id } })} />
            <IconButton name="easel-outline" label="Pulpit view" color={colors.primary} onPress={() => router.push({ pathname: '/workshop/[id]/pulpit', params: { id: p.id } })} />
          </Row>
        ),
      }}
    />
  );

  const panel = (children: ReactNode, style?: object) => (
    <ScrollView style={[{ backgroundColor: colors.card }, style]} contentContainerStyle={styles.panel} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );

  if (three) {
    return (
      <>
        {header}
        <View style={styles.row}>
          {showNotes ? panel(notes, { flex: 5, borderRightWidth: StyleSheet.hairlineWidth, borderColor: colors.border }) : null}
          <View style={{ flex: 9 }}>{editor}</View>
          {showTools ? panel(tools, { flex: 6, borderLeftWidth: StyleSheet.hairlineWidth, borderColor: colors.border }) : null}
        </View>
      </>
    );
  }
  if (two) {
    return (
      <>
        {header}
        <View style={styles.row}>
          <View style={{ flex: 3 }}>{editor}</View>
          <View style={{ flex: 2, borderLeftWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.card }}>
            <View style={{ padding: space.sm }}>
              <Segmented value={side} onChange={setSide} options={[{ value: 'notes', label: 'My notes' }, { value: 'tools', label: 'Bible & books' }]} />
            </View>
            {/* Both stay open, so a tool keeps its place when you look at your notes. */}
            <View style={{ flex: 1, display: side === 'notes' ? 'flex' : 'none' }}>{panel(notes, { flex: 1 })}</View>
            <View style={{ flex: 1, display: side === 'tools' ? 'flex' : 'none' }}>{panel(tools, { flex: 1 })}</View>
          </View>
        </View>
      </>
    );
  }
  return (
    <>
      {header}
      <View style={{ paddingHorizontal: space.md, paddingTop: space.sm, paddingBottom: space.xs }}>
        <Segmented value={tab} onChange={setTab} options={[{ value: 'write', label: 'Write' }, { value: 'notes', label: 'My notes' }, { value: 'tools', label: 'Bible & books' }]} />
      </View>
      <View style={{ flex: 1, display: tab === 'write' ? 'flex' : 'none' }}>{editor}</View>
      <View style={{ flex: 1, display: tab === 'notes' ? 'flex' : 'none' }}>{panel(notes, { flex: 1 })}</View>
      <View style={{ flex: 1, display: tab === 'tools' ? 'flex' : 'none' }}>{panel(tools, { flex: 1 })}</View>
    </>
  );
}

function Editor({ p, onChange, command }: { p: Prep; onChange: (html: string) => Promise<void>; command: EditorCommand | null }) {
  const { colors, isDark } = useTheme();
  // The manuscript as it was when the desk opened; the editor keeps it from then on.
  const [initial] = useState(() => p.manuscript || seedManuscript(p));
  return (
    <ManuscriptEditor
      initialHtml={initial}
      onChange={onChange}
      command={command}
      colors={{
        page: colors.background,
        paper: isDark ? colors.card : '#FFFFFF',
        text: colors.text,
        muted: colors.textMuted,
        border: colors.border,
        accent: colors.accent,
        button: colors.card,
        active: colors.cardAlt,
      }}
      dom={{ style: { flex: 1 }, containerStyle: { flex: 1 }, keyboardDisplayRequiresUserAction: false, hideKeyboardAccessoryView: false }}
    />
  );
}

/** The preparation so far, each piece with a button to put it into the manuscript. */
function DeskNotes({ p, onInsert }: { p: Prep; onInsert: (html: string) => void }) {
  const { colors } = useTheme();
  const doc = compile(p);
  const outline = membersOutline(p);
  const piece = (key: string, label: string | null, text: string, html: string, quote?: string) => (
    <View key={key} style={[styles.piece, { borderColor: colors.border, backgroundColor: colors.background }]}>
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          {label ? <Txt variant="label">{label}</Txt> : null}
          <Txt selectable style={{ fontSize: 14, lineHeight: 20, fontStyle: quote ? 'italic' : 'normal' }}>{text}</Txt>
          {quote ? <Txt variant="small">— {quote}</Txt> : null}
        </View>
        <Pressable onPress={() => onInsert(html)} accessibilityRole="button" accessibilityLabel="Put this in the manuscript" hitSlop={8} style={{ padding: 4 }}>
          <Icon name="arrow-redo-outline" size={18} color={colors.primary} />
        </Pressable>
      </Row>
    </View>
  );
  return (
    <View>
      <Txt variant="label" color={colors.accent}>My notes</Txt>
      <Txt variant="small" style={{ marginBottom: space.md }}>Tap the arrow beside a note to put it into the manuscript where the cursor is.</Txt>
      {outline ? piece('outline', 'Outline', outline, textHtml(outline)) : null}
      {!doc.phases.length ? <Txt variant="muted">Nothing in the preparation yet. Work through the steps and it gathers here.</Txt> : null}
      {doc.phases.map((ph) => (
        <View key={ph.title} style={{ marginTop: space.md }}>
          <Txt variant="h3">{ph.title}</Txt>
          {ph.steps.map((s) => (
            <View key={s.step.n} style={{ marginTop: space.sm }}>
              <Txt variant="small" style={{ fontWeight: '700' }}>Step {s.step.n}. {s.step.title}</Txt>
              {s.fields.map((f) => piece(`${s.step.n}:${f.label}`, f.label, f.text, textHtml(f.text)))}
              {s.clips.map((c, i) => piece(`${s.step.n}:c${i}`, null, c.text, quoteHtml(c.text, c.source), c.source))}
              {s.transcripts.map((t, i) => piece(`${s.step.n}:t${i}`, 'From handwritten notes', t, textHtml(t)))}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row' },
  panel: { padding: space.lg, paddingBottom: space.xxl * 2 },
  piece: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: space.sm, marginTop: space.xs },
});
