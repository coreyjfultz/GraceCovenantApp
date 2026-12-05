import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Share, StyleSheet, Text, View, type LayoutChangeEvent, type ScrollViewInstance } from 'react-native';

import { notesByBlock, useNotes, type NoteLocation } from '@/lib/notes';
import { useSession } from '@/lib/session';
import { openClipSheet, useClipSource } from '@/lib/workshop/clipping';
import { radius, space, useTheme } from '@/lib/theme';

import { NotesSheet, paragraphSheetItems } from '../VerseNotes';
import { IconButton } from '../ui';
import { blockText, type Block } from './Blocks';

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
};

/**
 * Paragraph notes for the book and devotional readers: tap a paragraph to write a note,
 * copy or share it; paragraphs with notes show ✎; arriving from a note scrolls to and
 * highlights its paragraph.
 */
export function useParagraphNotes({ blocks, textOf, match, locate, citation, scrollRef, initialBlock }: Options) {
  const { colors } = useTheme();
  const { notes } = useNotes();
  const { isPastor } = useSession();
  const [selected, setSelected] = useState<number | null>(null);
  const [sheetBlock, setSheetBlock] = useState<number | null>(null);
  const [flash, setFlash] = useState<number | null>(null);
  const containerY = useRef(0);
  const blockY = useRef<Record<number, number>>({});
  const scrolled = useRef(false);

  // Text copied from this page is clipped with this source.
  useClipSource(isPastor ? citation.replace(/^—\s*/, '') : null);

  const byBlock = useMemo(() => notesByBlock(notes, match), [notes, match]);
  const marks = useMemo(() => new Map([...byBlock].map(([k, v]) => [k, v.length])), [byBlock]);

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

  const blockProps = {
    selected,
    flash,
    marks,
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
        <View style={[styles.bar, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={{ color: colors.text, fontWeight: '700', flex: 1 }}>Paragraph</Text>
          <IconButton name="create-outline" label="Write a note on this paragraph" onPress={() => { write(selected); setSelected(null); }} />
          {isPastor ? <IconButton name="document-attach-outline" label="Add to a sermon preparation" onPress={() => { clip(selected); setSelected(null); }} /> : null}
          <IconButton name="copy-outline" label="Copy" onPress={async () => { await Clipboard.setStringAsync(`“${quoteOf(selected)}”\n${citation}`); setSelected(null); }} />
          <IconButton name="share-outline" label="Share" onPress={() => { Share.share({ message: `“${quoteOf(selected)}”\n${citation}` }).catch(() => {}); setSelected(null); }} />
          <IconButton name="close" label="Cancel" onPress={() => setSelected(null)} />
        </View>
      ) : null}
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
  bar: {
    position: 'absolute', left: space.md, right: space.md, bottom: 64, flexDirection: 'row', alignItems: 'center', gap: 4,
    padding: space.sm, paddingLeft: space.lg, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6, maxWidth: 680, alignSelf: 'center',
  },
});
