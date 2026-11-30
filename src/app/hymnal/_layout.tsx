import { Stack } from 'expo-router';

import { useTheme } from '@/lib/theme';

export default function HymnalStack() {
  const { colors } = useTheme();
  return (
    <Stack screenOptions={{ headerStyle: { backgroundColor: colors.card }, headerTintColor: colors.primary, headerTitleStyle: { color: colors.text }, contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Screen name="index" options={{ title: 'Hymnal' }} />
      <Stack.Screen name="[id]" options={{ title: '' }} />
      <Stack.Screen name="sync/[id]" options={{ title: 'Sync Words to Music' }} />
    </Stack>
  );
}
