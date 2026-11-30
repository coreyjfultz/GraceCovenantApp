import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Avatar, Button, Group, ListItem, Screen, Section, Txt } from '@/components/ui';
import { api } from '@/lib/data';
import { attempt, confirm } from '@/lib/dialogs';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

export default function GroupInfo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { isAdmin, profile } = useSession();
  const conv = useAsync(() => api.getConversation(id), [id], ['chat']);
  const members = useAsync(() => api.listGroupMembers(id), [id], ['chat']);
  const everyone = useAsync(() => (isAdmin ? api.listMembers() : Promise.resolve([])), [isAdmin], ['members']);
  const [adding, setAdding] = useState(false);
  const memberIds = new Set((members.data ?? []).map((m) => m.id));
  const candidates = (everyone.data ?? []).filter((p) => p.approved && !memberIds.has(p.id));

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Group Info' }} />
      <Txt variant="title">{conv.data?.name}</Txt>
      {conv.data?.description ? <Txt variant="muted" style={{ marginTop: 4 }}>{conv.data.description}</Txt> : null}
      <Txt variant="small" style={{ marginTop: 4 }}>{conv.data?.is_public ? 'Open group — any member can join' : 'Invite-only group'}</Txt>

      <Section title={`Members (${members.data?.length ?? 0})`}>
        <Group>
          {(members.data ?? []).map((m, i, a) => (
            <ListItem
              key={m.id}
              title={m.full_name}
              subtitle={m.role !== 'member' ? (m.role === 'pastor' ? 'Pastor' : 'Admin') : undefined}
              right={<Avatar name={m.full_name} size={32} />}
              onPress={m.id === profile?.id ? undefined : async () => {
                const cid = await attempt(() => api.startDirectConversation(m.id));
                if (cid) router.push({ pathname: '/chat/[id]', params: { id: cid } });
              }}
              last={i === a.length - 1}
            />
          ))}
        </Group>
      </Section>

      {isAdmin ? (
        <Section title="Add people">
          {!adding ? (
            <Button small variant="secondary" icon="person-add-outline" title="Add members" onPress={() => setAdding(true)} />
          ) : (
            <Group>
              {candidates.map((p, i) => (
                <ListItem
                  key={p.id}
                  title={p.full_name}
                  icon="add-circle-outline"
                  onPress={async () => { await attempt(() => api.addGroupMembers(id, [p.id])); members.reload(); invalidate('chat'); }}
                  last={i === candidates.length - 1}
                />
              ))}
              {!candidates.length ? <ListItem title="Everyone is already in this group" last /> : null}
            </Group>
          )}
        </Section>
      ) : null}

      <Button
        title="Leave group"
        variant="ghost"
        icon="exit-outline"
        style={{ marginTop: space.xl }}
        onPress={async () => {
          if (await confirm('Leave this group?', conv.data?.name ?? '', 'Leave', true)) {
            await attempt(() => api.leaveGroup(id));
            invalidate('chat');
            router.dismissTo('/connect');
          }
        }}
      />
    </Screen>
  );
}
