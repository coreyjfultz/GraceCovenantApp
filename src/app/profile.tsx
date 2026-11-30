import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';

import { Avatar, Button, Field, Note, Row, Screen, Section, Segmented, Txt } from '@/components/ui';
import { api, type Role } from '@/lib/data';
import { attempt } from '@/lib/dialogs';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';

export default function Profile() {
  const { profile, refresh } = useSession();
  const [name, setName] = useState(profile?.full_name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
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

      {api.mode === 'demo' ? (
        <Section title="Demo: try the app as…">
          <Segmented<Role>
            value={profile.role}
            onChange={(role) => attempt(async () => { await api.setMemberRole(profile.id, role); await refresh(); })}
            options={[{ value: 'member', label: 'Member' }, { value: 'admin', label: 'Admin' }, { value: 'pastor', label: 'Pastor' }]}
          />
          <Note>In the live app, roles are assigned by church administrators. Admins manage events, groups and members; the pastor also receives every prayer request.</Note>
        </Section>
      ) : null}

      <Button title="Sign out" variant="ghost" icon="log-out-outline" style={{ marginTop: space.xl }} onPress={() => attempt(async () => { await api.signOut(); router.back(); })} />
    </Screen>
  );
}
