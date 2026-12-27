import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';

import { AskToJoin } from '@/components/MemberGate';
import { Avatar, Button, Field, Group, ListItem, Note, Row, Screen, Section, Segmented, Txt } from '@/components/ui';
import { api, type Role } from '@/lib/data';
import { attempt, confirm, notify } from '@/lib/dialogs';
import { forgetNotesOnDevice } from '@/lib/notes';
import { forgetStudiesOnDevice } from '@/lib/studies';
import { forgetClosetOnDevice } from '@/lib/closet/store';
import { useSession } from '@/lib/session';
import { space, useTheme } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

export default function Profile() {
  const { profile, refresh } = useSession();
  const { colors } = useTheme();
  const [name, setName] = useState(profile?.full_name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  // Shown only when there's someone to unblock (blocking happens in a chat).
  const blocked = useAsync(() => (profile ? api.listBlocked() : Promise.resolve([])), [profile?.id], ['blocks']);
  useEffect(() => {
    setName(profile?.full_name ?? '');
    setPhone(profile?.phone ?? '');
  }, [profile]);

  if (!profile) return <Screen><Button title="Sign in" onPress={() => router.replace('/sign-in')} /></Screen>;

  return (
    <Screen>
      <Stack.Screen options={{ title: 'My Profile' }} />
      <Row style={{ alignSelf: 'center', marginBottom: space.lg }}>
        <Avatar name={name || '?'} size={72} />
      </Row>
      <Field label="Name" value={name} onChangeText={setName} />
      <Field label="Phone (optional)" value={phone ?? ''} onChangeText={setPhone} keyboardType="phone-pad" hint="Visible to other approved members in the directory." />
      {profile.email ? <Txt variant="small" style={{ marginBottom: space.lg }}>Signed in as {profile.email}</Txt> : null}
      <Button title="Save" onPress={() => attempt(async () => { await api.updateMyProfile({ full_name: name.trim(), phone: phone?.trim() || null }); await refresh(); router.back(); })} />

      {profile.role === 'guest' ? (
        <Section title="Guest">
          <Txt variant="small" style={{ marginBottom: space.md }}>
            You’re using the app as a guest: everything except the church’s people, messages and prayer requests. If you belong to the church, ask to become a member.
          </Txt>
          <AskToJoin />
        </Section>
      ) : null}

      {api.mode === 'demo' ? (
        <Section title="Demo: try the app as…">
          <Segmented<Role>
            value={profile.role}
            onChange={(role) => attempt(async () => {
              await api.setMemberRole(profile.id, role);
              if (role !== 'guest') await api.setMemberApproved(profile.id, true).catch(() => {});
              await refresh();
            })}
            options={[{ value: 'guest', label: 'Guest' }, { value: 'member', label: 'Member' }, { value: 'deacon', label: 'Deacon' }, { value: 'admin', label: 'Admin' }, { value: 'pastor', label: 'Pastor' }]}
          />
          <Note>In the live app, roles are assigned by church administrators. Admins and deacons manage events, groups and members; the pastor also receives every prayer request.</Note>
        </Section>
      ) : null}

      {blocked.data?.length ? (
        <Section title="Blocked">
          <Group>
            {blocked.data.map((b, i, a) => (
              <ListItem
                key={b.id}
                title={b.full_name}
                subtitle="You don’t see what they write"
                right={<Txt style={{ color: colors.primary, fontWeight: '600' }}>Unblock</Txt>}
                onPress={async () => {
                  if (!(await confirm(`Unblock ${b.full_name}?`, 'You’ll see what they write again, and you can message each other privately.', 'Unblock'))) return;
                  await attempt(() => api.unblockMember(b.id));
                  invalidate('blocks');
                  invalidate('chat');
                }}
                last={i === a.length - 1}
              />
            ))}
          </Group>
        </Section>
      ) : null}

      <Button title="Sign out" variant="ghost" icon="log-out-outline" style={{ marginTop: space.xl }} onPress={() => attempt(async () => { await api.signOut(); router.back(); })} />

      <Section title="Delete account">
        <Note>
          Deleting your account removes your profile and directory listing, your saved notes, prayer requests, chat messages,
          event and volunteer sign-ups. It can’t be undone. The Bible, library and sermons still work without an account.
        </Note>
        <Button
          title="Delete my account"
          variant="danger"
          icon="trash-outline"
          style={{ marginTop: space.md }}
          onPress={() => deleteAccount(profile.id, refresh)}
        />
      </Section>
    </Screen>
  );
}

async function deleteAccount(uid: string, refresh: () => Promise<void>) {
  const sure = await confirm(
    'Delete your account?',
    'Your profile, notes, prayer requests, messages and sign-ups will be permanently deleted. This can’t be undone.',
    'Continue',
    true,
  );
  if (!sure) return;
  const really = await confirm('Are you sure?', 'This is the last step. Your account will be deleted now.', 'Delete my account', true);
  if (!really) return;
  const done = await attempt(async () => {
    await api.deleteMyAccount();
    return true;
  });
  if (!done) return;
  await forgetNotesOnDevice(uid);
  forgetStudiesOnDevice(uid);
  forgetClosetOnDevice(uid);
  await refresh();
  router.replace('/');
  notify('Account deleted', 'Your account and everything saved with it have been deleted.');
}
