import { router, type Href } from 'expo-router';
import { Linking } from 'react-native';

import { Avatar, FoldSection, Group, ListItem, Note, Row, Screen, Txt, type IconName } from '@/components/ui';
import { church } from '@/church.config';
import { api, type Permission } from '@/lib/data';
import { useLiveNow } from '@/lib/live';
import { PERMISSIONS } from '@/lib/permissions';
import { useOpenReports, usePendingMembers } from '@/lib/pendingMembers';
import { useSession } from '@/lib/session';
import { useStoredState } from '@/lib/storage';
import { useTasks } from '@/lib/tasks';
import { space, useTheme } from '@/lib/theme';

type Item = { title: string; subtitle?: string; icon: IconName; href: Href };

/** Where each job a custom role allows is done (docs/ROLES.md). */
const JOB_HREF: Record<Permission, Href> = { sermons: '/sermons', events: '/events', serving: '/volunteer', resources: '/resources', livestream: '/admin/live', directory: '/directory', attendance: '/attendance', finance: '/finance', budget: '/finance' };

const CHURCH: Item[] = [
  { title: 'Sermons', subtitle: 'Listen and watch', icon: 'headset-outline', href: '/sermons' },
  { title: 'Events & Sign-ups', icon: 'calendar-outline', href: '/events' },
  { title: 'Calendar', icon: 'today-outline', href: '/calendar' },
  { title: 'Serve', subtitle: 'Sign up to serve, your schedule, supplies needed', icon: 'people-outline', href: '/volunteer' },
  { title: 'Prayer Requests', subtitle: 'The church prayer list', icon: 'hand-left-outline', href: '/prayer' },
  { title: 'Giving', icon: 'heart-outline', href: '/giving' },
];
const WATCH: Item = { title: 'Watch live', subtitle: 'The service, while it’s being streamed', icon: 'videocam-outline', href: '/live' };
const ROLE_NAME = { guest: 'Guest', member: 'Member', deacon: 'Deacon', admin: 'Administrator', pastor: 'Pastor' } as const;

const STUDY: Item[] = [
  { title: 'Prayer closet', subtitle: 'Your own private prayer list, reminders and journal', icon: 'lock-closed-outline', href: '/closet' },
  { title: 'Bible study', subtitle: 'Study a passage in depth, with a commentary beside it', icon: 'school-outline', href: '/study' },
  { title: 'Hymnal', subtitle: 'With accompaniment', icon: 'musical-notes-outline', href: '/hymnal' },
  { title: 'M’Cheyne Reading Plan', icon: 'list-outline', href: { pathname: '/plan/[id]', params: { id: 'mcheyne' } } },
  { title: 'Bookmarks & Highlights', icon: 'bookmarks-outline', href: '/bible/bookmarks' },
  { title: 'Resources', icon: 'link-outline', href: '/resources' },
];

