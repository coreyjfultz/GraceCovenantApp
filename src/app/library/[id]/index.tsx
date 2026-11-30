import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Linking, View } from 'react-native';

import { Button, Empty, Group, ListItem, Screen, Section, Txt } from '@/components/ui';
import { CATEGORY_LABELS, getCatalogEntry, readingMinutes, useBookProgress } from '@/lib/library';
import { fonts, space, useTheme } from '@/lib/theme';

export default function BookScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const book = getCatalogEntry(id);
  const [progress] = useBookProgress();
  const { colors } = useTheme();
  if (!book) return <Empty title="Book not found" />;
  const p = progress[id];
  const open = (chapter: number) => router.push({ pathname: '/library/[id]/[chapter]', params: { id, chapter: String(chapter) } });

  return (
    <Screen>
      <Stack.Screen options={{ title: book.title }} />
      <View style={{ alignItems: 'center', paddingVertical: space.lg }}>
        <Txt variant="label">{CATEGORY_LABELS[book.category] ?? book.category}</Txt>
        <Txt variant="display" style={{ textAlign: 'center', marginTop: space.sm }}>{book.title}</Txt>
        <Txt variant="muted" style={{ fontFamily: fonts.serif, fontSize: 17, marginTop: 4 }}>{book.author}{book.year ? `, ${book.year}` : ''}</Txt>
        <Txt variant="muted" style={{ textAlign: 'center', marginTop: space.md }}>{book.description}</Txt>
        <Button style={{ marginTop: space.lg, alignSelf: 'stretch' }} icon="book-outline" title={p ? `Continue: ${book.chapters[p.chapter]?.title ?? ''}` : 'Start reading'} onPress={() => open(p?.chapter ?? 0)} />
      </View>
      <Section title={book.category === 'sermons' ? 'Sermons' : 'Contents'}>
        <Group>
          {book.chapters.map((c, i) => (
            <ListItem
              key={i}
              title={c.title}
              subtitle={`${readingMinutes(c.words)} min read`}
              icon={p?.chapter === i ? 'bookmark' : undefined}
              iconColor={colors.accent}
              onPress={() => open(i)}
              last={i === book.chapters.length - 1}
            />
          ))}
        </Group>
      </Section>
      {book.source ? (
        <Button
          variant="ghost"
          small
          style={{ marginTop: space.lg }}
          title={`Public-domain text · ${book.source.replace(/^https?:\/\//, '').split('/')[0]}`}
          onPress={() => Linking.openURL(book.source)}
        />
      ) : null}
    </Screen>
  );
}
