import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useMemo } from 'react';
import { Share, View } from 'react-native';

import { AudioControls } from '@/components/AudioControls';
import { OutlineView } from '@/components/Outline';
import { Blocks } from '@/components/reader/Blocks';
import { Button, Card, Empty, Loading, Row, Screen, Section, Txt } from '@/components/ui';
import { parseReference } from '@/lib/bible/books';
import { openBible } from '@/lib/bible/state';
import { api, type Sermon } from '@/lib/data';
import { attempt, confirm } from '@/lib/dialogs';
import { formatLongDate, parseLocalDate } from '@/lib/format';
import { sermonPassage, useNotes } from '@/lib/notes';
import { parseOutline } from '@/lib/outline';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

export default function SermonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, loading } = useAsync(() => api.getSermon(id), [id], ['sermons']);
  if (loading && !data) return <Loading />;
  if (!data) return <Empty title="Sermon not found" />;
  return <SermonView sermon={data} />;
}

function SermonView({ sermon: s }: { sermon: Sermon }) {
  const { isAdmin } = useSession();
  const player = useAudioPlayer(s.audio_url ?? null, { updateInterval: 500 });
  const status = useAudioPlayerStatus(player);
  const ref = s.scripture ? parseReference(s.scripture.replace(/–/g, '-')) : null;
  const { notes } = useNotes();
  const myNote = notes.find((n) => n.sermon_id === s.id);
  const outline = useMemo(() => parseOutline(s.outline, sermonPassage(s)), [s]);
  const openNotes = () => router.push({ pathname: '/notes/[id]', params: myNote ? { id: myNote.id } : { id: 'new', sermon: s.id } });

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => {});
  }, []);
  useEffect(() => {
    if (status.playing) player.setActiveForLockScreen?.(true, { title: s.title, artist: s.preacher, albumTitle: s.series ?? undefined });
  }, [status.playing, player, s]);

  return (
    <Screen>
      <Stack.Screen options={{ title: s.series ?? 'Sermon' }} />
      {s.series ? <Txt variant="label">{s.series}</Txt> : null}
      <Txt variant="display" style={{ marginTop: 4 }}>{s.title}</Txt>
      <Txt variant="muted" style={{ marginTop: 4 }}>{s.preacher} · {formatLongDate(parseLocalDate(s.preached_on))}{s.preached_on.slice(0, 4) !== String(new Date().getFullYear()) ? `, ${s.preached_on.slice(0, 4)}` : ''}</Txt>
      {s.scripture ? (
        <Button
          title={s.scripture}
          icon="book-outline"
          variant="secondary"
          small
          style={{ alignSelf: 'flex-start', marginTop: space.md }}
          onPress={() => ref && openBible(ref)}
          disabled={!ref}
        />
      ) : null}

      {s.audio_url ? (
        <View style={{ marginTop: space.lg }}>
          <AudioControls player={player} status={status} />
        </View>
      ) : null}
      {s.video_url ? (
        <Button title="Watch video" icon="logo-youtube" style={{ marginTop: space.md }} onPress={() => WebBrowser.openBrowserAsync(s.video_url!)} />
      ) : null}
      {!s.audio_url && !s.video_url ? <Card style={{ marginTop: space.lg }}><Txt variant="muted">Recording coming soon.</Txt></Card> : null}

      <Button
        title={myNote ? 'Open my sermon notes' : outline.sections.length ? 'Take notes with the outline' : 'Take notes'}
        icon="create-outline"
        variant={myNote ? 'secondary' : 'primary'}
        style={{ marginTop: space.md }}
        onPress={openNotes}
      />

      {s.description ? (
        <Section title="Summary">
          <Txt variant="serif">{s.description}</Txt>
        </Section>
      ) : null}
      {outline.sections.length ? (
        <Section title="Sermon outline">
          <OutlineView outline={outline} />
        </Section>
      ) : null}
      {s.notes ? (
        <Section title="From the pastor">
          <Blocks blocks={s.notes.split(/\n\s*\n/)} />
        </Section>
      ) : null}

      <Row style={{ marginTop: space.xl }} wrap>
        <Button small variant="ghost" icon="share-outline" title="Share" onPress={() => Share.share({ message: `${s.title} — ${s.preacher}${s.scripture ? ` (${s.scripture})` : ''}${s.audio_url ? `\n${s.audio_url}` : s.video_url ? `\n${s.video_url}` : ''}` }).catch(() => {})} />
        {isAdmin ? (
          <>
            <Button small variant="ghost" icon="create-outline" title="Edit" onPress={() => router.push({ pathname: '/admin/sermon', params: { id: s.id } })} />
            <Button
              small
              variant="ghost"
              icon="trash-outline"
              title="Delete"
              onPress={async () => {
                if (await confirm('Delete this sermon?', s.title, 'Delete', true)) {
                  await attempt(() => api.deleteSermon(s.id));
                  invalidate('sermons');
                  router.back();
                }
              }}
            />
          </>
        ) : null}
      </Row>
    </Screen>
  );
}
