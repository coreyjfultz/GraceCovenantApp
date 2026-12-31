import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Pressable, Share, StyleSheet, Text, View, type LayoutChangeEvent, type ScrollViewInstance } from 'react-native';

import { HIGHLIGHT_COLORS } from '@/lib/bible/state';
import { notesByBlock, useNotes, type NoteLocation } from '@/lib/notes';
import { highlightKey, highlightsOnPage, pageOf, useReaderHighlights } from '@/lib/readerHighlights';
import { openClipSheet, useClipLabel, useClipSource } from '@/lib/workshop/clipping';
import { radius, space, useReaderTheme, useTheme } from '@/lib/theme';

import { NotesSheet, paragraphSheetItems } from '../VerseNotes';
import { IconButton } from '../ui';
import { blockText, type Block, type Span } from './Blocks';
import { WordPicker, type Chosen } from './WordPicker';

type Options = {
  blocks?: Block[] | undefined;
  /** Instead of `blocks`: the text of paragraph `i` (for pages built from several sections). */
  textOf?: (index: number) => string;
  /** Is this saved location on the page being read? */
  match: (loc: NoteLocation) => boolean;
  /** Describe paragraph `block` as a note location. */
  locate: (block: number, quote: string) => NoteLocation;
  /** e.g. "— John Bunyan, The Pilgrim's Progress" for copy/share. */
  citation: string;
  scrollRef: RefObject<ScrollViewInstance | null>;
  /** Paragraph to bring into view on arrival (from a note). */
  initialBlock?: number | null;
  /** Start reading aloud from a paragraph, where there is a recording. */
  onListen?: ((block: number) => void) | null;
  /** Extra room under the paragraph's menu (for the audio player). */
  lift?: number;
};

/**
 * Paragraph notes for the book and devotional readers: tap a paragraph to write a note,
 * copy or share it, or choose some of its words to highlight or write a note on; paragraphs
 * with notes show ✎ (and the words a note is on are underlined); arriving from a note scrolls
 * to and highlights its paragraph.
 */
