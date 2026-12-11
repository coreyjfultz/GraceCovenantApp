/**
 * A Bible study: your questions and answers, the Bible, a commentary and the other study tools,
 * side by side on a computer or a tablet (up to three at once, you choose which), one at a time
 * on a phone. Clips from any of them, or from anywhere in the app, go into the study.
 */
import * as Clipboard from 'expo-clipboard';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, Share, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { KeyboardScroll } from '@/components/KeyboardScroll';

import { BiblePane } from '@/components/study/BiblePane';
import { CommentaryPane } from '@/components/study/CommentaryPane';
import { StudyPane } from '@/components/study/StudyPane';
import { ToolsPanel, type OnClip } from '@/components/workshop/ToolsPanel';
import { Button, Chip, Empty, Icon, IconButton, Loading, Row, Segmented, Txt, type IconName } from '@/components/ui';
import { confirm, notify } from '@/lib/dialogs';
import { useStoredState } from '@/lib/storage';
import { QUESTIONS, studyLabel, studyPassage, useStudies, type Study } from '@/lib/studies';
import { space, useTheme } from '@/lib/theme';
import { openClipSheet, useWorkOnStudy } from '@/lib/workshop/clipping';

type Pane = 'study' | 'bible' | 'commentary' | 'tools';
const PANES: { id: Pane; label: string; icon: IconName }[] = [
  { id: 'study', label: 'My study', icon: 'create-outline' },
  { id: 'bible', label: 'Bible', icon: 'book-outline' },
  { id: 'commentary', label: 'Commentary', icon: 'library-outline' },
  { id: 'tools', label: 'More tools', icon: 'construct-outline' },
];
const ORDER = PANES.map((p) => p.id);
/** What shows at first, by how many fit side by side. */
const DEFAULTS: Record<number, Pane[]> = { 1: ['study'], 2: ['bible', 'commentary'], 3: ['study', 'bible', 'commentary'] };

export default function StudyScreen() {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StudyView />
    </View>
  );
}

