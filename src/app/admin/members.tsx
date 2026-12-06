import { Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AdminOnly } from '@/components/MemberGate';
import { Avatar, Button, Card, Field, Row, Screen, Section, Segmented, Txt } from '@/components/ui';
import { api, type Role } from '@/lib/data';
import { attempt, confirm } from '@/lib/dialogs';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

export default function Members() {
  const { isPastor, profile, refresh } = useSession();
  const { data, reload } = useAsync(() => api.listMembers(), [], ['members']);
  const [q, setQ] = useState('');
  const list = (data ?? []).filter((m) => m.full_name.toLowerCase().includes(q.toLowerCase()));
  const pending = list.filter((m) => !m.approved);
  const approved = list.filter((m) => m.approved);

  const setRole = async (id: string, role: Role) => {
    const m = list.find((x) => x.id === id);
    if (role === 'pastor' && !(await confirm('Give pastor access?', 'Pastors can read every prayer request, including private ones.'))) return;
    // One tap would take away pastor or admin access, so ask first (above all for your own).
    if (m && m.role !== 'member' && role !== 'pastor' && role !== m.role) {
      const self = id === profile?.id;
      const what = m.role === 'pastor' ? 'pastor' : 'admin';
      const title = self ? `Give up your ${what} access?` : `Remove ${m.full_name}’s ${what} access?`;
      const body = self && m.role === 'pastor' ? 'Only a pastor can make you pastor again.' : 'You can change it back later.';
      if (!(await confirm(title, body, 'Change', true))) return;
    }
    await attempt(() => api.setMemberRole(id, role));
    invalidate('members');
    if (id === profile?.id) refresh();
    reload();
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Members' }} />
      <AdminOnly>
        <Field value={q} onChangeText={setQ} placeholder="Search by name" />
        {pending.length ? (
          <Section title="Waiting for approval" style={{ marginTop: 0 }}>
            {pending.map((m) => (
              <Card key={m.id} style={{ marginBottom: space.sm }}>
                <Row>
                  <Avatar name={m.full_name} />
                  <View style={{ flex: 1 }}>
                    <Txt variant="h3">{m.full_name || '(no name)'}</Txt>
                    {m.email ? <Txt variant="small">{m.email}</Txt> : null}
                  </View>
                  <Button small title="Approve" onPress={async () => { await attempt(() => api.setMemberApproved(m.id, true)); invalidate('members'); reload(); }} />
                </Row>
              </Card>
            ))}
          </Section>
        ) : null}
        <Section title={`Members (${approved.length})`}>
          {approved.map((m) => (
            <Card key={m.id} style={{ marginBottom: space.sm }}>
              <Row>
                <Avatar name={m.full_name} />
                <View style={{ flex: 1 }}>
                  <Txt variant="h3">{m.full_name}</Txt>
                  {m.phone ? <Txt variant="small">{m.phone}</Txt> : null}
                </View>
              </Row>
              <Segmented<Role>
                style={{ marginTop: space.md }}
                value={m.role}
                onChange={(r) => setRole(m.id, r)}
                options={[{ value: 'member', label: 'Member' }, { value: 'admin', label: 'Admin' }, ...(isPastor || m.role === 'pastor' ? [{ value: 'pastor' as Role, label: 'Pastor' }] : [])]}
              />
              {m.id !== profile?.id ? (
                <Button small variant="ghost" title="Remove approval" style={{ alignSelf: 'flex-start', marginTop: 4 }} onPress={async () => {
                  if (await confirm(`Remove ${m.full_name}’s access?`, 'They will no longer see messages, the directory or the prayer list.', 'Remove', true)) {
                    await attempt(() => api.setMemberApproved(m.id, false));
                    reload();
                  }
                }} />
              ) : null}
            </Card>
          ))}
        </Section>
      </AdminOnly>
    </Screen>
  );
}