export function useParagraphNotes({ blocks, textOf, match, locate, citation, scrollRef, initialBlock, onListen, lift = 0 }: Options) {
  const { colors } = useTheme();
  const reader = useReaderTheme();
  const { notes } = useNotes();
  const clipLabel = useClipLabel();
  const [highlights, setHighlights] = useReaderHighlights();
  const [selected, setSelected] = useState<number | null>(null);
  const [choosing, setChoosing] = useState<number | null>(null);
  const [sheetBlock, setSheetBlock] = useState<number | null>(null);
  const [flash, setFlash] = useState<number | null>(null);
  const containerY = useRef(0);
  const blockY = useRef<Record<number, number>>({});
  const scrolled = useRef(false);

  // Text copied from this page is clipped with this source.
  useClipSource(clipLabel ? citation.replace(/^—\s*/, '') : null);

  const byBlock = useMemo(() => notesByBlock(notes, match), [notes, match]);
  const marks = useMemo(() => new Map([...byBlock].map(([k, v]) => [k, v.length])), [byBlock]);

  // Highlighted words, and the words notes are on.
  const page = pageOf(locate(0, ''));
  const onPage = useMemo(() => highlightsOnPage(highlights, page), [highlights, page]);
  const dark = reader.name === 'night';
  const spans = useMemo(() => {
    const m = new Map<number, Span[]>();
    const add = (i: number, s: Span) => m.set(i, [...(m.get(i) ?? []), s]);
    onPage.forEach((hs, i) => hs.forEach((h) => add(i, { start: h.start, end: h.end, color: HIGHLIGHT_COLORS[h.color][dark ? 'dark' : 'light'] })));
    byBlock.forEach((ns, i) =>
      ns.forEach((n) => n.location?.start != null && n.location.end != null && add(i, { start: n.location.start, end: n.location.end, underline: reader.colors.verseNum })),
    );
    return m;
  }, [onPage, byBlock, dark, reader.colors.verseNum]);

  const tryScroll = () => {
    if (scrolled.current || initialBlock == null || blockY.current[initialBlock] == null) return;
    scrolled.current = true;
    const y = containerY.current + blockY.current[initialBlock];
    setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, y - 80), animated: true }), 250);
    setFlash(initialBlock);
  };
  useEffect(() => {
    if (flash == null) return;
    const t = setTimeout(() => setFlash(null), 2600);
    return () => clearTimeout(t);
  }, [flash]);

  const quoteOf = (i: number) => (textOf ? textOf(i) : blocks?.[i] ? blockText(blocks[i]) : '');
  const write = (i: number) => {
    const quote = quoteOf(i);
    router.push({ pathname: '/notes/[id]', params: { id: 'new', location: JSON.stringify(locate(i, quote.length > 400 ? quote.slice(0, 400) + '…' : quote)) } });
  };

  /** Pastors can clip a paragraph into a sermon preparation. */
  const clip = (i: number) => {
    const quote = quoteOf(i);
    openClipSheet({ text: quote, source: citation.replace(/^—\s*/, ''), from: locate(i, quote.length > 400 ? quote.slice(0, 400) + '…' : quote) });
  };

  // ── chosen words ──
  const short = (q: string) => (q.length > 400 ? q.slice(0, 400) + '…' : q);
  const wordsAt = (i: number, c: Chosen) => ({ ...locate(i, short(c.quote)), start: c.start, end: c.end });
  const words = {
    onHighlight: (c: Chosen, color: keyof typeof HIGHLIGHT_COLORS) => {
      if (choosing == null) return;
      const i = choosing;
      setHighlights((all) => {
        const next = { ...all };
        // A new highlight replaces any it overlaps.
        for (const h of onPage.get(i) ?? []) if (h.start < c.end && h.end > c.start) delete next[h.key];
        next[highlightKey(page, i, c.start, c.end)] = color;
        return next;
      });
      setChoosing(null);
    },
    onRemove: (keys: string[]) => {
      setHighlights((all) => {
        const next = { ...all };
        keys.forEach((k) => delete next[k]);
        return next;
      });
      setChoosing(null);
    },
    onNote: (c: Chosen) => {
      if (choosing == null) return;
      const loc = wordsAt(choosing, c);
      setChoosing(null);
      router.push({ pathname: '/notes/[id]', params: { id: 'new', location: JSON.stringify(loc) } });
    },
    onCopy: async (c: Chosen) => {
      await Clipboard.setStringAsync(`“${c.quote}”\n${citation}`);
      setChoosing(null);
    },
    onShare: (c: Chosen) => {
      Share.share({ message: `“${c.quote}”\n${citation}` }).catch(() => {});
      setChoosing(null);
    },
    onClip: (c: Chosen) => {
      if (choosing == null) return;
      const from = wordsAt(choosing, c);
      setChoosing(null);
      openClipSheet({ text: c.quote, source: citation.replace(/^—\s*/, ''), from });
    },
  };

  const blockProps = {
    selected,
    flash,
    marks,
    spans,
    onPressBlock: (i: number) => setSelected((s) => (s === i ? null : i)),
    onPressMark: (i: number) => setSheetBlock(i),
    onBlockLayout: (i: number, y: number) => {
      blockY.current[i] = y;
      if (i === initialBlock) tryScroll();
    },
  };
  const onContainerLayout = (e: LayoutChangeEvent) => {
    containerY.current = e.nativeEvent.layout.y;
    tryScroll();
  };

  const overlay = (
    <>
      {selected != null ? (
        <View style={[styles.bar, { bottom: 64 + lift, backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={{ flex: 1, alignItems: 'flex-start' }}>
            <Pressable
              onPress={() => { setChoosing(selected); setSelected(null); }}
              accessibilityRole="button"
              accessibilityLabel="Choose words to highlight or write a note on"
              style={[styles.choose, { borderColor: colors.primary }]}>
              <Text numberOfLines={1} style={{ color: colors.primary, fontWeight: '700' }}>Choose words</Text>
            </Pressable>
          </View>
          {onListen ? <IconButton name="headset-outline" label="Listen from here" onPress={() => { onListen(selected); setSelected(null); }} /> : null}
          <IconButton name="create-outline" label="Write a note on this paragraph" onPress={() => { write(selected); setSelected(null); }} />
          {clipLabel ? <IconButton name="document-attach-outline" label={clipLabel} onPress={() => { clip(selected); setSelected(null); }} /> : null}
          <IconButton name="copy-outline" label="Copy" onPress={async () => { await Clipboard.setStringAsync(`“${quoteOf(selected)}”\n${citation}`); setSelected(null); }} />
          <IconButton name="share-outline" label="Share" onPress={() => { Share.share({ message: `“${quoteOf(selected)}”\n${citation}` }).catch(() => {}); setSelected(null); }} />
          <IconButton name="close" label="Cancel" onPress={() => setSelected(null)} />
        </View>
      ) : null}
      <WordPicker
        visible={choosing != null}
        text={choosing != null ? quoteOf(choosing) : ''}
        existing={choosing != null ? onPage.get(choosing) ?? [] : []}
        clipLabel={clipLabel}
        {...words}
        onClose={() => setChoosing(null)}
      />
      <NotesSheet
        visible={sheetBlock != null}
        title="this paragraph"
        items={paragraphSheetItems(sheetBlock != null ? byBlock.get(sheetBlock) ?? [] : [])}
        onClose={() => setSheetBlock(null)}
        onAdd={() => {
          const b = sheetBlock;
          setSheetBlock(null);
          if (b != null) write(b);
        }}
      />
    </>
  );

  return { blockProps, onContainerLayout, overlay };
}

const styles = StyleSheet.create({
  choose: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: radius.pill, borderWidth: 1.5 },
  bar: {
    position: 'absolute', left: space.md, right: space.md, flexDirection: 'row', alignItems: 'center', gap: 4,
    padding: space.sm, paddingLeft: space.lg, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6, maxWidth: 680, alignSelf: 'center',
  },
});
