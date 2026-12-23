import { Stack } from 'expo-router';
import type { ColorValue } from 'react-native';

import { UpButton } from '@/components/UpButton';
import { useTheme } from '@/lib/theme';

export default function BibleStack() {
  const { colors } = useTheme();
  return (
    <Stack screenOptions={({ navigation }) => ({ headerStyle: { backgroundColor: colors.card }, headerTintColor: colors.primary, headerTitleStyle: { color: colors.text }, contentStyle: { backgroundColor: colors.background }, ...(navigation.canGoBack() ? {} : { headerLeft: ({ tintColor }: { tintColor?: ColorValue }) => <UpButton tint={tintColor} /> }) })}>
      <Stack.Screen name="picker" options={{ title: 'Choose a Passage', presentation: 'modal' }} />
      <Stack.Screen name="search" options={{ title: 'Search the Bible' }} />
      <Stack.Screen name="bookmarks" options={{ title: 'Bookmarks & Highlights' }} />
    </Stack>
  );
}