function StudyView() {
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { byId, ready, update, remove } = useStudies();
  const s = byId[id];
  const live = s && !s.deleted ? s : null;
  const { width } = useWindowDimensions();
  const cols = width >= 1200 ? 3 : width >= 720 ? 2 : 1;
  const label = live ? studyLabel(live) : '';
  // Clips from anywhere in the app come to this study, under the question last written in.
  const active = useWorkOnStudy(live?.id ?? null, label);
  const [chosen, setChosen] = useStoredState<Record<string, Pane[]>>('study-panes', {});
  const shown = (chosen[cols] ?? DEFAULTS[cols]).slice(0, cols);
  const visible = ORDER.filter((p) => shown.includes(p));

  const onClip: OnClip = useCallback(
    (text, source, from) => {
      if (live) openClipSheet({ text, source, from, study: active ?? { studyId: live.id, q: 'notes', label } });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [live?.id, active?.q, label],
  );

  if (!ready) return <Loading />;
  const passage = live ? studyPassage(live) : null;
  if (!live || !passage) return <Empty icon="book-outline" title="Study not found" action={<Button title="All my studies" onPress={() => router.replace('/study')} />} />;

  const toggle = (p: Pane) => {
    let next: Pane[];
    if (cols === 1) next = [p];
    else if (shown.includes(p)) next = shown.length > 1 ? shown.filter((x) => x !== p) : shown;
    else if (shown.length < cols) next = [...shown, p];
    else {
      // The pane shown longest makes room, but your own study stays unless you close it.
      const out = shown.find((x) => x !== 'study') ?? shown[0];
      next = [...shown.filter((x) => x !== out), p];
    }
    setChosen((c) => ({ ...c, [cols]: next }));
  };

  const pane = (p: Pane) =>
    p === 'study' ? (
      <View style={{ gap: space.lg }}>
        <TitleField s={live} onChange={(title) => update(live.id, (x) => ({ ...x, title }))} />
        <StudyPane studyId={live.id} />
      </View>
    ) : p === 'bible' ? (
      <BiblePane passage={passage} onClip={onClip} />
    ) : p === 'commentary' ? (
      <CommentaryPane passage={passage} onClip={onClip} />
    ) : (
      <ToolsPanel passage={passage} exclude={['text', 'context', 'commentary', 'claude']} onClip={onClip} />
    );

  return (
    <>
      <Stack.Screen
        options={{
          title: live.passage,
          headerRight: () => (
            <Row gap={0}>
              <IconButton name={Platform.OS === 'ios' ? 'share-outline' : 'share-social-outline'} label="Share or copy my study" onPress={() => shareStudy(live)} />
              <IconButton
                name="trash-outline"
                label="Delete this study"
                onPress={async () => {
                  if (!(await confirm('Delete this study?', 'Your answers and clips for it will be deleted on all your devices.', 'Delete', true))) return;
                  await remove(live.id);
                  router.back();
                }}
              />
            </Row>
          ),
        }}
      />
      <View style={[styles.bar, { borderColor: colors.border }]}>
        {cols === 1 ? (
          <Segmented value={visible[0]} onChange={toggle} options={PANES.map((p) => ({ value: p.id, label: p.id === 'tools' ? 'Tools' : p.label }))} />
        ) : (
          <Row wrap gap={6} style={{ alignItems: 'center' }}>
            {PANES.map((p) => (
              <Chip key={p.id} icon={p.icon} label={p.label} selected={shown.includes(p.id)} onPress={() => toggle(p.id)} />
            ))}
            <Txt variant="small" style={{ marginLeft: space.sm }}>Choose up to {cols} to see side by side.</Txt>
          </Row>
        )}
      </View>
      <View style={styles.cols}>
        {visible.map((p, i) => (
          <View key={p} style={{ flex: 1, flexDirection: 'row' }}>
            {i ? <View style={[styles.divider, { backgroundColor: colors.border }]} /> : null}
            <KeyboardScroll style={{ flex: 1 }} contentContainerStyle={[styles.col, cols === 1 && styles.narrow]} keyboardShouldPersistTaps="handled">
              {cols > 1 ? (
                <View style={styles.paneHead}>
                  <Icon name={PANES.find((x) => x.id === p)!.icon} size={14} color={colors.accent} />
                  <Txt variant="label" color={colors.accent}>{PANES.find((x) => x.id === p)!.label}</Txt>
                </View>
              ) : null}
              {pane(p)}
            </KeyboardScroll>
          </View>
        ))}
      </View>
    </>
  );
}

function TitleField({ s, onChange }: { s: Study; onChange: (title: string) => void }) {
  const { colors } = useTheme();
  const [title, setTitle] = useState(s.title);
  const save = () => title.trim() !== s.title && onChange(title.trim());
  return (
    <View style={[styles.titleRow, { borderColor: colors.border }]}>
      <TextInput
        value={title}
        onChangeText={setTitle}
        onBlur={save}
        onSubmitEditing={save}
        returnKeyType="done"
        placeholder={`Study of ${s.passage}`}
        placeholderTextColor={colors.textMuted}
        style={[styles.title, { color: colors.text }]}
        accessibilityLabel="Title of this study"
      />
      <Icon name="pencil-outline" size={16} color={colors.textMuted} />
    </View>
  );
}

/** The study as plain text, to share or keep. */
function studyText(s: Study) {
  const parts = [studyLabel(s), s.title ? s.passage : ''].filter(Boolean);
  for (const q of QUESTIONS) {
    const a = s.answers[q.id]?.trim();
    const clips = s.clips.filter((c) => c.q === q.id);
    if (!a && !clips.length) continue;
    parts.push('', q.title, ...(a ? [a] : []), ...clips.map((c) => `“${c.text}” (${c.source})`));
  }
  return parts.join('\n');
}

async function shareStudy(s: Study) {
  const text = studyText(s);
  if (Platform.OS === 'web') {
    await Clipboard.setStringAsync(text);
    notify('Copied', 'Your study is copied. Paste it into an email, a document or a message.');
    return;
  }
  Share.share({ message: text }).catch(() => {});
}

const styles = StyleSheet.create({
  bar: { paddingHorizontal: space.lg, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  cols: { flex: 1, flexDirection: 'row', width: '100%', maxWidth: 1800, alignSelf: 'center' },
  col: { padding: space.lg, paddingBottom: space.xxl * 3 },
  narrow: { maxWidth: 760, width: '100%', alignSelf: 'center' },
  divider: { width: StyleSheet.hairlineWidth },
  paneHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: space.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { flex: 1, fontSize: 20, fontWeight: '600', paddingVertical: 6 },
});
