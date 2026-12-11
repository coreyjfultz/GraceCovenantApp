import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useMemo, useState } from 'react';
import { Share, View } from 'react-native';

import { AudioControls } from '@/components/AudioControls';
import { OutlineView } from '@/components/Outline';
import { Blocks } from '@/components/reader/Blocks';
import { Button, Card, Empty, Loading, Row, Screen, Section, Txt } from '@/components/ui';
import { parseReference } from '@/lib/bible/books';
import { openBible } from '@/lib/bible/state';
import { api, type Sermon } from '@/lib/data';
import { attempt, confirm } from '@/lib/dialogs';
import { formatDuration, formatLongDate, parseLocalDate } from '@/lib/format';
import { sermonPassage, useNotes } from '@/lib/notes';
import { cancelDownload, downloadSermon, downloadsSupported, formatMB, localAudio, removeDownload, useDownloadProgress, useSermonDownloads } from '@/lib/sermons/downloads';
import { websiteSermonVideo } from '@/lib/sermons/website';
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
  const { can } = useSession();
  const isAdmin = can('sermons');
  const { saved, loaded } = useSermonDownloads();
  const local = localAudio(saved, s.id);
  // Play the copy on the phone when there is one; don't swap sources while it is playing.
  const [source, setSource] = useState<string | null>(null);
  const player = useAudioPlayer(source, { updateInterval: 500 });
  const status = useAudioPlayerStatus(player);
  useEffect(() => {
    if (loaded && !status.playing) setSource(local ?? s.audio_url ?? null);
  }, [loaded, local, s.audio_url, status.playing]);
  const site = s.website;
  const video = useAsync(() => (s.video_url || !site ? Promise.resolve(s.video_url ?? null) : websiteSermonVideo(site.url)), [s.video_url, site?.url]);
  const videoUrl = video.data ?? null;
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
          <DownloadRow sermon={s} downloaded={!!local} />
        </View>
      ) : null}
      {videoUrl ? (
        <Button title="Watch video" icon="logo-youtube" style={{ marginTop: space.md }} onPress={() => WebBrowser.openBrowserAsync(videoUrl)} />
      ) : null}
      {!s.audio_url && !videoUrl && !video.loading ? <Card style={{ marginTop: space.lg }}><Txt variant="muted">Recording coming soon.</Txt></Card> : null}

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
        <Button small variant="ghost" icon="share-outline" title="Share" onPress={() => Share.share({ message: `${s.title} — ${s.preacher}${s.scripture ? ` (${s.scripture})` : ''}\n${site?.url ?? s.audio_url ?? videoUrl ?? ''}`.trim() }).catch(() => {})} />
        {site ? <Button small variant="ghost" icon="globe-outline" title="On the website" onPress={() => WebBrowser.openBrowserAsync(site.url)} /> : null}
        {isAdmin ? (
          <>
            <Button small variant="ghost" icon="create-outline" title={site ? (s.outline ? 'Edit outline' : 'Add outline') : 'Edit'} onPress={() => router.push({ pathname: '/admin/sermon', params: { id: s.id } })} />
            {site ? null : <Button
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
            />}
          </>
        ) : null}
      </Row>
    </Screen>
  );
}

/** Download for offline listening: shows the size, progress while saving, and remove. */
function DownloadRow({ sermon: s, downloaded }: { sermon: Sermon; downloaded: boolean }) {
  const progress = useDownloadProgress(s.id);
  if (!downloadsSupported) return null;
  const size = formatMB(s.website?.audioBytes);
  const length = s.website?.seconds ? formatDuration(s.website.seconds) : '';
  if (progress != null)
    return (
      <Row style={{ marginTop: space.sm, alignItems: 'center', justifyContent: 'space-between' }}>
        <Txt variant="small">Downloading… {Math.round(progress * 100)}%</Txt>
        <Button small variant="ghost" icon="close" title="Cancel" onPress={() => cancelDownload(s.id)} />
      </Row>
    );
  if (downloaded)
    return (
      <Row style={{ marginTop: space.sm, alignItems: 'center', justifyContent: 'space-between' }}>
        <Txt variant="small">✓ On this phone — plays without internet</Txt>
        <Button small variant="ghost" icon="trash-outline" title="Remove" onPress={() => removeDownload(s.id)} />
      </Row>
    );
  return (
    <Button
      small
      variant="secondary"
      icon="download-outline"
      title={`Download for offline${size || length ? ` (${[length, size].filter(Boolean).join(', ')})` : ''}`}
      style={{ alignSelf: 'flex-start', marginTop: space.sm }}
      onPress={() => attempt(() => downloadSermon(s))}
    />
  );
}
