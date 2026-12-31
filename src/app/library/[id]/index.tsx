import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Linking, Platform, View } from 'react-native';

import { openReading, ReadAloudBar, BAR_ROOM } from '@/components/reader/ReadAloud';
import { Button, Empty, Group, ListItem, Row, Screen, Section, Txt } from '@/components/ui';
import { attempt } from '@/lib/dialogs';
import { bookSource, CATEGORY_LABELS, getCatalogEntry, readingMinutes, useBookProgress } from '@/lib/library';
import { downloadProgress, isOnDevice, isRemote, removeDownload, saveForOffline, useDownloads } from '@/lib/remote';
import { hasReading, isAudioBook, PLACES, readAloud, readingSeconds, useReadAloud, type ListeningPlace, type Reading } from '@/lib/readAloud';
import { formatMB } from '@/lib/sermons/downloads';
import { useStoredState } from '@/lib/storage';
import { fonts, space, useTheme } from '@/lib/theme';

const listenMinutes = (id: string, chapter: number) => {
  const s = readingSeconds({ kind: 'book', id, chapter });
  return s ? ` · ${Math.max(1, Math.round(s / 60))} min to listen` : '';
};

export default function BookScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const book = getCatalogEntry(id);
  const [progress] = useBookProgress();
  const [places, , placesLoaded] = useStoredState<Record<string, ListeningPlace>>(PLACES, {});
  const audio = useReadAloud();
  const { colors } = useTheme();
  if (!book) return <Empty title="Book not found" />;
  const p = progress[id];
  const at = places[id];
  const listen = () => {
    // Carry on where you left off listening; otherwise from the chapter you are reading.
    const r: Reading = { kind: 'book', id, chapter: at?.chapter ?? p?.chapter ?? 0 };
    const reading = hasReading(r) ? r : { ...r, chapter: 0 };
    const playing = audio.reading?.kind === 'book' && audio.reading.id === id;
    if (playing) {
      if (!audio.playing) readAloud.toggle();
      return openReading(audio.reading!);
    }
    readAloud.play(reading, { time: at && at.chapter === reading.chapter ? Math.max(0, at.time - 3) : 0 });
    openReading(reading);
  };
  const open = (chapter: number) => router.push({ pathname: '/library/[id]/[chapter]', params: { id, chapter: String(chapter) } });

  return (
    <View style={{ flex: 1 }}>
    <Screen>
      <Stack.Screen options={{ title: book.title }} />
      <View style={{ alignItems: 'center', paddingVertical: space.lg }}>
        <Txt variant="label">{CATEGORY_LABELS[book.category] ?? book.category}</Txt>
        <Txt variant="display" style={{ textAlign: 'center', marginTop: space.sm }}>{book.title}</Txt>
        <Txt variant="muted" style={{ fontFamily: fonts.serif, fontSize: 17, marginTop: 4 }}>{book.author}{book.year ? `, ${book.year}` : ''}</Txt>
        <Txt variant="muted" style={{ textAlign: 'center', marginTop: space.md }}>{book.description}</Txt>
        <Button style={{ marginTop: space.lg, alignSelf: 'stretch' }} icon="book-outline" title={p ? `Continue: ${book.chapters[p.chapter]?.title ?? ''}` : 'Start reading'} onPress={() => open(p?.chapter ?? 0)} />
        {isAudioBook(id) ? <Button variant="secondary" style={{ marginTop: space.sm, alignSelf: 'stretch' }} icon="headset-outline" disabled={!placesLoaded} title={at ? `Continue listening: ${book.chapters[at.chapter]?.title ?? ''}` : 'Listen'} onPress={listen} /> : null}
        <OfflineRow id={id} />
      </View>
      <Section title={book.category === 'sermons' ? 'Sermons' : 'Contents'}>
        <Group>
          {book.chapters.map((c, i) => (
            <ListItem
              key={i}
              title={c.title}
              subtitle={`${readingMinutes(c.words)} min read${listenMinutes(id, i)}`}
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
      {audio.reading ? <View style={{ height: BAR_ROOM - 60 }} /> : null}
    </Screen>
    <ReadAloudBar />
    </View>
  );
}

/** For books that aren't built in: download for offline reading, or remove the download. */
function OfflineRow({ id }: { id: string }) {
  useDownloads();
  const src = bookSource(id);
  if (!isRemote(src) || Platform.OS === 'web') return null;
  const progress = downloadProgress(src);
  const size = formatMB(src.bytes);
  if (progress != null) return <Txt variant="small" style={{ marginTop: space.md }}>Downloading… {Math.round(progress * 100)}%</Txt>;
  if (isOnDevice(src))
    return (
      <Row style={{ marginTop: space.sm, alignItems: 'center', gap: space.sm }}>
        <Txt variant="small">✓ On this phone for offline reading</Txt>
        <Button small variant="ghost" icon="trash-outline" title="Remove" onPress={() => removeDownload(src)} />
      </Row>
    );
  return (
    <Button
      small
      variant="secondary"
      icon="download-outline"
      title={`Download for offline (${size})`}
      style={{ marginTop: space.md }}
      onPress={() => attempt(() => saveForOffline(src))}
    />
  );
}
