import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon, IconButton } from '@/components/ui';
import { AUDIO_SPEEDS, bibleAudio, chapterLabel, SLEEP_CHOICES, useBibleAudio, type SleepTimer } from '@/lib/bible/audio';
import type { TranslationId } from '@/lib/bible/source';
import { radius, space, useTheme } from '@/lib/theme';

const sleepLabel = (s: SleepTimer, left: number | null) =>
  s === 'chapter' ? 'End of chapter' : typeof s === 'number' ? `${left ?? s} min` : 'Sleep';

/** The audio Bible's controls, at the foot of the Bible screen while it is open. */
export function BibleAudioBar({ viewing, following, onFollow, onOpenChapter }: { viewing: { book: string; chapter: number; translation: TranslationId }; following: boolean; onFollow: () => void; onOpenChapter: () => void }) {
  const { colors } = useTheme();
  const a = useBibleAudio();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!a.sleepAt) return;
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, [a.sleepAt]);
  if (!a.book) return null;

  const here = a.book === viewing.book && a.chapter === viewing.chapter && a.translation === viewing.translation;
  const left = a.sleepAt && typeof a.sleep === 'number' ? Math.min(a.sleep, Math.max(1, Math.ceil((a.sleepAt - now) / 60000))) : null;
  const nextSpeed = AUDIO_SPEEDS[(AUDIO_SPEEDS.indexOf(a.rate) + 1) % AUDIO_SPEEDS.length] ?? 1;
  const nextSleep = SLEEP_CHOICES[(SLEEP_CHOICES.indexOf(a.sleep) + 1) % SLEEP_CHOICES.length];

  return (
    <View style={[styles.bar, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.row}>
        <Pressable onPress={here ? undefined : onOpenChapter} style={{ flex: 1 }} accessibilityLabel={here ? undefined : `Go to ${chapterLabel(a.book, a.chapter)}`}>
          <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={1}>
            {chapterLabel(a.book, a.chapter)}
            {a.verse ? <Text style={{ color: colors.textMuted, fontWeight: '400' }}>{`  ·  verse ${a.verse}`}</Text> : null}
          </Text>
          <Text style={{ color: a.failed ? colors.danger : colors.textMuted, fontSize: 12 }} numberOfLines={2}>
            {a.failed ? (a.message ?? 'Couldn’t load the recording. Check the connection.') : here ? a.credit || 'Finding the recording…' : `Tap to go to this chapter${a.book === viewing.book && a.chapter === viewing.chapter ? ` in the ${a.translation === 'kjv' ? 'KJV' : 'NASB 1995'}` : ''}`}
          </Text>
        </Pressable>
        {here && !following ? <IconButton name="locate-outline" label="Follow the reading" size={20} onPress={onFollow} /> : null}
        <IconButton name="close" label="Stop listening" size={20} onPress={() => bibleAudio.close()} />
      </View>
      <View style={[styles.row, { marginTop: 4 }]}>
        <Pressable onPress={() => bibleAudio.setRate(nextSpeed)} style={[styles.chip, { borderColor: colors.border }]} accessibilityLabel={`Speed ${a.rate}×`}>
          <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>{a.rate}×</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable onPress={() => bibleAudio.step(-1)} hitSlop={10} accessibilityLabel="Previous verse" style={styles.skip}>
          <Icon name="play-skip-back" size={22} color={colors.text} />
        </Pressable>
        <Pressable onPress={() => bibleAudio.toggle()} style={[styles.play, { backgroundColor: colors.primary }]} accessibilityLabel={a.playing ? 'Pause' : 'Play'}>
          {a.loading && a.playing ? (
            <ActivityIndicator color={colors.primaryText} />
          ) : (
            <Icon name={a.playing ? 'pause' : 'play'} size={26} color={colors.primaryText} style={{ marginLeft: a.playing ? 0 : 3 }} />
          )}
        </Pressable>
        <Pressable onPress={() => bibleAudio.step(1)} hitSlop={10} accessibilityLabel="Next verse" style={styles.skip}>
          <Icon name="play-skip-forward" size={22} color={colors.text} />
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable
          onPress={() => bibleAudio.setSleep(nextSleep)}
          style={[styles.chip, styles.sleep, { borderColor: a.sleep ? colors.primary : colors.border }]}
          accessibilityLabel={`Sleep timer: ${sleepLabel(a.sleep, left)}`}>
          <Icon name="moon-outline" size={14} color={a.sleep ? colors.primary : colors.text} />
          <Text style={{ color: a.sleep ? colors.primary : colors.text, fontWeight: '600', fontSize: 12 }}>{sleepLabel(a.sleep, left)}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', left: space.md, right: space.md, bottom: space.md, padding: space.sm, paddingLeft: space.md, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6, maxWidth: 680, alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  chip: { minWidth: 46, height: 32, borderRadius: radius.sm, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  sleep: { flexDirection: 'row', gap: 4, minWidth: 74 },
  play: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', marginHorizontal: space.md },
  skip: { padding: 6 },
});
