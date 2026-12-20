import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { DeskScreen } from '@/components/pastoral/parts';
import { Button, Card, Field, Group, ListItem, Loading, Note, Row, Section, Txt } from '@/components/ui';
import { api } from '@/lib/data';
import { byFamily, familySummary, useDirectory } from '@/lib/directory';
import { confirm, notify } from '@/lib/dialogs';
import { formatDate, parseLocalDate, WEEKDAYS } from '@/lib/format';
import { rebalance, ymd } from '@/lib/pastoral/rhythm';
import { usePastoral, usePastoralSync } from '@/lib/pastoral/store';
import type { Person } from '@/lib/pastoral/types';
import { space, useTheme } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';

export default function Congregation() {
  return (
    <>
      <Stack.Screen options={{ title: 'Congregation' }} />
      <DeskScreen>
        <PeopleList />
      </DeskScreen>
    </>
  );
}

const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/** "The Reed family: Tom, Anne, Ben" → name and household. */
function splitLine(line: string) {
  const m = /^(.*?)\s*(?::|\s[–—-]\s)\s*(.+)$/.exec(line);
  return m ? { name: m[1].trim(), household: m[2].trim() } : { name: line.trim(), household: '' };
}

function PeopleList() {
  usePastoralSync();
  const { people, rhythm, addPerson, update, ready } = usePastoral();
  const { colors } = useTheme();
  const [q, setQ] = useState('');
  const [mode, setMode] = useState<null | 'one' | 'many' | 'members' | 'directory'>(null);
  const [name, setName] = useState('');
  const [household, setHousehold] = useState('');
  const [notes, setNotes] = useState('');
  const [many, setMany] = useState('');
  const [busy, setBusy] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const members = useAsync(() => (mode === 'members' ? api.listMembers() : Promise.resolve([])), [mode], ['members']);
  const dir = useDirectory(mode === 'directory');

  if (!ready) return <Loading />;
  const active = people.filter((p) => !p.archived);
  const archived = people.filter((p) => p.archived);
  const needle = q.trim().toLowerCase();
  const shown = needle ? active.filter((p) => `${p.name} ${p.household} ${p.notes}`.toLowerCase().includes(needle)) : active;
  const days = WEEK_ORDER.filter((d) => rhythm.prayer_days.includes(d) || shown.some((p) => p.day === d));
  const today = ymd(new Date());

  const addOne = async () => {
    if (!name.trim()) return;
    const p = await addPerson({ name: name.trim(), household: household.trim(), notes: notes.trim() });
    setName('');
    setHousehold('');
    setNotes('');
    notify('Added', `${p.name} will be prayed for on ${WEEKDAYS[p.day]}s. You can change the day on their page.`);
  };
  const addMany = async () => {
    const lines = many.split(/\n+/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return;
    setBusy(true);
    const current: Person[] = [...people];
    for (const line of lines) current.push(await addPerson(splitLine(line), current));
    setBusy(false);
    setMany('');
    setMode(null);
    notify('Added', `${lines.length} added and spread across your prayer days.`);
  };
  const spread = async () => {
    const days = [...rhythm.prayer_days].sort((a, b) => a - b).map((d) => WEEKDAYS[d].slice(0, 3)).join(', ');
    if (!(await confirm('Spread everyone across the week again?', `Everyone is put in alphabetical order and divided evenly across your prayer days (${days}). Days you chose for particular people will change.`, 'Spread them'))) return;
    const plan = rebalance(people, rhythm.prayer_days);
    for (const [id, day] of plan) await update<Person>(id, (p) => ({ ...p, day }));
  };

  return (
    <>
      <Txt variant="muted">
        Everyone you shepherd, spread across the week so each family is prayed for by name once a week. Your notes are private to you. People don’t need to use the app to be on your list.
      </Txt>

      <Row wrap style={{ marginTop: space.md }}>
        <Button small icon="people-outline" title="Add a family" onPress={() => router.push({ pathname: '/directory/[id]', params: { id: 'new', prayer: '1' } })} />
        <Button small icon="person-add-outline" title="Add one person" variant={mode === 'one' ? 'primary' : 'secondary'} onPress={() => setMode(mode === 'one' ? null : 'one')} />
        <Button small icon="home-outline" title="From the directory" variant={mode === 'directory' ? 'primary' : 'secondary'} onPress={() => setMode(mode === 'directory' ? null : 'directory')} />
        <Button small icon="list-outline" title="Add several at once" variant={mode === 'many' ? 'primary' : 'secondary'} onPress={() => setMode(mode === 'many' ? null : 'many')} />
        <Button small icon="phone-portrait-outline" title="From app members" variant={mode === 'members' ? 'primary' : 'secondary'} onPress={() => setMode(mode === 'members' ? null : 'members')} />
      </Row>

      {mode === 'one' ? (
        <Card style={{ marginTop: space.md }}>
          <Field label="Name" value={name} onChangeText={setName} placeholder="The Reed family, or Margaret Ellis" autoFocus />
          <Field label="Household (optional)" value={household} onChangeText={setHousehold} placeholder="Tom and Anne; Ben (9), Lucy (6)" />
          <Field label="Notes (optional, private)" value={notes} onChangeText={setNotes} multiline placeholder="What to pray for" />
          <Row>
            <Button title="Add" icon="add" onPress={addOne} disabled={!name.trim()} />
            <Button title="Done" variant="ghost" onPress={() => setMode(null)} />
          </Row>
        </Card>
      ) : null}

      {mode === 'many' ? (
        <Card style={{ marginTop: space.md }}>
          <Field
            label="One per line"
            value={many}
            onChangeText={setMany}
            multiline
            style={{ minHeight: 180 }}
            placeholder={'The Reed family: Tom, Anne, Ben, Lucy\nMargaret Ellis\nThe Carters: James and Ruth'}
            hint="Anything after a colon is kept as the household. Each one’s page can then make it a family in the church directory."
          />
          <Row>
            <Button title="Add them" icon="add" onPress={addMany} loading={busy} disabled={!many.trim()} />
            <Button title="Cancel" variant="ghost" onPress={() => setMode(null)} />
          </Row>
        </Card>
      ) : null}

      {mode === 'directory' ? (
        <Section title="Families in the church directory">
          {dir.error && !dir.data ? <Txt variant="small">{dir.error}</Txt> : null}
          {dir.loading && !dir.data ? <Loading /> : null}
          {dir.data ? (
            (() => {
              const linked = new Set(people.map((p) => p.household_id).filter(Boolean));
              const left = dir.data.filter((h) => !h.archived && !linked.has(h.id)).sort(byFamily);
              return left.length ? (
                <Group>
                  {left.map((h, i) => (
                    <ListItem
                      key={h.id}
                      icon="person-add-outline"
                      title={h.name}
                      subtitle={familySummary(h) || 'Add to my list'}
                      onPress={async () => {
                        const p = await addPerson({ name: h.name, household: familySummary(h), household_id: h.id, member_id: h.members.find((m) => m.relation === 'head')?.member_id ?? null });
                        notify('Added', `${p.name} will be prayed for on ${WEEKDAYS[p.day]}s.`);
                      }}
                      last={i === left.length - 1}
                    />
                  ))}
                </Group>
              ) : (
                <Txt variant="small">{dir.data.length ? 'Every family in the directory is on your list.' : 'The directory is empty. “Add a family” puts a family in it and on your list.'}</Txt>
              );
            })()
          ) : null}
        </Section>
      ) : null}

      {mode === 'members' ? (
        <Section title="Members using the app">
          {members.loading && !members.data ? <Loading /> : null}
          {members.data ? (
            (() => {
              const linked = new Set(people.map((p) => p.member_id).filter(Boolean));
              const left = members.data.filter((m) => m.approved && !linked.has(m.id));
              return left.length ? (
                <Group>
                  {left.map((m, i) => (
                    <ListItem key={m.id} icon="person-add-outline" title={m.full_name || m.email || 'Member'} subtitle="Add to my list" onPress={() => addPerson({ name: m.full_name || m.email || 'Member', member_id: m.id })} last={i === left.length - 1} />
                  ))}
                </Group>
              ) : (
                <Txt variant="small">Everyone using the app is on your list.</Txt>
              );
            })()
          ) : null}
          <Txt variant="small" style={{ marginTop: space.sm }}>Linking someone’s app account shows their prayer requests with them on their day.</Txt>
        </Section>
      ) : null}

      {active.length ? (
        <>
          <Field value={q} onChangeText={setQ} placeholder="Search names and notes" style={{ marginTop: space.lg, marginBottom: -space.md }} />
          {days.map((d) => {
            const list = shown.filter((p) => p.day === d);
            if (!list.length && needle) return null;
            return (
              <Section key={d} title={`${WEEKDAYS[d]} · ${list.length}`}>
                {list.length ? (
                  <Group>
                    {list.map((p, i) => (
                      <ListItem
                        key={p.id}
                        title={p.name}
                        subtitle={[p.household, p.daily_until && p.daily_until >= today ? `every day until ${p.daily_until > '9000' ? 'you stop it' : formatDate(parseLocalDate(p.daily_until))}` : ''].filter(Boolean).join(' · ') || null}
                        onPress={() => router.push({ pathname: '/pastor/people/[id]', params: { id: p.id } })}
                        last={i === list.length - 1}
                      />
                    ))}
                  </Group>
                ) : (
                  <Txt variant="small">No one yet.</Txt>
                )}
              </Section>
            );
          })}
          <View style={{ marginTop: space.xl, gap: space.sm }}>
            <Button small variant="ghost" icon="shuffle-outline" title="Spread everyone evenly across the week" onPress={spread} />
            <Txt variant="small">New people go to the day with the fewest. Choose your prayer days under Rhythm.</Txt>
          </View>
        </>
      ) : mode === null ? (
        <Note icon="people-outline">Start with “Add a family”: the head of the household, his wife and their children go into the church directory and onto your list. Or paste a list with “Add several at once”. Families are spread across Monday to Saturday for you.</Note>
      ) : null}

      {archived.length ? (
        <Section title={`No longer on the list · ${archived.length}`} action={<Button small variant="ghost" title={showArchived ? 'Hide' : 'Show'} onPress={() => setShowArchived(!showArchived)} />}>
          {showArchived ? (
            <Group>
              {archived.map((p, i) => (
                <ListItem key={p.id} title={p.name} subtitle={p.household || null} iconColor={colors.textMuted} onPress={() => router.push({ pathname: '/pastor/people/[id]', params: { id: p.id } })} last={i === archived.length - 1} />
              ))}
            </Group>
          ) : null}
        </Section>
      ) : null}
    </>
  );
}
