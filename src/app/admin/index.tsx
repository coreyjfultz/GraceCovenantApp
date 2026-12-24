import { router, Stack, type Href } from 'expo-router';

import { AdminOnly } from '@/components/MemberGate';
import { Group, ListItem, Note, Screen, Section, type IconName } from '@/components/ui';
import { isTranslationAvailable } from '@/lib/bible/source';
import { api } from '@/lib/data';
import { isWaiting } from '@/lib/pendingMembers';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/useAsync';

export default function Admin() {
  const members = useAsync(() => api.listMembers(), [], ['members']);
  // Lockman asks by the end of February how many people the NASB went to the year before.
  const now = new Date();
  const year = now.getMonth() < 3 ? now.getFullYear() - 1 : now.getFullYear();
  const nasb = useAsync(() => (isTranslationAvailable('nasb1995') ? api.nasbReport(year) : Promise.resolve(null)), [year]);
  const pending = (members.data ?? []).filter(isWaiting).length;

  const { can } = useSession();
  const items: { title: string; subtitle: string; icon: IconName; href: Href; badge?: number }[] = [
    { title: 'Members', subtitle: 'Approve new accounts, guests, assign roles', icon: 'people-outline', href: '/admin/members', badge: pending || undefined },
    { title: 'Tasks', subtitle: 'Your own to-do lists, and tasks for others', icon: 'checkbox-outline', href: '/tasks' },
    { title: 'Church directory', subtitle: 'Families: heads of households, wives, children, birthdays', icon: 'home-outline', href: '/directory' },
    { title: 'Attendance', subtitle: 'Take attendance at services; who hasn’t been seen lately', icon: 'people-circle-outline', href: '/attendance' },
    ...(can('budget') ? [{ title: 'Finances', subtitle: can('finance') ? 'The budget, transactions, invoices and giving' : 'The church’s budget', icon: 'wallet-outline' as const, href: '/finance' as const }] : []),
    { title: 'Roles', subtitle: 'Let members do some admin jobs: sermons, live streaming…', icon: 'key-outline', href: '/admin/roles' },
    { title: 'Live streaming', subtitle: 'OBS to YouTube, Facebook, the website and app at once', icon: 'radio-outline', href: '/admin/live' },
    { title: 'Post a sermon outline', subtitle: 'Before the service, for members to take notes with', icon: 'headset-outline', href: '/admin/sermon' },
    { title: 'Add an event', subtitle: 'Calendar and sign-ups', icon: 'calendar-outline', href: '/admin/event' },
    { title: 'Serving schedule', subtitle: 'Who is serving when, open spots, put people on', icon: 'calendar-number-outline', href: '/admin/schedule' },
    { title: 'Add a need to serve', subtitle: 'Once or repeating: nursery, greeters, setup…', icon: 'hand-right-outline', href: '/admin/opportunity' },
    { title: 'Add a supply need', subtitle: 'Things to be given: paper towels, coffee…', icon: 'gift-outline', href: '/admin/supply' },
    { title: 'Create a group', subtitle: 'Men’s, women’s, choir, deacons…', icon: 'chatbubbles-outline', href: '/admin/group' },
    { title: 'Add a resource link', subtitle: 'Shown on the Resources page', icon: 'link-outline', href: '/admin/resource' },
  ];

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
        {nasb.data ? (
          <Section title="NASB 1995">
            <Note icon="book-outline">
              In {year}, {nasb.data.readers} {nasb.data.readers === 1 ? 'person' : 'people'} read the NASB 1995 in the app ({nasb.data.chapters} chapter{nasb.data.chapters === 1 ? '' : 's'}). The Lockman Foundation’s license asks for each year’s number by the end of the next February (docs/NASB.md).
            </Note>
          </Section>
        ) : null}
        <Section title="Content">
          <Note>Books, devotionals, the hymnal and Bible text live in the app’s content folder. See docs/ADDING_BOOKS.md and docs/HYMNAL.md.</Note>
        </Section>
      </AdminOnly>
    </Screen>
  );
}
