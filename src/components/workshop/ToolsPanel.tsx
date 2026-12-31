import { router, type Href } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance, type TextInstance, type ViewInstance } from 'react-native';

import { formatReference, parseReference, type BibleRef } from '@/lib/bible/books';
import { getChapter, getNamedChapter, isLicensed, isTranslationAvailable, nextTranslation, TRANSLATIONS, withoutLicensed, type TranslationId } from '@/lib/bible/source';
import { openBible } from '@/lib/bible/state';
import { bestEntryFor, commentariesFor, devotionalsFor, loadCommentaryBook, type DevotionalRef } from '@/lib/commentaries';
import { api } from '@/lib/data';
import { getDevotionalMeta } from '@/lib/devotionals';
import { useDraggable, useSelectionDrag, type DragClip } from '@/lib/dragDrop';
import { MONTHS } from '@/lib/format';
import { citationsFor, crossRefs, studyNumbers, taggedVerse, type Segment } from '@/lib/study';
import { usePrefs } from '@/lib/prefs';
import { fonts, radius, space, useTheme } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';
import { insightKey, labelFor, type ClipSource, type PassageInsights, type StepWork } from '@/lib/workshop/preps';
import {
  doctrineList, doctrinesFor, MENTION_KINDS, mentionHref, mentionPlace, mentionsFor, sourceInfo, type Mention, type MentionKind,
} from '@/lib/workshop/study';
import type { StepDef, ToolId } from '@/lib/workshop/workbook';

import { BibleNotice } from '../BibleNotice';
import { blockText } from '../reader/Blocks';
import { Button, Icon, IconButton, Txt, type IconName } from '../ui';

export type OnClip = (text: string, source: string, from?: ClipSource) => void;

/**
 * Dragging a card (on a computer): its clip button's action is run with the clip caught here
 * instead of opening the clip sheet, so every card drags exactly what it would clip.
 */
let catching: DragClip[] | null = null;
function caught(clip: () => void): DragClip | null {
  catching = [];
  try {
    clip();
    return catching[0] ?? null;
  } finally {
    catching = null;
  }
}

export const TOOLS: { id: Exclude<ToolId, 'notes'>; label: string; icon: IconName }[] = [
  { id: 'text', label: 'Text', icon: 'book-outline' },
  { id: 'context', label: 'Chapter', icon: 'reader-outline' },
  { id: 'words', label: 'Words', icon: 'language-outline' },
  { id: 'xrefs', label: 'Cross-refs', icon: 'git-network-outline' },
  { id: 'doctrines', label: 'Doctrines', icon: 'ribbon-outline' },
  { id: 'confessions', label: 'Confessions', icon: 'document-text-outline' },
  { id: 'commentary', label: 'Commentaries', icon: 'library-outline' },
  { id: 'sermons', label: 'Sermons on it', icon: 'mic-outline' },
  { id: 'library', label: 'In the library', icon: 'search-outline' },
  { id: 'devotionals', label: 'Devotionals', icon: 'sunny-outline' },
  { id: 'claude', label: 'Claude', icon: 'sparkles-outline' },
];

type Props = {
  passage: BibleRef;
  /** The preaching unit, for context. */
  unit?: BibleRef | null;
  initial?: ToolId;
  step?: StepDef | null;
  work?: StepWork | null;
  insights?: PassageInsights | null;
  onInsights?: (i: PassageInsights) => void;
  onSuggestions?: (s: NonNullable<StepWork['suggestions']>) => void;
  onClip?: OnClip;
  /** Tools to leave out (a Bible study shows the text and the commentaries in panes of their own). */
  exclude?: ToolId[];
  /** Only these tools (a column of its own for the text and the chapter). */
  only?: ToolId[];
};

