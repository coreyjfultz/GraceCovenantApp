import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, Share, StyleSheet, Text, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BibleNotice } from '@/components/BibleNotice';
import { BibleAudioBar } from '@/components/reader/BibleAudioBar';
import { ReaderSettings } from '@/components/reader/ReaderSettings';
import { StudySheet } from '@/components/StudySheet';
import { ChapterBanner, NotesSheet, verseSheetItems } from '@/components/VerseNotes';
import { Button, Icon, IconButton, Loading, Note } from '@/components/ui';
import { bibleAudio, hasBibleAudio, setBibleAudioAdvance, useBibleAudio } from '@/lib/bible/audio';
import { adjacentChapter, formatReference, getBook } from '@/lib/bible/books';
import { getChapter, isTranslationAvailable, nextTranslation, quoteAddress, TRANSLATIONS, type Chapter, type TranslationId } from '@/lib/bible/source';
import { HIGHLIGHT_COLORS, registerBibleNavigator, useBiblePosition, useBookmarks, useHighlights, type HighlightColor } from '@/lib/bible/state';
import { touchesChapter, findReferences } from '@/lib/bible/refs';
import { commentariesFor } from '@/lib/commentaries';
import { api } from '@/lib/data';
import { chapterNotes, uniqueNotes, useNotes, type VerseNote } from '@/lib/notes';
import { usePrefs } from '@/lib/prefs';
import { studyLabel, studyPassage, useStudies } from '@/lib/studies';
import { openClipSheet, useClipLabel } from '@/lib/workshop/clipping';
import { useAsync } from '@/lib/useAsync';
import { fonts, radius, space, useReaderTheme, useTheme } from '@/lib/theme';

