import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AdminOnly } from '@/components/MemberGate';
import { Avatar, Button, Card, Chip, Field, Row, Screen, Section, Segmented, Txt } from '@/components/ui';
import { api, type Profile, type Role } from '@/lib/data';
import { attempt, confirm } from '@/lib/dialogs';
import { formatDate } from '@/lib/format';
import { isWaiting } from '@/lib/pendingMembers';
import { showsMoney } from '@/lib/permissions';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

export default function Members() {
  const { isPastor, profile, refresh } = useSession();
  const { data, reload } = useAsync(() => api.listMembers(), [], ['members']);
  const roles = useAsync(() => api.listCustomRoles(), [], ['members']);
  const given = useAsync(() => api.listMemberRoles(), [], ['members']);
  const [q, setQ] = useState('');
  const list = (data ?? []).filter((m) => m.full_name.toLowerCase().includes(q.toLowerCase()));
  const pending = list.filter(isWaiting);
  const approved = list.filter((m) => m.approved && m.role !== 'guest');
  const guests = list.filter((m) => m.role === 'guest');

  const done = (id: string) => {
    invalidate('members');
    if (id === profile?.id) refresh();
    reload();
  };

  const setRole = async (id: string, role: Role) => {
    const m = list.find((x) => x.id === id);
    if (role === 'pastor' && !(await confirm('Give pastor access?', 'Pastors can read every prayer request, including private ones.'))) return;
    // One tap would take away pastor or admin access, so ask first (above all for your own).
    const SAME: Role[] = ['admin', 'deacon'];
    if (m && role !== m.role && SAME.includes(m.role) && SAME.includes(role)) {
      // Two names for the same access: say so, instead of warning that something is lost.
      const title = m.id === profile?.id ? `Change yourself to ${role}?` : `Change ${m.full_name} to ${role}?`;
      if (!(await confirm(title, 'Deacons and admins can do the same things in the app, so nothing is lost. Any roles they were given stay too.', 'Change'))) return;
    } else if (m && m.role !== 'member' && role !== 'pastor' && role !== m.role) {
      const self = id === profile?.id;
      const what = m.role;
      const title = self ? `Give up your ${what} access?` : `Remove ${m.full_name}’s ${what} access?`;
      const body = self && m.role === 'pastor' ? 'Only a pastor can make you pastor again.' : 'You can change it back later.';
      if (!(await confirm(title, body, 'Change', true))) return;
    }
    await attempt(() => api.setMemberRole(id, role));
    done(id);
  };

  const makeGuest = async (m: Profile) => {
    const body = m.approved
      ? 'They keep the free features of the app, but no longer see the church’s people, messages or prayer requests, and lose any roles.'
      : 'They use the app as a guest, without waiting for approval: the free features, but not the church’s people, messages or prayer requests.';
    if (!(await confirm(`Make ${m.full_name || 'them'} a guest?`, body, 'Make a guest', m.approved))) return;
    await attempt(async () => {
      await api.setMemberRole(m.id, 'guest');
      await Promise.all((given.data ?? []).filter((g) => g.user_id === m.id).map((g) => api.setMemberCustomRole(m.id, g.role_id, false)));
    });
    done(m.id);
  };

  const deleteWaiting = async (m: Profile) => {
    const who = [m.full_name || '(no name)', m.email].filter(Boolean).join(', ');
    if (!(await confirm('Delete this account?', `${who}\n\nThe account and anything saved in it are gone for good. They can sign up again later.`, 'Delete', true))) return;
    await attempt(() => api.deleteWaitingAccount(m.id));
    done(m.id);
  };

  const makeMember = async (m: Profile) => {
    if (!(await confirm(`Make ${m.full_name || 'them'} a member?`, 'They’ll see the directory, messages and the prayer list.', 'Make a member'))) return;
    await attempt(async () => {
      await api.setMemberRole(m.id, 'member');
      await api.setMemberApproved(m.id, true);
    });
    done(m.id);
  };

  // Admins and deacons already have every job but the church's money, which only a pastor gives out.
  const rolesFor = (m: Profile) =>
    (roles.data ?? []).filter((r) => (m.role === 'member' || (showsMoney(r) && m.role !== 'pastor')) && (isPastor || !showsMoney(r) || (given.data ?? []).some((g) => g.user_id === m.id && g.role_id === r.id)));

  const toggleRole = async (userId: string, roleId: string, on: boolean) => {
    await attempt(() => api.setMemberCustomRole(userId, roleId, on));
    given.reload();
    if (userId === profile?.id) refresh();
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
                    {m.created_at ? <Txt variant="small">Signed up {formatDate(new Date(m.created_at), { year: true })}</Txt> : null}
                  </View>
                </Row>
                <Row wrap style={{ marginTop: space.sm }}>
                  <Button small title="Approve as a member" onPress={async () => { await attempt(() => api.setMemberApproved(m.id, true)); done(m.id); }} />
                  <Button small variant="secondary" title="Not a member: guest" onPress={() => makeGuest(m)} />
                  {m.id !== profile?.id ? <Button small variant="ghost" icon="trash-outline" title="Delete" onPress={() => deleteWaiting(m)} /> : null}
                </Row>
              </Card>
            ))}
          </Section>
        ) : null}
        <Section title={`Members (${approved.length})`} style={pending.length ? undefined : { marginTop: 0 }}>
          {approved.map((m) => {
            const mine = new Set((given.data ?? []).filter((g) => g.user_id === m.id).map((g) => g.role_id));
            return (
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
                  options={[{ value: 'member', label: 'Member' }, { value: 'deacon', label: 'Deacon' }, { value: 'admin', label: 'Admin' }, ...(isPastor || m.role === 'pastor' ? [{ value: 'pastor' as Role, label: 'Pastor' }] : [])]}
                />
                {rolesFor(m).length ? (
                  <View style={{ marginTop: space.sm }}>
                    <Txt variant="small">{m.role === 'member' ? 'Also allowed to do:' : 'The church’s money (only if chosen):'}</Txt>
                    <Row wrap style={{ marginTop: 4 }}>
                      {rolesFor(m).map((r) => (
                        <Chip key={r.id} label={r.name} icon={mine.has(r.id) ? 'checkmark' : undefined} selected={mine.has(r.id)} onPress={() => toggleRole(m.id, r.id, !mine.has(r.id))} />
                      ))}
                    </Row>
                  </View>
                ) : null}
                {m.id !== profile?.id ? (
                  <Row wrap style={{ marginTop: 4 }}>
                    <Button small variant="ghost" title="Make a guest" onPress={() => makeGuest(m)} />
                    <Button small variant="ghost" title="Remove approval" onPress={async () => {
                      if (await confirm(`Remove ${m.full_name}’s access?`, 'They will no longer see messages, the directory or the prayer list.', 'Remove', true)) {
                        await attempt(() => api.setMemberApproved(m.id, false));
                        done(m.id);
                      }
                    }} />
                  </Row>
                ) : null}
              </Card>
            );
          })}
          {roles.data && !roles.data.length ? (
            <Txt variant="small" style={{ marginBottom: 4 }}>
              To let a member do some admin jobs (post sermons, run the livestream…) without being an admin, make a role first.
            </Txt>
          ) : null}
          <Button small variant="ghost" icon="key-outline" title="Roles" style={{ alignSelf: 'flex-start' }} onPress={() => router.push('/admin/roles')} />
        </Section>
        {guests.length ? (
          <Section title={`Guests (${guests.length})`}>
            <Txt variant="small" style={{ marginBottom: space.sm }}>Using the app without being members: they don’t see the church’s people, messages or prayer requests.</Txt>
            {guests.map((m) => (
              <Card key={m.id} style={{ marginBottom: space.sm }}>
                <Row>
                  <Avatar name={m.full_name || '?'} />
                  <View style={{ flex: 1 }}>
                    <Txt variant="h3">{m.full_name || '(no name)'}</Txt>
                    {m.email ? <Txt variant="small">{m.email}</Txt> : null}
                  </View>
                  <Button small variant="secondary" title="Make a member" onPress={() => makeMember(m)} />
                </Row>
              </Card>
            ))}
          </Section>
        ) : null}
      </AdminOnly>
    </Screen>
  );
}
