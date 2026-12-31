import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';

import { Blocks } from '@/components/reader/Blocks';
import { useParagraphNotes } from '@/components/reader/ParagraphNotes';
import { BAR_ROOM, useListening } from '@/components/reader/ReadAloud';
import { ReaderSettings } from '@/components/reader/ReaderSettings';
import { Empty, Icon, Row } from '@/components/ui';
import { RemoteGate } from '@/components/RemoteGate';
import { bookSource, getCatalogEntry, useBook, useBookProgress } from '@/lib/library';
import type { NoteLocation } from '@/lib/notes';
import { setReadAloudAdvance, type Reading } from '@/lib/readAloud';
import { fonts, radius, space, useReaderTheme, useTheme } from '@/lib/theme';

export default function ChapterReader() {
  // Remounting the reader retries a download that failed (e.g. while offline).
  const [attempt, setAttempt] = useState(0);
  return <Reader key={attempt} retry={() => setAttempt((n) => n + 1)} />;
}

function Reader({ retry }: { retry: () => void }) {
  const { id, chapter: chapterParam, block: blockParam } = useLocalSearchParams<{ id: string; chapter: string; block?: string }>();
  const chapter = Number(chapterParam ?? 0);
  const initialBlock = blockParam != null ? Number(blockParam) : null;
  const { value: book, error } = useBook(id);
  const { colors: app } = useTheme();
  const { colors, fontSize } = useReaderTheme();
  const [progress, setProgress, loaded] = useBookProgress();
  const [settings, setSettings] = useState(false);
  const [pct, setPct] = useState(0);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const restored = useRef(false);
  const lastSave = useRef(0);

  const ch = book?.chapters[chapter];

  const reading = useMemo<Reading>(() => ({ kind: 'book', id, chapter }), [id, chapter]);
  const listening = useListening(reading, scrollRef);
  const { play } = listening;
  // When the reading moves on to the next chapter, the page turns with it (if it was showing it).
  useFocusEffect(
    useCallback(() => {
      setReadAloudAdvance((from, to) => {
        if (from.kind === 'book' && to.kind === 'book' && from.id === id && from.chapter === chapter) router.replace({ pathname: '/library/[id]/[chapter]', params: { id, chapter: String(to.chapter) } });
      });
      return () => setReadAloudAdvance(null);
    }, [id, chapter]),
  );

  const notes = useParagraphNotes({
    blocks: ch?.blocks,
    match: useCallback((loc: NoteLocation) => loc.type === 'book' && loc.bookId === id && loc.chapter === chapter, [id, chapter]),
    locate: (block, quote) => ({ type: 'book', bookId: id, bookTitle: book?.title ?? '', author: book?.author ?? '', chapter, chapterTitle: ch?.title ?? '', block, quote }),
    citation: `— ${book?.author ?? ''}, ${book?.title ?? ''}`,
    scrollRef,
    initialBlock,
    onListen: play ? (block) => play({ block }) : null,
    lift: listening.open ? 116 : 0,
  });

  // Restore where the reader left off in this chapter.
  useEffect(() => {
    if (!loaded || restored.current || !ch) return;
    restored.current = true;
    const p = progress[id];
    const offset = p && p.chapter === chapter ? p.offset : 0;
    // Arriving from a note scrolls to its paragraph instead.
    if (offset > 0 && initialBlock == null) setTimeout(() => scrollRef.current?.scrollTo({ y: offset, animated: false }), 150);
    setProgress((all) => ({ ...all, [id]: { chapter, offset, updatedAt: new Date().toISOString() } }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, ch]);

  if (book === undefined)
    return (
      <>
        <Stack.Screen options={{ title: getCatalogEntry(id)?.title ?? 'Library' }} />
        <RemoteGate src={bookSource(id)} error={error} onRetry={retry} />
      </>
    );
  if (!book || !ch) return <Empty title="Chapter not found" />;
  const total = book.chapters.length;
  const go = (n: number) => router.replace({ pathname: '/library/[id]/[chapter]', params: { id, chapter: String(n) } });

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen
        options={{
          title: book.title,
          headerRight: () => (
            <Row gap={0}>
              {listening.button}
              <Pressable onPress={() => setSettings(true)} style={{ padding: 6 }} accessibilityLabel="Reading settings">
                <Text style={{ fontFamily: fonts.serif, fontSize: 20, color: app.primary }}>Aa</Text>
              </Pressable>
            </Row>
          ),
        }}
      />
      <ScrollView
        ref={scrollRef}
        scrollEventThrottle={250}
        onLayout={listening.onLayout}
        onScroll={(e) => {
          listening.onScroll(e);
          const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
          const max = Math.max(1, contentSize.height - layoutMeasurement.height);
          setPct(Math.min(1, contentOffset.y / max));
          const now = Date.now();
          if (now - lastSave.current > 1500) {
            lastSave.current = now;
            setProgress((all) => ({ ...all, [id]: { chapter, offset: contentOffset.y, updatedAt: new Date().toISOString() } }));
          }
        }}
        contentContainerStyle={[styles.page, listening.open ? { paddingBottom: BAR_ROOM } : null]}>
        <View style={styles.column}>
          <Text style={[styles.kicker, { color: colors.muted }]}>{book.author}</Text>
          <Text style={[styles.title, { color: colors.text, fontSize: fontSize * 1.45, lineHeight: fontSize * 1.9 }]}>{ch.title}</Text>
          <View style={[styles.rule, { backgroundColor: colors.verseNum }]} />
          <View onLayout={(e) => { notes.onContainerLayout(e); listening.onContainerLayout(e); }}>
            <Blocks blocks={ch.blocks} {...notes.blockProps} reading={listening.block} onBlockLayout={(i, y, h) => { notes.blockProps.onBlockLayout(i, y); listening.onBlockLayout(i, y, h); }} />
          </View>
          <View style={styles.nav}>
            {chapter > 0 ? (
              <Pressable onPress={() => go(chapter - 1)} style={[styles.navBtn, { borderColor: app.border }]}>
                <Icon name="chevron-back" size={18} color={colors.text} />
                <Text style={{ color: colors.text }}>Previous</Text>
              </Pressable>
            ) : <View />}
            {chapter < total - 1 ? (
              <Pressable onPress={() => go(chapter + 1)} style={[styles.navBtn, { borderColor: app.border }]}>
                <Text style={{ color: colors.text }}>Next</Text>
                <Icon name="chevron-forward" size={18} color={colors.text} />
              </Pressable>
            ) : (
              <Text style={{ color: colors.muted, fontFamily: fonts.serif, fontStyle: 'italic' }}>The End</Text>
            )}
          </View>
        </View>
      </ScrollView>
      <Pressable onPress={() => router.push({ pathname: '/library/[id]', params: { id } })} style={[styles.footer, { backgroundColor: colors.background, borderTopColor: app.border }]}>
        <View style={[styles.track, { backgroundColor: app.border }]}>
          <View style={{ width: `${((chapter + pct) / total) * 100}%`, height: 3, backgroundColor: colors.verseNum, borderRadius: 2 }} />
        </View>
        <Text style={{ color: colors.muted, fontSize: 12 }}>
          {chapter + 1} of {total} · {Math.round(((chapter + pct) / total) * 100)}%
        </Text>
      </Pressable>
      {listening.bar(58)}
      {notes.overlay}
      <ReaderSettings visible={settings} onClose={() => setSettings(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, paddingTop: space.xl, paddingBottom: 60 },
  column: { width: '100%', maxWidth: 680, alignSelf: 'center' },
  kicker: { fontFamily: fonts.serif, fontSize: 13, letterSpacing: 1.5, textTransform: 'uppercase', textAlign: 'center' },
  title: { fontFamily: fonts.serif, fontWeight: '600', textAlign: 'center', marginTop: space.sm },
  rule: { width: 40, height: 2, alignSelf: 'center', marginVertical: space.xl, opacity: 0.6, borderRadius: 1 },
  nav: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: space.xxl },
  navBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: radius.pill, paddingVertical: 10, paddingHorizontal: 16 },
  footer: { paddingHorizontal: space.xl, paddingTop: 8, paddingBottom: 14, borderTopWidth: StyleSheet.hairlineWidth, alignItems: 'center', gap: 6 },
  track: { width: '100%', maxWidth: 680, height: 3, borderRadius: 2, overflow: 'hidden' },
});
