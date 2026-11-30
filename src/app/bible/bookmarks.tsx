import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Empty, Group, IconButton, Screen, Section, Txt } from '@/components/ui';
import { formatReference } from '@/lib/bible/books';
import { getChapter } from '@/lib/bible/source';
import { HIGHLIGHT_COLORS, openBible, useBookmarks, useHighlights, type HighlightColor } from '@/lib/bible/state';
import { useAsync } from '@/lib/useAsync';
import { fonts, space, useTheme } from '@/lib/theme';

function VerseText({ book, chapter, verse }: { book: string; chapter: number; verse: number }) {
  const { colors } = useTheme();
  const { data } = useAsync(() => getChapter('kjv', book, chapter), [book, chapter]);
  return <Text numberOfLines={3} style={{ fontFamily: fonts.serif, color: colors.text, fontSize: 15, lineHeight: 21 }}>{data?.verses[verse - 1] ?? ''}</Text>;
}

export default function Bookmarks() {
  const { colors, isDark } = useTheme();
  const [bookmarks, setBookmarks] = useBookmarks();
  const [highlights] = useHighlights();
  const hl = Object.entries(highlights)
    .map(([k, c]) => {
      const [book, ch, v] = k.split('.');
      return { book, chapter: Number(ch), verse: Number(v), color: c as HighlightColor };
    })
    .slice(-100)
    .reverse();

  return (
    <Screen>
      <Section title="Bookmarks" style={{ marginTop: 0 }}>
        {bookmarks.length ? (
          <Group>
            {bookmarks.map((b, i) => (
              <Pressable key={`${b.book}${b.chapter}${b.verse}`} onPress={() => openBible(b)} style={[styles.row, { borderBottomColor: colors.border, borderBottomWidth: i === bookmarks.length - 1 ? 0 : StyleSheet.hairlineWidth }]}>
                <View style={{ flex: 1 }}>
                  <Txt variant="h3" color={colors.primary}>{formatReference(b)}</Txt>
                  <VerseText {...b} />
                </View>
                <IconButton name="trash-outline" label="Remove bookmark" color={colors.textMuted} onPress={() => setBookmarks((all) => all.filter((x) => x !== b))} />
              </Pressable>
            ))}
          </Group>
        ) : (
          <Empty icon="bookmark-outline" title="No bookmarks yet" message="Tap a verse while reading, then tap the bookmark icon." />
        )}
      </Section>
      {hl.length ? (
        <Section title="Highlights">
          <Group>
            {hl.map((h, i) => (
              <Pressable key={`${h.book}${h.chapter}${h.verse}`} onPress={() => openBible(h)} style={[styles.row, { borderBottomColor: colors.border, borderBottomWidth: i === hl.length - 1 ? 0 : StyleSheet.hairlineWidth }]}>
                <View style={[styles.swatch, { backgroundColor: HIGHLIGHT_COLORS[h.color][isDark ? 'dark' : 'light'] }]} />
                <View style={{ flex: 1 }}>
                  <Txt variant="h3">{formatReference(h)}</Txt>
                  <VerseText {...h} />
                </View>
              </Pressable>
            ))}
          </Group>
        </Section>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  swatch: { width: 6, alignSelf: 'stretch', borderRadius: 3 },
});
