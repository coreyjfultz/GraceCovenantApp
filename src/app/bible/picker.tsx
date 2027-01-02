import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { Segmented, Txt } from '@/components/ui';
import { BOOKS, type BookInfo } from '@/lib/bible/books';
import { useBiblePosition } from '@/lib/bible/state';
import { radius, space, useTheme } from '@/lib/theme';

export default function BiblePicker() {
  const { colors } = useTheme();
  const [pos, setPos] = useBiblePosition();
  const current = BOOKS.find((b) => b.id === pos.book);
  const [chosen, setTestament] = useState<'OT' | 'NT' | null>(null);
  const testament = chosen ?? current?.testament ?? 'OT';
  // Opens on the chapters of the book being read; "All books" leaves it for the others.
  const [picked, setBook] = useState<BookInfo | 'all' | null>(null);
  const book = picked === 'all' ? null : (picked ?? current ?? null);

  if (book) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <Pressable onPress={() => setBook('all')} style={styles.back} accessibilityRole="button" accessibilityLabel="All books">
          <Txt variant="h3" color={colors.primary}>‹ All books</Txt>
        </Pressable>
        <Txt variant="title" style={{ paddingHorizontal: space.lg, marginBottom: space.md }}>{book.name}</Txt>
        <FlatList
          data={Array.from({ length: book.chapters }, (_, i) => i + 1)}
          numColumns={6}
          keyExtractor={(n) => String(n)}
          contentContainerStyle={{ paddingHorizontal: space.md, paddingBottom: space.xxl, maxWidth: 640, width: '100%', alignSelf: 'center' }}
          renderItem={({ item }) => {
            const on = book.id === pos.book && item === pos.chapter;
            return (
              <Pressable
                onPress={() => {
                  setPos({ book: book.id, chapter: item });
                  router.back();
                }}
                style={[styles.cell, { backgroundColor: on ? colors.primary : colors.card, borderColor: colors.border }]}>
                <Text style={{ color: on ? colors.primaryText : colors.text, fontSize: 17, fontWeight: '600' }}>{item}</Text>
              </Pressable>
            );
          }}
        />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Segmented
        style={{ margin: space.lg }}
        value={testament}
        onChange={setTestament}
        options={[{ value: 'OT', label: 'Old Testament' }, { value: 'NT', label: 'New Testament' }]}
      />
      <FlatList
        data={BOOKS.filter((b) => b.testament === testament)}
        keyExtractor={(b) => b.id}
        contentContainerStyle={{ paddingBottom: space.xxl, maxWidth: 640, width: '100%', alignSelf: 'center' }}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => (item.chapters === 1 ? (setPos({ book: item.id, chapter: 1 }), router.back()) : setBook(item))}
            style={({ pressed }) => [styles.row, { borderBottomColor: colors.border, backgroundColor: pressed ? colors.cardAlt : 'transparent' }]}>
            <Txt variant="body" style={{ fontWeight: item.id === pos.book ? '700' : '400', color: item.id === pos.book ? colors.primary : colors.text }}>{item.name}</Txt>
            <Txt variant="small">{item.chapters}</Txt>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  back: { padding: space.lg, paddingBottom: space.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.xl, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  cell: { flex: 1 / 6, aspectRatio: 1, margin: 4, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
});
