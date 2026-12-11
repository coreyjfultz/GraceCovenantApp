import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HIGHLIGHT_COLORS, type HighlightColor } from '@/lib/bible/state';
import { fonts, radius, space, useReaderTheme, useTheme } from '@/lib/theme';

import { Button, IconButton, Txt } from '../ui';

export type Chosen = { start: number; end: number; quote: string };
type Existing = { key: string; start: number; end: number; color: HighlightColor };

const COLORS: HighlightColor[] = ['gold', 'green', 'blue', 'rose'];

/**
 * Choose some words in a paragraph of a book or devotional: tap the first word, then the last.
 * Then highlight them, write a note on just those words, copy, share or clip them.
 */
export function WordPicker({
  visible, text, existing, clipLabel, onHighlight, onRemove, onNote, onCopy, onShare, onClip, onClose,
}: {
  visible: boolean;
  text: string;
  existing: Existing[];
  clipLabel?: string | null;
  onHighlight: (c: Chosen, color: HighlightColor) => void;
  onRemove: (keys: string[]) => void;
  onNote: (c: Chosen) => void;
  onCopy: (c: Chosen) => void;
  onShare: (c: Chosen) => void;
  onClip: (c: Chosen) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const reader = useReaderTheme();
  const dark = reader.name === 'night';
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();

  // Each word and where it is in the paragraph.
  const words = useMemo(() => [...text.matchAll(/\S+/g)].map((m) => ({ start: m.index ?? 0, end: (m.index ?? 0) + m[0].length })), [text]);
  const [a, setA] = useState<number | null>(null);
  const [b, setB] = useState<number | null>(null);
  // Start afresh for each paragraph.
  useEffect(() => {
    setA(null);
    setB(null);
  }, [visible, text]);

  const tap = (k: number) => {
    if (a == null || a !== b) {
      setA(k);
      setB(k);
    } else setB(k);
  };
  const lo = a == null || b == null || Math.max(a, b) >= words.length ? null : Math.min(a, b);
  const hi = lo == null || a == null || b == null ? null : Math.max(a, b);
  const chosen: Chosen | null =
    lo == null || hi == null ? null : { start: words[lo].start, end: words[hi].end, quote: text.slice(words[lo].start, words[hi].end) };
  const overlapping = chosen ? existing.filter((h) => h.start < chosen.end && h.end > chosen.start) : [];

  const colorAt = (pos: number) => {
    const h = [...existing].reverse().find((x) => x.start <= pos && x.end > pos);
    return h ? HIGHLIGHT_COLORS[h.color][dark ? 'dark' : 'light'] : undefined;
  };

  const hint =
    a == null ? 'Tap the first word, then the last.' : a === b ? 'Now tap the last word, or use this one word.' : 'Tap any word to start again.';

  // The paragraph, word by word, keeping its spacing.
  const runs: React.ReactNode[] = [];
  let at = 0;
  words.forEach((w, k) => {
    const inChosen = lo != null && hi != null && k >= lo && k <= hi;
    if (w.start > at) {
      // The space between two chosen (or highlighted) words is shaded with them.
      const between = lo != null && hi != null && k > lo && k <= hi;
      const bg = between ? reader.colors.selection : k > 0 && colorAt(at) && colorAt(at) === colorAt(w.start) ? colorAt(at) : undefined;
      runs.push(bg ? <Text key={`g${k}`} style={{ backgroundColor: bg }}>{text.slice(at, w.start)}</Text> : text.slice(at, w.start));
    }
    runs.push(
      <Text
        key={k}
        onPress={() => tap(k)}
        style={{ backgroundColor: inChosen ? reader.colors.selection : colorAt(w.start), textDecorationLine: inChosen ? 'underline' : 'none', textDecorationColor: reader.colors.verseNum }}>
        {text.slice(w.start, w.end)}
      </Text>,
    );
    at = w.end;
  });
  if (at < text.length) runs.push(text.slice(at));

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { backgroundColor: colors.background, paddingBottom: insets.bottom + space.lg }]}>
        <View style={styles.header}>
          <Txt variant="h2" style={{ flex: 1 }}>Choose words</Txt>
          <IconButton name="close" label="Close" onPress={onClose} />
        </View>
        <Txt variant="muted" style={{ marginBottom: space.sm }}>{hint}</Txt>
        <ScrollView style={{ maxHeight: height * 0.42, borderRadius: radius.md, backgroundColor: reader.colors.background }} contentContainerStyle={{ padding: space.md }}>
          <Text style={{ fontFamily: fonts.serif, fontSize: Math.max(18, reader.fontSize * 0.9), lineHeight: Math.max(18, reader.fontSize * 0.9) * 1.6, color: reader.colors.text }}>{runs}</Text>
        </ScrollView>
        <View style={styles.row}>
          <Button small variant="ghost" title="The whole paragraph" onPress={() => { setA(0); setB(words.length - 1); }} />
        </View>
        {chosen ? (
          <>
            <View style={[styles.row, { alignItems: 'center' }]}>
              <Txt style={{ fontWeight: '700', marginRight: space.sm }}>Highlight</Txt>
              {COLORS.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => onHighlight(chosen, c)}
                  accessibilityRole="button"
                  accessibilityLabel={`Highlight ${c}`}
                  style={[styles.swatch, { backgroundColor: HIGHLIGHT_COLORS[c][dark ? 'dark' : 'light'], borderColor: colors.border }]}
                />
              ))}
              {overlapping.length ? (
                <Button small variant="ghost" icon="trash-outline" title="Remove highlight" onPress={() => onRemove(overlapping.map((h) => h.key))} />
              ) : null}
            </View>
            <View style={styles.row}>
              <Button small icon="create-outline" title="Write a note on these words" onPress={() => onNote(chosen)} />
              {clipLabel ? <Button small variant="secondary" icon="document-attach-outline" title={clipLabel} onPress={() => onClip(chosen)} /> : null}
              <Button small variant="secondary" icon="copy-outline" title="Copy" onPress={() => onCopy(chosen)} />
              <Button small variant="secondary" icon="share-outline" title="Share" onPress={() => onShare(chosen)} />
            </View>
          </>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: space.lg, width: '100%', maxWidth: 680, alignSelf: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space.xs },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  swatch: { width: 34, height: 34, borderRadius: 17, borderWidth: StyleSheet.hairlineWidth },
});
