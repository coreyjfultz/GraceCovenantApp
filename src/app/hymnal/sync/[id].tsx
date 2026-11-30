import * as Clipboard from 'expo-clipboard';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';

import { AudioControls } from '@/components/AudioControls';
import { Button, Card, Empty, Group, IconButton, Note, Row, Screen, Section, Txt } from '@/components/ui';
import { formatDuration } from '@/lib/format';
import { audioSource, getHymn, performanceLines, useSyncOverrides } from '@/lib/hymnal';
import { fonts, radius, space, useTheme } from '@/lib/theme';

/**
 * Sync tool for the hymnal editor: play the recording and tap at the start of
 * each sung line. The result is saved on this device right away (so you can test
 * it) and can be copied into content/hymnal/hymnal.json for everyone.
 */
export default function SyncTool() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const hymn = getHymn(id);
  const source = hymn ? audioSource(hymn) : null;
  if (!hymn || !source) return <Empty title="This hymn has no recording to sync" />;
  return <SyncView id={id} />;
}

function SyncView({ id }: { id: string }) {
  const hymn = getHymn(id)!;
  const { colors } = useTheme();
  const player = useAudioPlayer(audioSource(hymn), { updateInterval: 100 });
  const status = useAudioPlayerStatus(player);
  const lines = useMemo(() => performanceLines(hymn), [hymn]);
  const [overrides, setOverrides] = useSyncOverrides();
  const [times, setTimes] = useState<number[]>([]);
  const next = times.length;
  const done = next >= lines.length;

  const tap = () => {
    if (done) return;
    if (!status.playing) player.play();
    const t = Number((player.currentTime ?? status.currentTime).toFixed(2));
    setTimes((ts) => [...ts, t]);
  };
  const nudge = (i: number, d: number) => setTimes((ts) => ts.map((t, j) => (j === i ? Math.max(0, Number((t + d).toFixed(2))) : t)));
  const json = JSON.stringify({ intro: times[0] ?? 0, lines: times });

  const save = () => {
    setOverrides({ ...overrides, [id]: { intro: times[0] ?? 0, lines: times } });
    const msg = 'Saved on this device. Open the hymn to try it. To make it permanent for everyone, copy the timings into hymnal.json.';
    if (Platform.OS === 'web') window.alert(msg);
    else Alert.alert('Timings saved', msg);
  };

  return (
    <Screen>
      <Txt variant="title">{hymn.number}. {hymn.title}</Txt>
      <Note>Press play, then tap the big button exactly as each line begins. Use 0.8× speed if it helps — the timings are recorded against the real recording time.</Note>

      <AudioControls player={player} status={status} skip={5} speeds={[0.8, 1]} />

      <Pressable
        onPress={tap}
        disabled={done}
        style={({ pressed }) => [styles.tap, { backgroundColor: done ? colors.success : colors.primary, opacity: pressed ? 0.85 : 1 }]}
        accessibilityLabel="Mark the start of the next line">
        {done ? (
          <Text style={styles.tapTitle}>All {lines.length} lines marked ✓</Text>
        ) : (
          <>
            <Text style={styles.tapLabel}>TAP WHEN LINE {next + 1} OF {lines.length} BEGINS</Text>
            <Text style={styles.tapTitle} numberOfLines={2}>{lines[next].text}</Text>
          </>
        )}
      </Pressable>

      <Row style={{ justifyContent: 'center', marginTop: space.md }} gap={space.md}>
        <Button small variant="secondary" icon="arrow-undo-outline" title="Undo" disabled={!times.length} onPress={() => setTimes((t) => t.slice(0, -1))} />
        <Button small variant="secondary" icon="refresh" title="Start over" onPress={() => { setTimes([]); player.pause(); player.seekTo(0); }} />
      </Row>

      {done ? (
        <Card style={{ marginTop: space.lg }}>
          <Txt variant="h3">Finished</Txt>
          <Txt variant="muted" style={{ marginTop: 4 }}>Save to try it now, then copy the timings and paste them as the hymn’s <Text style={{ fontFamily: fonts.sans, fontWeight: '700' }}>{'"sync"'}</Text> value in content/hymnal/hymnal.json.</Txt>
          <Row wrap style={{ marginTop: space.md }}>
            <Button small icon="save-outline" title="Save on this device" onPress={save} />
            <Button small variant="secondary" icon="copy-outline" title="Copy timings" onPress={() => Clipboard.setStringAsync(json)} />
            <Button small variant="secondary" icon="share-outline" title="Send…" onPress={() => Share.share({ message: `Hymn ${hymn.number} (${hymn.title}) sync:\n${json}` }).catch(() => {})} />
          </Row>
        </Card>
      ) : null}

      <Section title="Lines">
        <Group>
          {lines.map((l, i) => (
            <View key={i} style={[styles.row, { borderBottomColor: colors.border, borderBottomWidth: i === lines.length - 1 ? 0 : StyleSheet.hairlineWidth, backgroundColor: i === next ? colors.highlight + '66' : 'transparent' }]}>
              <Text style={{ width: 52, color: times[i] != null ? colors.text : colors.textMuted, fontVariant: ['tabular-nums'] }}>
                {times[i] != null ? formatDuration(times[i]) + '.' + String(Math.floor((times[i] % 1) * 10)) : '—'}
              </Text>
              <Txt variant="body" style={{ flex: 1, fontFamily: fonts.serif }} numberOfLines={1}>{l.text}</Txt>
              {times[i] != null ? (
                <>
                  <IconButton name="remove-circle-outline" label="Earlier" size={20} color={colors.textMuted} onPress={() => nudge(i, -0.1)} />
                  <IconButton name="add-circle-outline" label="Later" size={20} color={colors.textMuted} onPress={() => nudge(i, 0.1)} />
                  <IconButton name="play-circle-outline" label="Play from here" size={20} color={colors.primary} onPress={() => { player.seekTo(times[i]); player.play(); }} />
                </>
              ) : null}
            </View>
          ))}
        </Group>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  tap: { marginTop: space.lg, borderRadius: radius.lg, paddingVertical: space.xl, paddingHorizontal: space.lg, alignItems: 'center', minHeight: 130, justifyContent: 'center' },
  tapLabel: { color: '#fff', opacity: 0.85, fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  tapTitle: { color: '#fff', fontSize: 20, fontFamily: fonts.serif, marginTop: 6, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 8, paddingHorizontal: space.md },
});
