import { Ionicons } from '@expo/vector-icons';
import { router, usePathname } from 'expo-router';
import { Pressable, type ColorValue } from 'react-native';

import { parentOf } from '@/lib/upNav';

/** The header's arrow on a page opened directly (no page to go back to): up to the page above. */
export function UpButton({ tint }: { tint?: ColorValue }) {
  const pathname = usePathname();
  const to = parentOf(pathname);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back"
      hitSlop={10}
      // Replace, not push: so the page above doesn't offer "back" to the one just left.
      onPress={() => router.replace(to as never)}
      style={({ pressed }) => ({ paddingHorizontal: 12, paddingVertical: 6, opacity: pressed ? 0.6 : 1 })}
    >
      <Ionicons name="arrow-back" size={24} color={tint as string} />
    </Pressable>
  );
}
