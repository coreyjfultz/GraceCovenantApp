import { router, Stack } from 'expo-router';
import { useState } from 'react';

import { MemberGate } from '@/components/MemberGate';
import { Avatar, Field, Group, ListItem, Loading, Screen } from '@/components/ui';
import { api } from '@/lib/data';
import { attempt } from '@/lib/dialogs';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/useAsync';

export default function NewMessage() {
  const { profile } = useSession();
  const { data } = useAsync(() => api.listMembers(), [], ['members']);
  const [q, setQ] = useState('');
  const people = (data ?? []).filter((p) => p.id !== profile?.id && p.approved && p.full_name.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <Screen>
      <Stack.Screen options={{ title: 'New Message' }} />
      <MemberGate what="messaging">
        <Field value={q} onChangeText={setQ} placeholder="Search the church directory" autoFocus />
        {!data ? <Loading /> : null}
        <Group>
          {people.map((p, i) => (
            <ListItem
              key={p.id}
              title={p.full_name}
              subtitle={p.role === 'pastor' ? 'Pastor' : p.role === 'deacon' ? 'Deacon' : p.role === 'admin' ? 'Church staff' : undefined}
              right={<Avatar name={p.full_name} size={34} />}
              onPress={async () => {
                const id = await attempt(() => api.startDirectConversation(p.id));
                if (id) router.replace({ pathname: '/chat/[id]', params: { id } });
              }}
              last={i === people.length - 1}
            />
          ))}
        </Group>
      </MemberGate>
    </Screen>
  );
}
