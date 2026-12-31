import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { Text, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';

import { Icon, IconButton } from '@/components/ui';
import { formatDuration } from '@/lib/format';
import type { SleepTimer } from '@/lib/listening';
import { hasReading, PLACES, readAloud, readingKey, readingLabel, useReadAloud, type ListeningPlace, type Reading } from '@/lib/readAloud';
import { useStoredState } from '@/lib/storage';
import { useTheme } from '@/lib/theme';

import { AudioBar } from './AudioBar';

/** Room to leave at the foot of a page for the player. */
export const BAR_ROOM = 190;

export function openReading(r: Reading, replace = false) {
  const go = replace ? router.replace : router.push;
  if (r.kind === 'book') go({ pathname: '/library/[id]/[chapter]', params: { id: r.id, chapter: String(r.chapter) } });
  else {
    // Yesterday's reading may still be open: this year's date for it.
    const date = `${new Date().getFullYear()}-${String(r.month).padStart(2, '0')}-${String(r.day).padStart(2, '0')}`;
    go({ pathname: '/devotional/[id]', params: { id: r.id, date, period: r.period } });
  }
}

const Skip = ({ back, seconds }: { back?: boolean; seconds: number }) => {
  const { colors } = useTheme();
  return (
    <View style={{ alignItems: 'center' }}>
      <Icon name={back ? 'play-back' : 'play-forward'} size={20} color={colors.text} />
      <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '700' }}>{seconds}s</Text>
    </View>
  );
};

/** The player for books and devotionals; `here` is the reading on the page, if there is one. */
export function ReadAloudBar({ here, following = true, onFollow, bottom }: { here?: string | null; following?: boolean; onFollow?: () => void; bottom?: number }) {
  const a = useReadAloud();
  if (!a.reading) return null;
  const label = readingLabel(a.reading);
  const reading = a.reading;
  const on = here === a.key;
  const sleepChoices: SleepTimer[] = reading.kind === 'book' ? [null, 15, 30, 60, 'chapter'] : [null, 15, 30, 60];
  return (
    <AudioBar
      title={label.title}
      detail={`${formatDuration(a.time)} of ${formatDuration(a.duration)}`}
      note={a.failed ? 'Couldn’t load the recording. Check the connection.' : on ? 'Read by Lewis, a computer voice' : `${label.from}. Tap to go to it.`}
      failed={a.failed}
      onTitle={on ? null : { label: `Go to ${label.title}`, onPress: () => openReading(reading, here?.[0] === a.key?.[0]) }}
      onFollow={on && !following && onFollow ? onFollow : null}
      onClose={() => readAloud.close()}
      state={a}
      onToggle={() => readAloud.toggle()}
      onRate={readAloud.setRate}
      onSleep={readAloud.setSleep}
      sleepChoices={sleepChoices}
      back={{ icon: <Skip back seconds={15} />, label: 'Back 15 seconds', onPress: () => readAloud.skip(-15) }}
      on={{ icon: <Skip seconds={30} />, label: 'On 30 seconds', onPress: () => readAloud.skip(30) }}
      progress={a.duration ? a.time / a.duration : 0}
      bottom={bottom}
    />
  );
}

/**
 * Listening on a reader's page: the headphones button, the paragraph being read, and keeping it in
 * view until the page is scrolled by hand.
 */
export function useListening(reading: Reading | null, scrollRef: RefObject<ScrollViewInstance | null>) {
  const { colors } = useTheme();
  const a = useReadAloud();
  const [places, , placesLoaded] = useStoredState<Record<string, ListeningPlace>>(PLACES, {});
  const [following, setFollowing] = useState(true);
  const blocks = useRef<Record<number, { y: number; h: number }>>({});
  const top = useRef(0);
  const view = useRef({ y: 0, h: 0 });
  /** When the page last scrolled itself (not by hand). */
  const autoScrolled = useRef(0);

  const key = reading ? readingKey(reading) : null;
  const here = !!key && a.key === key;
  const available = hasReading(reading);
  const block = here ? a.block : null;

  useEffect(() => {
    if (!here || !following || !a.playing) return;
    const p = block == null ? null : blocks.current[block];
    if (block != null && !p) return;
    const line = p ? top.current + p.y + p.h * a.within : 0;
    const { y, h } = view.current;
    if (!h || (p ? line > y + 40 && line < y + h * 0.5 : y === 0)) return;
    autoScrolled.current = Date.now();
    scrollRef.current?.scrollTo({ y: Math.max(0, line - h * 0.2), animated: true });
  }, [here, following, a.playing, block, a.within, scrollRef]);

  const play = useCallback(
    (from?: { block?: number; time?: number }) => {
      if (!reading) return;
      setFollowing(true);
      readAloud.play(reading, from);
    },
    [reading],
  );
  /** The headphones: carry on where you left off listening, or from the paragraph at the top of the screen. */
  const start = () => {
    if (!reading) return;
    const place = reading.kind === 'book' ? places[reading.id] : null;
    if (place && place.chapter === (reading as { chapter: number }).chapter && place.time > 5) return play({ time: Math.max(0, place.time - 3) });
    const scrolled = view.current.y - top.current;
    const first = scrolled > 60 ? Object.entries(blocks.current).map(([i, p]) => [Number(i), p.y + p.h] as const).sort((x, z) => x[0] - z[0]).find(([, end]) => end > scrolled + 30) : null;
    play(first ? { block: first[0] } : undefined);
  };

  return {
    open: !!a.reading,
    /** The paragraph to light up. */
    block,
    play: available ? play : null,
    button: available ? (
      <IconButton
        name={here && a.playing ? 'volume-high' : 'headset-outline'}
        label={here && a.playing ? 'Pause the reading' : 'Listen'}
        color={colors.primary}
        onPress={() => (here ? readAloud.toggle() : placesLoaded || reading?.kind !== 'book' ? start() : undefined)}
      />
    ) : null,
    bar: (bottom?: number) => <ReadAloudBar here={key} following={following} onFollow={() => setFollowing(true)} bottom={bottom} />,
    onBlockLayout: (i: number, y: number, h: number) => {
      blocks.current[i] = { y, h };
    },
    onContainerLayout: (e: LayoutChangeEvent) => {
      top.current = e.nativeEvent.layout.y;
    },
    onLayout: (e: LayoutChangeEvent) => {
      view.current.h = e.nativeEvent.layout.height;
    },
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      view.current.y = e.nativeEvent.contentOffset.y;
      // Scrolling by hand (finger, mouse wheel or keys) stops following until asked again.
      if (following && here && a.playing && Date.now() - autoScrolled.current > 900) setFollowing(false);
    },
  };
}
