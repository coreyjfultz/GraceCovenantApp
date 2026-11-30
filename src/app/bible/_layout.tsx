import { Stack } from 'expo-router';

import { useTheme } from '@/lib/theme';

export default function BibleStack() {
  const { colors } = useTheme();
  return (
    <Stack screenOptions={{ headerStyle: { backgroundColor: colors.card }, headerTintColor: colors.primary, headerTitleStyle: { color: colors.text }, contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Screen name="picker" options={{ title: 'Choose a Passage', presentation: 'modal' }} />
      <Stack.Screen name="search" options={{ title: 'Search the Bible' }} />
      <Stack.Screen name="bookmarks" options={{ title: 'Bookmarks & Highlights' }} />
    </Stack>
  );
}
