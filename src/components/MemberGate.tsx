import { router } from 'expo-router';
import type { ReactNode } from 'react';

import { useSession } from '@/lib/session';

import { Button, Empty, Loading } from './ui';

/** Community features are for signed-in, approved members of the church. */
export function MemberGate({ children, what = 'this' }: { children: ReactNode; what?: string }) {
  const { profile, loading, isApproved } = useSession();
  if (loading) return <Loading />;
  if (!profile)
    return (
      <Empty
        icon="lock-closed-outline"
        title="Members only"
        message={`Sign in with your church account to use ${what}.`}
        action={<Button title="Sign in" icon="log-in-outline" onPress={() => router.push('/sign-in')} />}
      />
    );
  if (!isApproved)
    return (
      <Empty
        icon="hourglass-outline"
        title="Waiting for approval"
        message="Thanks for signing up! A church administrator will approve your account shortly. You can still read the Bible, library and hymnal in the meantime."
      />
    );
  return <>{children}</>;
}

export function AdminOnly({ children }: { children: ReactNode }) {
  const { isAdmin } = useSession();
  if (!isAdmin) return <Empty icon="shield-outline" title="Administrators only" />;
  return <>{children}</>;
}
