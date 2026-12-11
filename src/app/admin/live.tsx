import * as Clipboard from 'expo-clipboard';
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';

import { Allowed } from '@/components/MemberGate';
import { Button, Card, Chip, ErrorNote, Field, Group, IconButton, Loading, Note, Row, Screen, Section, ToggleRow, Txt } from '@/components/ui';
import { api, type LiveDestination, type LivePlatform, type LiveSettings, type LiveStatus } from '@/lib/data';
import { attempt, confirm, notify } from '@/lib/dialogs';
import { formatDate, formatTime } from '@/lib/format';
import { LIVE_RED } from '@/lib/live';
import { space, useTheme } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

/** Where each platform takes a stream (its "server" or "stream URL"); the key comes from its studio page. */
const PLATFORMS: { id: LivePlatform; name: string; url: string; where: string }[] = [
  { id: 'youtube', name: 'YouTube', url: 'rtmp://a.rtmp.youtube.com/live2', where: 'YouTube Studio → Go live → Stream → Stream key' },
  { id: 'facebook', name: 'Facebook', url: 'rtmps://live-api-s.facebook.com:443/rtmp/', where: 'Facebook Live Producer → Streaming software → Stream key' },
  { id: 'twitch', name: 'Twitch', url: 'rtmp://live.twitch.tv/app', where: 'Twitch Creator Dashboard → Settings → Stream → Primary stream key' },
  { id: 'vimeo', name: 'Vimeo', url: 'rtmps://rtmp-global.cloud.vimeo.com:443/live', where: 'Vimeo → Live event → Connect with RTMP → Stream key' },
  { id: 'x', name: 'X', url: '', where: 'X Media Studio → Producer → Sources: copy the RTMP URL and key' },
  { id: 'kick', name: 'Kick', url: '', where: 'Kick Creator Dashboard → Settings → Stream URL & Key' },
  { id: 'custom', name: 'Other', url: '', where: 'Any service that takes RTMP: copy its server URL and stream key' },
];
const platformName = (p: LivePlatform) => PLATFORMS.find((x) => x.id === p)?.name ?? 'Other';

/** Admin: send OBS to the church's own server, and from there to every platform at once (docs/LIVE_STREAMING.md). */
export default function LiveAdmin() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Live streaming' }} />
      <Allowed to="livestream">
        <Body />
      </Allowed>
    </Screen>
  );
}

function Body() {
  const settings = useAsync(() => api.liveSettings(), [], ['live']);
  const dests = useAsync(() => api.liveDestinations(), [], ['live']);
  if (settings.error) return <ErrorNote message={settings.error} onRetry={settings.reload} />;
  if (!settings.data) return settings.loading ? <Loading /> : <Note>Live streaming isn’t set up on the server yet. See docs/LIVE_STREAMING.md.</Note>;
  return (
    <>
      <Status destinations={dests.data ?? []} />
      <Obs s={settings.data} />
      <Destinations list={dests.data ?? []} error={dests.error} />
      <Watching s={settings.data} />
    </>
  );
}

