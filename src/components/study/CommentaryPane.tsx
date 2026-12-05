/**
 * A commentary in a Bible study, read beside the Bible: what Matthew Henry, Calvin, Spurgeon (or
 * any other commentary on the book) say about the passage, or about the whole chapter.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { Blocks, blockText } from '@/components/reader/Blocks';
import { RemoteGate } from '@/components/RemoteGate';
import { Button, Chip, Empty, IconButton, Row, Txt } from '@/components/ui';
import type { OnClip } from '@/components/workshop/ToolsPanel';
import { formatReference, type BibleRef } from '@/lib/bible/books';
import { chapterEntries, commentariesFor, commentarySource, entriesFor, getCommentary, useCommentaryBook, type CommentaryEntry } from '@/lib/commentaries';
import { useStoredState } from '@/lib/storage';
import { fonts, radius, space, useReaderTheme, useTheme } from '@/lib/theme';

export function CommentaryPane({ passage, onClip }: { passage: BibleRef; onClip: OnClip }) {
  const list = commentariesFor(passage.book);
  const [chosen, setChosen] = useStoredState<string | null>('study-commentary', null);
  const id = list.find((c) => c.id === chosen)?.id ?? list[0]?.id ?? null;
  const [attempt, setAttempt] = useState(0);
  if (!id) return <Empty icon="library-outline" title={`No commentary on ${formatReference({ book: passage.book, chapter: passage.chapter }).replace(/ \d+$/, '')} yet`} />;
  return (
    <View style={{ gap: space.md }}>
      {list.length > 1 ? (
        <Row wrap gap={6}>
          {list.map((c) => (
            <Chip key={c.id} label={c.shortTitle || c.author} selected={c.id === id} onPress={() => setChosen(c.id)} />
          ))}
        </Row>
      ) : null}
      <Entries key={`${id}:${attempt}`} id={id} passage={passage} onClip={onClip} retry={() => setAttempt((n) => n + 1)} />
    </View>
  );
}

function Entries({ id, passage, onClip, retry }: { id: string; passage: BibleRef; onClip: OnClip; retry: () => void }) {
  const { colors: app } = useTheme();
  const { colors } = useReaderTheme();
  const meta = getCommentary(id)!;
  const { value: cb, error } = useCommentaryBook(id, passage.book);
  const [whole, setWhole] = useState(!passage.verse);
  if (error || cb === undefined) return <RemoteGate src={commentarySource(id, passage.book)} error={error} onRetry={retry} what="commentary" />;
  if (!cb) return <Empty title={`${meta.shortTitle || meta.author} has nothing on this book`} />;

  const v1 = passage.verse ?? 1;
  const v2 = passage.endChapter ? 999 : (passage.endVerse ?? passage.verse ?? 999);
  const onPassage = passage.verse ? entriesFor(cb, passage.chapter, v1, v2) : [];
  const entries = whole || !onPassage.length ? chapterEntries(cb, passage.chapter) : onPassage;
  const name = meta.shortTitle || meta.author;
  const where = (e: CommentaryEntry) =>
    e.verse > 0
      ? formatReference({ book: passage.book, chapter: e.chapter, verse: e.verse, endVerse: e.endChapter ? undefined : e.endVerse, endChapter: e.endChapter })
      : formatReference({ book: passage.book, chapter: e.chapter });

  return (
    <View style={{ gap: space.md }}>
      <View style={{ gap: 2 }}>
        <Text style={[styles.kicker, { color: colors.muted }]}>{meta.author}</Text>
        <Txt variant="small">{meta.title}</Txt>
      </View>
      {passage.verse && onPassage.length ? (
        <Row wrap gap={6}>
          <Chip label={`On ${formatReference(passage)}`} selected={!whole} onPress={() => setWhole(false)} />
          <Chip label={`All of ${formatReference({ book: passage.book, chapter: passage.chapter })}`} selected={whole} onPress={() => setWhole(true)} />
        </Row>
      ) : passage.verse ? (
        <Txt variant="small">{name} has no comment on these verses alone; here is the whole chapter.</Txt>
      ) : null}

      {entries.map((e, i) => {
        const text = e.blocks.map(blockText).join('\n\n');
        const ref = where(e);
        return (
          <View key={`${e.chapter}:${e.verse}:${i}`} style={[styles.entry, { borderColor: app.border }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <Text style={[styles.entryTitle, { color: colors.verseNum, flex: 1 }]}>
                {e.verse === 0 ? (e.title ?? 'On the chapter') : (e.title ?? ref)}
              </Text>
              <IconButton
                name="document-attach-outline"
                size={20}
                color={app.primary}
                label="Clip into my study"
                onPress={() => onClip(text, `${name}, ${meta.title}, on ${ref}`, { type: 'commentary-verse', commentaryId: id, book: passage.book, chapter: e.chapter, verse: e.verse })}
              />
            </View>
            <View style={{ marginTop: 4 }}>
              <Blocks blocks={e.blocks} context={{ book: passage.book, chapter: e.chapter }} />
            </View>
          </View>
        );
      })}
      {!entries.length ? <Txt variant="small">No comment on this chapter.</Txt> : null}
      <Txt variant="small">
        {Platform.OS === 'web' ? 'Highlight any words to clip just those, or clip a whole comment with its clip button.' : 'Clip a whole comment with its clip button; in the clip sheet you can keep just the words you want.'}
      </Txt>
      <Button
        small
        variant="ghost"
        icon="open-outline"
        title={`Read ${name} on the whole book`}
        style={{ alignSelf: 'center' }}
        onPress={() => router.push({ pathname: '/commentary/[id]', params: { id, book: passage.book, chapter: String(passage.chapter), ...(passage.verse ? { verse: String(passage.verse) } : {}) } })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  kicker: { fontFamily: fonts.serif, fontSize: 12, letterSpacing: 1.5, textTransform: 'uppercase' },
  entry: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.md, borderRadius: radius.sm },
  entryTitle: { fontFamily: fonts.serif, fontSize: 15, fontWeight: '700', letterSpacing: 0.5 },
});
