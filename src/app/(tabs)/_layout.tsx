import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';

import { useOpenReports, usePendingMembers } from '@/lib/pendingMembers';
import { useTheme } from '@/lib/theme';

type Name = React.ComponentProps<typeof Ionicons>['name'];
const icon = (on: Name, off: Name) =>
  function TabIcon({ color, focused, size }: { color: ColorValue; focused: boolean; size: number }) {
    return <Ionicons name={focused ? on : off} color={color as string} size={size} />;
  };

export default function TabLayout() {
  const { colors } = useTheme();
  const waiting = usePendingMembers() + useOpenReports();
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border },
        headerStyle: { backgroundColor: colors.card },
        headerTitleStyle: { color: colors.text, fontWeight: '600' },
        headerShadowVisible: false,
      }}>
      <Tabs.Screen name="index" options={{ title: 'Home', headerShown: false, tabBarIcon: icon('home', 'home-outline') }} />
      <Tabs.Screen name="bible" options={{ title: 'Bible', headerShown: false, tabBarIcon: icon('book', 'book-outline') }} />
      <Tabs.Screen name="library" options={{ title: 'Library', tabBarIcon: icon('library', 'library-outline') }} />
      <Tabs.Screen name="notes" options={{ title: 'Notes', tabBarIcon: icon('create', 'create-outline') }} />
      <Tabs.Screen name="connect" options={{ title: 'Connect', tabBarIcon: icon('chatbubbles', 'chatbubbles-outline') }} />
      <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: icon('grid', 'grid-outline'), tabBarBadge: waiting || undefined }} />
    </Tabs>
  );
}
