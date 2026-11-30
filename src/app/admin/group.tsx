import { router, Stack } from 'expo-router';
import { useState } from 'react';

import { AdminOnly } from '@/components/MemberGate';
import { Avatar, Button, Field, Group, ListItem, Screen, Section, ToggleRow } from '@/components/ui';
import { api } from '@/lib/data';
import { attempt } from '@/lib/dialogs';
import { useSession } from '@/lib/session';
import { space, useTheme } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

export default function NewGroup() {
  const { colors } = useTheme();
  const { profile } = useSession();
  const { data } = useAsync(() => api.listMembers(), [], ['members']);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setPublic] = useState(true);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const people = (data ?? []).filter((p) => p.approved && p.id !== profile?.id);

  const create = async () => {
    const id = await attempt(() => api.createGroup({ name: name.trim(), description: description.trim() || undefined, is_public: isPublic, memberIds: [...picked] }));
    if (id) {
      invalidate('chat');
      router.replace({ pathname: '/chat/[id]', params: { id } });
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'New Group' }} />
      <AdminOnly>
        <Field label="Group name" value={name} onChangeText={setName} placeholder="Men’s Group" />
        <Field label="Description" value={description} onChangeText={setDescription} placeholder="Purpose, meeting time…" />
        <Group>
          <ToggleRow label="Open to all members" hint={isPublic ? 'Anyone in the church can find and join it' : 'Only people you add can see it (e.g. Deacons)'} value={isPublic} onChange={setPublic} last />
        </Group>
        <Section title={`Add members (${picked.size})`}>
          <Group>
            {people.map((p, i) => {
              const on = picked.has(p.id);
              return (
                <ListItem
                  key={p.id}
                  title={p.full_name}
                  right={<Avatar name={p.full_name} size={30} />}
                  icon={on ? 'checkmark-circle' : 'ellipse-outline'}
                  iconColor={on ? colors.success : colors.textMuted}
                  onPress={() => setPicked((s) => { const n = new Set(s); if (on) n.delete(p.id); else n.add(p.id); return n; })}
                  last={i === people.length - 1}
                />
              );
            })}
          </Group>
        </Section>
        <Button title="Create group" icon="people" style={{ marginTop: space.xl }} disabled={!name.trim()} onPress={create} />
      </AdminOnly>
    </Screen>
  );
}
