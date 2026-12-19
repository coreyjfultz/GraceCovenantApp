import { Stack } from 'expo-router';
import type { ColorValue } from 'react-native';

import { UpButton } from '@/components/UpButton';
import { useTheme } from '@/lib/theme';

export default function HymnalStack() {
  const { colors } = useTheme();
  return (
    <Stack screenOptions={({ navigation }) => ({ headerStyle: { backgroundColor: colors.card }, headerTintColor: colors.primary, headerTitleStyle: { color: colors.text }, contentStyle: { backgroundColor: colors.background }, ...(navigation.canGoBack() ? {} : { headerLeft: ({ tintColor }: { tintColor?: ColorValue }) => <UpButton tint={tintColor} /> }) })}>
      <Stack.Screen name="index" options={{ title: 'Hymnal' }} />
      <Stack.Screen name="[id]" options={{ title: '' }} />
      <Stack.Screen name="sync/[id]" options={{ title: 'Sync Words to Music' }} />
    </Stack>
  );
}
