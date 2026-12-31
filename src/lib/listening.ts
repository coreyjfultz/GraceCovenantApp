/** Only one reading at a time: starting the audio Bible stops a book being read aloud, and the other way. */
const stops = new Map<string, () => void>();

export function listenAlone(who: string, stop: () => void) {
  for (const [other, close] of stops) if (other !== who) close();
  stops.clear();
  stops.set(who, stop);
}

export const AUDIO_SPEEDS = [0.8, 0.9, 1, 1.1, 1.25, 1.5];
/** Minutes, or 'chapter' to stop at the end of the chapter. */
export type SleepTimer = null | 15 | 30 | 60 | 'chapter';
export const SLEEP_CHOICES: SleepTimer[] = [null, 15, 30, 60, 'chapter'];
