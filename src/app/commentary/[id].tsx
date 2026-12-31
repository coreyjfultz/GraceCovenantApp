import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';

import { PassageChip } from '@/components/Outline';
import { Blocks, blockText, type Span } from '@/components/reader/Blocks';
import { useParagraphNotes } from '@/components/reader/ParagraphNotes';
import { ReaderSettings } from '@/components/reader/ReaderSettings';
import { Chip, Empty, Icon, IconButton, Row, Txt } from '@/components/ui';
import { BOOKS, formatReference, getBook } from '@/lib/bible/books';
import { getChapter } from '@/lib/bible/source';
import { bestEntryFor, chapterEntries, chaptersWithComment, commentariesFor, commentarySource, getCommentary, useCommentaryBook, type CommentaryEntry } from '@/lib/commentaries';
import { RemoteGate } from '@/components/RemoteGate';
import { fonts, radius, space, useReaderTheme, useTheme } from '@/lib/theme';
import type { NoteLocation } from '@/lib/notes';
import { useAsync } from '@/lib/useAsync';

// Paragraphs on a commentary page are numbered section × 10000 + paragraph.
const SECTION = 10000;

const covers = (e: CommentaryEntry, chapter: number, verse: number) =>
  e.verse > 0 &&
  (e.chapter < chapter || (e.chapter === chapter && e.verse <= verse)) &&
  ((e.endChapter ?? e.chapter) > chapter || ((e.endChapter ?? e.chapter) === chapter && (e.endVerse ?? e.verse) >= verse));

export default function CommentaryScreen() {
  const params = useLocalSearchParams<{ id: string; book?: string; chapter?: string; verse?: string; block?: string }>();
  const meta = getCommentary(params.id);
  const { colors: app } = useTheme();
  const [settings, setSettings] = useState(false);
  const [attempt, setAttempt] = useState(0); // remounting the chapter view retries a failed download
  if (!meta) return <Empty title="Commentary not found" />;

  return (
    <View style={{ flex: 1, backgroundColor: app.background }}>
      <Stack.Screen
        options={{
          title: meta.shortTitle || meta.author,
          headerRight: () => (
            <Pressable onPress={() => setSettings(true)} style={{ padding: 6 }} accessibilityLabel="Reading settings">
              <Text style={{ fontFamily: fonts.serif, fontSize: 20, color: app.primary }}>Aa</Text>
            </Pressable>
          ),
        }}
      />
      {params.book ? (
        <ChapterView
          key={`${params.id}:${params.book}:${attempt}`}
          retry={() => setAttempt((n) => n + 1)}
          id={params.id}
          book={params.book}
          chapterParam={params.chapter}
          verseParam={params.verse}
          blockParam={params.block}
        />
      ) : (
        <BookList id={params.id} />
      )}
      <ReaderSettings visible={settings} onClose={() => setSettings(false)} />
    </View>
  );
}