/** On the air or not, and how each platform is doing. Checked every few seconds while this screen is open. */
function Status({ destinations }: { destinations: LiveDestination[] }) {
  const { colors } = useTheme();
  const [st, setSt] = useState<LiveStatus | null>(null);
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    let alive = true;
    // The relay reports every half minute while it runs; much older than that and it has stopped.
    const check = () =>
      api
        .liveStatus()
        .then((s) => {
          if (!alive) return;
          setSt(s);
          setFresh(!!s && Date.now() - new Date(s.updated_at).getTime() < 2 * 60_000);
        })
        .catch(() => {});
    check();
    const t = setInterval(check, 5000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);
  const live = !!st?.is_live && fresh;
  const enabled = destinations.filter((d) => d.enabled);
  // The relay's own jobs: the copy for the app and website (R2) and the in-building feed.
  const own = Object.entries(st?.destinations ?? {}).filter(([id, s]) => s.kind === 'r2' || s.kind === 'room' || id === 'r2' || id === 'room');
  const tone = { live: colors.success, starting: colors.textMuted, retrying: colors.danger, off: colors.textMuted } as const;
  const word = { live: 'Sending', starting: 'Connecting…', retrying: 'Trying again…', off: 'Off' } as const;
  return (
    <Card style={{ marginBottom: space.lg }}>
      <Row>
        <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: live ? LIVE_RED : colors.textMuted }} />
        <Txt variant="h2" style={{ flex: 1 }}>{live ? 'Live' : 'Off the air'}</Txt>
      </Row>
      <Txt variant="small" style={{ marginTop: 4 }}>
        {live && st?.started_at
          ? `Since ${formatTime(new Date(st.started_at))}. Stop streaming in OBS to end it everywhere.`
          : st?.ended_at
            ? `Last stream ended ${formatDate(new Date(st.ended_at), { weekday: true })} at ${formatTime(new Date(st.ended_at))}. Start streaming in OBS to go live.`
            : !st || !fresh
              ? 'The streaming server hasn’t checked in lately. If you’re about to go live, make sure the server is on.'
              : 'Start streaming in OBS to go live.'}
      </Txt>
      {live ? (
        <View style={{ marginTop: space.md }}>
          {own.map(([id, s]) => (
            <View key={id} style={{ paddingVertical: 4 }}>
              <Row>
                <Txt variant="h3" style={{ flex: 1 }}>{s.name}</Txt>
                <Txt variant="small" color={tone[s.state]}>{s.state === 'live' && (s.kind === 'room' || id === 'room') ? 'Ready' : word[s.state]}</Txt>
              </Row>
              {s.state === 'retrying' && s.message ? <Txt variant="small" numberOfLines={2}>{s.message}</Txt> : null}
            </View>
          ))}
          {enabled.length ? (
            enabled.map((d) => {
              const s = st?.destinations?.[d.id];
              const state = s?.state ?? 'starting';
              return (
                <Row key={d.id} style={{ paddingVertical: 4 }}>
                  <Txt variant="h3" style={{ flex: 1 }}>{d.name}</Txt>
                  <Txt variant="small" color={tone[state]}>{word[state]}</Txt>
                </Row>
              );
            })
          ) : (
            <Txt variant="small" style={{ paddingVertical: 4 }}>Not sent to any platform. Add YouTube or another below to send it there too.</Txt>
          )}
          {enabled.some((d) => st?.destinations?.[d.id]?.state === 'retrying') ? (
            <Txt variant="small" style={{ marginTop: 4 }}>
              “Trying again” usually means a wrong stream key, or the platform isn’t expecting a stream yet (some need you to create the live event first).
            </Txt>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

/** What to type into OBS. */
function Obs({ s }: { s: LiveSettings }) {
  const [show, setShow] = useState(false);
  const [ingest, setIngest] = useState(s.ingest_url);
  const key = `church?key=${s.stream_key}`;
  const host = s.ingest_url.match(/^rtmps?:\/\/([^/:]+)/)?.[1];
  const copy = async (text: string, what: string) => {
    await Clipboard.setStringAsync(text);
    notify(`${what} copied`);
  };
  return (
    <Section title="OBS settings">
      <Txt variant="small" style={{ marginBottom: space.md }}>
        In OBS: Settings → Stream → Service “Custom…”, then paste these. Under Output, set the keyframe interval to 2 seconds.
      </Txt>
      <Card style={{ marginBottom: space.md }}>
        <Txt variant="label">Server</Txt>
        <Row>
          <Txt selectable style={{ flex: 1 }}>{s.ingest_url || 'Not set yet. Type it below.'}</Txt>
          {s.ingest_url ? <IconButton name="copy-outline" label="Copy server" onPress={() => copy(s.ingest_url, 'Server')} /> : null}
        </Row>
        <Txt variant="label" style={{ marginTop: space.md }}>Stream key</Txt>
        <Row>
          <Txt selectable style={{ flex: 1 }}>{show ? key : 'church?key=' + '•'.repeat(16)}</Txt>
          <IconButton name={show ? 'eye-off-outline' : 'eye-outline'} label={show ? 'Hide stream key' : 'Show stream key'} onPress={() => setShow(!show)} />
          <IconButton name="copy-outline" label="Copy stream key" onPress={() => copy(key, 'Stream key')} />
        </Row>
        {host ? (
          <Txt variant="small" style={{ marginTop: space.md }} selectable>
            Or by SRT, which copes better with a weak connection: srt://{host}:8890?streamid=publish:church:obs:{show ? s.stream_key : '…'}
          </Txt>
        ) : null}
      </Card>
      <Field
        label="Server address OBS sends to"
        value={ingest}
        onChangeText={setIngest}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="rtmp://192.168.1.50:1935"
        hint="The church server’s address on the church network. From outside the building, use the church’s public address and forward port 1935 to the server."
      />
      <Row wrap>
        <Button
          small
          title="Save address"
          icon="checkmark"
          disabled={ingest.trim() === s.ingest_url || !!(ingest.trim() && !/^rtmps?:\/\/\S+$/.test(ingest.trim()))}
          onPress={async () => {
            await attempt(() => api.updateLiveSettings({ ingest_url: ingest.trim() }));
            invalidate('live');
          }}
        />
        <Button
          small
          variant="secondary"
          title="Make a new key"
          icon="key-outline"
          onPress={async () => {
            if (!(await confirm('Make a new stream key?', 'The old key stops working at once. Paste the new one into OBS before you next go live.', 'Make new key', true))) return;
            await attempt(() => api.newStreamKey());
            invalidate('live');
            setShow(true);
          }}
        />
      </Row>
      <Txt variant="small" style={{ marginTop: space.sm }}>Anyone with the stream key can broadcast as the church. Make a new one if it gets out.</Txt>
    </Section>
  );
}

/** The platforms the server passes the stream on to. */
function Destinations({ list, error }: { list: LiveDestination[]; error: string | null }) {
  const { colors } = useTheme();
  const [editing, setEditing] = useState<LiveDestination | 'new' | null>(null);
  const toggle = async (d: LiveDestination, enabled: boolean) => {
    await attempt(() => api.saveLiveDestination({ ...d, enabled }));
    invalidate('live');
  };
  return (
    <Section
      title="Also send it to"
      action={editing ? null : <Button small variant="ghost" icon="add" title="Add" onPress={() => setEditing('new')} />}>
      {error ? <ErrorNote message={error} /> : null}
      {editing ? (
        <DestinationForm key={editing === 'new' ? 'new' : editing.id} d={editing === 'new' ? undefined : editing} done={() => setEditing(null)} />
      ) : list.length ? (
        <Group>
          {list.map((d, i) => (
            <Row key={d.id} style={{ paddingHorizontal: space.md, paddingVertical: space.sm, borderBottomWidth: i === list.length - 1 ? 0 : 1, borderBottomColor: colors.border }}>
              <View style={{ flex: 1 }}>
                <Txt variant="h3">{d.name}</Txt>
                <Txt variant="small" numberOfLines={1}>{platformName(d.platform) === d.name ? '' : `${platformName(d.platform)} · `}{d.enabled ? 'On' : 'Off'}</Txt>
              </View>
              <IconButton name="create-outline" label={`Change ${d.name}`} onPress={() => setEditing(d)} />
              <ToggleSwitch value={d.enabled} label={`Send to ${d.name}`} onChange={(v) => toggle(d, v)} />
            </Row>
          ))}
        </Group>
      ) : (
        <Txt variant="small">
          None yet. Add YouTube, Facebook or any other platform, and every time OBS goes live the server sends it to all of them at once, with no outside service to pay for.
        </Txt>
      )}
      {list.length && !editing ? (
        <Txt variant="small" style={{ marginTop: space.sm }}>
          Switching one on or off while you’re live takes effect within about 15 seconds. Each one uses the church’s upload bandwidth.
        </Txt>
      ) : null}
    </Section>
  );
}

function ToggleSwitch({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  const { colors } = useTheme();
  return <Switch accessibilityLabel={label} value={value} onValueChange={onChange} trackColor={{ true: colors.primary, false: colors.border }} />;
}

function DestinationForm({ d, done }: { d?: LiveDestination; done: () => void }) {
  const [platform, setPlatform] = useState<LivePlatform>(d?.platform ?? 'youtube');
  const [name, setName] = useState(d?.name ?? 'YouTube');
  const [url, setUrl] = useState(d?.url ?? PLATFORMS[0].url);
  const [key, setKey] = useState(d?.stream_key ?? '');
  const [enabled, setEnabled] = useState(d?.enabled ?? true);
  const [busy, setBusy] = useState(false);
  const p = PLATFORMS.find((x) => x.id === platform)!;
  const pick = (id: LivePlatform) => {
    const next = PLATFORMS.find((x) => x.id === id)!;
    // Follow the platform's name and address unless they were typed over.
    if (!name.trim() || PLATFORMS.some((x) => x.name === name)) setName(next.name === 'Other' ? '' : next.name);
    if (!url.trim() || PLATFORMS.some((x) => x.url && x.url === url)) setUrl(next.url);
    setPlatform(id);
  };
  const okUrl = /^rtmps?:\/\/\S+$/.test(url.trim());
  const save = async () => {
    setBusy(true);
    const ok = await attempt(async () => {
      await api.saveLiveDestination({ id: d?.id, name: name.trim(), platform, url: url.trim().replace(/\/+$/, ''), stream_key: key.trim(), enabled });
      return true;
    });
    setBusy(false);
    if (!ok) return;
    invalidate('live');
    done();
  };
  return (
    <Card>
      <Row wrap style={{ marginBottom: space.md }}>
        {PLATFORMS.map((x) => <Chip key={x.id} label={x.name} selected={platform === x.id} onPress={() => pick(x.id)} />)}
      </Row>
      <Field label="Name" value={name} onChangeText={setName} placeholder="YouTube" />
      <Field
        label="Server (stream URL)"
        value={url}
        onChangeText={setUrl}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="rtmp://…"
        hint={url.trim() && !okUrl ? 'It starts with rtmp:// or rtmps://' : undefined}
      />
      <Field label="Stream key" value={key} onChangeText={setKey} autoCapitalize="none" autoCorrect={false} secureTextEntry placeholder="Paste the platform’s stream key" hint={`Where to find it: ${p.where}.`} />
      <Group style={{ marginBottom: space.md }}>
        <ToggleRow label="Send to it when we go live" value={enabled} onChange={setEnabled} last />
      </Group>
      <Row wrap>
        <Button title={d ? 'Save' : 'Add'} icon="checkmark" disabled={!name.trim() || !okUrl || !key.trim() || busy} loading={busy} onPress={save} />
        <Button variant="ghost" title="Cancel" onPress={done} />
        {d ? (
          <Button
            variant="ghost"
            icon="trash-outline"
            title="Delete"
            onPress={async () => {
              if (!(await confirm(`Delete ${d.name}?`, 'The server stops sending the stream there.', 'Delete', true))) return;
              if (await attempt(() => api.deleteLiveDestination(d.id).then(() => true))) {
                invalidate('live');
                done();
              }
            }}
          />
        ) : null}
      </Row>
    </Card>
  );
}

/** What members see: the title, and where the website and app play the stream from. */
function Watching({ s }: { s: LiveSettings }) {
  const [title, setTitle] = useState(s.title);
  const [playback, setPlayback] = useState(s.playback_url);
  const [room, setRoom] = useState(s.room_url ?? '');
  const okPlayback = !playback.trim() || /^https:\/\/\S+$/.test(playback.trim());
  const okRoom = !room.trim() || /^https?:\/\/\S+$/.test(room.trim());
  const changed = title.trim() !== s.title || playback.trim() !== s.playback_url || room.trim() !== (s.room_url ?? '');
  return (
    <Section title="Watching in the app and on the website">
      <Group style={{ marginBottom: space.lg }}>
        <ToggleRow
          label="Show it to everyone"
          hint={
            s.shown
              ? 'Members, guests and the website see Watch live and the LIVE NOW card while you’re live.'
              : 'Off: only admins and the livestream team see Watch live, so you can try it out first. The platforms still get the stream.'
          }
          value={s.shown}
          onChange={async (v) => {
            if (v && !(await confirm('Show Watch live to everyone?', 'Members, guests and the church website will see the stream whenever you’re live.', 'Show it'))) return;
            await attempt(() => api.updateLiveSettings({ shown: v }));
            invalidate('live');
          }}
          last
        />
      </Group>
      <Field label="Title" value={title} onChangeText={setTitle} placeholder="Lord’s Day Worship" />
      <Field
        label="Playback address"
        value={playback}
        onChangeText={setPlayback}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="https://live.gracecovenant-church.com/church/index.m3u8"
        hint={
          okPlayback
            ? 'Where the app and website play the stream from: the Cloudflare R2 address in docs/LIVE_STREAMING.md. Leave it empty to keep the stream off the app and website.'
            : 'It starts with https://'
        }
      />
      <Field
        label="In-building feed"
        value={room}
        onChangeText={setRoom}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="http://192.168.1.50:8889/room"
        hint={
          okRoom
            ? 'Less than a second behind, for phones and TVs on the church’s Wi-Fi. The watch page offers it while you’re live. The server’s address on the church network, port 8889, /room. Empty: not offered.'
            : 'It starts with http:// or https://'
        }
      />
      <Row wrap>
        <Button
          small
          title="Save"
          icon="checkmark"
          disabled={!title.trim() || !okPlayback || !okRoom || !changed}
          onPress={async () => {
            await attempt(() => api.updateLiveSettings({ title: title.trim(), playback_url: playback.trim(), room_url: room.trim() }));
            invalidate('live');
          }}
        />
        <Button small variant="secondary" icon="play-circle-outline" title="Open the watch page" onPress={() => router.push('/live')} />
      </Row>
    </Section>
  );
}
