import { useMemo } from 'react';
import { Text, View, type TextStyle } from 'react-native';

import { cleanRef, findReferences } from '@/lib/bible/refs';
import { openBible } from '@/lib/bible/state';
import { fonts, useReaderTheme } from '@/lib/theme';

import { Icon } from '../ui';

export type Block = string | { t: 'h' | 'q' | 'v' | 'sig'; text: string };

export const blockText = (b: Block) => (typeof b === 'string' ? b : b.text);

type Props = {
  blocks: Block[];
  /** Tap a paragraph to select it (for adding a note, copying, sharing). */
  onPressBlock?: (index: number) => void;
  selected?: number | null;
  /** Paragraphs that already have notes: index → number of notes. */
  marks?: Map<number, number>;
  onPressMark?: (index: number) => void;
  /** Reports each paragraph's position so a reader can scroll to it. */
  onBlockLayout?: (index: number, y: number) => void;
  /** A paragraph to highlight briefly (e.g. arriving from a note). */
  flash?: number | null;
  /** Make Scripture references in the text tappable (default on). */
  linkScripture?: boolean;
  /** The passage being expounded, so "ver. 4" / "v. 4" link to its verses (commentaries). */
  context?: { book: string; chapter: number } | null;
};

type Piece = string | { text: string; ref: ReturnType<typeof cleanRef> };

/** Split text into plain runs and Scripture references. */
function linkify(text: string, context?: { book: string; chapter: number } | null): Piece[] {
  const refs = findReferences(text, context);
  if (!refs.length) return [text];
  const out: Piece[] = [];
  let at = 0;
  for (const r of refs) {
    if (r.index < at) continue;
    if (r.index > at) out.push(text.slice(at, r.index));
    out.push({ text: r.text, ref: cleanRef(r) });
    at = r.index + r.text.length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}

/** Renders book/devotional text blocks in the reader's font, size and colours. */
export function Blocks({ blocks, onPressBlock, selected, marks, onPressMark, onBlockLayout, flash, linkScripture = true, context }: Props) {
  const { colors, fontSize, lineHeight } = useReaderTheme();
  const ctxBook = context?.book;
  const ctxChapter = context?.chapter;
  const pieces = useMemo(
    () => blocks.map((b) => (linkScripture ? linkify(blockText(b), ctxBook ? { book: ctxBook, chapter: ctxChapter ?? 1 } : null) : [blockText(b)])),
    [blocks, linkScripture, ctxBook, ctxChapter],
  );

  const style = (b: Block): TextStyle => {
    const base: TextStyle = { fontFamily: fonts.serif, fontSize, lineHeight, color: colors.text };
    if (typeof b === 'string') return { ...base, marginBottom: fontSize * 0.9 };
    switch (b.t) {
      case 'h':
        return { ...base, fontSize: fontSize * 1.08, lineHeight: lineHeight * 1.05, fontWeight: '700', marginTop: fontSize * 0.6, marginBottom: fontSize * 0.6 };
      case 'q':
        return { ...base, fontSize: fontSize * 0.94, marginBottom: fontSize * 0.9, paddingLeft: fontSize, borderLeftWidth: 2, borderLeftColor: colors.verseNum };
      case 'v':
        return { ...base, paddingLeft: fontSize * 1.2, fontStyle: 'italic' };
      case 'sig':
        return { ...base, fontSize: fontSize * 0.98, color: colors.muted, fontStyle: 'italic', textAlign: 'center', marginVertical: fontSize * 0.8, paddingHorizontal: fontSize };
    }
  };

  return (
    <View>
      {blocks.map((b, i) => {
        const count = marks?.get(i) ?? 0;
        const on = selected === i || flash === i;
        return (
          <View key={i} onLayout={onBlockLayout ? (e) => onBlockLayout(i, e.nativeEvent.layout.y) : undefined}>
            <Text
              selectable={!onPressBlock}
              onPress={onPressBlock ? () => onPressBlock(i) : undefined}
              style={[
                style(b),
                on && { backgroundColor: colors.selection, borderRadius: 4 },
                selected === i && { textDecorationLine: 'underline', textDecorationColor: colors.verseNum },
              ]}>
              {pieces[i].map((p, k) =>
                typeof p === 'string' ? (
                  p
                ) : (
                  <Text
                    key={k}
                    onPress={() => openBible(p.ref)}
                    accessibilityRole="link"
                    style={{ color: colors.verseNum, textDecorationLine: 'underline', textDecorationStyle: 'dotted', textDecorationColor: colors.verseNum }}>
                    {p.text}
                  </Text>
                ),
              )}
              {count ? (
                <Text onPress={onPressMark ? () => onPressMark(i) : undefined} accessibilityLabel={`${count} note${count > 1 ? 's' : ''} on this paragraph`}>
                  {'  '}
                  <Icon name="create" size={Math.round(fontSize * 0.8)} color={colors.verseNum} />
                  {count > 1 ? <Text style={{ fontSize: fontSize * 0.6, fontWeight: '700', color: colors.verseNum }}>{count}</Text> : null}
                </Text>
              ) : null}
            </Text>
          </View>
        );
      })}
    </View>
  );
}
