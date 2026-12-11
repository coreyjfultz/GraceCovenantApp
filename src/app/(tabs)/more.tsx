import { router, type Href } from 'expo-router';
import { Linking } from 'react-native';

import { Avatar, Group, ListItem, Note, Row, Screen, Section, Txt, type IconName } from '@/components/ui';
import { church } from '@/church.config';
import { api } from '@/lib/data';
import { useOpenReports, usePendingMembers } from '@/lib/pendingMembers';
import { useSession } from '@/lib/session';
import { space, useTheme } from '@/lib/theme';

type Item = { title: string; subtitle?: string; icon: IconName; href: Href };

const CHURCH: Item[] = [
  { title: 'Sermons', subtitle: 'Listen and watch', icon: 'headset-outline', href: '/sermons' },
  { title: 'Watch live', subtitle: 'The service, while it’s being streamed', icon: 'videocam-outline', href: '/live' },
  { title: 'Events & Sign-ups', icon: 'calendar-outline', href: '/events' },
  { title: 'Calendar', icon: 'today-outline', href: '/calendar' },
  { title: 'Serve', subtitle: 'Sign up to serve, your schedule, supplies needed', icon: 'people-outline', href: '/volunteer' },
  { title: 'Prayer Requests', subtitle: 'The church prayer list', icon: 'hand-left-outline', href: '/prayer' },
  { title: 'Giving', icon: 'heart-outline', href: '/giving' },
];
const STUDY: Item[] = [
  { title: 'Prayer closet', subtitle: 'Your own private prayer list, reminders and journal', icon: 'lock-closed-outline', href: '/closet' },
  { title: 'Bible study', subtitle: 'Study a passage in depth, with a commentary beside it', icon: 'school-outline', href: '/study' },
  { title: 'Hymnal', subtitle: 'With accompaniment', icon: 'musical-notes-outline', href: '/hymnal' },
  { title: 'M’Cheyne Reading Plan', icon: 'list-outline', href: { pathname: '/plan/[id]', params: { id: 'mcheyne' } } },
  { title: 'Bookmarks & Highlights', icon: 'bookmarks-outline', href: '/bible/bookmarks' },
  { title: 'Resources', icon: 'link-outline', href: '/resources' },
];

export default function More() {
  const { profile, isAdmin, isPastor } = useSession();
  const { colors } = useTheme();
  const waiting = usePendingMembers();
  const reported = useOpenReports();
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
            subtitle={`${profile.role === 'member' ? 'Member' : profile.role === 'pastor' ? 'Pastor' : 'Administrator'}${profile.approved ? '' : ' · awaiting approval'}`}
            right={<Avatar name={profile.full_name || '?'} size={36} />}
            onPress={() => router.push('/profile')}
            last
          />
        ) : (
          <ListItem title="Sign in" subtitle="Members can message, sign up and share prayer requests" icon="log-in-outline" onPress={() => router.push('/sign-in')} last />
        )}
      </Group>

      <Section title="Church life">{list(CHURCH)}</Section>
      <Section title="Study & worship">{list(STUDY)}</Section>

      {isAdmin ? (
        <Section title="Administration">
          {waiting || reported ? (
            <Group style={{ marginBottom: space.md }}>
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
          ) : null}
          <Group>
            <ListItem title="Admin dashboard" subtitle="Sermons, events, volunteers, groups, members" icon="shield-checkmark-outline" iconColor={colors.accent} onPress={() => router.push('/admin')} />
            <ListItem title="Live streaming" subtitle="OBS to YouTube, Facebook, the website and app at once" icon="radio-outline" iconColor={colors.accent} onPress={() => router.push('/admin/live')} last={!isPastor} />
            {isPastor ? <ListItem title="Pastor’s Desk" subtitle="Today’s prayer list, the sermon week, reminders" icon="sunny-outline" iconColor={colors.accent} onPress={() => router.push('/pastor')} /> : null}
            {isPastor ? <ListItem title="Services" subtitle="Plan and lead the prayer meeting and the Lord’s Day" icon="calendar-number-outline" iconColor={colors.accent} onPress={() => router.push('/services')} /> : null}
            {isPastor ? <ListItem title="Pastor’s prayer inbox" subtitle="Every prayer request, including private ones" icon="mail-unread-outline" iconColor={colors.accent} onPress={() => router.push('/admin/prayer')} /> : null}
            {isPastor ? <ListItem title="Sermon Workshop" subtitle="Prepare sermons step by step, with the library and Claude" icon="create-outline" iconColor={colors.accent} onPress={() => router.push('/workshop')} last /> : null}
          </Group>
        </Section>
      ) : null}

      <Section title="App">
        <Group>
          <ListItem title="Settings" subtitle="Appearance, Bible translation, daily verse reminder" icon="settings-outline" onPress={() => router.push('/settings')} />
          <ListItem title={`Call ${church.shortName}`} subtitle={church.phone} icon="call-outline" onPress={() => Linking.openURL(`tel:${church.phone.replace(/[^\d+]/g, '')}`)} />
          <ListItem title={`Email ${church.shortName}`} subtitle={church.email} icon="mail-outline" onPress={() => Linking.openURL(`mailto:${church.email}`)} last />
        </Group>
      </Section>

      <Row style={{ justifyContent: 'center', marginTop: space.xl }}>
        <Txt variant="small" style={{ textAlign: 'center' }}>{church.name}{'\n'}{church.address}</Txt>
      </Row>
    </Screen>
  );
}