/** The research tools for a passage, one at a time, chosen from a row of tabs. */
export function ToolsPanel({ passage, unit, initial, step, work, insights, onInsights, onSuggestions, onClip, exclude = [], only }: Props) {
  const { colors } = useTheme();
  const tools = TOOLS.filter((t) => !exclude.includes(t.id) && (!only || only.includes(t.id)));
  const first = tools.find((t) => t.id === initial)?.id ?? tools[0].id;
  const [tool, setTool] = useState<Exclude<ToolId, 'notes'>>(first);
  useEffect(() => setTool(first), [first]);
  const label = formatReference(passage);
  // Keep the chosen tool's tab in sight when the row is wider than the column.
  const row = useRef<ScrollViewInstance>(null);
  const tabX = useRef<Record<string, number>>({});
  const reveal = (id: string) => {
    const x = tabX.current[id];
    if (x != null) row.current?.scrollTo({ x: Math.max(0, x - 24), animated: true });
  };
  useEffect(() => reveal(tool), [tool]);
  // What the tools clip goes to the page, unless a card is being dragged (above).
  const clipOrCatch: OnClip | undefined = onClip
    ? (text, source, from) => {
        if (catching) catching.push({ text, source, from });
        else onClip(text, source, from);
      }
    : undefined;

  return (
    <View style={{ gap: space.md }}>
      <ScrollView ref={row} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 2 }}>
        {tools.map((t) => {
          const on = t.id === tool;
          const suggested = step?.tools.includes(t.id);
          return (
            <Pressable
              key={t.id}
              onPress={() => setTool(t.id)}
              onLayout={(e) => {
                tabX.current[t.id] = e.nativeEvent.layout.x;
                if (on) reveal(t.id);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              style={[styles.tab, { backgroundColor: on ? colors.primary : colors.card, borderColor: on ? colors.primary : suggested ? colors.accent : colors.border }]}>
              <Icon name={t.icon} size={14} color={on ? colors.primaryText : colors.text} />
              <Text style={{ color: on ? colors.primaryText : colors.text, fontSize: 13, fontWeight: '600' }}>{t.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {tool === 'text' ? <PassageText passage={passage} label={label} onClip={clipOrCatch} /> : null}
      {tool === 'context' ? <PassageText passage={{ book: passage.book, chapter: passage.chapter }} focus={passage} unit={unit} label={label} onClip={clipOrCatch} /> : null}
      {tool === 'words' ? <Words passage={passage} /> : null}
      {tool === 'xrefs' ? <CrossRefs passage={passage} onClip={clipOrCatch} /> : null}
      {tool === 'doctrines' ? <Doctrines passage={passage} insights={insights} onClip={clipOrCatch} claude={!exclude.includes('claude')} /> : null}
      {tool === 'confessions' ? <Confessions passage={passage} onClip={clipOrCatch} /> : null}
      {tool === 'commentary' ? <Commentaries passage={passage} step={step} onClip={clipOrCatch} /> : null}
      {tool === 'sermons' ? <Mentions passage={passage} kinds={['s']} step={step} onClip={clipOrCatch} /> : null}
      {tool === 'library' ? <Mentions passage={passage} kinds={['m', 'c', 'p', 'd']} onClip={clipOrCatch} /> : null}
      {tool === 'devotionals' ? <Devotionals passage={passage} onClip={clipOrCatch} /> : null}
      {tool === 'claude' ? (
        <Claude passage={passage} unit={unit} label={label} step={step} work={work} insights={insights} onInsights={onInsights} onSuggestions={onSuggestions} onClip={clipOrCatch} />
      ) : null}
    </View>
  );
}

// ─────────────── pieces ───────────────

function Item({ icon, title, right, onPress, onClip, children }: { icon?: IconName; title: string; right?: string; onPress?: () => void; onClip?: () => void; children?: ReactNode }) {
  const { colors } = useTheme();
  const box = useRef<ViewInstance>(null);
  // On a computer, drag the card into an answer box, the notes or the manuscript.
  useDraggable(box, onClip ? () => caught(onClip) : null);
  return (
    <View ref={box} style={[styles.item, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1, flex: 1, gap: 4 })}>
        <View style={styles.itemHead}>
          {icon ? <Icon name={icon} size={14} color={colors.accent} /> : null}
          <Txt variant="h3" style={{ flex: 1, fontSize: 15 }} numberOfLines={2}>{title}</Txt>
          {right ? <Txt variant="small">{right}</Txt> : null}
        </View>
        {children}
      </Pressable>
      {onClip ? <IconButton name="add-circle-outline" size={20} color={colors.primary} label="Clip" onPress={onClip} /> : null}
    </View>
  );
}

const Loading = () => {
  const { colors } = useTheme();
  return <ActivityIndicator color={colors.primary} style={{ marginVertical: space.lg }} />;
};
const Problem = ({ message }: { message: string }) => <Txt variant="small">{message}</Txt>;
const Serif = ({ children, lines }: { children: ReactNode; lines?: number }) => (
  <Txt variant="muted" numberOfLines={lines} style={{ fontFamily: fonts.serif, fontSize: 15 }}>{children}</Txt>
);

function PassageText({ passage, focus, unit, label, onClip }: { passage: BibleRef; focus?: BibleRef; unit?: BibleRef | null; label: string; onClip?: OnClip }) {
  const { colors } = useTheme();
  // The version chosen for the Bible, everywhere in the app.
  const { prefs, setPref } = usePrefs();
  const canSwitch = nextTranslation('kjv') !== 'kjv';
  const translation: TranslationId = isTranslationAvailable(prefs.translation) ? prefs.translation : 'kjv';
  const abbrev = TRANSLATIONS.find((t) => t.id === translation)!.abbreviation;
  const { data: loaded, error } = useAsync(() => getNamedChapter(translation, passage.book, passage.chapter), [translation, passage.book, passage.chapter]);
  const data = loaded?.translation === translation ? loaded : undefined; // not the other version's words
  // On a computer: highlight words and drag them into a box; the verse reference comes along.
  const textBox = useRef<TextInstance>(null);
  useSelectionDrag(textBox, (sel) => {
    const range = sel.getRangeAt(0);
    const verseOf = (n: Node) => Number((n instanceof Element ? n : n.parentElement)?.closest('[data-verse]')?.getAttribute('data-verse')) || 0;
    const a = verseOf(range.startContainer);
    const b = verseOf(range.endContainer) || a;
    if (!a) return null;
    const words = range.cloneContents();
    words.querySelectorAll('[data-vn]').forEach((x) => x.remove());
    const text = (words.textContent ?? '').trim();
    if (!text) return null;
    const ref = { book: passage.book, chapter: passage.chapter, verse: Math.min(a, b), endVerse: Math.max(a, b) > Math.min(a, b) ? Math.max(a, b) : undefined };
    return { text, source: `${formatReference(ref)} (${abbrev})`, from: { type: 'bible', ref } };
  }, !!data);
  const head = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <Txt variant="small" style={{ flex: 1 }}>{focus ? `${formatReference({ book: passage.book, chapter: passage.chapter })}, the whole chapter. Your text is highlighted${unit?.verse ? '; the preaching unit is marked' : ''}.` : label}</Txt>
      {canSwitch ? (
        <Pressable onPress={() => setPref('translation', nextTranslation(translation))} accessibilityRole="button" accessibilityLabel="Switch translation" hitSlop={6} style={[styles.tab, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700' }}>{abbrev}</Text>
          <Icon name="swap-horizontal" size={14} color={colors.primary} />
        </Pressable>
      ) : (
        <Txt variant="small">{abbrev}</Txt>
      )}
    </View>
  );
  if (error && !data) {
    return (
      <View style={{ gap: space.sm }}>
        {head}
        <Problem message={error} />
        {translation !== 'kjv' ? <Button small variant="secondary" icon="book-outline" title="Read it in the KJV" onPress={() => setPref('translation', 'kjv')} style={{ alignSelf: 'flex-start' }} /> : null}
      </View>
    );
  }
  if (!data) return <View>{head}<Loading /></View>;
  const first = passage.verse ?? 1;
  const last = passage.verse ? (passage.endVerse ?? passage.verse) : data.verses.length;
  const inFocus = (v: number) => !!focus?.verse && v >= focus.verse && v <= (focus.endVerse ?? focus.verse);
  const inUnit = (v: number) => !!unit?.verse && unit.chapter === passage.chapter && v >= unit.verse && v <= (unit.endVerse ?? unit.verse);
  const verses = data.verses.slice(first - 1, last).map((t, i) => ({ n: first + i, t })).filter((v) => v.t); // the ESV leaves a few to its footnotes
  return (
    <View style={{ gap: space.sm }}>
      {head}
      <Text ref={textBox} selectable style={{ fontFamily: fonts.serif, fontSize: 17, lineHeight: 28, color: colors.text }}>
        {verses.map((v) => (
          <Text
            key={v.n}
            {...({ dataSet: { verse: v.n } } as object)}
            style={inFocus(v.n) ? { backgroundColor: colors.highlight } : inUnit(v.n) ? { textDecorationLine: 'underline', textDecorationColor: colors.accent } : undefined}>
            <Text {...({ dataSet: { vn: 1 } } as object)} style={{ fontSize: 11, color: colors.accent, fontFamily: fonts.sans }}>{v.n} </Text>
            {v.t}{' '}
          </Text>
        ))}
      </Text>
      <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
        <Button small variant="secondary" icon="open-outline" title="Open in the Bible" onPress={() => openBible(focus ?? passage)} />
        {onClip && !focus ? <Button small variant="secondary" icon="add-circle-outline" title="Clip the text" onPress={() => onClip(verses.map((v) => v.t).join(' '), `${label} (${abbrev})`, { type: 'bible', ref: passage })} /> : null}
      </View>
      <BibleNotice text={data.copyright} />
    </View>
  );
}

function Words({ passage }: { passage: BibleRef }) {
  const { colors } = useTheme();
  const first = passage.verse ?? 1;
  const last = Math.min(passage.verse ? (passage.endVerse ?? passage.verse) : first + 5, first + 7);
  const { data, error } = useAsync(
    () => Promise.all(Array.from({ length: last - first + 1 }, (_, i) => taggedVerse(passage.book, passage.chapter, first + i).then((segs) => ({ verse: first + i, segs: segs ?? [] })))),
    [passage.book, passage.chapter, first, last],
  );
  if (error) return <Problem message={error} />;
  if (!data) return <Loading />;
  return (
    <View style={{ gap: space.sm }}>
      <Txt variant="small">Tap a word for its Hebrew or Greek, the definition, and every other place it is used (Strong’s).</Txt>
      {data.map((w) => (
        <View key={w.verse}>
          {data.length > 1 ? <Txt variant="label">Verse {w.verse}</Txt> : null}
          <Text style={{ fontFamily: fonts.serif, fontSize: 18, lineHeight: 34, color: colors.text }}>
            {w.segs.map((s: Segment, i: number) => {
              if (typeof s === 'string') return s;
              const nums = studyNumbers(s[1]).filter((n) => n !== 'H853' || studyNumbers(s[1]).length === 1);
              if (!nums.length) return s[0];
              return (
                <Text
                  key={i}
                  onPress={() => router.push({ pathname: '/word/[num]', params: { num: nums[0], word: s[0], ref: `${passage.book}.${passage.chapter}.${w.verse}` } })}
                  style={{ color: colors.primary, backgroundColor: colors.accent + '1A', borderRadius: 4 }}>
                  {s[0]}
                  <Text style={{ fontSize: 10, color: colors.accent, fontFamily: fonts.sans }}> {nums[0]}</Text>
                </Text>
              );
            })}
          </Text>
        </View>
      ))}
      {passage.verse && (passage.endVerse ?? passage.verse) > last ? <Txt variant="small">Showing the first {last - first + 1} verses.</Txt> : null}
    </View>
  );
}

function CrossRefs({ passage, onClip }: { passage: BibleRef; onClip?: OnClip }) {
  const [all, setAll] = useState(false);
  const { data, error } = useAsync(async () => {
    const refs = await crossRefs(passage.book, passage.chapter, passage.verse ?? 1, passage.verse ? (passage.endVerse ?? passage.verse) : 200);
    return refs;
  }, [passage.book, passage.chapter, passage.verse, passage.endVerse]);
  if (error) return <Problem message={error} />;
  if (!data) return <Loading />;
  if (!data.length) return <Problem message="No cross-references for this passage." />;
  return (
    <View style={{ gap: space.sm }}>
      <Txt variant="small">{data.length} from the Treasury of Scripture Knowledge.</Txt>
      {(all ? data : data.slice(0, 15)).map((r, i) => (
        <XrefRow key={i} r={r} onClip={onClip} />
      ))}
      {!all && data.length > 15 ? <Button small variant="ghost" title={`Show all ${data.length}`} onPress={() => setAll(true)} /> : null}
    </View>
  );
}

function XrefRow({ r, onClip, why }: { r: BibleRef; onClip?: OnClip; why?: string }) {
  const { data } = useAsync(async () => {
    const ch = await getChapter('kjv', r.book, r.chapter);
    const a = r.verse ?? 1;
    return ch.verses.slice(a - 1, r.verse ? (r.endVerse ?? r.verse) : a + 2).join(' ');
  }, [r.book, r.chapter, r.verse, r.endVerse]);
  const label = formatReference(r);
  return (
    <Item title={label} onPress={() => openBible(r)} onClip={onClip && data ? () => onClip(data, `${label} (KJV)${why ? ` — ${why}` : ''}`, { type: 'bible', ref: r }) : undefined}>
      {why ? <Txt variant="small">{why}</Txt> : null}
      <Serif lines={3}>{data ?? ' '}</Serif>
    </Item>
  );
}

function Doctrines({ passage, insights, onClip, claude }: { passage: BibleRef; insights?: PassageInsights | null; onClip?: OnClip; claude?: boolean }) {
  const { colors } = useTheme();
  const { data, error } = useAsync(async () => {
    const [list, tied] = await Promise.all([doctrineList(), doctrinesFor(passage)]);
    return { list, tied };
  }, [passage.book, passage.chapter, passage.verse, passage.endVerse]);
  if (error) return <Problem message={error} />;
  if (!data) return <Loading />;
  const byId = new Map(data.list.doctrines.map((d) => [d.id, d]));
  const fromClaude = new Map((insights?.doctrines ?? []).map((d) => [d.id, d]));
  const ids = Array.from(new Set([...(insights?.doctrines ?? []).filter((d) => d.weight === 'central').map((d) => d.id), ...data.tied.doctrines.slice(0, 12).map((d) => d.id), ...(insights?.doctrines ?? []).map((d) => d.id)]));
  if (!ids.length) return <Problem message={`No doctrines are tied to this passage in the library yet.${claude ? ' Ask Claude (the last tab) to study it.' : ''}`} />;
  return (
    <View style={{ gap: space.sm }}>
      <Txt variant="small">
        Doctrines the confessions prove from this text, and those the old writers discuss when they cite it{data.tied.cited ? ` (${data.tied.cited} paragraphs)` : ''}
        {insights ? ', with Claude’s reading of the passage' : ''}. Tap one to see where it meets this passage.
      </Txt>
      {ids.map((id) => {
        const d = byId.get(id);
        if (!d) return null;
        const tie = data.tied.doctrines.find((x) => x.id === id);
        const c = fromClaude.get(id);
        const tags = [tie?.confession ? 'in the confessions' : '', tie && tie.n ? `${tie.n} mentions` : '', c ? `Claude: ${c.weight}` : ''].filter(Boolean).join(' · ');
        return (
          <Item key={id} icon="ribbon-outline" title={d.name} onPress={() => router.push({ pathname: '/doctrine/[id]', params: { id, passage: formatReference(passage) } })} onClip={onClip ? () => onClip(`${d.name}: ${c?.why ?? d.def}`, c ? 'Claude, on this passage' : 'Doctrine', { type: 'doctrine', id }) : undefined}>
            {tags ? <Txt variant="small" color={colors.accent}>{tags}</Txt> : null}
            <Txt variant="small" numberOfLines={3}>{c?.why ?? d.def}</Txt>
          </Item>
        );
      })}
      {(insights?.other_doctrines ?? []).map((o, i) => (
        <Item key={`o${i}`} icon="ribbon-outline" title={o.name} onClip={onClip ? () => onClip(`${o.name}: ${o.why}`, 'Claude, on this passage', { type: 'claude' }) : undefined}>
          <Txt variant="small">{o.why}</Txt>
        </Item>
      ))}
    </View>
  );
}

function Confessions({ passage, onClip }: { passage: BibleRef; onClip?: OnClip }) {
  const { data, error } = useAsync(() => citationsFor(passage.book, passage.chapter, passage.verse ?? 1, passage.verse ? (passage.endVerse ?? passage.verse) : 200), [passage.book, passage.chapter, passage.verse, passage.endVerse]);
  if (error) return <Problem message={error} />;
  if (!data) return <Loading />;
  if (!data.length) return <Problem message="No confession or catechism cites this passage as a proof text. Try the Doctrines tab for where they state its doctrine." />;
  return (
    <View style={{ gap: space.sm }}>
      <Txt variant="small">Where the confessions and catechisms cite this passage as a proof text.</Txt>
      {data.map((c, i) => (
        <Item key={i} icon="document-text-outline" title={c.label} onPress={() => router.push({ pathname: '/library/[id]/[chapter]', params: { id: c.bk, chapter: String(c.ch), block: String(c.bl) } })} onClip={onClip ? () => onClip(c.q, c.label, { type: 'book', bookId: c.bk, bookTitle: c.label, author: '', chapter: c.ch, chapterTitle: c.label, block: c.bl, quote: c.q }) : undefined}>
          <Serif lines={4}>{c.q}</Serif>
        </Item>
      ))}
    </View>
  );
}

function Commentaries({ passage, step, onClip }: { passage: BibleRef; step?: StepDef | null; onClip?: OnClip }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState<string | null>(null);
  const v = passage.verse ?? 1;
  const { data, error } = useAsync(
    () =>
      Promise.all(
        commentariesFor(passage.book).map(async (c) => {
          const cb = await loadCommentaryBook(c.id, passage.book).catch(() => null);
          return { id: c.id, name: c.shortTitle || c.author, title: c.title, entry: cb ? bestEntryFor(cb, passage.chapter, v, passage.endVerse) : null };
        }),
      ),
    [passage.book, passage.chapter, v, passage.endVerse],
  );
  return (
    <View style={{ gap: space.sm }}>
      {step && step.n < 11 ? (
        <Txt variant="small" color={colors.accent}>The workbook suggests writing your own questions (Step 11) before reading the commentaries, so their answers don’t become your questions. They’re here whenever you want them.</Txt>
      ) : null}
      {error ? <Problem message={error} /> : !data ? <Loading /> : null}
      {data && !data.length ? <Problem message="No commentaries on this book yet." /> : null}
      {data?.map((c) => {
        if (!c.entry) return <Item key={c.id} icon="library-outline" title={`${c.name}: no comment on this verse`} />;
        const text = c.entry.blocks.map(blockText).join('\n\n');
        const isOpen = open === c.id;
        const where = formatReference({ book: passage.book, chapter: c.entry.chapter, verse: c.entry.verse || undefined, endVerse: c.entry.endChapter ? undefined : c.entry.endVerse });
        return (
          <Item key={c.id} icon="library-outline" title={c.name} right={where} onPress={() => setOpen(isOpen ? null : c.id)} onClip={onClip ? () => onClip(text, `${c.name}, ${c.title}, on ${where}`, { type: 'commentary-verse', commentaryId: c.id, book: passage.book, chapter: c.entry!.chapter, verse: c.entry!.verse }) : undefined}>
            <Serif lines={isOpen ? undefined : 4}>{text}</Serif>
            {isOpen ? (
              <Button small variant="ghost" icon="open-outline" title="Read in full" onPress={() => router.push({ pathname: '/commentary/[id]', params: { id: c.id, book: passage.book, chapter: String(passage.chapter), verse: String(v) } })} />
            ) : null}
          </Item>
        );
      })}
    </View>
  );
}

function Mentions({ passage, kinds, step, onClip }: { passage: BibleRef; kinds: MentionKind[]; step?: StepDef | null; onClip?: OnClip }) {
  const { colors } = useTheme();
  const [filter, setFilter] = useState<MentionKind | 'all'>('all');
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(40);
  const { data, error } = useAsync(() => mentionsFor(passage), [passage.book, passage.chapter, passage.verse, passage.endVerse, passage.endChapter]);
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data ?? []).filter((m) => kinds.includes(m.kind) && (filter === 'all' || m.kind === filter) && (!q || `${m.snip} ${sourceInfo(m.src).author} ${sourceInfo(m.src).title}`.toLowerCase().includes(q)));
  }, [data, kinds, filter, query]);
  const counts = useMemo(() => {
    const c: Partial<Record<MentionKind, number>> = {};
    for (const m of data ?? []) if (kinds.includes(m.kind)) c[m.kind] = (c[m.kind] ?? 0) + 1;
    return c;
  }, [data, kinds]);
  useEffect(() => setShown(40), [filter, query]);
  if (error) return <Problem message={error} />;
  if (!data) return <Loading />;
  const sermons = kinds.length === 1 && kinds[0] === 's';
  return (
    <View style={{ gap: space.sm }}>
      {sermons ? (
        <>
          {step && step.n < 12 ? (
            <Txt variant="small" color={colors.accent}>The workbook (Appendix B) compares other men’s sermons after your own outline exists (Step 12), so they sharpen your work rather than replace it. Open them whenever you choose.</Txt>
          ) : null}
          <Txt variant="small">Sermons and expositions in the library whose text is this passage.</Txt>
        </>
      ) : (
        <>
          <Txt variant="small">Every paragraph in the library, the commentaries and the devotionals that cites this passage: {data.filter((m) => kinds.includes(m.kind)).length} in all.</Txt>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {(['all', ...kinds] as const).map((k) => (
              <Pressable key={k} onPress={() => setFilter(k)} style={[styles.filter, { borderColor: filter === k ? colors.primary : colors.border, backgroundColor: filter === k ? colors.primary + '14' : 'transparent' }]}>
                <Text style={{ color: colors.text, fontSize: 13 }}>{k === 'all' ? 'All' : `${MENTION_KINDS[k].plural} ${counts[k] ?? 0}`}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <TextInput value={query} onChangeText={setQuery} placeholder="Search these (author, title or words)" placeholderTextColor={colors.textMuted} style={[styles.search, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]} />
        </>
      )}
      {!list.length ? <Problem message={sermons ? 'No sermon in the library takes this passage as its text. Try “In the library” for every place it is cited.' : 'Nothing found.'} /> : null}
      {list.slice(0, shown).map((m, i) => (
        <MentionRow key={i} m={m} onClip={onClip} />
      ))}
      {list.length > shown ? <Button small variant="ghost" title={`Show more (${list.length - shown})`} onPress={() => setShown((n) => n + 60)} /> : null}
    </View>
  );
}

export function MentionRow({ m, onClip }: { m: Mention; onClip?: OnClip }) {
  const info = sourceInfo(m.src);
  const place = mentionPlace(m);
  const href = mentionHref(m);
  const source = [info.author, info.title, place].filter(Boolean).join(', ');
  const icon: IconName = m.kind === 's' ? 'mic-outline' : m.kind === 'c' ? 'library-outline' : m.kind === 'd' ? 'sunny-outline' : m.kind === 'p' ? 'document-text-outline' : 'book-outline';
  return (
    <Item icon={icon} title={info.author ? `${info.author}, ${info.title}` : info.title} onPress={() => router.push(href as Href)} onClip={onClip ? () => onClip(m.snip.replace(/^…|…$/g, ''), source, clipFrom(m, info, place)) : undefined}>
      <Txt variant="small" numberOfLines={1}>{place}</Txt>
      {m.kind !== 's' ? <Serif lines={4}>{m.snip}</Serif> : null}
    </Item>
  );
}

function clipFrom(m: Mention, info: { title: string; author: string }, place: string): ClipSource {
  if (m.src[0] === 'b') return { type: 'book', bookId: m.src.slice(2), bookTitle: info.title, author: info.author, chapter: Number(m.loc[0]), chapterTitle: place, block: Number(m.loc[1]), quote: m.snip };
  if (m.src[0] === 'c') return { type: 'commentary', commentaryId: m.src.slice(2), title: info.title, author: info.author, book: String(m.loc[0]), chapter: Number(m.loc[1]), ref: place, block: Number(m.loc[3]), quote: m.snip };
  const period = Number(m.loc[2]) ? 'evening' : 'morning';
  return { type: 'devotional', devotionalId: m.src.slice(2), title: info.title, author: info.author, month: Number(m.loc[0]), day: Number(m.loc[1]), period, block: Number(m.loc[3]), quote: m.snip };
}

function Devotionals({ passage, onClip }: { passage: BibleRef; onClip?: OnClip }) {
  const { data, error } = useAsync(() => devotionalsFor(passage.book, passage.chapter, passage.verse ?? 1, passage.verse ? (passage.endVerse ?? passage.verse) : 200), [passage.book, passage.chapter, passage.verse, passage.endVerse]);
  if (error) return <Problem message={error} />;
  if (!data) return <Loading />;
  return (
    <View style={{ gap: space.sm }}>
      <Txt variant="small">{data.length ? 'Devotional readings written on this passage, for meditation (Step 9).' : 'No devotional reading takes this passage as its text. “In the library” lists the readings that cite it.'}</Txt>
      {data.map((d: DevotionalRef, i: number) => {
        const meta = getDevotionalMeta(d.d);
        const date = `${new Date().getFullYear()}-${String(d.m).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;
        const when = `${MONTHS[d.m - 1]} ${d.day}, ${d.p}`;
        return (
          <Item key={i} icon={d.p === 'evening' ? 'moon-outline' : 'sunny-outline'} title={meta?.author ?? d.d} right={when} onPress={() => router.push({ pathname: '/devotional/[id]', params: { id: d.d, date, period: d.p } })} onClip={onClip ? () => onClip(d.s, `${meta?.author ?? ''}, ${meta?.title ?? ''}, ${when}`) : undefined}>
            <Serif lines={2}>“{d.s}”</Serif>
          </Item>
        );
      })}
    </View>
  );
}

// ─────────────── Claude ───────────────

const USE_LABELS: Record<PassageInsights['uses'][number]['kind'], string> = {
  instruction: 'Instruction', refutation: 'Confutation', exhortation: 'Exhortation', dehortation: 'Dehortation', comfort: 'Comfort', trial: 'Trial',
};

function Claude({ passage, unit, label, step, work, insights, onInsights, onSuggestions, onClip }: Omit<Props, 'initial'> & { label: string }) {
  const { colors } = useTheme();
  const [busy, setBusy] = useState<'passage' | 'step' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ask, setAsk] = useState('');
  const live = api.mode === 'supabase';
  const clip = (text: string, what: string) => onClip?.(text, `Claude (AI), ${what}`, { type: 'claude' });

  const passageText = async () => {
    const ch = await getChapter('kjv', passage.book, passage.chapter);
    const a = passage.verse ?? 1;
    return ch.verses.slice(a - 1, passage.verse ? (passage.endVerse ?? passage.verse) : ch.verses.length).map((t, i) => `${a + i} ${t}`).join('\n');
  };
  const studyPassage = async (refresh = false) => {
    setBusy('passage');
    setErr(null);
    try {
      const r = await api.assist<{ insights: PassageInsights }>({ action: 'passage', ref: insightKey(passage), reference: label, text: await passageText(), unit: unit ? formatReference(unit) : undefined, refresh });
      onInsights?.(r.insights);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };
  const helpWithStep = async () => {
    if (!step) return;
    setBusy('step');
    setErr(null);
    try {
      const fields = Object.fromEntries(Object.entries(work?.fields ?? {}).filter(([, v]) => v?.trim()).map(([id, v]) => [labelFor(step, id), withoutLicensed(v)]));
      const clips = (work?.clips ?? []).map((c) => (isLicensed(c.source) ? `[verse not copied] (${c.source})` : `“${c.text}” (${c.source})`)).join('\n');
      if (clips) fields['Quotations he has gathered'] = clips;
      const transcripts = (work?.photos ?? []).map((p) => p.transcript).filter(Boolean).join('\n\n');
      if (transcripts) fields['His handwritten notes'] = transcripts;
      const r = await api.assist<{ suggestions: { suggestions: { title: string; body: string }[]; questions: string[]; cautions: string[] } }>({
        action: 'step', step: step.n, stepTitle: step.title, reference: label, text: await passageText(), work: fields, request: withoutLicensed(ask.trim()) || undefined,
      });
      onSuggestions?.({ ...r.suggestions, asked: ask.trim() || undefined, at: new Date().toISOString() });
      setAsk('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const s = work?.suggestions;
  return (
    <View style={{ gap: space.md }}>
      <Txt variant="small">
        Claude reads the passage and suggests material to think with: doctrines, words, cross references, questions, misreadings, the way to Christ. Its study of a passage is saved and shared with the church’s other pastors, so it fills in as the Workshop is used. Treat it as a well-read helper, not an authority; test everything by the text.
      </Txt>
      {!live ? <Problem message="Claude works in the live app, once Supabase and the sermon-assist function are set up (docs/SERMON_WORKSHOP.md)." /> : null}
      {err ? <Txt variant="small" color={colors.danger}>{err}</Txt> : null}

      {step ? (
        <View style={[styles.box, { borderColor: colors.border, backgroundColor: colors.card }]}>
          <Txt variant="h3">Help with Step {step.n}</Txt>
          <Txt variant="small">Sends this step’s notes (and transcribed photos) with the passage, and asks for suggestions that build on your own work. Claude works from the KJV; NASB and ESV verses you have clipped are sent as the reference only.</Txt>
          <TextInput value={ask} onChangeText={setAsk} multiline placeholder="Ask something specific (optional)" placeholderTextColor={colors.textMuted} style={[styles.search, { minHeight: 60, color: colors.text, borderColor: colors.border }]} />
          <Button small icon="sparkles-outline" title={s ? 'Ask again' : `Suggest for Step ${step.n}`} disabled={!live} loading={busy === 'step'} onPress={helpWithStep} />
          {s ? (
            <View style={{ gap: space.sm }}>
              {s.asked ? <Txt variant="small">You asked: “{s.asked}”</Txt> : null}
              {s.suggestions.map((x, i) => (
                <Item key={i} title={x.title} onClip={onClip ? () => clip(`${x.title}: ${x.body}`, `on Step ${step.n}`) : undefined}>
                  <Txt variant="small">{x.body}</Txt>
                </Item>
              ))}
              <Bullets title="Questions to sharpen this step" items={s.questions} onClip={onClip ? (t) => clip(t, `on Step ${step.n}`) : undefined} />
              <Bullets title="Cautions" items={s.cautions} onClip={onClip ? (t) => clip(t, `on Step ${step.n}`) : undefined} />
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={[styles.box, { borderColor: colors.border, backgroundColor: colors.card }]}>
        <Txt variant="h3">Study of {label}</Txt>
        {!insights ? (
          <Button small icon="sparkles-outline" title="Study this passage with Claude" disabled={!live} loading={busy === 'passage'} onPress={() => studyPassage(false)} />
        ) : (
          <View style={{ gap: space.sm }}>
            <Section title="What it says" text={insights.summary} onClip={onClip ? (t) => clip(t, 'summary') : undefined} />
            <Section title="Context" text={insights.context} onClip={onClip ? (t) => clip(t, 'context') : undefined} />
            {insights.key_words.length ? (
              <>
                <Txt variant="label">Key words</Txt>
                {insights.key_words.map((k, i) => (
                  <Item key={i} title={`${k.word}${k.original ? ` (${k.original})` : ''}`} right={k.strongs || undefined} onPress={/^[HG]\d+$/.test(k.strongs) ? () => router.push({ pathname: '/word/[num]', params: { num: k.strongs, word: k.word } }) : undefined} onClip={onClip ? () => clip(`${k.word} (${k.original}${k.strongs ? `, ${k.strongs}` : ''}): ${k.note}`, 'key words') : undefined}>
                    <Txt variant="small">{k.note}</Txt>
                  </Item>
                ))}
              </>
            ) : null}
            {insights.cross_references.length ? (
              <>
                <Txt variant="label">Cross references</Txt>
                {insights.cross_references.map((x, i) => {
                  const r = parseReference(x.reference.replace(/[–—]/g, '-'));
                  return r ? <XrefRow key={i} r={r} why={x.why} onClip={onClip} /> : <Item key={i} title={x.reference}><Txt variant="small">{x.why}</Txt></Item>;
                })}
              </>
            ) : null}
            {insights.confessions.length ? (
              <>
                <Txt variant="label">In the confessions</Txt>
                {insights.confessions.map((x, i) => (
                  <Item key={i} icon="document-text-outline" title={x.reference} onClip={onClip ? () => clip(`${x.reference}: ${x.why}`, 'confessions') : undefined}>
                    <Txt variant="small">{x.why}</Txt>
                  </Item>
                ))}
              </>
            ) : null}
            <Bullets title="Questions to put to the text (Step 11)" items={insights.questions} onClip={onClip ? (t) => clip(t, 'questions') : undefined} />
            {insights.misreadings.length ? (
              <>
                <Txt variant="label">Common misreadings</Txt>
                {insights.misreadings.map((m, i) => (
                  <Item key={i} title={m.misreading} onClip={onClip ? () => clip(`Misreading: ${m.misreading} Correction: ${m.correction}`, 'misreadings') : undefined}>
                    <Txt variant="small">{m.correction}</Txt>
                  </Item>
                ))}
              </>
            ) : null}
            <Section title="To Christ" text={insights.christ} onClip={onClip ? (t) => clip(t, 'the way to Christ') : undefined} />
            {insights.uses.length ? (
              <>
                <Txt variant="label">Uses the text supports</Txt>
                {insights.uses.map((u, i) => (
                  <Item key={i} title={USE_LABELS[u.kind] ?? u.kind} onClip={onClip ? () => clip(`${USE_LABELS[u.kind] ?? u.kind}: ${u.text}`, 'uses') : undefined}>
                    <Txt variant="small">{u.text}</Txt>
                  </Item>
                ))}
              </>
            ) : null}
            <Button small variant="ghost" icon="refresh-outline" title="Ask Claude to study it afresh" disabled={!live} loading={busy === 'passage'} onPress={() => studyPassage(true)} />
          </View>
        )}
      </View>
    </View>
  );
}

function Section({ title, text, onClip }: { title: string; text: string; onClip?: (t: string) => void }) {
  if (!text?.trim()) return null;
  return (
    <Item title={title} onClip={onClip ? () => onClip(text) : undefined}>
      <Txt variant="small">{text}</Txt>
    </Item>
  );
}

function Bullets({ title, items, onClip }: { title: string; items: string[]; onClip?: (t: string) => void }) {
  const { colors } = useTheme();
  if (!items?.length) return null;
  return (
    <View style={{ gap: 4 }}>
      <Txt variant="label">{title}</Txt>
      {items.map((t, i) => (
        <Bullet key={i} t={t} onClip={onClip} color={colors.primary} />
      ))}
    </View>
  );
}

function Bullet({ t, onClip, color }: { t: string; onClip?: (t: string) => void; color: string }) {
  const row = useRef<ViewInstance>(null);
  useDraggable(row, onClip ? () => caught(() => onClip(t)) : null);
  return (
    <View ref={row} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6 }}>
      <Txt variant="small" style={{ flex: 1 }}>• {t}</Txt>
      {onClip ? <IconButton name="add-circle-outline" size={18} color={color} label="Clip" onPress={() => onClip(t)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tab: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 7, borderRadius: radius.pill, borderWidth: 1 },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: space.md },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  filter: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5 },
  search: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15 },
  box: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, padding: space.md, gap: space.sm },
});
