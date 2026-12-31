import { Icon } from '@/components/ui';
import { bibleAudio, chapterLabel, useBibleAudio } from '@/lib/bible/audio';
import type { TranslationId } from '@/lib/bible/source';
import { useTheme } from '@/lib/theme';

import { AudioBar } from './AudioBar';

/** The audio Bible's controls, at the foot of the Bible screen while it is open. */
export function BibleAudioBar({ viewing, following, onFollow, onOpenChapter }: { viewing: { book: string; chapter: number; translation: TranslationId }; following: boolean; onFollow: () => void; onOpenChapter: () => void }) {
  const { colors } = useTheme();
  const a = useBibleAudio();
  if (!a.book) return null;

  const here = a.book === viewing.book && a.chapter === viewing.chapter && a.translation === viewing.translation;
  return (
    <AudioBar
      title={chapterLabel(a.book, a.chapter)}
      detail={a.verse ? `verse ${a.verse}` : null}
      note={a.failed ? (a.message ?? 'Couldn’t load the recording. Check the connection.') : here ? a.credit || 'Finding the recording…' : `Tap to go to this chapter${a.book === viewing.book && a.chapter === viewing.chapter ? ` in the ${a.translation === 'kjv' ? 'KJV' : 'NASB 1995'}` : ''}`}
      failed={a.failed}
      onTitle={here ? null : { label: `Go to ${chapterLabel(a.book, a.chapter)}`, onPress: onOpenChapter }}
      onFollow={here && !following ? onFollow : null}
      onClose={() => bibleAudio.close()}
      state={a}
      onToggle={() => bibleAudio.toggle()}
      onRate={bibleAudio.setRate}
      onSleep={bibleAudio.setSleep}
      back={{ icon: <Icon name="play-skip-back" size={22} color={colors.text} />, label: 'Previous verse', onPress: () => bibleAudio.step(-1) }}
      on={{ icon: <Icon name="play-skip-forward" size={22} color={colors.text} />, label: 'Next verse', onPress: () => bibleAudio.step(1) }}
    />
  );
}