export default function BibleScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ book?: string; chapter?: string; verse?: string; endVerse?: string }>();
  const { colors: app, isDark } = useTheme();
  const { colors, fontSize, lineHeight } = useReaderTheme();
  const { prefs, setPref } = usePrefs();
  const [pos, setPos] = useBiblePosition();
  const [highlights, setHighlights] = useHighlights();
  const [, setBookmarks] = useBookmarks();
  const [chapter, setChapter] = useState<Chapter | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [study, setStudy] = useState<{ book: string; chapter: number; verse: number; endVerse?: number } | null>(null);
  const [sheet, setSheet] = useState<{ title: string; items: VerseNote[]; verse?: number } | null>(null);
  const { notes } = useNotes();
  const sermons = useAsync(() => api.listSermons(), [], ['sermons']);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const verseY = useRef<Record<number, number>>({});
  const wanted: TranslationId = prefs.translation;
  const translation: TranslationId = isTranslationAvailable(wanted) ? wanted : 'kjv';
  const audio = useBibleAudio();
  const [following, setFollowing] = useState(true);
  /** When the page last scrolled itself (not by hand). */
  const autoScrolled = useRef(0);

  useEffect(() => registerBibleNavigator(setPos), [setPos]);

  // When the reading moves on to the next chapter, the page turns with it (if it was showing it).
  useEffect(() => {
    setBibleAudioAdvance((from, to) => {
      if (translation === from.translation && pos.book === from.book && pos.chapter === from.chapter) setPos({ book: to.book, chapter: to.chapter });
    });
    return () => setBibleAudioAdvance(null);
  }, [translation, pos.book, pos.chapter, setPos]);

  // Navigation from other screens arrives as route params.
  useEffect(() => {
    if (params.book && params.chapter) {
      setPos({ book: params.book, chapter: Number(params.chapter), verse: params.verse ? Number(params.verse) : undefined, endVerse: params.endVerse ? Number(params.endVerse) : undefined });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.book, params.chapter, params.verse, params.endVerse]);

  const book = getBook(pos.book);

  useEffect(() => {
    let alive = true;
    setChapter(null);
    setError(null);
    setSelected([]);
    verseY.current = {};
    getChapter(translation, pos.book, pos.chapter)
      .then((c) => alive && setChapter(c))
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [translation, pos.book, pos.chapter]);

  // Scroll to a requested verse once it has been laid out.
  useEffect(() => {
    if (!chapter) return;
    const target = pos.verse;
    const t = setTimeout(() => {
      const y = target ? verseY.current[target] : 0;
      autoScrolled.current = Date.now();
      scrollRef.current?.scrollTo({ y: Math.max(0, (y ?? 0) - 24), animated: !!target });
    }, 120);
    return () => clearTimeout(t);
  }, [chapter, pos.verse]);

  // Keep the verse being read in view.
  const readingHere = audio.translation === translation && audio.book === pos.book && audio.chapter === pos.chapter;
  useEffect(() => {
    if (!readingHere || !following || !audio.verse || prefs.paragraphMode) return;
    const y = verseY.current[audio.verse];
    if (y === undefined) return;
    autoScrolled.current = Date.now();
    scrollRef.current?.scrollTo({ y: Math.max(0, y - 140), animated: true });
  }, [readingHere, following, audio.verse, prefs.paragraphMode]);
  // Scrolling by hand (finger, mouse wheel or keys) stops following until asked again.
  const onScroll = () => {
    if (following && readingHere && audio.playing && Date.now() - autoScrolled.current > 900) setFollowing(false);
  };
  const listen = (verse?: number) => {
    setFollowing(true);
    bibleAudio.play(translation, pos.book, pos.chapter, verse);
  };
  const canListen = hasBibleAudio(translation, pos.book, pos.chapter);

  const before = adjacentChapter(pos.book, pos.chapter, -1);
  const after = adjacentChapter(pos.book, pos.chapter, 1);
  // On a narrow phone (or with large text) long names are shortened, so the chapter and the buttons beside it fit.
  const win = useWindowDimensions();
  const room = win.width / win.fontScale;
  const shortName = (id: string) => {
    const b = getBook(id);
    return b && (room < 350 || (room < 410 && b.name.length > 8)) ? b.short : b?.name;
  };
  const nameOf = (c: { book: string; chapter: number }) => `${c.book === 'PSA' ? 'Psalm' : getBook(c.book)?.name} ${c.chapter}`;
  const shortOf = (c: { book: string; chapter: number }) => `${c.book === 'PSA' ? 'Psalm' : shortName(c.book)} ${c.chapter}`;

  const key = (v: number) => `${pos.book}.${pos.chapter}.${v}`;
  const toggle = (v: number) => setSelected((s) => (s.includes(v) ? s.filter((x) => x !== v) : [...s, v].sort((a, b) => a - b)));
  const focusRange = pos.verse ? [pos.verse, pos.endVerse ?? pos.verse] : null;
  const abbrev = TRANSLATIONS.find((t) => t.id === translation)!.abbreviation;

  const clipLabel = useClipLabel();
  const selectionText = useMemo(() => {
    if (!chapter || !selected.length) return '';
    const ranges: string[] = [];
    let start = selected[0];
    let prev = start;
    for (const v of [...selected.slice(1), Infinity]) {
      if (v !== prev + 1) {
        ranges.push(start === prev ? `${start}` : `${start}–${prev}`);
        start = v;
      }
      prev = v;
    }
    const ref = `${book?.name === 'Psalms' ? 'Psalm' : book?.name} ${pos.chapter}:${ranges.join(', ')}`;
    const body = selected.map((v) => (selected.length > 1 ? `${v} ` : '') + chapter.verses[v - 1]).join(' ');
    // Lockman and Crossway ask that verses passed on carry their tag and address.
    return `“${body}”\n— ${ref} (${abbrev}${quoteAddress(translation)})`;
  }, [selected, chapter, book, pos.chapter, abbrev, translation]);

  const highlight = (c: HighlightColor | null) => {
    setHighlights((h) => {
      const n = { ...h };
      selected.forEach((v) => (c ? (n[key(v)] = c) : delete n[key(v)]));
      return n;
    });
    setSelected([]);
  };
  const bookmark = () => {
    const v = selected[0];
    setBookmarks((b) => [{ book: pos.book, chapter: pos.chapter, verse: v, createdAt: new Date().toISOString() }, ...b.filter((x) => !(x.book === pos.book && x.chapter === pos.chapter && x.verse === v))]);
    setSelected([]);
  };

  // Notes and sermons attached to this chapter.
  const attached = useMemo(
    () => chapterNotes(notes, pos.book, pos.chapter, chapter?.verses.length ?? 0),
    [notes, pos.book, pos.chapter, chapter],
  );
  const sermonsHere = useMemo(
    () => (sermons.data ?? []).filter((s) => findReferences(s.scripture ?? '').some((r) => touchesChapter(r, pos.book, pos.chapter))),
    [sermons.data, pos.book, pos.chapter],
  );
  const { studies } = useStudies();
  const studiesHere = useMemo(
    () =>
      studies
        .filter((st) => {
          const r = studyPassage(st);
          return r && touchesChapter(r, pos.book, pos.chapter);
        })
        .map((st) => ({ id: st.id, label: studyLabel(st), passage: st.passage })),
    [studies, pos.book, pos.chapter],
  );
  const studyNotes = (p: { verse: number; endVerse?: number }) => {
    const out: VerseNote[] = [];
    for (let v = p.verse; v <= (p.endVerse ?? p.verse); v++) for (const it of attached.byVerse.get(v) ?? []) if (!out.includes(it)) out.push(it);
    return out;
  };
  const chapterTitle = `${book?.name === 'Psalms' ? 'Psalm' : book?.name} ${pos.chapter}`;
  const newNote = (ref: { book: string; chapter: number; verse?: number; endVerse?: number }) =>
    router.push({ pathname: '/notes/[id]', params: { id: 'new', ref: JSON.stringify(ref) } });
  const noteMark = (v: number) => {
    const items = attached.byVerse.get(v);
    if (!items?.length) return null;
    const count = uniqueNotes(items);
    return (
      <Text
        onPress={() => setSheet({ title: `${chapterTitle}:${v}`, items, verse: v })}
        accessibilityLabel={`${count} note${count > 1 ? 's' : ''} on verse ${v}`}
        style={{ color: colors.verseNum }}>
        {'  '}
        <Icon name="create" size={Math.round(fontSize * 0.8)} color={colors.verseNum} />
        {count > 1 ? <Text style={{ fontSize: fontSize * 0.6, fontWeight: '700' }}>{count}</Text> : null}
      </Text>
    );
  };

  const verseNum = (v: number) =>
    prefs.showVerseNumbers ? (
      <Text style={{ fontSize: fontSize * 0.62, color: colors.verseNum, fontWeight: '700', fontFamily: fonts.sans }}>{v}{' '}</Text>
    ) : null;

  const verseStyle = (v: number) => {
    const hl = highlights[key(v)];
    const inFocus = focusRange && v >= focusRange[0] && v <= focusRange[1];
    const reading = readingHere && audio.verse === v;
    return {
      backgroundColor: selected.includes(v) ? colors.selection : reading ? colors.selection + 'CC' : hl ? HIGHLIGHT_COLORS[hl][isDark ? 'dark' : 'light'] : inFocus ? colors.selection + '88' : 'transparent',
      textDecorationLine: selected.includes(v) ? ('underline' as const) : ('none' as const),
      textDecorationColor: colors.verseNum,
    };
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top }}>
      {/* Top bar */}
      <View style={[styles.topBar, { borderBottomColor: app.border, backgroundColor: colors.background }]}>
        <Pressable onPress={() => router.push('/bible/picker')} style={styles.refButton} accessibilityLabel="Choose book and chapter">
          <Text numberOfLines={1} style={[styles.refText, { color: colors.text }, room < 350 ? { fontSize: 16 } : null]}>{shortName(pos.book)} {pos.chapter}</Text>
          <Icon name="chevron-down" size={16} color={colors.muted} />
        </Pressable>
        <Pressable
          onPress={() => setPref('translation', nextTranslation(prefs.translation))}
          style={[styles.transChip, { borderColor: app.border }]}
          accessibilityLabel="Switch translation">
          <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>{TRANSLATIONS.find((t) => t.id === wanted)?.abbreviation}</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        {canListen ? (
          <IconButton
            name={readingHere && audio.playing ? 'volume-high' : 'headset-outline'}
            label={readingHere && audio.playing ? 'Pause the reading' : 'Listen to this chapter'}
            color={readingHere ? app.primary : colors.text}
            onPress={() => (readingHere ? bibleAudio.toggle() : listen())}
          />
        ) : null}
        <IconButton name="search" label="Search the Bible" color={colors.text} onPress={() => router.push('/bible/search')} />
        <IconButton name="bookmarks-outline" label="Bookmarks and highlights" color={colors.text} onPress={() => router.push('/bible/bookmarks')} />
        <Pressable onPress={() => setSettingsOpen(true)} style={{ padding: 6 }} accessibilityLabel="Reading settings">
          <Text style={{ fontFamily: fonts.serif, fontSize: 20, color: colors.text }}>Aa</Text>
        </Pressable>
      </View>

      {/* The chapters on either side, always in reach. */}
      <View style={[styles.turnBar, { borderBottomColor: app.border }]}>
        <View style={styles.turnRow}>
          {before ? (
            <Pressable onPress={() => setPos(before)} style={styles.turnBtn} accessibilityRole="button" accessibilityLabel={`Previous chapter, ${nameOf(before)}`}>
              <Icon name="chevron-back" size={18} color={app.primary} />
              <Text numberOfLines={1} style={[styles.turnText, { color: app.primary }]}>{shortOf(before)}</Text>
            </Pressable>
          ) : <View />}
          {after ? (
            <Pressable onPress={() => setPos(after)} style={styles.turnBtn} accessibilityRole="button" accessibilityLabel={`Next chapter, ${nameOf(after)}`}>
              <Text numberOfLines={1} style={[styles.turnText, { color: app.primary }]}>{shortOf(after)}</Text>
              <Icon name="chevron-forward" size={18} color={app.primary} />
            </Pressable>
          ) : <View />}
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[styles.page, audio.book ? { paddingBottom: 220 } : null]}
        onScroll={onScroll}
        scrollEventThrottle={200}>
        <View style={styles.column}>
          {wanted !== translation ? (
            <Note>The {TRANSLATIONS.find((t) => t.id === wanted)?.abbreviation} isn’t available in this copy of the app. Showing the KJV.</Note>
          ) : null}
          <Text style={[styles.bookName, { color: colors.muted }]}>{book?.name}</Text>
          <Text style={[styles.chapterNum, { color: colors.text }]}>{pos.chapter}</Text>

          {chapter ? (
            <ChapterBanner
              commentaries={commentariesFor(pos.book).map((c) => ({ id: c.id, name: c.shortTitle || c.author }))}
              onOpenCommentary={(id) => router.push({ pathname: '/commentary/[id]', params: { id, book: pos.book, chapter: String(pos.chapter) } })}
              notes={attached.whole}
              sermons={sermonsHere}
              studies={studiesHere}
              onShowNotes={() => setSheet({ title: chapterTitle, items: attached.whole })}
            />
          ) : null}
          {error ? <Note icon="alert-circle-outline">{error}</Note> : null}
          {error && translation !== 'kjv' ? (
            <Button small variant="secondary" icon="book-outline" title="Read this chapter in the KJV" onPress={() => setPref('translation', 'kjv')} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
          ) : null}
          {!chapter && !error ? <Loading /> : null}

          {chapter && prefs.paragraphMode ? (
            <Text style={{ fontFamily: fonts.serif, fontSize, lineHeight, color: colors.text }}>
              {/* An empty verse is one the ESV leaves to a footnote (Matthew 17:21). */}
              {chapter.verses.map((t, i) => !t ? null : (
                <Text key={i} onPress={() => toggle(i + 1)} style={verseStyle(i + 1)}>
                  {verseNum(i + 1)}
                  {t}
                  {noteMark(i + 1)}{' '}
                </Text>
              ))}
            </Text>
          ) : null}

          {chapter && !prefs.paragraphMode
            ? chapter.verses.map((t, i) => !t ? null : (
                <Pressable key={i} onPress={() => toggle(i + 1)} onLayout={(e) => (verseY.current[i + 1] = e.nativeEvent.layout.y)}>
                  <Text style={[{ fontFamily: fonts.serif, fontSize, lineHeight, color: colors.text, marginBottom: fontSize * 0.35, borderRadius: 4 }, verseStyle(i + 1)]}>
                    {verseNum(i + 1)}
                    {t}
                    {noteMark(i + 1)}
                  </Text>
                </Pressable>
              ))
            : null}

          <BibleNotice text={chapter?.copyright} style={[styles.copyright, { color: colors.muted }]} />
          {chapter ? (
            <View style={styles.chapterNav}>
              {before ? (
                <Pressable onPress={() => setPos(before)} style={[styles.navBtn, { borderColor: app.border }]} accessibilityLabel="Previous chapter">
                  <Icon name="chevron-back" size={18} color={colors.text} />
                  <Text style={{ color: colors.text }}>Previous</Text>
                </Pressable>
              ) : <View />}
              {after ? (
                <Pressable onPress={() => setPos(after)} style={[styles.navBtn, { borderColor: app.border }]} accessibilityLabel="Next chapter">
                  <Text style={{ color: colors.text }}>Next</Text>
                  <Icon name="chevron-forward" size={18} color={colors.text} />
                </Pressable>
              ) : <View />}
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* Selection actions */}
      {selected.length ? (
        <View style={[styles.actionBar, { backgroundColor: app.card, borderColor: app.border, bottom: space.md }]}>
          <View style={styles.actionRow}>
            <Text style={{ color: app.text, fontWeight: '700', flex: 1 }} numberOfLines={1}>
              {formatReference({ book: pos.book, chapter: pos.chapter, verse: selected[0], endVerse: selected[selected.length - 1] })}
            </Text>
            <Pressable
              onPress={() => {
                setStudy({ book: pos.book, chapter: pos.chapter, verse: selected[0], endVerse: selected.length > 1 ? selected[selected.length - 1] : undefined });
                setSelected([]);
              }}
              style={[styles.studyBtn, { backgroundColor: app.primary }]}
              accessibilityLabel="Study this verse: commentaries and devotionals">
              <Icon name="school-outline" size={16} color={app.primaryText} />
              <Text style={{ color: app.primaryText, fontWeight: '700' }}>Study</Text>
            </Pressable>
            <IconButton
              name="create-outline"
              label="Write a note"
              onPress={() => {
                newNote({ book: pos.book, chapter: pos.chapter, verse: selected[0], endVerse: selected.length > 1 ? selected[selected.length - 1] : undefined });
                setSelected([]);
              }}
            />
            {canListen ? (
              <IconButton
                name="headset-outline"
                label="Listen from here"
                onPress={() => {
                  listen(selected[0]);
                  setSelected([]);
                }}
              />
            ) : null}
            <IconButton name="bookmark-outline" label="Bookmark" onPress={bookmark} />
            {clipLabel ? (
              <IconButton
                name="document-attach-outline"
                label={clipLabel}
                onPress={() => {
                  const m = /^“([\s\S]*)”\n— (.*)$/.exec(selectionText);
                  const ref = { book: pos.book, chapter: pos.chapter, verse: selected[0], endVerse: selected.length > 1 ? selected[selected.length - 1] : undefined };
                  openClipSheet({ text: m?.[1] ?? selectionText, source: m?.[2] ?? '', from: { type: 'bible', ref } });
                  setSelected([]);
                }}
              />
            ) : null}
            <IconButton name="copy-outline" label="Copy" onPress={async () => { await Clipboard.setStringAsync(selectionText); setSelected([]); }} />
            <IconButton
              name={Platform.OS === 'ios' ? 'share-outline' : 'share-social-outline'}
              label="Share"
              onPress={() => Share.share({ message: selectionText }).catch(() => {})}
            />
          </View>
          <View style={[styles.actionRow, { marginTop: 6 }]}>
            <Text style={{ color: app.textMuted, fontSize: 12, marginRight: 4 }}>Highlight</Text>
            {(Object.keys(HIGHLIGHT_COLORS) as HighlightColor[]).map((c) => (
              <Pressable key={c} onPress={() => highlight(c)} accessibilityLabel={`Highlight ${c}`} style={[styles.swatch, { backgroundColor: HIGHLIGHT_COLORS[c][isDark ? 'dark' : 'light'] }]} />
            ))}
            <IconButton name="close-circle-outline" label="Remove highlight" size={20} onPress={() => highlight(null)} />
            <View style={{ flex: 1 }} />
            <IconButton name="close" label="Cancel selection" size={20} onPress={() => setSelected([])} />
          </View>
        </View>
      ) : null}

      {!selected.length ? (
        <BibleAudioBar
          viewing={{ book: pos.book, chapter: pos.chapter, translation }}
          following={following}
          onFollow={() => setFollowing(true)}
          onOpenChapter={() => {
            if (!audio.book) return;
            setFollowing(true);
            if (audio.translation !== translation) setPref('translation', audio.translation);
            setPos({ book: audio.book, chapter: audio.chapter });
          }}
        />
      ) : null}

      <StudySheet passage={study} notes={study ? studyNotes(study) : []} onClose={() => setStudy(null)} />
      <NotesSheet
        visible={!!sheet}
        title={sheet?.title ?? ''}
        items={verseSheetItems(sheet?.items ?? [])}
        onClose={() => setSheet(null)}
        onAdd={() => {
          const v = sheet?.verse;
          setSheet(null);
          newNote({ book: pos.book, chapter: pos.chapter, verse: v });
        }}
      />
      <ReaderSettings visible={settingsOpen} onClose={() => setSettingsOpen(false)} bible />
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md, paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, gap: 4 },
  turnBar: { borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: space.sm },
  turnRow: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md, width: '100%', maxWidth: 680, alignSelf: 'center' },
  turnBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 40, paddingHorizontal: space.sm, flexShrink: 1 },
  turnText: { fontSize: 14, fontWeight: '600', flexShrink: 1 },
  refButton: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6, paddingRight: 6, flexShrink: 1 },
  refText: { flexShrink: 1, fontFamily: fonts.serif, fontSize: 19, fontWeight: '600' },
  transChip: { borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 3 },
  page: { paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: 140 },
  column: { width: '100%', maxWidth: 680, alignSelf: 'center' },
  bookName: { fontFamily: fonts.serif, fontSize: 15, textAlign: 'center', letterSpacing: 2, textTransform: 'uppercase' },
  chapterNum: { fontFamily: fonts.serif, fontSize: 52, textAlign: 'center', marginBottom: space.lg, fontWeight: '300' },
  copyright: { fontSize: 11, marginTop: space.xl, lineHeight: 15 },
  chapterNav: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.xxl },
  navBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: radius.pill, paddingVertical: 10, paddingHorizontal: 16 },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  studyBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 7, paddingHorizontal: 12, borderRadius: radius.pill, marginRight: 4 },
  actionBar: { position: 'absolute', left: space.md, right: space.md, padding: space.sm, paddingLeft: space.md, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6, maxWidth: 680, alignSelf: 'center' },
  swatch: { width: 22, height: 22, borderRadius: 11, marginHorizontal: 3, borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)' },
});
