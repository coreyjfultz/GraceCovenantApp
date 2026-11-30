import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatReference } from '@/lib/bible/books';
import { bestEntryFor, commentariesFor, devotionalsFor, loadCommentaryBook, type CommentaryEntry, type DevotionalRef } from '@/lib/commentaries';
import { getDevotionalMeta } from '@/lib/devotionals';
import { MONTHS } from '@/lib/format';
import type { VerseNote } from '@/lib/notes';
import { fonts, radius, space, useTheme } from '@/lib/theme';

import { blockText } from './reader/Blocks';
import { Icon, IconButton, Txt } from './ui';

type Passage = { book: string; chapter: number; verse: number; endVerse?: number };
type Found = { id: string; name: string; entry: CommentaryEntry | null };

/** The commentator's own words: skip quoted Scripture at the top of a section. */
const preview = (e: CommentaryEntry) => {
  const own = e.blocks.filter((b) => typeof b === 'string' || (b.t !== 'q' && b.t !== 'sig' && b.t !== 'h'));
  return (own.length ? own : e.blocks).map(blockText).join(' ');
};

const rangeLabel = (book: string, e: CommentaryEntry) =>
  formatReference({ book, chapter: e.chapter, verse: e.verse, endVerse: e.endChapter ? undefined : e.endVerse, endChapter: e.endChapter });

/**
 * "Study this verse": what the commentaries say, devotional readings on the verse,
 * and your own notes — opened from a verse in the Bible reader.
 */
export function StudySheet({ passage, notes, onClose }: { passage: Passage | null; notes: VerseNote[]; onClose: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [found, setFound] = useState<Found[] | null>(null);
  const [devos, setDevos] = useState<DevotionalRef[] | null>(null);

  useEffect(() => {
    if (!passage) return;
    let alive = true;
    setFound(null);
    setDevos(null);
    const { book, chapter, verse, endVerse } = passage;
    Promise.all(
      commentariesFor(book).map(async (c) => {
        const cb = await loadCommentaryBook(c.id, book).catch(() => null);
        return { id: c.id, name: c.shortTitle || c.author, entry: cb ? bestEntryFor(cb, chapter, verse, endVerse) : null };
      }),
    ).then((r) => alive && setFound(r));
    devotionalsFor(book, chapter, verse, endVerse).then((r) => alive && setDevos(r), () => alive && setDevos([]));
    return () => {
      alive = false;
    };
  }, [passage]);

  if (!passage) return null;
  const title = formatReference(passage);
  const go = (fn: () => void) => {
    onClose();
    setTimeout(fn, 50);
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { backgroundColor: colors.background, paddingBottom: insets.bottom + space.lg }]}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Txt variant="label" color={colors.accent}>Study</Txt>
            <Txt variant="h2" style={{ fontFamily: fonts.serif }}>{title}</Txt>
          </View>
          <IconButton name="close" label="Close" onPress={onClose} />
        </View>
        <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ gap: space.sm, paddingBottom: space.sm }}>
          <Txt variant="label" style={styles.section}>Commentaries</Txt>
          {!found ? <ActivityIndicator color={colors.primary} /> : null}
          {found && !found.length ? <Txt variant="muted">No commentaries on this book yet.</Txt> : null}
          {found?.map((f) =>
            f.entry ? (
              <Pressable
                key={f.id}
                onPress={() => go(() => router.push({ pathname: '/commentary/[id]', params: { id: f.id, book: passage.book, chapter: String(passage.chapter), verse: String(passage.verse) } }))}
                style={({ pressed }) => [styles.card, { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.85 : 1 }]}>
                <View style={styles.cardHead}>
                  <Icon name="library-outline" size={15} color={colors.accent} />
                  <Txt variant="h3" style={{ flex: 1 }}>{f.name}</Txt>
                  <Txt variant="small">{rangeLabel(passage.book, f.entry)}</Txt>
                  <Icon name="chevron-forward" size={16} color={colors.textMuted} />
                </View>
                <Txt variant="muted" numberOfLines={3} style={{ fontFamily: fonts.serif }}>{preview(f.entry)}</Txt>
              </Pressable>
            ) : (
              <View key={f.id} style={[styles.card, { borderColor: colors.border, opacity: 0.6 }]}>
                <Txt variant="small">{f.name} — no comment on this verse</Txt>
              </View>
            ),
          )}

          {devos?.length ? (
            <>
              <Txt variant="label" style={styles.section}>Devotional readings on this verse</Txt>
              {devos.map((d, i) => {
                const meta = getDevotionalMeta(d.d);
                const date = `${new Date().getFullYear()}-${String(d.m).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;
                return (
                  <Pressable
                    key={i}
                    onPress={() => go(() => router.push({ pathname: '/devotional/[id]', params: { id: d.d, date, period: d.p } }))}
                    style={({ pressed }) => [styles.card, { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.85 : 1 }]}>
                    <View style={styles.cardHead}>
                      <Icon name={d.p === 'evening' ? 'moon-outline' : 'sunny-outline'} size={15} color={colors.accent} />
                      <Txt variant="h3" style={{ flex: 1 }}>{meta?.author ?? d.d}</Txt>
                      <Txt variant="small">{MONTHS[d.m - 1].slice(0, 3)} {d.day} · {d.p}</Txt>
                      <Icon name="chevron-forward" size={16} color={colors.textMuted} />
                    </View>
                    <Txt variant="small" style={{ fontFamily: fonts.serif, fontStyle: 'italic' }} numberOfLines={2}>“{d.s}”</Txt>
                  </Pressable>
                );
              })}
            </>
          ) : null}

          {notes.length ? (
            <>
              <Txt variant="label" style={styles.section}>My notes</Txt>
              {notes.map((n, i) => (
                <Pressable
                  key={i}
                  onPress={() => go(() => router.push({ pathname: '/notes/[id]', params: { id: n.note.id } }))}
                  style={({ pressed }) => [styles.card, { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.85 : 1 }]}>
                  <View style={styles.cardHead}>
                    <Icon name="create-outline" size={15} color={colors.accent} />
                    <Txt variant="h3" style={{ flex: 1 }} numberOfLines={1}>{n.link.label ?? (n.note.title || 'My note')}</Txt>
                  </View>
                  <Txt variant="muted" numberOfLines={2}>{n.link.text}</Txt>
                </Pressable>
              ))}
            </>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: space.lg, width: '100%', maxWidth: 640, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: space.sm },
  section: { marginTop: space.sm },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: space.md, gap: 4 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
