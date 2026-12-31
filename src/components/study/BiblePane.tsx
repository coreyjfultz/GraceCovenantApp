/**
 * The Bible in a Bible study: the whole chapter, with the passage being studied highlighted.
 * Tap verses to clip them into the study (or highlight words on a computer); step to the
 * chapters around it for context.
 */
import { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { BibleNotice } from '@/components/BibleNotice';
import { Button, IconButton, Txt } from '@/components/ui';
import { adjacentChapter, formatReference, type BibleRef } from '@/lib/bible/books';
import { getNamedChapter, isTranslationAvailable, nextTranslation, TRANSLATIONS, type TranslationId } from '@/lib/bible/source';
import { openBible } from '@/lib/bible/state';
import { usePrefs } from '@/lib/prefs';
import { fonts, radius, space, useReaderTheme, useTheme } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';
import type { OnClip } from '@/components/workshop/ToolsPanel';

export function BiblePane({ passage, onClip }: { passage: BibleRef; onClip: OnClip }) {
  const { colors: app } = useTheme();
  const { colors, fontSize, lineHeight } = useReaderTheme();
  const { prefs, setPref } = usePrefs();
  const translation: TranslationId = isTranslationAvailable(prefs.translation) ? prefs.translation : 'kjv';
  const abbrev = TRANSLATIONS.find((t) => t.id === translation)!.abbreviation;
  const [at, setAt] = useState({ book: passage.book, chapter: passage.chapter });
  const [picked, setPicked] = useState<number[]>([]);
  useEffect(() => setAt({ book: passage.book, chapter: passage.chapter }), [passage.book, passage.chapter]);
  // The verses before the passage fold away at first, so the passage is the first thing you see.
  const [earlier, setEarlier] = useState(false);
  useEffect(() => {
    setPicked([]);
    setEarlier(false);
  }, [at.book, at.chapter]);
  const { data: loaded, error } = useAsync(() => getNamedChapter(translation, at.book, at.chapter), [translation, at.book, at.chapter]);
  const data = loaded?.translation === translation ? loaded : undefined; // not the other version's words

  const inPassage = (v: number) => {
    if (at.book !== passage.book) return false;
    const end = passage.endChapter ?? passage.chapter;
    if (at.chapter < passage.chapter || at.chapter > end) return false;
    if (!passage.verse) return false; // a whole chapter: nothing to pick out
    const from = at.chapter === passage.chapter ? passage.verse : 1;
    const to = at.chapter === end ? (passage.endVerse ?? (passage.endChapter ? 999 : passage.verse)) : 999;
    return v >= from && v <= to;
  };
  const sorted = useMemo(() => [...picked].sort((a, b) => a - b), [picked]);
  const tap = (v: number) => {
    if (Platform.OS === 'web' && window.getSelection()?.toString().trim()) return; // finishing a highlight
    setPicked((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]));
  };
  const clip = () => {
    if (!data || !sorted.length) return;
    const ref: BibleRef = { book: at.book, chapter: at.chapter, verse: sorted[0], endVerse: sorted.length > 1 ? sorted[sorted.length - 1] : undefined };
    const text = sorted.map((v) => (sorted.length > 1 ? `${v} ` : '') + data.verses[v - 1]).join(' ');
    onClip(text, `${formatReference(ref)} (${abbrev})`, { type: 'bible', ref });
    setPicked([]);
  };
  const prev = adjacentChapter(at.book, at.chapter, -1);
  const next = adjacentChapter(at.book, at.chapter, 1);
  const here = at.book === passage.book && at.chapter === passage.chapter;
  const fold = here && !earlier && (passage.verse ?? 1) > 3 ? passage.verse! - 1 : 0;

  return (
    <View style={{ gap: space.md }}>
      <View style={styles.head}>
        <IconButton name="chevron-back" label="Previous chapter" onPress={() => prev && setAt(prev)} />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={[styles.title, { color: colors.text }]}>{formatReference(at)}</Text>
          <Pressable onPress={() => setPref('translation', nextTranslation(prefs.translation))} accessibilityLabel="Switch translation">
            <Txt variant="small" color={app.primary} style={{ fontWeight: '600' }}>{abbrev} ⇄</Txt>
          </Pressable>
        </View>
        <IconButton name="chevron-forward" label="Next chapter" onPress={() => next && setAt(next)} />
      </View>
      {!here ? <Button small variant="ghost" icon="return-up-back-outline" title={`Back to ${formatReference(passage)}`} onPress={() => setAt({ book: passage.book, chapter: passage.chapter })} style={{ alignSelf: 'center' }} /> : null}

      {sorted.length ? (
        <View style={[styles.bar, { backgroundColor: app.card, borderColor: app.border }]}>
          <Txt variant="small" style={{ flex: 1, fontWeight: '700' }} color={app.text}>
            {formatReference({ book: at.book, chapter: at.chapter, verse: sorted[0], endVerse: sorted[sorted.length - 1] })}
          </Txt>
          <Button small icon="document-attach-outline" title="Clip into my study" onPress={clip} />
          <IconButton name="close" size={18} label="Clear" onPress={() => setPicked([])} />
        </View>
      ) : (
        <Txt variant="small" style={{ textAlign: 'center' }}>
          {Platform.OS === 'web' ? 'Click verses to clip them, or highlight words.' : 'Tap verses to clip them into your study.'}
        </Txt>
      )}

      {error ? <Txt variant="small">{error}</Txt> : null}
      {error && translation !== 'kjv' ? <Button small variant="secondary" title="Read it in the KJV" onPress={() => setPref('translation', 'kjv')} style={{ alignSelf: 'center' }} /> : null}
      {data && fold ? (
        <Button small variant="ghost" icon="chevron-up" title={`Show verses 1–${fold}, before the passage`} onPress={() => setEarlier(true)} style={{ alignSelf: 'center' }} />
      ) : null}
      {data ? (
        <Text selectable={Platform.OS === 'web'} style={{ fontFamily: fonts.serif, fontSize, lineHeight, color: colors.text }}>
          {data.verses.map((t, i) => {
            const v = i + 1;
            if (v <= fold || !t) return null; // a verse the ESV leaves to a footnote
            const on = picked.includes(v);
            return (
              <Text
                key={v}
                onPress={() => tap(v)}
                style={[
                  inPassage(v) ? { backgroundColor: colors.selection } : null,
                  on ? { textDecorationLine: 'underline', textDecorationColor: app.accent, backgroundColor: app.accent + '33' } : null,
                ]}>
                <Text style={{ fontSize: fontSize * 0.6, color: colors.verseNum, fontFamily: fonts.sans }}>{v} </Text>
                {t}{' '}
              </Text>
            );
          })}
        </Text>
      ) : null}
      <BibleNotice text={data?.copyright} />
      <Button small variant="ghost" icon="open-outline" title="Open in the Bible" onPress={() => openBible(here ? passage : at)} style={{ alignSelf: 'center' }} />
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center' },
  title: { fontFamily: fonts.serif, fontSize: 22, fontWeight: '600' },
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, paddingLeft: space.md, paddingVertical: 4, paddingRight: 4 },
});
