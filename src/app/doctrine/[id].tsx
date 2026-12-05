import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { PastorOnly } from '@/components/workshop/parts';
import { Button, Card, Chip, Empty, ErrorNote, Group, IconButton, ListItem, Loading, Row, Screen, Section, Txt } from '@/components/ui';
import { formatReference } from '@/lib/bible/books';
import { openBible } from '@/lib/bible/state';
import { getCatalogEntry } from '@/lib/library';
import { space, useTheme } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';
import { openClipSheet, useClipSource } from '@/lib/workshop/clipping';
import { confessionHref, doctrineDetail, getDoctrine, placeHref, sourceInfo } from '@/lib/workshop/study';

export default function DoctrineScreen() {
  return (
    <Screen>
      <PastorOnly>
        <Detail />
      </PastorOnly>
    </Screen>
  );
}

const PAGE = 25;

function Detail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const [shown, setShown] = useState(PAGE);
  const { data, error, reload } = useAsync(async () => {
    const [d, detail] = await Promise.all([getDoctrine(id), doctrineDetail(id)]);
    return { d, detail };
  }, [id]);
  useClipSource(data?.d ? `Doctrine: ${data.d.name}` : null, data?.d ? { type: 'doctrine', id } : undefined);
  if (error) return <ErrorNote message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const { d, detail } = data;
  if (!d) return <Empty title="Doctrine not found" />;

  const verseRef = (key: string) => {
    const [book, c, v] = key.split('.');
    return { book, chapter: Number(c), verse: Number(v) };
  };
  const chapterTitle = (src: string, ch: number) => getCatalogEntry(src.slice(2))?.chapters[ch]?.title ?? '';

  return (
    <>
      <Stack.Screen options={{ title: d.name }} />
      <Txt variant="title">{d.name}</Txt>
      <Card style={{ marginTop: space.md }}>
        <Txt variant="serif" selectable>{d.def}</Txt>
        <Button small variant="ghost" icon="document-attach-outline" title="Clip into my sermon preparation" style={{ alignSelf: 'flex-start', marginTop: space.sm }} onPress={() => openClipSheet({ text: `${d.name}: ${d.def}`, source: `Doctrine: ${d.name}`, from: { type: 'doctrine', id } })} />
      </Card>
      {d.see.length ? (
        <Row wrap gap={6} style={{ marginTop: space.md }}>
          {d.see.map((s) => {
            const href = confessionHref(s);
            return <Chip key={s} icon="document-text-outline" label={s} onPress={href ? () => router.push(href) : undefined} />;
          })}
        </Row>
      ) : null}

      {!detail ? <Txt variant="small" style={{ marginTop: space.lg }}>The library index for this doctrine hasn’t been built yet.</Txt> : null}

      {detail?.verses.length ? (
        <Section title="Verses most cited with it">
          <Row wrap gap={6}>
            {detail.verses.slice(0, 40).map(([key, n]) => {
              const r = verseRef(key);
              return (
                <Chip
                  key={key}
                  label={`${formatReference(r)} · ${n}`}
                  onPress={() => openBible(r)}
                />
              );
            })}
          </Row>
        </Section>
      ) : null}

      {detail?.treat.length ? (
        <Section title="Treated in">
          <Group>
            {detail.treat.slice(0, 60).map(([src, loc, title], i, arr) => {
              const info = sourceInfo(src);
              return <ListItem key={`${src}:${loc.join('.')}`} icon="book-outline" title={title} subtitle={`${info.title}${info.author ? ` · ${info.author}` : ''}`} onPress={() => router.push(placeHref(src, loc))} last={i === arr.length - 1} />;
            })}
          </Group>
        </Section>
      ) : null}

      {detail?.chapters.length ? (
        <Section title="Discussed in">
          <Txt variant="small" style={{ marginBottom: space.sm }}>Chapters with the most paragraphs on it, with one of them.</Txt>
          <View style={{ gap: space.sm }}>
            {detail.chapters.slice(0, shown).map(([src, loc, n, snip]) => {
              const info = sourceInfo(src);
              return (
                <Card key={`${src}:${loc.join('.')}`} style={{ flexDirection: 'row', gap: space.sm }}>
                  <Pressable style={{ flex: 1 }} onPress={() => router.push(placeHref(src, loc))}>
                    <Txt variant="h3">{info.title}</Txt>
                    <Txt variant="small">{[info.author, chapterTitle(src, loc[0]), `${n} paragraph${n === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}</Txt>
                    <Txt variant="small" color={colors.text} numberOfLines={4} style={{ marginTop: 6 }}>{snip}</Txt>
                  </Pressable>
                  <IconButton
                    name="document-attach-outline"
                    size={20}
                    color={colors.primary}
                    label="Clip into my sermon preparation"
                    onPress={() => openClipSheet({ text: snip.replace(/^…|…$/g, ''), source: [info.author, info.title, chapterTitle(src, loc[0])].filter(Boolean).join(', ') })}
                  />
                </Card>
              );
            })}
          </View>
          {shown < detail.chapters.length ? <Button small variant="ghost" title={`Show more (${detail.chapters.length - shown})`} onPress={() => setShown((s) => s + PAGE)} style={{ marginTop: space.sm }} /> : null}
        </Section>
      ) : null}
    </>
  );
}
