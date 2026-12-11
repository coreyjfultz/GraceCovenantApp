import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';

import type { Permission } from '@/lib/data';
import { api } from '@/lib/data';
import { attempt, confirm, notify } from '@/lib/dialogs';
import { useSession } from '@/lib/session';

import { Button, Empty, Loading, Row } from './ui';

/**
 * Community features are for signed-in, approved members of the church. Guests (docs/ROLES.md)
 * and people waiting for approval have the rest of the app.
 */
export function MemberGate({ children, what = 'this' }: { children: ReactNode; what?: string }) {
  const { profile, loading, isApproved, isGuest } = useSession();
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
  if (isGuest)
    return (
      <Empty
        icon="people-outline"
        title="For church members"
        message="You’re using the app as a guest, so the church’s people, messages and prayer requests aren’t shown. Everything else in the app is yours to use. If you belong to the church, ask to become a member."
        action={<AskToJoin />}
      />
    );
  if (!isApproved)
    return (
      <Empty
        icon="hourglass-outline"
        title="Waiting for approval"
        message="Thanks for signing up! A church administrator will approve your account shortly. You can still read the Bible, library and hymnal in the meantime."
        action={<BeGuest />}
      />
    );
  return <>{children}</>;
}

/** A guest asks to become a member: they then wait for an admin's approval. */
export function AskToJoin() {
  const { refresh } = useSession();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      title="Ask to become a member"
      icon="person-add-outline"
      loading={busy}
      onPress={async () => {
        if (!(await confirm('Ask to become a member?', 'A church administrator will look at your request. Until then you keep everything you have now.', 'Ask'))) return;
        setBusy(true);
        const ok = await attempt(() => api.setMyGuest(false).then(() => true));
        await refresh();
        setBusy(false);
        if (ok) notify('Asked', 'You’ll hear when you’re approved.');
      }}
    />
  );
}

/** Someone waiting for approval who isn't a member of the church uses the app as a guest instead. */
function BeGuest() {
  const { refresh } = useSession();
  return (
    <Row wrap style={{ justifyContent: 'center' }}>
      <Button
        variant="ghost"
        title="Not a member? Use the app as a guest"
        onPress={async () => {
          if (!(await confirm('Use the app as a guest?', 'Guests have the Bible, library, hymnal, devotionals, sermons and their own notes and prayer closet, but not the church’s people, messages or prayer requests. You can ask to become a member any time.', 'Continue as a guest'))) return;
          await attempt(() => api.setMyGuest(true));
          await refresh();
        }}
      />
    </Row>
  );
}

export function AdminOnly({ children }: { children: ReactNode }) {
  const { isAdmin } = useSession();
  if (!isAdmin) return <Empty icon="shield-outline" title="Administrators only" />;
  return <>{children}</>;
}

/** An admin job that a custom role can also allow (docs/ROLES.md). */
export function Allowed({ to, children }: { to: Permission; children: ReactNode }) {
  const { can, loading } = useSession();
  if (loading) return <Loading />;
  if (!can(to)) return <Empty icon="shield-outline" title="Not available" message="An administrator can give you access to this." />;
  return <>{children}</>;
}
