import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { Field, Loading, Note, Txt } from '@/components/ui';
import { BOOKS, formatReference, parseReference } from '@/lib/bible/books';
import { loadKJVBook } from '@/lib/bible/source';
import { openBible } from '@/lib/bible/state';
import { fonts, space, useTheme } from '@/lib/theme';

type Hit = { book: string; chapter: number; verse: number; text: string };

async function searchKJV(query: string, limit = 300): Promise<{ hits: Hit[]; total: number }> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hits: Hit[] = [];
  let total = 0;
  const books = await Promise.all(BOOKS.map((b) => loadKJVBook(b.id).catch(() => null)));
  for (const [i, b] of BOOKS.entries()) {
    const data = books[i];
    if (!data) continue;
    data.chapters.forEach((verses: string[], c: number) =>
      verses.forEach((t, v) => {
        const lower = t.toLowerCase();
        if (words.every((w) => lower.includes(w))) {
          total++;
          if (hits.length < limit) hits.push({ book: b.id, chapter: c + 1, verse: v + 1, text: t });
        }
      }),
    );
  }
  return { hits, total };
}

export default function BibleSearch() {
  const { colors } = useTheme();
  const [q, setQ] = useState('');
  const [result, setResult] = useState<{ hits: Hit[]; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = parseReference(q);

  useEffect(() => {
    if (q.trim().length < 3 || ref) {
      setResult(null);
      return;
    }
    setBusy(true);
    let alive = true;
    const t = setTimeout(() => {
      searchKJV(q.trim()).then((r) => {
        if (!alive) return;
        setResult(r);
        setBusy(false);
      });
    }, 350);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q, ref]);

  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const mark = (text: string) => {
    if (!words.length) return text;
    const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
    return text.split(re).map((part, i) =>
      i % 2 ? <Text key={i} style={{ backgroundColor: colors.highlight, fontWeight: '700' }}>{part}</Text> : part,
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ padding: space.lg, paddingBottom: 0, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <Field value={q} onChangeText={setQ} placeholder="Words, or a reference like Romans 8:28" autoFocus autoCorrect={false} returnKeyType="search" />
        {ref ? (
          <Pressable onPress={() => openBible(ref)}>
            <Note icon="arrow-forward-circle-outline">Go to {formatReference(ref)}</Note>
          </Pressable>
        ) : null}
        {busy ? <Loading /> : null}
        {result ? <Txt variant="small" style={{ marginBottom: space.sm }}>{result.total.toLocaleString()} verse{result.total === 1 ? '' : 's'} in the KJV{result.total > result.hits.length ? ` · showing first ${result.hits.length}` : ''}</Txt> : null}
      </View>
      <FlatList
        data={result?.hits ?? []}
        keyExtractor={(h) => `${h.book}.${h.chapter}.${h.verse}`}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.xxl, maxWidth: 720, width: '100%', alignSelf: 'center' }}
        renderItem={({ item }) => (
          <Pressable onPress={() => openBible(item)} style={({ pressed }) => [styles.hit, { borderBottomColor: colors.border, opacity: pressed ? 0.7 : 1 }]}>
            <Txt variant="h3" color={colors.primary}>{formatReference(item)}</Txt>
            <Text style={{ fontFamily: fonts.serif, fontSize: 16, lineHeight: 23, color: colors.text, marginTop: 2 }}>{mark(item.text)}</Text>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({ hit: { paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth } });
