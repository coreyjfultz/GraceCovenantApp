import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

import { MemberGate } from '@/components/MemberGate';
import { Avatar, Button, Empty, ErrorNote, Group, Icon, ListItem, Loading, Row, Screen, Section } from '@/components/ui';
import { api, type Conversation } from '@/lib/data';
import { attempt } from '@/lib/dialogs';
import { useSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

function ConversationRow({ c, last }: { c: Conversation; last: boolean }) {
  const { colors } = useTheme();
  const preview = c.last_message ? `${c.kind === 'group' && c.last_message.sender_name ? `${c.last_message.sender_name.split(' ')[0]}: ` : ''}${c.last_message.body}` : c.description ?? 'No messages yet';
  return (
    <ListItem
      title={c.name}
      subtitle={preview}
      badge={c.unread}
      right={
        <Row gap={6}>
          {c.kind === 'group' ? <Icon name="people" size={16} color={colors.textMuted} /> : <Avatar name={c.name} size={30} />}
        </Row>
      }
      onPress={() => router.push({ pathname: '/chat/[id]', params: { id: c.id } })}
      last={last}
    />
  );
}

export default function Connect() {
  const { isAdmin, profile } = useSession();
  const convs = useAsync(() => (profile?.approved ? api.listConversations() : Promise.resolve([])), [profile?.id, profile?.approved], ['chat']);
  const joinable = useAsync(() => (profile?.approved ? api.listJoinableGroups() : Promise.resolve([])), [profile?.id, profile?.approved], ['chat']);
  useFocusEffect(useCallback(() => { convs.reload(); joinable.reload(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps

  const groups = (convs.data ?? []).filter((c) => c.kind === 'group');
  const directs = (convs.data ?? []).filter((c) => c.kind === 'direct');

  return (
    <Screen refreshing={convs.loading && !!convs.data} onRefresh={() => { convs.reload(); joinable.reload(); }}>
      <MemberGate what="messaging">
        <Row>
          <Button title="New message" icon="create-outline" style={{ flex: 1 }} onPress={() => router.push('/chat/new')} />
          {isAdmin ? <Button title="New group" icon="people-outline" variant="secondary" style={{ flex: 1 }} onPress={() => router.push('/admin/group')} /> : null}
        </Row>
        {convs.error ? <ErrorNote message={convs.error} onRetry={convs.reload} /> : null}
        {!convs.data && convs.loading ? <Loading /> : null}

        <Section title="My groups">
          {groups.length ? (
            <Group>{groups.map((c, i) => <ConversationRow key={c.id} c={c} last={i === groups.length - 1} />)}</Group>
          ) : (
            <Empty icon="people-outline" title="You’re not in any groups yet" message="Join one below." />
          )}
        </Section>

        <Section title="Direct messages">
          {directs.length ? (
            <Group>{directs.map((c, i) => <ConversationRow key={c.id} c={c} last={i === directs.length - 1} />)}</Group>
          ) : (
            <Empty icon="chatbubble-ellipses-outline" title="No conversations yet" message="Tap “New message” to write to someone in the church." />
          )}
        </Section>

        {joinable.data?.length ? (
          <Section title="Groups you can join">
            <Group>
              {joinable.data.map((g, i) => (
                <ListItem
                  key={g.id}
                  icon="people-outline"
                  title={g.name}
                  subtitle={`${g.description ?? ''}${g.member_count ? ` · ${g.member_count} members` : ''}${g.is_public ? '' : ' · invite only'}`}
                  right={<Button small title="Join" onPress={async () => { await attempt(() => api.joinGroup(g.id)); invalidate('chat'); }} />}
                  last={i === joinable.data!.length - 1}
                />
              ))}
            </Group>
          </Section>
        ) : null}
      </MemberGate>
    </Screen>
  );
}
