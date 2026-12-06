/**
 * Where a Google, Microsoft or Apple sign-in comes back to: the browser version's page after the
 * provider, or the app opened by the gracecovenant://auth-callback link. Finishes the sign-in and
 * goes on.
 */
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { Button, Empty, Loading, Screen } from '@/components/ui';
import { api } from '@/lib/data';
import { registerForPush } from '@/lib/notifications';

export default function AuthCallback() {
  const url = Linking.useURL();
  const [error, setError] = useState<string | null>(null);
  const link = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.href : url;

  useEffect(() => {
    if (!link) return;
    let alive = true;
    api
      .completeOAuth(link)
      .then((ok) => {
        if (!alive) return;
        if (ok) registerForPush();
        // On a phone the sign-in screen usually finishes it first, and both go all the way back
        // (one step back would show the sign-in screen again); in a browser, to the start.
        if (router.canDismiss()) router.dismissAll();
        else router.replace('/');
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [link]);

  if (error)
    return (
      <Screen>
        <Empty icon="alert-circle-outline" title="Sign-in didn’t finish" message={error} action={<Button title="Try again" onPress={() => router.replace('/sign-in')} />} />
      </Screen>
    );
  return <Loading />;
}