export default function More() {
  const { profile, isAdmin, isPastor, permissions, can } = useSession();
  const { colors } = useTheme();
  // Watch live is listed once the livestream team shows it to everyone (always for the team).
  const { now } = useLiveNow(5 * 60_000);
  let churchItems = now?.shown || can('livestream') ? [CHURCH[0], WATCH, ...CHURCH.slice(1)] : CHURCH;
  const { todo, all: tasks } = useTasks();
  const toDo = todo.length ? `${todo.length} to do` : 'Nothing to do right now';
  const jobs = PERMISSIONS.filter((p) => permissions.includes(p.id) && !(p.id === 'budget' && permissions.includes('finance')));
  const waiting = usePendingMembers();
  const reported = useOpenReports();
  // Members have a Tasks page only once they've been given something to do.
  if (!isAdmin && tasks.length) churchItems = [...churchItems, { title: 'Tasks', subtitle: toDo, icon: 'checkbox-outline', href: '/tasks' }];
  // Which sections are closed is kept on this device.
  const [closed, setClosed] = useStoredState<string[]>('more-closed', []);
  const fold = (id: string, title: string) => ({ title, open: !closed.includes(id), onToggle: () => setClosed((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id])) });
  const list = (items: Item[]) => (
    <Group>
      {items.map((it, i) => (
        <ListItem key={it.title} title={it.title} subtitle={it.subtitle} icon={it.icon} onPress={() => router.push(it.href)} last={i === items.length - 1} />
      ))}
    </Group>
  );

  return (
    <Screen>
      {api.mode === 'demo' ? (
        <Note icon="flask-outline">Demo mode: community features use sample data stored on this device. Connect Supabase to go live (see SETUP.md).</Note>
      ) : null}
      <Group style={{ marginTop: space.sm }}>
        {profile ? (
          <ListItem
            title={profile.full_name || 'My profile'}
            subtitle={`${ROLE_NAME[profile.role] ?? 'Member'}${profile.approved || profile.role === 'guest' ? '' : ' · awaiting approval'}`}
            right={<Avatar name={profile.full_name || '?'} size={36} />}
            onPress={() => router.push('/profile')}
            last
          />
        ) : (
          <ListItem title="Sign in" subtitle="Members can message, sign up and share prayer requests" icon="log-in-outline" onPress={() => router.push('/sign-in')} last />
        )}
      </Group>

      <FoldSection {...fold('church', 'Church life')}>{list(churchItems)}</FoldSection>
      <FoldSection {...fold('study', 'Study & worship')}>{list(STUDY)}</FoldSection>

      {!isAdmin && jobs.length ? (
        <FoldSection {...fold('jobs', 'Your jobs')}>
          <Group>
            {jobs.map((j, i) => (
              <ListItem key={j.id} title={j.label} subtitle={j.detail} icon={j.icon} iconColor={colors.accent} onPress={() => router.push(JOB_HREF[j.id])} last={i === jobs.length - 1} />
            ))}
          </Group>
        </FoldSection>
      ) : null}

      {isAdmin ? (
        <FoldSection
          {...fold('admin', 'Administration')}
          always={waiting || reported ? (
            <Group style={{ marginTop: closed.includes('admin') ? space.sm : 0, marginBottom: closed.includes('admin') ? 0 : space.md }}>
              {waiting ? (
                <ListItem
                  title={`${waiting} new member${waiting > 1 ? 's' : ''} waiting for approval`}
                  subtitle="Tap to approve"
                  icon="person-add"
                  iconColor={colors.accent}
                  onPress={() => router.push('/admin/members')}
                  last={!reported}
                />
              ) : null}
              {/* Only while a report is open: the page isn't otherwise in the menus. */}
              {reported ? (
                <ListItem
                  title={`${reported} reported message${reported > 1 ? 's' : ''}`}
                  subtitle="Tap to look at"
                  icon="flag"
                  iconColor={colors.danger}
                  onPress={() => router.push('/admin/reports')}
                  last
                />
              ) : null}
            </Group>
          ) : null}>
          <Group>
            <ListItem title="Admin dashboard" subtitle="Sermons, events, volunteers, groups, members" icon="shield-checkmark-outline" iconColor={colors.accent} onPress={() => router.push('/admin')} />
            <ListItem title="Tasks" subtitle={todo.length ? toDo : 'Things to do for the church, sermons, home; give them to others'} icon="checkbox-outline" iconColor={colors.accent} onPress={() => router.push('/tasks')} />
            <ListItem title="Church directory" subtitle="Families: heads of households, wives, children, birthdays" icon="home-outline" iconColor={colors.accent} onPress={() => router.push('/directory')} />
            <ListItem title="Attendance" subtitle="Take attendance at services; who hasn’t been seen lately" icon="checkbox-outline" iconColor={colors.accent} onPress={() => router.push('/attendance')} />
            {can('budget') ? <ListItem title="Finances" subtitle={can('finance') ? 'The budget, transactions, invoices and giving' : 'The church’s budget'} icon="wallet-outline" iconColor={colors.accent} onPress={() => router.push('/finance')} /> : null}
            <ListItem title="Live streaming" subtitle="OBS to YouTube, Facebook, the website and app at once" icon="radio-outline" iconColor={colors.accent} onPress={() => router.push('/admin/live')} />
            <ListItem title="Roles" subtitle="Let members do some admin jobs: sermons, live streaming…" icon="key-outline" iconColor={colors.accent} onPress={() => router.push('/admin/roles')} last />
          </Group>
        </FoldSection>
      ) : null}

      {isPastor ? (
        <FoldSection {...fold('pastor', 'Pastor')}>
          <Group>
            <ListItem title="Pastor’s Desk" subtitle="Today’s prayer list, the sermon week, reminders" icon="sunny-outline" iconColor={colors.accent} onPress={() => router.push('/pastor')} />
            <ListItem title="Services" subtitle="Plan and lead the prayer meeting and the Lord’s Day" icon="calendar-number-outline" iconColor={colors.accent} onPress={() => router.push('/services')} />
            <ListItem title="Pastor’s prayer inbox" subtitle="Every prayer request, including private ones" icon="mail-unread-outline" iconColor={colors.accent} onPress={() => router.push('/admin/prayer')} />
            <ListItem title="Sermon Workshop" subtitle="Prepare sermons step by step, with the library and Claude" icon="create-outline" iconColor={colors.accent} onPress={() => router.push('/workshop')} last />
          </Group>
        </FoldSection>
      ) : null}

      <FoldSection {...fold('app', 'App')}>
        <Group>
          <ListItem title="Settings" subtitle="Appearance, Bible translation, daily verse reminder" icon="settings-outline" onPress={() => router.push('/settings')} />
          <ListItem title={`Call ${church.shortName}`} subtitle={church.phone} icon="call-outline" onPress={() => Linking.openURL(`tel:${church.phone.replace(/[^\d+]/g, '')}`)} />
          <ListItem title={`Email ${church.shortName}`} subtitle={church.email} icon="mail-outline" onPress={() => Linking.openURL(`mailto:${church.email}`)} last />
        </Group>
      </FoldSection>

      <Row style={{ justifyContent: 'center', marginTop: space.xl }}>
        <Txt variant="small" style={{ textAlign: 'center' }}>{church.name}{'\n'}{church.address}</Txt>
      </Row>
    </Screen>
  );
}
