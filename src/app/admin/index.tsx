import { router, Stack, type Href } from 'expo-router';

import { AdminOnly } from '@/components/MemberGate';
import { Group, ListItem, Note, Screen, Section, type IconName } from '@/components/ui';
import { api } from '@/lib/data';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/useAsync';

export default function Admin() {
  const { isPastor } = useSession();
  const members = useAsync(() => api.listMembers(), [], ['members']);
  const pending = (members.data ?? []).filter((m) => !m.approved).length;

  const items: { title: string; subtitle: string; icon: IconName; href: Href; badge?: number }[] = [
    { title: 'Members', subtitle: 'Approve new accounts, assign roles', icon: 'people-outline', href: '/admin/members', badge: pending || undefined },
    { title: 'Add a sermon', subtitle: 'Audio, video, notes', icon: 'headset-outline', href: '/admin/sermon' },
    { title: 'Add an event', subtitle: 'Calendar and sign-ups', icon: 'calendar-outline', href: '/admin/event' },
    { title: 'Add a volunteer opportunity', subtitle: 'Nursery, greeters, setup…', icon: 'hand-right-outline', href: '/admin/opportunity' },
    { title: 'Create a group', subtitle: 'Men’s, women’s, choir, deacons…', icon: 'chatbubbles-outline', href: '/admin/group' },
    { title: 'Add a resource link', subtitle: 'Shown on the Resources page', icon: 'link-outline', href: '/admin/resource' },
  ];
  if (isPastor) items.splice(1, 0, { title: 'Prayer inbox', subtitle: 'All requests, including private ones', icon: 'mail-unread-outline', href: '/admin/prayer' });

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Administration' }} />
      <AdminOnly>
        {pending ? <Note icon="person-add-outline">{pending} new member{pending > 1 ? 's are' : ' is'} waiting for approval.</Note> : null}
        <Section style={{ marginTop: 0 }}>
          <Group>
            {items.map((it, i) => <ListItem key={it.title} {...it} onPress={() => router.push(it.href)} last={i === items.length - 1} />)}
          </Group>
        </Section>
        <Section title="Content">
          <Note>Books, devotionals, the hymnal and Bible text live in the app’s content folder. See docs/ADDING_BOOKS.md and docs/HYMNAL.md.</Note>
        </Section>
      </AdminOnly>
    </Screen>
  );
}
