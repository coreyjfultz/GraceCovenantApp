import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { View, type ColorValue } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { UpButton } from '@/components/UpButton';
import { NotesBeside } from '@/components/workshop/NotesBeside';
import { ClosetAlerts } from '@/lib/closet/alerts';
import { MemberSync } from '@/lib/memberSync';
import { NotesSync } from '@/lib/notes';
import { setupNotifications } from '@/lib/notifications';
import { PastoralAlerts } from '@/lib/pastoral/alerts';
import { ServingAlerts } from '@/lib/serveAlerts';
import { StudiesSync } from '@/lib/studies';
import { ClipHost } from '@/lib/workshop/clipping';
import { SessionProvider } from '@/lib/session';
import { useTheme } from '@/lib/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const { colors, isDark } = useTheme();

  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
    setupNotifications();
  }, []);

  const nav = isDark ? DarkTheme : DefaultTheme;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <ThemeProvider
          value={{ ...nav, colors: { ...nav.colors, background: colors.background, card: colors.card, text: colors.text, border: colors.border, primary: colors.primary } }}>
          <SessionProvider>
            <StatusBar style={isDark ? 'light' : 'dark'} />
            <NotesSync />
            <MemberSync />
            <StudiesSync />
            <PastoralAlerts />
            <ClosetAlerts />
            <ServingAlerts />
            {/* The step you're working on stays beside what you read (wide screens). The tree is
                always the same, so the navigator is never remounted when the notes appear. */}
            <View style={{ flex: 1, flexDirection: 'row' }}>
              <NotesBeside />
              <View style={{ flex: 1 }}>
                <Stack
                  screenOptions={({ navigation }) => ({
                    headerStyle: { backgroundColor: colors.card },
                    headerTintColor: colors.primary,
                    headerTitleStyle: { color: colors.text, fontWeight: '600' },
                    headerBackButtonDisplayMode: 'minimal',
                    contentStyle: { backgroundColor: colors.background },
                    // A page opened directly (a reload or a link) has nothing to go back to: go up instead.
                    ...(navigation.canGoBack() ? {} : { headerLeft: ({ tintColor }: { tintColor?: ColorValue }) => <UpButton tint={tintColor} /> }),
                  })}>
                  <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Home' }} />
                  <Stack.Screen name="sign-in" options={{ title: 'Sign In', presentation: 'modal' }} />
                  <Stack.Screen name="bible" options={{ headerShown: false }} />
                  <Stack.Screen name="hymnal" options={{ headerShown: false }} />
                  <Stack.Screen name="notes/[id]" options={{ title: 'Note' }} />
                </Stack>
              </View>
            </View>
            <ClipHost />
          </SessionProvider>
        </ThemeProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
