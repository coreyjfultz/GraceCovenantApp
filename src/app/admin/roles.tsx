import { Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AdminOnly } from '@/components/MemberGate';
import { Button, Card, ErrorNote, Field, Group, IconButton, Loading, Note, Row, Screen, Section, ToggleRow, Txt } from '@/components/ui';
import { api, type CustomRole, type Permission } from '@/lib/data';
import { attempt, confirm } from '@/lib/dialogs';
import { MONEY, PERMISSIONS, permissionLabel, showsMoney } from '@/lib/permissions';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

/** Admin: roles that let members do some admin jobs (docs/ROLES.md). Given to people on Members. */
export default function Roles() {
  const roles = useAsync(() => api.listCustomRoles(), [], ['members']);
  const given = useAsync(() => api.listMemberRoles(), [], ['members']);
  const { isPastor } = useSession();
  const [editing, setEditing] = useState<CustomRole | 'new' | null>(null);
  const mayEdit = (r: CustomRole) => isPastor || !showsMoney(r);
  const count = (id: string) => (given.data ?? []).filter((g) => g.role_id === id).length;
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Roles' }} />
      <AdminOnly>
        <Note icon="key-outline">
          A role lets a member do some admin jobs, such as posting sermons or running the livestream, without being an admin. Make the role here, then give it to people on Members. Prayer requests always stay with the pastor, and only a pastor can give access to the church’s money.
        </Note>
        {roles.error ? <ErrorNote message={roles.error} onRetry={roles.reload} /> : null}
        {editing ? (
          <Editor key={editing === 'new' ? 'new' : editing.id} r={editing === 'new' ? undefined : editing} people={editing === 'new' ? 0 : count(editing.id)} done={() => setEditing(null)} />
        ) : (
          <Section title="Roles" action={<Button small variant="ghost" icon="add" title="New role" onPress={() => setEditing('new')} />}>
            {roles.loading && !roles.data ? (
              <Loading />
            ) : roles.data?.length ? (
              roles.data.map((r) => (
                <Card key={r.id} style={{ marginBottom: space.sm }} onPress={mayEdit(r) ? () => setEditing(r) : undefined}>
                  <Row>
                    <View style={{ flex: 1 }}>
                      <Txt variant="h3">{r.name}</Txt>
                      <Txt variant="small">
                        {r.permissions.length ? r.permissions.map(permissionLabel).join(', ') : 'Allows nothing yet'} · {count(r.id) === 1 ? '1 person' : `${count(r.id)} people`}
                      </Txt>
                    </View>
                    {mayEdit(r) ? <IconButton name="create-outline" label={`Change ${r.name}`} onPress={() => setEditing(r)} /> : null}
                  </Row>
                </Card>
              ))
            ) : (
              <Txt variant="small">No roles yet. For example: “Sermon uploader” allowing Sermons, or “Livestream team” allowing Live streaming.</Txt>
            )}
          </Section>
        )}
      </AdminOnly>
    </Screen>
  );
}

function Editor({ r, people, done }: { r?: CustomRole; people: number; done: () => void }) {
  const { isPastor } = useSession();
  const offered = PERMISSIONS.filter((p) => isPastor || !MONEY.includes(p.id));
  const [name, setName] = useState(r?.name ?? '');
  const [perms, setPerms] = useState<Permission[]>(r?.permissions ?? []);
  const [busy, setBusy] = useState(false);
  const toggle = (p: Permission, on: boolean) => setPerms((x) => (on ? [...x.filter((y) => y !== p), p] : x.filter((y) => y !== p)));
  const save = async () => {
    setBusy(true);
    const ok = await attempt(() => api.saveCustomRole({ id: r?.id, name: name.trim(), permissions: PERMISSIONS.map((p) => p.id).filter((p) => perms.includes(p)) }).then(() => true));
    setBusy(false);
    if (!ok) return;
    invalidate('members');
    done();
  };
  return (
    <Section title={r ? 'Change role' : 'New role'} style={{ marginTop: space.lg }}>
      <Field label="Name" value={name} onChangeText={setName} placeholder="Livestream team" maxLength={60} />
      <Txt variant="label" style={{ marginBottom: 6 }}>Allows</Txt>
      <Group style={{ marginBottom: space.lg }}>
        {offered.map((p, i) => (
          <ToggleRow key={p.id} label={p.label} hint={p.detail} value={perms.includes(p.id)} onChange={(v) => toggle(p.id, v)} last={i === offered.length - 1} />
        ))}
      </Group>
      <Row wrap>
        <Button title={r ? 'Save' : 'Make the role'} icon="checkmark" disabled={!name.trim() || busy} loading={busy} onPress={save} />
        <Button variant="ghost" title="Cancel" onPress={done} />
        {r ? (
          <Button
            variant="ghost"
            icon="trash-outline"
            title="Delete"
            onPress={async () => {
              const who = people === 1 ? 'The 1 person who has it loses' : people ? `The ${people} people who have it lose` : 'No one has it, so no one loses';
              if (!(await confirm(`Delete ${r.name}?`, `${who} what it allows.`, 'Delete', true))) return;
              if (await attempt(() => api.deleteCustomRole(r.id).then(() => true))) {
                invalidate('members');
                done();
              }
            }}
          />
        ) : null}
      </Row>
    </Section>
  );
}
