import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Card, Empty, Loading, Row, Screen, Section, Txt } from '@/components/ui';
import { formatReference } from '@/lib/bible/books';
import { openBible } from '@/lib/bible/state';
import { lexiconEntry, occurrences, parseKey, taggedVerse, type LexEntry, type Segment } from '@/lib/study';
import { useSession } from '@/lib/session';
import { fonts, radius, space, useTheme } from '@/lib/theme';
import { openClipSheet, useClipSource } from '@/lib/workshop/clipping';

/** Text where Strong's numbers like "H433" or "G25" are links to their own entries. */
function Linked({ text, style }: { text: string; style?: object }) {
  const { colors } = useTheme();
  return (
    <Text style={style} selectable>
      {text.split(/\b([HG]\d{1,5})\b/).map((part, i) =>
        i % 2 ? (
          <Text key={i} onPress={() => router.push({ pathname: '/word/[num]', params: { num: part } })} style={{ color: colors.primary, fontWeight: '700' }}>
            {part}
          </Text>
        ) : (
          part
        ),
      )}
    </Text>
  );
}

function Occurrence({ refKey, num }: { refKey: string; num: string }) {
  const { colors } = useTheme();
  const r = parseKey(refKey);
  const [segs, setSegs] = useState<Segment[] | null>(null);
  useEffect(() => {
    let alive = true;
    if (r?.verse) taggedVerse(r.book, r.chapter, r.verse).then((s) => alive && setSegs(s ?? []), () => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refKey]);
  if (!r) return null;
  return (
    <Pressable onPress={() => openBible(r)} style={({ pressed }) => [styles.occ, { borderBottomColor: colors.border, opacity: pressed ? 0.7 : 1 }]}>
      <Txt variant="h3" color={colors.primary}>{formatReference(r)}</Txt>
      <Text style={{ fontFamily: fonts.serif, fontSize: 15, lineHeight: 22, color: colors.text }} numberOfLines={3}>
        {segs?.map((s, i) =>
          typeof s === 'string' ? s : s[1].split(/\s+/).includes(num) ? <Text key={i} style={{ fontWeight: '700', backgroundColor: colors.highlight }}>{s[0]}</Text> : s[0],
        ) ?? ' '}
      </Text>
    </Pressable>
  );
}

export default function WordStudy() {
  const { num, word, ref } = useLocalSearchParams<{ num: string; word?: string; ref?: string }>();
  const { colors } = useTheme();
  const [entry, setEntry] = useState<LexEntry | null | undefined>(undefined);
  const [occ, setOcc] = useState<{ n: number; refs: string[] } | null | undefined>(undefined);
  const [shown, setShown] = useState(40);

  useEffect(() => {
    let alive = true;
    setEntry(undefined);
    setOcc(undefined);
    setShown(40);
    lexiconEntry(num).then((e) => alive && setEntry(e), () => alive && setEntry(null));
    occurrences(num).then((o) => alive && setOcc(o), () => alive && setOcc(null));
    return () => {
      alive = false;
    };
  }, [num]);

  const hebrew = num.startsWith('H');
  const from = ref ? parseKey(ref) : null;
  const { isPastor } = useSession();
  const source = `Strong’s ${num}${entry?.lemma ? ` · ${entry.lemma}` : ''}${entry?.translit ? ` (${entry.translit})` : ''}`;
  useClipSource(isPastor ? source : null);
  const clipAll = () =>
    entry &&
    openClipSheet({
      text: [`${entry.lemma}${entry.translit ? ` (${entry.translit})` : ''}, ${num}${word ? `, “${word}”` : ''}: ${entry.def ?? ''}`, entry.kjv ? `KJV: ${entry.kjv}` : '', entry.derivation ? `Derivation: ${entry.derivation}` : ''].filter(Boolean).join('\n'),
      source,
    });

  return (
    <Screen>
      <Stack.Screen options={{ title: `Strong’s ${num}` }} />
      {entry === undefined ? <Loading /> : null}
      {entry === null ? <Empty icon="language-outline" title="Word not found" message="The word-study data for this number isn’t available." /> : null}
      {entry ? (
        <>
          <View style={{ alignItems: 'center', paddingVertical: space.lg }}>
            <Txt variant="label">{hebrew ? 'Hebrew' : 'Greek'} · {num}</Txt>
            <Text style={[styles.lemma, { color: colors.text, writingDirection: hebrew ? 'rtl' : 'ltr' }]}>{entry.lemma}</Text>
            {entry.translit ? <Txt variant="h2" style={{ fontFamily: fonts.serif, fontStyle: 'italic' }}>{entry.translit}</Txt> : null}
            {entry.pron ? <Txt variant="muted">{entry.pron}</Txt> : null}
            {word && from ? (
              <Txt variant="small" style={{ marginTop: space.sm }}>
                “{word}” in {formatReference(from)}
              </Txt>
            ) : null}
          </View>

          {entry.def ? (
            <Section title="Meaning" style={{ marginTop: 0 }}>
              <Card>
                <Linked text={entry.def} style={{ fontFamily: fonts.serif, fontSize: 17, lineHeight: 26, color: colors.text }} />
              </Card>
              {isPastor ? <Button small variant="ghost" icon="document-attach-outline" title="Clip into my sermon preparation" onPress={clipAll} style={{ alignSelf: 'flex-start', marginTop: space.sm }} /> : null}
            </Section>
          ) : null}
          {entry.kjv ? (
            <Section title="Translated in the KJV as">
              <Linked text={entry.kjv} style={{ fontSize: 15, lineHeight: 22, color: colors.text }} />
            </Section>
          ) : null}
          {entry.derivation ? (
            <Section title="Derivation">
              <Linked text={entry.derivation} style={{ fontSize: 15, lineHeight: 22, color: colors.textMuted }} />
            </Section>
          ) : null}

          <Section title={occ ? `Used in ${occ.n.toLocaleString()} verse${occ.n === 1 ? '' : 's'}` : 'Where it’s used'}>
            {occ === undefined ? <Loading /> : null}
            {occ === null ? <Txt variant="muted">The concordance isn’t available.</Txt> : null}
            {occ ? (
              <View style={[styles.list, { backgroundColor: colors.card, borderColor: colors.border }]}>
                {occ.refs.slice(0, shown).map((k) => <Occurrence key={k} refKey={k} num={num} />)}
              </View>
            ) : null}
            {occ && occ.refs.length > shown ? (
              <Row style={{ justifyContent: 'center', marginTop: space.md }}>
                <Button small variant="secondary" title={`Show more (${occ.refs.length - shown} left)`} onPress={() => setShown((s) => s + 60)} />
              </Row>
            ) : null}
          </Section>
          <Txt variant="small" style={{ textAlign: 'center', marginTop: space.lg }}>
            James Strong, Exhaustive Concordance of the Bible (1890) · public domain
          </Txt>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  lemma: { fontSize: 44, marginVertical: space.sm },
  list: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, paddingHorizontal: space.lg },
  occ: { paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
});
