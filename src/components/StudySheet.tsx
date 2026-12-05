import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatReference, type BibleRef } from '@/lib/bible/books';
import { getPassageText } from '@/lib/bible/source';
import { openBible } from '@/lib/bible/state';
import { bestEntryFor, commentariesFor, devotionalsFor, loadCommentaryBook, type CommentaryEntry, type DevotionalRef } from '@/lib/commentaries';
import { getDevotionalMeta } from '@/lib/devotionals';
import { MONTHS } from '@/lib/format';
import { useStudies } from '@/lib/studies';
import type { VerseNote } from '@/lib/notes';
import { citationsFor, crossRefs, hasCrossRefs, hasStrongs, studyNumbers, taggedVerse, type Citation, type Segment } from '@/lib/study';
import { fonts, radius, space, useTheme } from '@/lib/theme';
import { topicsForVerse, topicTitle } from '@/lib/topical';

import { blockText } from './reader/Blocks';
import { Icon, IconButton, Segmented, Txt, type IconName } from './ui';

type Passage = { book: string; chapter: number; verse: number; endVerse?: number };
type Found = { id: string; name: string; entry: CommentaryEntry | null };
type Tab = 'commentary' | 'xref' | 'words' | 'more';

const rangeLabel = (book: string, e: CommentaryEntry) =>
  formatReference({ book, chapter: e.chapter, verse: e.verse, endVerse: e.endChapter ? undefined : e.endVerse, endChapter: e.endChapter });

/** The commentator's own words: skip quoted Scripture at the top of a section. */
const preview = (e: CommentaryEntry) => {
  const own = e.blocks.filter((b) => typeof b === 'string' || (b.t !== 'q' && b.t !== 'sig' && b.t !== 'h'));
  return (own.length ? own : e.blocks).map(blockText).join(' ');
};

function Card({ icon, title, right, children, onPress, dim }: { icon: IconName; title: string; right?: string; children?: ReactNode; onPress?: () => void; dim?: boolean }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.card, { backgroundColor: dim ? 'transparent' : colors.card, borderColor: colors.border, opacity: dim ? 0.6 : pressed ? 0.85 : 1 }]}>
      <View style={styles.cardHead}>
        <Icon name={icon} size={15} color={colors.accent} />
        <Txt variant="h3" style={{ flex: 1 }} numberOfLines={2}>{title}</Txt>
        {right ? <Txt variant="small">{right}</Txt> : null}
        {onPress ? <Icon name="chevron-forward" size={16} color={colors.textMuted} /> : null}
      </View>
      {children}
    </Pressable>
  );
}

function CrossRefRow({ r, onOpen }: { r: BibleRef; onOpen: () => void }) {
  const { colors } = useTheme();
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    getPassageText('kjv', r.book, r.chapter, r.verse ?? 1, r.verse ? r.endVerse ?? r.verse : 3)
      .then((t) => alive && setText(t))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [r]);
  return (
    <Pressable onPress={onOpen} style={({ pressed }) => [styles.xref, { borderBottomColor: colors.border, opacity: pressed ? 0.7 : 1 }]}>
      <Txt variant="h3" color={colors.primary}>{formatReference(r)}</Txt>
      <Txt variant="small" numberOfLines={2} style={{ fontFamily: fonts.serif, color: colors.text }}>{text ?? ' '}</Txt>
    </Pressable>
  );
}

/**
 * "Study this verse": commentaries, cross-references, the Hebrew/Greek words, where the
 * confessions and catechisms cite it, devotional readings on it, and your own notes.
 */
