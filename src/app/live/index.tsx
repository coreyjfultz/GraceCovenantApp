import { router, Stack } from 'expo-router';
import { View } from 'react-native';

import { LivePlayer } from '@/components/live/LivePlayer';
import { Button, Empty, Loading, Row, Screen, Txt } from '@/components/ui';
import { formatTime } from '@/lib/format';
import { LIVE_RED, useLiveNow } from '@/lib/live';
import { space } from '@/lib/theme';

/** Watch the service while the church is live (docs/LIVE_STREAMING.md). */
export default function WatchLive() {
  const { now, checked, live } = useLiveNow(20_000);
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Watch live' }} />
      {!checked ? (
        <Loading />
      ) : live && now ? (
        <View style={{ width: '100%', maxWidth: 1100, alignSelf: 'center' }}>
          <LivePlayer key={`${now.playback_url}|${now.started_at}`} url={now.playback_url} />
          <Row style={{ marginTop: space.md }}>
            <View style={{ backgroundColor: LIVE_RED, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 }}>
              <Txt variant="label" color="#fff">LIVE</Txt>
            </View>
            <Txt variant="h2" style={{ flex: 1 }}>{now.title}</Txt>
          </Row>
          {now.started_at ? <Txt variant="small" style={{ marginTop: 4 }}>Live since {formatTime(new Date(now.started_at))}</Txt> : null}
          <Txt variant="small" style={{ marginTop: space.md }}>
            The stream runs a few seconds behind the room. If the picture stops, leave this page and come back.
          </Txt>
        </View>
      ) : (
        <Empty
          icon="videocam-outline"
          title="Not live right now"
          message="When a service is being streamed, it plays here. You can listen to past sermons any time."
          action={<Button title="Sermons" icon="play-circle-outline" variant="secondary" onPress={() => router.push('/sermons')} />}
        />
      )}
    </Screen>
  );
}
