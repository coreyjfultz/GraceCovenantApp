import * as WebBrowser from 'expo-web-browser';
import { useMemo } from 'react';
import { Platform, Text, View, type TextStyle } from 'react-native';

import { cleanRef, findReferences } from '@/lib/bible/refs';
import { openBible } from '@/lib/bible/state';
import { fonts, useReaderTheme } from '@/lib/theme';

import { Icon } from '../ui';

/**
 * A paragraph (string) or a styled block. `credit` is a small attribution line (e.g. a
 * "used by permission" notice). Any object block may carry `links`: words or phrases in its
 * text that open a web page when tapped, e.g. { "here": "https://…" }.
 */
export type Block = string | { t: 'h' | 'q' | 'v' | 'sig' | 'credit'; text: string; links?: Record<string, string> };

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
  onBlockLayout?: (index: number, y: number, height: number) => void;
  /** A paragraph to highlight briefly (e.g. arriving from a note). */
  flash?: number | null;
  /** The paragraph being read aloud. */
  reading?: number | null;
  /** Words marked in each paragraph: highlights (a colour) and words with a note (underlined). */
  spans?: Map<number, Span[]>;
  /** Make Scripture references in the text tappable (default on). */
  linkScripture?: boolean;
  /** The passage being expounded, so "ver. 4" / "v. 4" link to its verses (commentaries). */
  context?: { book: string; chapter: number } | null;
};

type Piece = string | { text: string; ref: ReturnType<typeof cleanRef> } | { text: string; url: string };

/** Characters `start` to `end` of a paragraph, marked with a background colour and/or an underline. */
export type Span = { start: number; end: number; color?: string; underline?: string };

/** Cut a paragraph's pieces where marked spans begin and end, so each run can be styled. */
function cut(pieces: Piece[], spans: Span[] | undefined): { piece: Piece; color?: string; underline?: string }[] {
  if (!spans?.length) return pieces.map((piece) => ({ piece }));
  const out: { piece: Piece; color?: string; underline?: string }[] = [];
  let o = 0;
  for (const p of pieces) {
    const text = typeof p === 'string' ? p : p.text;
    const n = text.length;
    const at = new Set([0, n]);
    for (const s of spans) {
      if (s.start - o > 0 && s.start - o < n) at.add(s.start - o);
      if (s.end - o > 0 && s.end - o < n) at.add(s.end - o);
    }
    const stops = [...at].sort((a, b) => a - b);
    for (let k = 0; k + 1 < stops.length; k++) {
      const a = stops[k];
      const b = stops[k + 1];
      const part = text.slice(a, b);
      const over = spans.filter((s) => s.start <= o + a && s.end >= o + b);
      const color = [...over].reverse().find((s) => s.color)?.color;
      const underline = over.find((s) => s.underline)?.underline;
      out.push({ piece: typeof p === 'string' ? part : { ...p, text: part }, color, underline });
    }
    o += n;
  }
  return out;
}

/** Split out the phrases a block marks as web links (the first time each appears). */
function webLinks(pieces: Piece[], links: Record<string, string>): Piece[] {
  let out = pieces;
  for (const [phrase, url] of Object.entries(links)) {
    let done = false;
    out = out.flatMap((p) => {
      if (done || typeof p !== 'string') return [p];
      const at = p.search(new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`));
      if (at < 0) return [p];
      done = true;
      return [p.slice(0, at), { text: phrase, url }, p.slice(at + phrase.length)].filter((x) => x !== '');
    });
  }
  return out;
}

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
export function Blocks({ blocks, onPressBlock, selected, marks, onPressMark, onBlockLayout, flash, reading, spans, linkScripture = true, context }: Props) {
  const { colors, fontSize, lineHeight } = useReaderTheme();
  const ctxBook = context?.book;
  const ctxChapter = context?.chapter;
  const pieces = useMemo(
    () =>
      blocks.map((b) => {
        const base = linkScripture && !(typeof b !== 'string' && b.t === 'credit') ? linkify(blockText(b), ctxBook ? { book: ctxBook, chapter: ctxChapter ?? 1 } : null) : [blockText(b)];
        return typeof b !== 'string' && b.links ? webLinks(base, b.links) : base;
      }),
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
        // a whole stanza (lines separated by "\n") reads as a hymn verse with a gap after it;
        // single verse lines quoted inside prose stay italic and close together
        return b.text.includes('\n')
          ? { ...base, paddingLeft: fontSize * 0.6, marginBottom: fontSize * 0.9 }
          : { ...base, paddingLeft: fontSize * 1.2, fontStyle: 'italic' };
      case 'sig':
        return { ...base, fontSize: fontSize * 0.98, color: colors.muted, fontStyle: 'italic', textAlign: 'center', marginVertical: fontSize * 0.8, paddingHorizontal: fontSize };
      case 'credit':
        return { ...base, fontSize: fontSize * 0.78, lineHeight: lineHeight * 0.8, color: colors.muted, marginVertical: fontSize * 0.6 };
    }
  };

  return (
    <View>
      {blocks.map((b, i) => {
        const count = marks?.get(i) ?? 0;
        const on = selected === i || flash === i || reading === i;
        return (
          <View key={i} onLayout={onBlockLayout ? (e) => onBlockLayout(i, e.nativeEvent.layout.y, e.nativeEvent.layout.height) : undefined}>
            <Text
              // On a computer the text can always be highlighted; a click that ends a highlight
              // doesn't open the paragraph's menu.
              selectable={Platform.OS === 'web' || !onPressBlock}
              onPress={onPressBlock ? () => (Platform.OS === 'web' && window.getSelection()?.toString().trim() ? undefined : onPressBlock(i)) : undefined}
              style={[
                style(b),
                on && { backgroundColor: colors.selection, borderRadius: 4 },
                selected === i && { textDecorationLine: 'underline', textDecorationColor: colors.verseNum },
              ]}>
              {cut(pieces[i], spans?.get(i)).map(({ piece: p, color, underline }, k) => {
                const mark: TextStyle | null =
                  color || underline
                    ? { backgroundColor: color, ...(underline ? { textDecorationLine: 'underline', textDecorationStyle: 'solid', textDecorationColor: underline } : null) }
                    : null;
                if (typeof p === 'string') return mark ? <Text key={k} style={mark}>{p}</Text> : p;
                if ('url' in p)
                  return (
                    <Text
                      key={k}
                      onPress={() => WebBrowser.openBrowserAsync(p.url)}
                      accessibilityRole="link"
                      style={[{ color: colors.verseNum, textDecorationLine: 'underline', textDecorationColor: colors.verseNum }, mark]}>
                      {p.text}
                    </Text>
                  );
                return (
                  <Text
                    key={k}
                    onPress={() => openBible(p.ref)}
                    accessibilityRole="link"
                    style={[{ color: colors.verseNum, textDecorationLine: 'underline', textDecorationStyle: 'dotted', textDecorationColor: colors.verseNum }, mark]}>
                    {p.text}
                  </Text>
                );
              })}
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