export function StudySheet({ passage, notes, onClose }: { passage: Passage | null; notes: VerseNote[]; onClose: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('commentary');
  const [found, setFound] = useState<Found[] | null>(null);
  const [devos, setDevos] = useState<DevotionalRef[] | null>(null);
  const [xrefs, setXrefs] = useState<BibleRef[] | null>(null);
  const [showAllX, setShowAllX] = useState(false);
  const [words, setWords] = useState<{ verse: number; segs: Segment[] }[] | null>(null);
  const [cites, setCites] = useState<Citation[] | null>(null);
  const [topics, setTopics] = useState<string[]>([]);
  const { start } = useStudies();

  useEffect(() => {
    if (!passage) return;
    let alive = true;
    setTab('commentary');
    setFound(null);
    setDevos(null);
    setXrefs(null);
    setShowAllX(false);
    setWords(null);
    setCites(null);
    setTopics([]);
    const { book, chapter, verse, endVerse } = passage;
    topicsForVerse(book, chapter, verse, endVerse).then((r) => alive && setTopics(r), () => {});
    const last = Math.min(endVerse ?? verse, verse + 4);
    Promise.all(
      commentariesFor(book).map(async (c) => {
        const cb = await loadCommentaryBook(c.id, book).catch(() => null);
        return { id: c.id, name: c.shortTitle || c.author, entry: cb ? bestEntryFor(cb, chapter, verse, endVerse) : null };
      }),
    ).then((r) => alive && setFound(r));
    devotionalsFor(book, chapter, verse, endVerse).then((r) => alive && setDevos(r), () => alive && setDevos([]));
    crossRefs(book, chapter, verse, endVerse).then((r) => alive && setXrefs(r), () => alive && setXrefs([]));
    citationsFor(book, chapter, verse, endVerse).then((r) => alive && setCites(r), () => alive && setCites([]));
    Promise.all(Array.from({ length: last - verse + 1 }, (_, i) => taggedVerse(book, chapter, verse + i).then((segs) => ({ verse: verse + i, segs: segs ?? [] }))))
      .then((r) => alive && setWords(r), () => alive && setWords([]));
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
  const moreCount = (cites?.length ?? 0) + (devos?.length ?? 0) + notes.length + (topics.length ? 1 : 0);
  const tabs: { value: Tab; label: string }[] = [
    { value: 'commentary', label: 'Comments' },
    ...(hasCrossRefs() ? [{ value: 'xref' as Tab, label: `Refs${xrefs?.length ? ` ${xrefs.length}` : ''}` }] : []),
    ...(hasStrongs() ? [{ value: 'words' as Tab, label: 'Words' }] : []),
    { value: 'more', label: `More${moreCount ? ` ${moreCount}` : ''}` },
  ];
  const loading = <ActivityIndicator color={colors.primary} style={{ marginVertical: space.lg }} />;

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
        <Pressable
          onPress={() => go(() => start({ book: passage.book, chapter: passage.chapter, verse: passage.verse, endVerse: passage.endVerse }))}
          style={({ pressed }) => [styles.deep, { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 }]}
          accessibilityRole="button">
          <Icon name="school-outline" size={20} color={colors.primaryText} />
          <View style={{ flex: 1 }}>
            <Txt color={colors.primaryText} style={{ fontWeight: '700' }}>Study in depth</Txt>
            <Txt variant="small" color={colors.primaryText}>Questions, notes and clips, with the Bible and a commentary side by side</Txt>
          </View>
          <Icon name="chevron-forward" size={18} color={colors.primaryText} />
        </Pressable>
        <Segmented value={tab} onChange={setTab} options={tabs} style={{ marginBottom: space.md }} />
        <ScrollView style={{ maxHeight: 480 }} contentContainerStyle={{ gap: space.sm, paddingBottom: space.sm }}>
          {tab === 'commentary' ? (
            <>
              {!found ? loading : null}
              {found && !found.length ? <Txt variant="muted">No commentaries on this book yet.</Txt> : null}
              {found?.map((f) =>
                f.entry ? (
                  <Card
                    key={f.id}
                    icon="library-outline"
                    title={f.name}
                    right={rangeLabel(passage.book, f.entry)}
                    onPress={() => go(() => router.push({ pathname: '/commentary/[id]', params: { id: f.id, book: passage.book, chapter: String(passage.chapter), verse: String(passage.verse) } }))}>
                    <Txt variant="muted" numberOfLines={3} style={{ fontFamily: fonts.serif }}>{preview(f.entry)}</Txt>
                  </Card>
                ) : (
                  <Card key={f.id} icon="library-outline" title={`${f.name} — no comment on this verse`} dim />
                ),
              )}
            </>
          ) : null}

          {tab === 'xref' ? (
            <>
              {!xrefs ? loading : null}
              {xrefs && !xrefs.length ? <Txt variant="muted">No cross-references for this verse.</Txt> : null}
              {xrefs?.length ? <Txt variant="small">From the Treasury of Scripture Knowledge</Txt> : null}
              {(showAllX ? xrefs : xrefs?.slice(0, 12))?.map((r, i) => (
                <CrossRefRow key={i} r={r} onOpen={() => go(() => openBible(r))} />
              ))}
              {xrefs && xrefs.length > 12 && !showAllX ? (
                <Pressable onPress={() => setShowAllX(true)} style={{ padding: space.sm, alignSelf: 'center' }}>
                  <Txt variant="small" color={colors.primary} style={{ fontWeight: '700' }}>Show all {xrefs.length}</Txt>
                </Pressable>
              ) : null}
            </>
          ) : null}

          {tab === 'words' ? (
            <>
              {!words ? loading : null}
              <Txt variant="small">Tap a word to see the Hebrew or Greek behind it, its meaning, and everywhere else it’s used.</Txt>
              {words?.map((w) => (
                <View key={w.verse} style={{ marginTop: space.sm }}>
                  {words.length > 1 ? <Txt variant="label">Verse {w.verse}</Txt> : null}
                  <Text style={{ fontFamily: fonts.serif, fontSize: 18, lineHeight: 34, color: colors.text }}>
                    {w.segs.map((s, i) => {
                      if (typeof s === 'string') return s;
                      const nums = studyNumbers(s[1]).filter((n) => n !== 'H853' || studyNumbers(s[1]).length === 1);
                      if (!nums.length) return s[0];
                      return (
                        <Text
                          key={i}
                          onPress={() => go(() => router.push({ pathname: '/word/[num]', params: { num: nums[0], word: s[0], ref: `${passage.book}.${passage.chapter}.${w.verse}` } }))}
                          style={{ color: colors.primary, backgroundColor: colors.accent + '1A', borderRadius: 4 }}>
                          {s[0]}
                          <Text style={{ fontSize: 10, color: colors.accent, fontFamily: fonts.sans }}> {nums[0]}</Text>
                        </Text>
                      );
                    })}
                  </Text>
                </View>
              ))}
            </>
          ) : null}

          {tab === 'more' ? (
            <>
              {!cites || !devos ? loading : null}
              {topics.length ? (
                <>
                  <Txt variant="label" style={styles.section}>Topics (Nave’s Topical Bible)</Txt>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {topics.slice(0, 24).map((t) => (
                      <Pressable
                        key={t}
                        onPress={() => go(() => router.push({ pathname: '/topics/[name]', params: { name: t } }))}
                        style={[styles.topic, { borderColor: colors.border, backgroundColor: colors.card }]}>
                        <Txt variant="small" color={colors.primary} style={{ fontWeight: '600' }}>{topicTitle(t)}</Txt>
                      </Pressable>
                    ))}
                  </View>
                </>
              ) : null}
              {cites?.length ? (
                <>
                  <Txt variant="label" style={styles.section}>Confessions & catechisms</Txt>
                  {cites.map((c, i) => (
                    <Card
                      key={i}
                      icon="ribbon-outline"
                      title={c.label}
                      onPress={() => go(() => router.push({ pathname: '/library/[id]/[chapter]', params: { id: c.bk, chapter: String(c.ch), block: String(c.bl) } }))}>
                      <Txt variant="muted" numberOfLines={3} style={{ fontFamily: fonts.serif }}>{c.q}</Txt>
                    </Card>
                  ))}
                </>
              ) : null}

              {devos?.length ? (
                <>
                  <Txt variant="label" style={styles.section}>Devotional readings on this verse</Txt>
                  {devos.map((d, i) => {
                    const meta = getDevotionalMeta(d.d);
                    const date = `${new Date().getFullYear()}-${String(d.m).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;
                    return (
                      <Card
                        key={i}
                        icon={d.p === 'evening' ? 'moon-outline' : 'sunny-outline'}
                        title={meta?.author ?? d.d}
                        right={`${MONTHS[d.m - 1].slice(0, 3)} ${d.day} · ${d.p}`}
                        onPress={() => go(() => router.push({ pathname: '/devotional/[id]', params: { id: d.d, date, period: d.p } }))}>
                        <Txt variant="small" style={{ fontFamily: fonts.serif, fontStyle: 'italic' }} numberOfLines={2}>“{d.s}”</Txt>
                      </Card>
                    );
                  })}
                </>
              ) : null}

              {notes.length ? (
                <>
                  <Txt variant="label" style={styles.section}>My notes</Txt>
                  {notes.map((n, i) => (
                    <Card key={i} icon="create-outline" title={n.link.label ?? (n.note.title || 'My note')} onPress={() => go(() => router.push({ pathname: '/notes/[id]', params: { id: n.note.id } }))}>
                      <Txt variant="muted" numberOfLines={2}>{n.link.text}</Txt>
                    </Card>
                  ))}
                </>
              ) : null}
              {cites && devos && !moreCount ? <Txt variant="muted">No confession citations, devotional readings or notes on this verse yet.</Txt> : null}
            </>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  deep: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderRadius: radius.md, padding: space.md, marginBottom: space.md },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: space.lg, width: '100%', maxWidth: 640, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: space.sm },
  section: { marginTop: space.sm },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: space.md, gap: 4 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  xref: { paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  topic: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.pill, paddingVertical: 5, paddingHorizontal: 10 },
});
