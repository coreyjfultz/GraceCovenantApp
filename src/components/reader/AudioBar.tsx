import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon, IconButton } from '@/components/ui';
import { AUDIO_SPEEDS, SLEEP_CHOICES, type SleepTimer } from '@/lib/listening';
import { radius, space, useTheme } from '@/lib/theme';

const sleepLabel = (s: SleepTimer, left: number | null) =>
  s === 'chapter' ? 'End of chapter' : typeof s === 'number' ? `${left ?? s} min` : 'Sleep';

type Side = { icon: ReactNode; label: string; onPress: () => void };
type Props = {
  title: string;
  /** After the title, muted: "verse 4", "3:10 of 12:05". */
  detail?: string | null;
  note: string;
  failed: boolean;
  /** Tapping the title, and what that does. */
  onTitle?: { label: string; onPress: () => void } | null;
  /** Shown when the page isn't following the reading. */
  onFollow?: (() => void) | null;
  onClose: () => void;
  state: { playing: boolean; loading: boolean; rate: number; sleep: SleepTimer; sleepAt: number | null };
  onToggle: () => void;
  onRate: (rate: number) => void;
  onSleep: (sleep: SleepTimer) => void;
  back: Side;
  on: Side;
  sleepChoices?: SleepTimer[];
  /** 0 to 1: a line along the bar. */
  progress?: number;
  /** Clear of something at the foot of the screen. */
  bottom?: number;
};

/** The controls for listening (the audio Bible, books and devotionals), at the foot of the page. */
export function AudioBar({ title, detail, note, failed, onTitle, onFollow, onClose, state: a, onToggle, onRate, onSleep, back, on, sleepChoices = SLEEP_CHOICES, progress, bottom = space.md }: Props) {
  const { colors } = useTheme();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!a.sleepAt) return;
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, [a.sleepAt]);

  const left = a.sleepAt && typeof a.sleep === 'number' ? Math.min(a.sleep, Math.max(1, Math.ceil((a.sleepAt - now) / 60000))) : null;
  const nextSpeed = AUDIO_SPEEDS[(AUDIO_SPEEDS.indexOf(a.rate) + 1) % AUDIO_SPEEDS.length] ?? 1;
  const nextSleep = sleepChoices[(sleepChoices.indexOf(a.sleep) + 1) % sleepChoices.length];

  return (
    <View style={[styles.place, { bottom }]} pointerEvents="box-none">
    <View style={[styles.bar, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.row}>
        <Pressable onPress={onTitle?.onPress} disabled={!onTitle} style={{ flex: 1 }} accessibilityLabel={onTitle?.label}>
          <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={1}>
            {title}
            {detail ? <Text style={{ color: colors.textMuted, fontWeight: '400' }}>{`  ·  ${detail}`}</Text> : null}
          </Text>
          <Text style={{ color: failed ? colors.danger : colors.textMuted, fontSize: 12 }} numberOfLines={2}>{note}</Text>
        </Pressable>
        {onFollow ? <IconButton name="locate-outline" label="Follow the reading" size={20} onPress={onFollow} /> : null}
        <IconButton name="close" label="Stop listening" size={20} onPress={onClose} />
      </View>
      {progress != null ? (
        <View style={[styles.track, { backgroundColor: colors.border }]}>
          <View style={{ width: `${Math.min(1, progress) * 100}%`, height: 3, backgroundColor: colors.primary, borderRadius: 2 }} />
        </View>
      ) : null}
      <View style={[styles.row, { marginTop: 4 }]}>
        <Pressable onPress={() => onRate(nextSpeed)} style={[styles.chip, { borderColor: colors.border }]} accessibilityLabel={`Speed ${a.rate}×`}>
          <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>{a.rate}×</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable onPress={back.onPress} hitSlop={10} accessibilityRole="button" accessibilityLabel={back.label} style={styles.skip}>{back.icon}</Pressable>
        <Pressable onPress={onToggle} style={[styles.play, { backgroundColor: colors.primary }]} accessibilityRole="button" accessibilityLabel={a.playing ? 'Pause' : 'Play'}>
          {a.loading && a.playing ? (
            <ActivityIndicator color={colors.primaryText} />
          ) : (
            <Icon name={a.playing ? 'pause' : 'play'} size={26} color={colors.primaryText} style={{ marginLeft: a.playing ? 0 : 3 }} />
          )}
        </Pressable>
        <Pressable onPress={on.onPress} hitSlop={10} accessibilityRole="button" accessibilityLabel={on.label} style={styles.skip}>{on.icon}</Pressable>
        <View style={{ flex: 1 }} />
        <Pressable
          onPress={() => onSleep(nextSleep)}
          style={[styles.chip, styles.sleep, { borderColor: a.sleep ? colors.primary : colors.border }]}
          accessibilityLabel={`Sleep timer: ${sleepLabel(a.sleep, left)}`}>
          <Icon name="moon-outline" size={14} color={a.sleep ? colors.primary : colors.text} />
          <Text style={{ color: a.sleep ? colors.primary : colors.text, fontWeight: '600', fontSize: 12 }}>{sleepLabel(a.sleep, left)}</Text>
        </Pressable>
      </View>
    </View>
    </View>
  );
}

const styles = StyleSheet.create({
  place: { position: 'absolute', left: space.md, right: space.md, alignItems: 'center' },
  bar: { width: '100%', maxWidth: 680, padding: space.sm, paddingLeft: space.md, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  track: { height: 3, borderRadius: 2, overflow: 'hidden', marginTop: 6, marginRight: space.xs },
  chip: { minWidth: 46, height: 32, borderRadius: radius.sm, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  sleep: { flexDirection: 'row', gap: 4, minWidth: 74 },
  play: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', marginHorizontal: space.md },
  skip: { padding: 6, minWidth: 34, alignItems: 'center' },
});
