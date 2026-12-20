import { router, Stack } from 'expo-router';
import { useState } from 'react';

import { Allowed } from '@/components/MemberGate';
import { Button, ErrorNote, Field, Group, ListItem, Loading, Note, Row, Screen, Section, Txt } from '@/components/ui';
import { ageOf, byFamily, familySummary, fullName, useDirectory } from '@/lib/directory';
import { formatDate, MONTHS, parseLocalDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import { space, useTheme } from '@/lib/theme';

export default function Directory() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Church directory' }} />
      <Allowed to="directory">
        <Families />
      </Allowed>
    </Screen>
  );
}

function Families() {
  const { can } = useSession();
  const { colors } = useTheme();
  const dir = useDirectory();
  const [q, setQ] = useState('');
  const [showArchived, setShowArchived] = useState(false);

  if (dir.error && !dir.data) return <ErrorNote message={dir.error} onRetry={dir.reload} />;
  if (!dir.data) return <Loading />;
  const all = [...dir.data].sort(byFamily);
  const active = all.filter((h) => !h.archived);
  const archived = all.filter((h) => h.archived);
  const needle = q.trim().toLowerCase();
  const match = (h: (typeof all)[number]) =>
    !needle || `${h.name} ${h.address} ${h.phone} ${h.email} ${h.members.map((m) => `${fullName(m)} ${m.phone} ${m.email}`).join(' ')}`.toLowerCase().includes(needle);
  const shown = active.filter(match);
  const people = active.flatMap((h) => h.members.filter((m) => !m.archived));
  const members = people.filter((m) => m.status === 'member').length;
  const visitors = shown.filter((h) => h.members.length && h.members.every((m) => m.status === 'visitor'));
  const families = shown.filter((h) => !visitors.includes(h));

  const now = new Date();
  const birthdays = people
    .filter((m) => m.birth_date && parseLocalDate(m.birth_date).getMonth() === now.getMonth())
    .sort((a, b) => parseLocalDate(a.birth_date!).getDate() - parseLocalDate(b.birth_date!).getDate());

  const open = (id: string) => router.push({ pathname: '/directory/[id]', params: { id } });
  const list = (hs: typeof all, muted = false) => (
    <Group>
      {hs.map((h, i) => (
        <ListItem
          key={h.id}
          icon={h.members.length > 1 ? 'people-outline' : 'person-outline'}
          iconColor={muted ? colors.textMuted : undefined}
          title={h.name}
          subtitle={[familySummary(h), h.phone].filter(Boolean).join(' · ') || 'No one added yet'}
          onPress={() => open(h.id)}
          last={i === hs.length - 1}
        />
      ))}
    </Group>
  );

  return (
    <>
      <Txt variant="muted">
        Every family in the church: the head of the household, his wife, their children and anyone else at home. Seen only by the pastor, administrators and anyone given the directory role.
      </Txt>
      <Row wrap style={{ marginTop: space.md }}>
        <Button small icon="person-add-outline" title="Add a family" onPress={() => open('new')} />
        {can('attendance') ? <Button small variant="secondary" icon="checkbox-outline" title="Attendance" onPress={() => router.push('/attendance')} /> : null}
      </Row>

      {active.length ? (
        <>
          <Txt variant="small" style={{ marginTop: space.lg }}>
            {active.length} {active.length === 1 ? 'family' : 'families'} · {people.length} {people.length === 1 ? 'person' : 'people'} · {members} {members === 1 ? 'member' : 'members'}
          </Txt>
          <Field value={q} onChangeText={setQ} placeholder="Search names, addresses, phone numbers" style={{ marginTop: space.sm, marginBottom: -space.md }} />

          {birthdays.length && !needle ? (
            <Section title={`Birthdays in ${MONTHS[now.getMonth()]}`}>
              <Group>
                {birthdays.map((m, i) => {
                  const turns = (ageOf(m.birth_date) ?? 0) + (parseLocalDate(m.birth_date!).getDate() >= now.getDate() ? 1 : 0);
                  return (
                    <ListItem
                      key={m.id}
                      icon="gift-outline"
                      title={fullName(m)}
                      subtitle={`${formatDate(new Date(now.getFullYear(), now.getMonth(), parseLocalDate(m.birth_date!).getDate()), { weekday: true })} · ${parseLocalDate(m.birth_date!).getDate() >= now.getDate() ? 'turns' : 'turned'} ${turns}`}
                      onPress={() => open(m.household_id)}
                      last={i === birthdays.length - 1}
                    />
                  );
                })}
              </Group>
            </Section>
          ) : null}

          <Section title={`Families · ${families.length}`}>{families.length ? list(families) : <Txt variant="small">No family matches “{q}”.</Txt>}</Section>
          {visitors.length ? <Section title={`Visitors · ${visitors.length}`}>{list(visitors)}</Section> : null}
        </>
      ) : (
        <Note icon="home-outline">
          No families yet. Press “Add a family” and put in the head of the household, his wife and their children. Families you add from the Pastor’s Desk prayer list come here too.
        </Note>
      )}

      {archived.length ? (
        <Section title={`Moved away · ${archived.length}`} action={<Button small variant="ghost" title={showArchived ? 'Hide' : 'Show'} onPress={() => setShowArchived(!showArchived)} />}>
          {showArchived ? list(archived.filter(match), true) : null}
        </Section>
      ) : null}
    </>
  );
}
