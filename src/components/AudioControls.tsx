import type { AudioPlayer, AudioStatus } from 'expo-audio';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import { formatDuration } from '@/lib/format';
import { radius, space, useTheme } from '@/lib/theme';

import { Icon } from './ui';

const SPEEDS = [0.75, 0.9, 1, 1.25, 1.5];

/** Play/pause, skip, scrub and speed — used by sermons and the hymnal. */
export function AudioControls({ player, status, skip = 15, speeds = SPEEDS }: { player: AudioPlayer; status: AudioStatus; skip?: number; speeds?: number[] }) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(1);
  const [rate, setRate] = useState(1);
  const dur = status.duration || 0;
  const pos = Math.min(status.currentTime || 0, dur || Infinity);

  const seek = (t: number) => player.seekTo(Math.max(0, Math.min(dur, t)));
  const toggle = () => {
    if (status.playing) player.pause();
    else {
      if (dur && pos >= dur - 0.25) player.seekTo(0);
      player.play();
    }
  };
  const cycleRate = () => {
    const next = speeds[(speeds.indexOf(rate) + 1) % speeds.length] ?? 1;
    setRate(next);
    player.setPlaybackRate(next);
  };

  return (
    <View style={[styles.wrap, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Pressable
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        onPress={(e) => {
          // In a browser (and the Windows app) a click has offsetX, not locationX.
          const x = e.nativeEvent.locationX ?? (e.nativeEvent as unknown as { offsetX?: number }).offsetX;
          if (dur && x != null) seek((x / width) * dur);
        }}
        style={styles.trackHit}
        accessibilityRole="adjustable"
        accessibilityLabel="Playback position">
        <View style={[styles.track, { backgroundColor: colors.border }]}>
          <View style={[styles.fill, { width: `${dur ? (pos / dur) * 100 : 0}%`, backgroundColor: colors.accent }]} />
        </View>
      </Pressable>
      <View style={styles.times}>
        <Text style={{ color: colors.textMuted, fontSize: 12 }}>{formatDuration(pos)}</Text>
        <Text style={{ color: colors.textMuted, fontSize: 12 }}>{status.isLoaded ? formatDuration(dur) : 'Loading…'}</Text>
      </View>
      <View style={styles.buttons}>
        <Pressable onPress={cycleRate} style={[styles.rate, { borderColor: colors.border }]} accessibilityLabel="Playback speed">
          <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>{rate}×</Text>
        </Pressable>
        <Pressable onPress={() => seek(pos - skip)} accessibilityLabel={`Back ${skip} seconds`} hitSlop={8}>
          <Icon name="play-back" size={26} color={colors.text} />
        </Pressable>
        <Pressable onPress={toggle} style={[styles.play, { backgroundColor: colors.primary }]} accessibilityLabel={status.playing ? 'Pause' : 'Play'}>
          <Icon name={status.playing ? 'pause' : 'play'} size={30} color={colors.primaryText} style={{ marginLeft: status.playing ? 0 : 3 }} />
        </Pressable>
        <Pressable onPress={() => seek(pos + skip)} accessibilityLabel={`Forward ${skip} seconds`} hitSlop={8}>
          <Icon name="play-forward" size={26} color={colors.text} />
        </Pressable>
        <Pressable onPress={() => { player.pause(); player.seekTo(0); }} style={[styles.rate, { borderColor: colors.border }]} accessibilityLabel="Restart">
          <Icon name="refresh" size={16} color={colors.text} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.md, paddingTop: space.sm },
  trackHit: { paddingVertical: 10 },
  track: { height: 5, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 5 },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
  buttons: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.sm, paddingHorizontal: space.sm },
  play: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  rate: { width: 46, height: 32, borderRadius: radius.sm, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
