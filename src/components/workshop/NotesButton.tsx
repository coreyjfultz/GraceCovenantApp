/**
 * The round button that opens the notes over the page, on phones and tablets too narrow to show
 * them beside it. Whatever it covers, it can be dragged off: it stays where it's left, on every
 * page, until it's moved again.
 */
import { useRef, useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton } from '@/components/ui';
import { useStoredState } from '@/lib/storage';
import { radius, space, useTheme } from '@/lib/theme';

const SIZE = 48;
/** A finger that moves less than this is tapping, not dragging. */
const SLIP = 8;
/** Where it starts: above the tabs, and above the bars that open over the page (listening, a chosen verse). */
const START = 210;

type Point = { x: number; y: number };
const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), Math.max(min, max));

export function NotesButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  // Kept as a share of the screen, so it's still on it when the phone is turned.
  const [kept, setKept, ready] = useStoredState<Point | null>('notes-button-at', null);
  const [drag, setDrag] = useState<Point | null>(null);
  const from = useRef({ finger: { x: 0, y: 0 }, button: { x: 0, y: 0 } });

  const left = insets.left + space.sm;
  const top = insets.top + space.sm;
  const right = Math.max(left, (box?.w ?? 0) - insets.right - space.sm - SIZE);
  const bottom = Math.max(top, (box?.h ?? 0) - insets.bottom - space.sm - SIZE);
  const inside = (p: Point): Point => ({ x: clamp(p.x, left, right), y: clamp(p.y, top, bottom) });
  const at = inside(
    drag ??
      (kept
        ? { x: left + kept.x * (right - left), y: top + kept.y * (bottom - top) }
        : { x: right - space.sm, y: (box?.h ?? 0) - insets.bottom - START - SIZE }),
  );

  const moved = (e: GestureResponderEvent) => ({ x: e.nativeEvent.pageX - from.current.finger.x, y: e.nativeEvent.pageY - from.current.finger.y });
  const under = (e: GestureResponderEvent) => {
    const by = moved(e);
    return inside({ x: from.current.button.x + by.x, y: from.current.button.y + by.y });
  };
  const keep = (p: Point) => {
    setKept({ x: (p.x - left) / Math.max(1, right - left), y: (p.y - top) / Math.max(1, bottom - top) });
    setDrag(null);
  };

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {box && ready ? (
        <View
          onStartShouldSetResponderCapture={(e) => {
            from.current = { finger: { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }, button: at };
            return false; // a tap is the button's
          }}
          onMoveShouldSetResponderCapture={(e) => Math.hypot(moved(e).x, moved(e).y) > SLIP}
          onResponderMove={(e) => setDrag(under(e))}
          onResponderTerminationRequest={() => false}
          onResponderRelease={(e) => keep(under(e))}
          onResponderTerminate={() => keep(at)}
          style={[styles.button, { left: at.x, top: at.y, backgroundColor: colors.primary, opacity: drag ? 0.85 : 1 }]}>
          <IconButton name="create-outline" size={22} color={colors.primaryText} label={label} onPress={onPress} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  button: { position: 'absolute', width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 6 },
});
