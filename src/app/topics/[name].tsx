import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Chip, Empty, Loading, Row, Screen, Section, Txt } from '@/components/ui';
import { formatReference } from '@/lib/bible/books';
import { getPassageText } from '@/lib/bible/source';
import { openBible } from '@/lib/bible/state';
import { parseKey } from '@/lib/study';
import { loadTopical, topicTitle, type Topic } from '@/lib/topical';
import { fonts, radius, space, useTheme } from '@/lib/theme';

function RefRow({ k, last }: { k: string; last: boolean }) {
  const { colors } = useTheme();
  const r = parseKey(k);
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    if (r) getPassageText('kjv', r.book, r.chapter, r.verse ?? 1, r.verse ? r.endVerse ?? r.verse : 2).then((t) => alive && setText(t), () => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k]);
  if (!r) return null;
  return (
    <Pressable onPress={() => openBible(r)} style={({ pressed }) => [styles.ref, { borderBottomColor: colors.border, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, opacity: pressed ? 0.7 : 1 }]}>
      <Txt variant="h3" color={colors.primary}>{formatReference(r)}</Txt>
      <Txt variant="small" numberOfLines={3} style={{ fontFamily: fonts.serif, color: colors.text }}>{text ?? ' '}</Txt>
    </Pressable>
  );
}

export default function TopicScreen() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const { colors } = useTheme();
  const [topic, setTopic] = useState<Topic | null | undefined>(undefined);
  const [open, setOpen] = useState<Record<number, boolean>>({ 0: true });
  useEffect(() => {
    loadTopical().then((all) => setTopic(all[name] ?? null), () => setTopic(null));
    setOpen({ 0: true });
  }, [name]);

  return (
    <Screen>
      <Stack.Screen options={{ title: topicTitle(name) }} />
      {topic === undefined ? <Loading /> : null}
      {topic === null ? <Empty title="Topic not found" /> : null}
      {topic ? (
        <>
          <Txt variant="display">{topicTitle(name)}</Txt>
          {topic.see?.length ? (
            <Row wrap style={{ marginTop: space.md }}>
              <Txt variant="small">See also:</Txt>
              {topic.see.map((s) => <Chip key={s} label={topicTitle(s)} onPress={() => router.push({ pathname: '/topics/[name]', params: { name: s } })} />)}
            </Row>
          ) : null}
          {topic.subs.map((s, i) => (
            <Section key={i} title={`${s.label || topicTitle(name)} · ${s.refs.length}`}>
              {open[i] || s.refs.length <= 6 ? (
                <View style={[styles.group, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  {s.refs.map((k, j) => <RefRow key={k + j} k={k} last={j === s.refs.length - 1} />)}
                </View>
              ) : (
                <Pressable onPress={() => setOpen((o) => ({ ...o, [i]: true }))} style={[styles.group, { backgroundColor: colors.card, borderColor: colors.border, padding: space.md }]}>
                  <Txt variant="small" numberOfLines={2}>{s.refs.slice(0, 8).map((k) => { const r = parseKey(k); return r ? formatReference(r) : k; }).join(' · ')}…</Txt>
                  <Txt variant="small" color={colors.primary} style={{ fontWeight: '700', marginTop: 4 }}>Show all {s.refs.length} with text</Txt>
                </Pressable>
              )}
            </Section>
          ))}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, paddingHorizontal: space.lg },
  ref: { paddingVertical: 10 },
});
