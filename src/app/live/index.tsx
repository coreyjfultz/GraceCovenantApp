import { router, Stack } from 'expo-router';
import { Linking, View } from 'react-native';

import { LivePlayer } from '@/components/live/LivePlayer';
import { Button, Card, Empty, Loading, Row, Screen, Txt } from '@/components/ui';
import { formatTime } from '@/lib/format';
import { LIVE_RED, useLiveNow } from '@/lib/live';
import { space } from '@/lib/theme';

/** Watch the service while the church is live (docs/LIVE_STREAMING.md). */
export default function WatchLive() {
  const { now, checked, live } = useLiveNow(20_000);
  // The in-building feed: only reachable on the church's own network.
  const room = now?.is_live && now.room_url ? now.room_url : '';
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
          {room ? <InBuilding url={room} /> : null}
        </View>
      ) : room && now ? (
        <View style={{ width: '100%', maxWidth: 700, alignSelf: 'center' }}>
          <Row>
            <View style={{ backgroundColor: LIVE_RED, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 }}>
              <Txt variant="label" color="#fff">LIVE</Txt>
            </View>
            <Txt variant="h2" style={{ flex: 1 }}>{now.title}</Txt>
          </Row>
          <InBuilding url={room} />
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

/** For phones, TVs and overflow rooms in the church: the feed less than a second behind, in the browser. */
function InBuilding({ url }: { url: string }) {
  return (
    <Card style={{ marginTop: space.lg }}>
      <Txt variant="h3">In the church building?</Txt>
      <Txt variant="small" style={{ marginTop: 4, marginBottom: space.md }}>
        On the church Wi-Fi, watch with almost no delay: good for the nursery, the foyer or a TV in another room. It opens in your browser and works only inside the building.
      </Txt>
      <Button small variant="secondary" icon="tv-outline" title="Open the in-building feed" onPress={() => Linking.openURL(url).catch(() => {})} />
    </Card>
  );
}