function BookList({ id }: { id: string }) {
  const meta = getCommentary(id)!;
  const { colors } = useTheme();
  const books = BOOKS.filter((b) => meta.books.includes(b.id));
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.column}>
        <Txt variant="label" style={{ textAlign: 'center' }}>
          {meta.author}
          {meta.year ? ` · ${meta.year}` : ''}
        </Txt>
        <Txt variant="display" style={{ textAlign: 'center', marginTop: 4 }}>
          {meta.title}
        </Txt>
        <Txt variant="muted" style={{ textAlign: 'center', marginTop: space.sm }}>
          {meta.description}
        </Txt>
        <Txt variant="small" style={{ textAlign: 'center', marginTop: space.sm }}>
          Tip: in the Bible, tap a verse and choose “Study” to open what {meta.shortTitle || meta.author} says about it.
        </Txt>
        {(['OT', 'NT'] as const).map((t) => {
          const list = books.filter((b) => b.testament === t);
          if (!list.length) return null;
          return (
            <View key={t} style={{ marginTop: space.xl }}>
              <Txt variant="label" style={{ marginBottom: space.sm }}>
                {t === 'OT' ? 'Old Testament' : 'New Testament'}
              </Txt>
              <View style={styles.bookGrid}>
                {list.map((b) => (
                  <Pressable
                    key={b.id}
                    onPress={() => router.setParams({ book: b.id, chapter: undefined, verse: undefined })}
                    style={({ pressed }) => [styles.bookCell, { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.8 : 1 }]}
                  >
                    <Text style={{ color: colors.text, fontWeight: '600', fontSize: 14 }} numberOfLines={1}>
                      {b.name}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

function ChapterView({
  retry,
  id,
  book,
  chapterParam,
  verseParam,
  blockParam,
}: {
  retry: () => void;
  id: string;
  book: string;
  chapterParam?: string;
  verseParam?: string;
  blockParam?: string;
}) {
  const { colors: app } = useTheme();
  const { colors, fontSize } = useReaderTheme();
  const { value: cb, error } = useCommentaryBook(id, book);
  const chapters = useMemo(() => (cb ? chaptersWithComment(cb) : []), [cb]);
  const chapter = chapterParam ? Number(chapterParam) : (chapters[0] ?? 1);
  const verse = verseParam ? Number(verseParam) : null;
  const entries = useMemo(() => (cb ? chapterEntries(cb, chapter) : []), [cb, chapter]);
  const kjv = useAsync(() => getChapter('kjv', book, chapter), [book, chapter]);
  const [picker, setPicker] = useState(false);
  const [flash, setFlash] = useState<number | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const entryY = useRef<Record<number, number>>({});
  const listY = useRef(0);
  const arrivedBlock = blockParam != null ? Number(blockParam) : null;
  const target = useMemo(() => {
    if (arrivedBlock != null) return Math.floor(arrivedBlock / SECTION);
    if (verse == null || !cb) return -1;
    const best = bestEntryFor(cb, chapter, verse);
    return best ? entries.indexOf(best) : entries.findIndex((e) => covers(e, chapter, verse));
  }, [cb, chapter, verse, entries, arrivedBlock]);
  const others = commentariesFor(book).filter((c) => c.id !== id);
  const meta = getCommentary(id);
  const entryRef = (e: CommentaryEntry) =>
    e.verse > 0
      ? formatReference({ book, chapter: e.chapter, verse: e.verse, endVerse: e.endChapter ? undefined : e.endVerse, endChapter: e.endChapter })
      : formatReference({ book, chapter });
  const notes = useParagraphNotes({
    textOf: (k) => {
      const b = entries[Math.floor(k / SECTION)]?.blocks[k % SECTION];
      return b ? blockText(b) : '';
    },
    match: useCallback(
      (loc: NoteLocation) => loc.type === 'commentary' && loc.commentaryId === id && loc.book === book && loc.chapter === chapter,
      [id, book, chapter],
    ),
    locate: (k, quote) => ({
      type: 'commentary',
      commentaryId: id,
      title: meta?.title ?? '',
      author: meta?.shortTitle || meta?.author || '',
      book,
      chapter,
      ref: entries[Math.floor(k / SECTION)] ? entryRef(entries[Math.floor(k / SECTION)]) : formatReference({ book, chapter }),
      block: k,
      quote,
    }),
    citation: `— ${meta?.author ?? ''}, ${meta?.title ?? ''}`,
    scrollRef,
  });
  const local = (i: number) => {
    const m = new Map<number, number>();
    notes.blockProps.marks.forEach((n, k) => Math.floor(k / SECTION) === i && m.set(k % SECTION, n));
    return m;
  };
  const localSpans = (i: number) => {
    const m = new Map<number, Span[]>();
    notes.blockProps.spans.forEach((s, k) => Math.floor(k / SECTION) === i && m.set(k % SECTION, s));
    return m;
  };
  const b = getBook(book);
  const name = `${b?.name === 'Psalms' ? 'Psalm' : b?.name} ${chapter}`;

  // Bring the comment on the chosen verse into view.
  const scrolled = useRef(false);
  const tryScroll = () => {
    if (scrolled.current || target < 0 || entryY.current[target] == null) return;
    scrolled.current = true;
    setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, listY.current + entryY.current[target] - 12), animated: true }), 200);
    setFlash(target);
  };
  useEffect(() => {
    if (flash == null) return;
    const t = setTimeout(() => setFlash(null), 2500);
    return () => clearTimeout(t);
  }, [flash]);

  const go = (c: number) => {
    scrolled.current = true;
    router.setParams({ chapter: String(c), verse: undefined });
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };
  const idx = chapters.indexOf(chapter);

  if (error || cb === undefined) return <RemoteGate src={commentarySource(id, book)} error={error} onRetry={retry} what="commentary" />;
  if (!cb) return <Empty title={`No commentary on ${b?.name ?? book}`} />;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView ref={scrollRef} contentContainerStyle={styles.page} style={{ backgroundColor: colors.background }}>
        <View style={styles.column}>
          {others.length ? (
            <Row wrap style={{ marginBottom: space.md, justifyContent: 'center' }}>
              <Txt variant="small">Compare:</Txt>
              {others.map((o) => (
                <Chip
                  key={o.id}
                  label={o.shortTitle || o.author}
                  onPress={() =>
                    router.replace({
                      pathname: '/commentary/[id]',
                      params: { id: o.id, book, chapter: String(chapter), ...(verse ? { verse: String(verse) } : {}) },
                    })
                  }
                />
              ))}
            </Row>
          ) : null}

          <Row style={{ justifyContent: 'space-between' }}>
            <IconButton name="chevron-back" label="Previous chapter" color={colors.text} onPress={() => idx > 0 && go(chapters[idx - 1])} />
            <Pressable onPress={() => setPicker((p) => !p)} style={{ alignItems: 'center', flex: 1 }} accessibilityLabel="Choose chapter">
              <Text style={[styles.kicker, { color: colors.muted }]}>{getCommentary(id)?.author}</Text>
              <Row gap={4}>
                <Text style={[styles.title, { color: colors.text, flexShrink: 1, textAlign: 'center' }]}>{name}</Text>
                <Icon name={picker ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />
              </Row>
            </Pressable>
            <IconButton name="chevron-forward" label="Next chapter" color={colors.text} onPress={() => idx < chapters.length - 1 && go(chapters[idx + 1])} />
          </Row>
          {picker ? (
            <View style={styles.chapterGrid}>
              {chapters.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => {
                    setPicker(false);
                    go(c);
                  }}
                  style={[styles.chapterCell, { backgroundColor: c === chapter ? app.primary : app.card, borderColor: app.border }]}
                >
                  <Text style={{ color: c === chapter ? app.primaryText : app.text, fontWeight: '600' }}>{c}</Text>
                </Pressable>
              ))}
              <Pressable
                onPress={() => router.setParams({ book: undefined, chapter: undefined, verse: undefined })}
                style={[styles.chapterCell, { width: 'auto', paddingHorizontal: 12, borderColor: app.border }]}
              >
                <Text style={{ color: app.primary, fontWeight: '600' }}>Other books</Text>
              </Pressable>
            </View>
          ) : null}
          <View style={{ alignItems: 'center', marginTop: space.sm }}>
            <PassageChip r={{ book, chapter }} />
          </View>
          <View style={[styles.rule, { backgroundColor: colors.verseNum }]} />

          {chapter === chapters[0] && cb.intro?.length ? (
            <View style={{ marginBottom: space.xl }}>
              <Text style={[styles.entryTitle, { color: colors.verseNum }]}>Introduction to {b?.name}</Text>
              <Blocks blocks={cb.intro} />
            </View>
          ) : null}

          {!entries.length ? <Empty title={`No comment on ${name}`} /> : null}
          <View
            onLayout={(e) => {
              listY.current = e.nativeEvent.layout.y;
              tryScroll();
            }}
          >
            {entries.map((e, i) => {
              const single = e.verse > 0 && (e.endVerse ?? e.verse) - e.verse < 3 && !e.endChapter && e.chapter === chapter;
              const text = single && kjv.data ? kjv.data.verses.slice(e.verse - 1, e.endVerse ?? e.verse).join(' ') : null;
              return (
                <View
                  key={i}
                  onLayout={(ev) => {
                    entryY.current[i] = ev.nativeEvent.layout.y;
                    if (i === target) tryScroll();
                  }}
                  style={[styles.entry, flash === i && arrivedBlock == null && { backgroundColor: colors.selection }]}
                >
                  <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                    <Text style={[styles.entryTitle, { color: colors.verseNum }]}>
                      {e.verse === 0
                        ? (e.title ?? 'Chapter introduction')
                        : (e.title ?? `Verse${e.endVerse && e.endVerse !== e.verse ? `s ${e.verse}–${e.endVerse}` : ` ${e.verse}`}`)}
                    </Text>
                    {e.verse > 0 ? (
                      <PassageChip
                        r={{ book, chapter: e.chapter, verse: e.verse, endVerse: e.endChapter ? undefined : e.endVerse, endChapter: e.endChapter }}
                      />
                    ) : null}
                  </Row>
                  {text ? (
                    <Text
                      style={{
                        fontFamily: fonts.serif,
                        fontStyle: 'italic',
                        color: colors.muted,
                        fontSize: fontSize * 0.92,
                        lineHeight: fontSize * 1.4,
                        marginBottom: fontSize * 0.6,
                      }}
                    >
                      {text}
                    </Text>
                  ) : null}
                  <Blocks
                    blocks={e.blocks}
                    marks={local(i)}
                    spans={localSpans(i)}
                    selected={
                      notes.blockProps.selected != null && Math.floor(notes.blockProps.selected / SECTION) === i ? notes.blockProps.selected % SECTION : null
                    }
                    flash={flash === i && arrivedBlock != null && Math.floor(arrivedBlock / SECTION) === i ? arrivedBlock % SECTION : null}
                    onPressBlock={(b) => notes.blockProps.onPressBlock(i * SECTION + b)}
                    onPressMark={(b) => notes.blockProps.onPressMark(i * SECTION + b)}
                  />
                </View>
              );
            })}
          </View>

          <Row style={{ justifyContent: 'space-between', marginTop: space.xl }}>
            {idx > 0 ? (
              <Chip icon="chevron-back" label={`${b?.name === 'Psalms' ? 'Psalm' : b?.name} ${chapters[idx - 1]}`} onPress={() => go(chapters[idx - 1])} />
            ) : (
              <View />
            )}
            {idx < chapters.length - 1 ? (
              <Chip icon="chevron-forward" label={`${b?.name === 'Psalms' ? 'Psalm' : b?.name} ${chapters[idx + 1]}`} onPress={() => go(chapters[idx + 1])} />
            ) : (
              <View />
            )}
          </Row>
          <Txt variant="small" style={{ textAlign: 'center', marginTop: space.xl }}>
            Public domain · {getCommentary(id)?.title}
          </Txt>
        </View>
      </ScrollView>
      {notes.overlay}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: 80 },
  column: { width: '100%', maxWidth: 680, alignSelf: 'center' },
  kicker: { fontFamily: fonts.serif, fontSize: 12, letterSpacing: 1.5, textTransform: 'uppercase' },
  title: { fontFamily: fonts.serif, fontSize: 26, fontWeight: '600' },
  rule: { width: 40, height: 2, alignSelf: 'center', marginVertical: space.lg, opacity: 0.6, borderRadius: 1 },
  entry: { marginBottom: space.lg, padding: 6, marginHorizontal: -6, borderRadius: radius.md },
  entryTitle: { fontFamily: fonts.serif, fontSize: 15, fontWeight: '700', letterSpacing: 0.5, flexShrink: 1 },
  bookGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  bookCell: {
    width: '31%',
    flexGrow: 1,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
  },
  chapterGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: space.md, justifyContent: 'center' },
  chapterCell: { width: 44, height: 40, borderRadius: radius.sm, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
});
