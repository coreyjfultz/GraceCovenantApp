import { router, Stack } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { Empty, Field, Loading, Txt } from '@/components/ui';
import { loadTopical, topicTitle, type Topic } from '@/lib/topical';
import { space, useTheme } from '@/lib/theme';

export default function Topics() {
  const { colors } = useTheme();
  const [topics, setTopics] = useState<Record<string, Topic> | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    loadTopical().then(setTopics, () => setTopics({}));
  }, []);
  const names = useMemo(() => Object.keys(topics ?? {}).sort(), [topics]);
  const list = useMemo(() => {
    const s = q.trim().toUpperCase();
    if (!s) return names;
    const starts = names.filter((n) => n.startsWith(s));
    const contains = names.filter((n) => !n.startsWith(s) && n.includes(s));
    return [...starts, ...contains];
  }, [names, q]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ title: 'Topical Bible' }} />
      <View style={{ padding: space.lg, paddingBottom: 0, maxWidth: 760, width: '100%', alignSelf: 'center' }}>
        <Txt variant="muted" style={{ marginBottom: space.md }}>
          Every passage on a subject, from Nave’s Topical Bible (1896). Search for a topic like “Prayer”, “Faith” or “Sabbath”.
        </Txt>
        <Field value={q} onChangeText={setQ} placeholder="Search topics" autoCorrect={false} autoCapitalize="none" />
        {topics && names.length ? <Txt variant="small" style={{ marginBottom: space.sm }}>{list.length.toLocaleString()} topics</Txt> : null}
      </View>
      {!topics ? <Loading /> : !names.length ? <Empty icon="pricetags-outline" title="Topical Bible not installed" /> : null}
      <FlatList
        data={list}
        keyExtractor={(n) => n}
        initialNumToRender={30}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.xxl, maxWidth: 760, width: '100%', alignSelf: 'center' }}
        renderItem={({ item }) => {
          const t = topics![item];
          const n = t.subs.reduce((k, s) => k + s.refs.length, 0);
          return (
            <Pressable
              onPress={() => router.push({ pathname: '/topics/[name]', params: { name: item } })}
              style={({ pressed }) => [styles.row, { borderBottomColor: colors.border, opacity: pressed ? 0.7 : 1 }]}>
              <Txt variant="h3" style={{ flex: 1 }}>{topicTitle(item)}</Txt>
              <Txt variant="small">{n ? `${n} ref${n === 1 ? '' : 's'}` : t.see?.length ? 'see also' : ''}</Txt>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth } });
