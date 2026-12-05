import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { MentionRow } from '@/components/workshop/ToolsPanel';
import { Button, Card, Chip, Empty, ErrorNote, Group, IconButton, ListItem, Loading, Note, Row, Screen, Section, ToggleRow, Txt } from '@/components/ui';
import { formatReference } from '@/lib/bible/books';
import { openBible } from '@/lib/bible/state';
import { getCatalogEntry } from '@/lib/library';
import { space, useTheme } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';
import { openClipSheet, useClipLabel, useClipSource } from '@/lib/workshop/clipping';
import { passageRef } from '@/lib/workshop/preps';
import { confessionHref, doctrineDetail, doctrineInPassage, getDoctrine, placeHref, sourceInfo } from '@/lib/workshop/study';

export default function DoctrineScreen() {
  return (
    <Screen>
      <Detail />
    </Screen>
  );
}

const PAGE = 25;
/** The index keeps this many places for each verse and doctrine (scripts/index-study.mjs, KEEP_PLACES). */
const PLACES_KEPT = 25;

function Detail() {
  // Opened from a passage (the Workshop's Doctrines tool): where the doctrine meets that passage
  // first, and the rest of the library on it behind a switch.
  const { id, passage } = useLocalSearchParams<{ id: string; passage?: string }>();
  const { colors } = useTheme();
  const [shown, setShown] = useState(PAGE);
  const [everything, setEverything] = useState(false);
  const clipLabel = useClipLabel();
  const { data, error, reload } = useAsync(async () => {
    const ref = passageRef(passage);
    const [d, detail, here] = await Promise.all([getDoctrine(id), doctrineDetail(id), ref ? doctrineInPassage(ref, id).catch(() => null) : null]);
    return { d, detail, here };
  }, [id, passage]);
  useClipSource(data?.d ? `Doctrine: ${data.d.name}` : null, data?.d ? { type: 'doctrine', id } : undefined);
  if (error) return <ErrorNote message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const { d, detail, here } = data;
  if (!d) return <Empty title="Doctrine not found" />;
  // Without a passage, or with nothing recorded for it, the page shows everything.
  const withPassage = !!passage && !!here?.length;
  const showAll = !withPassage || everything;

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
        {clipLabel ? <Button small variant="ghost" icon="document-attach-outline" title={clipLabel} style={{ alignSelf: 'flex-start', marginTop: space.sm }} onPress={() => openClipSheet({ text: `${d.name}: ${d.def}`, source: `Doctrine: ${d.name}`, from: { type: 'doctrine', id } })} /> : null}
      </Card>
      {d.see.length ? (
        <Row wrap gap={6} style={{ marginTop: space.md }}>
          {d.see.map((s) => {
            const href = confessionHref(s);
            return <Chip key={s} icon="document-text-outline" label={s} onPress={href ? () => router.push(href) : undefined} />;
          })}
        </Row>
      ) : null}

      {withPassage ? (
        <Section title={`With ${passage}`}>
          <Txt variant="small" style={{ marginBottom: space.sm }}>
            {here.length >= PLACES_KEPT
              ? `${here.length} of the many places where the confessions prove it from ${passage}, or a writer citing ${passage} speaks of it. The confessions come first.`
              : `${here.length === 1 ? 'The one place' : `The ${here.length} places`} where the confessions prove it from ${passage}, or a writer citing ${passage} speaks of it.`}
          </Txt>
          <Group style={{ marginBottom: space.md }}>
            <ToggleRow label="Show everything on this doctrine" hint="Below these: where the library treats and discusses it, from any passage." value={everything} onChange={setEverything} last />
          </Group>
          <View style={{ gap: space.sm }}>
            {here.map((m, i) => (
              <MentionRow key={`${m.src}:${m.loc.join('.')}:${i}`} m={m} onClip={clipLabel ? (text, source, from) => openClipSheet({ text, source, from }) : undefined} />
            ))}
          </View>
        </Section>
      ) : passage && here ? (
        <Note icon="information-circle-outline">Nothing in the library ties it to {passage} by name, so here is everything on it.</Note>
      ) : null}

      {showAll && !detail ? <Txt variant="small" style={{ marginTop: space.lg }}>The library index for this doctrine hasn’t been built yet.</Txt> : null}

      {showAll && detail?.verses.length ? (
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

      {showAll && detail?.treat.length ? (
        <Section title="Treated in">
          <Group>
            {detail.treat.slice(0, 60).map(([src, loc, title], i, arr) => {
              const info = sourceInfo(src);
              return <ListItem key={`${src}:${loc.join('.')}`} icon="book-outline" title={title} subtitle={`${info.title}${info.author ? ` · ${info.author}` : ''}`} onPress={() => router.push(placeHref(src, loc))} last={i === arr.length - 1} />;
            })}
          </Group>
        </Section>
      ) : null}

      {showAll && detail?.chapters.length ? (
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
                  {clipLabel ? (
                    <IconButton
                      name="document-attach-outline"
                      size={20}
                      color={colors.primary}
                      label={clipLabel}
                      onPress={() => openClipSheet({ text: snip.replace(/^…|…$/g, ''), source: [info.author, info.title, chapterTitle(src, loc[0])].filter(Boolean).join(', ') })}
                    />
                  ) : null}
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
