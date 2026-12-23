import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';

import { MemberGate } from '@/components/MemberGate';
import { TaskRow } from '@/components/tasks/parts';
import { Button, Card, Chip, Empty, ErrorNote, Field, Group, Loading, Row, Screen, Segmented, Txt } from '@/components/ui';
import { api, type Task } from '@/lib/data';
import { attempt } from '@/lib/dialogs';
import { toYMD } from '@/lib/format';
import { useSession } from '@/lib/session';
import { isLate, listsOf, useTasks } from '@/lib/tasks';
import { space } from '@/lib/theme';
import { invalidate } from '@/lib/useAsync';

type Tab = 'todo' | 'given' | 'done';

export default function Tasks() {
  return (
    <Screen onRefresh={() => invalidate('tasks')}>
      <Stack.Screen options={{ title: 'Tasks' }} />
      <MemberGate what="tasks">
        <TaskList />
      </MemberGate>
    </Screen>
  );
}

function TaskList() {
  const { isAdmin } = useSession();
  const { all, todo, given, done, me, data, error, loading, reload } = useTasks();
  const [tab, setTab] = useState<Tab>('todo');
  const [list, setList] = useState<string | null>(null);

  // Fresh each time the page is opened again: someone may have finished or given a task.
  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (first.current) first.current = false;
      else reload();
    }, [reload]),
  );

  if (error && !data) return <ErrorNote message={error} onRetry={reload} />;
  if (!data) return loading ? <Loading /> : null;

  const lists = listsOf(all);
  const inList = (ts: Task[]) => ts.filter((t) => !list || t.list === list);
  const shown = inList({ todo, given, done }[tab]);
  const today = toYMD(new Date());
  const groups: [string, Task[]][] =
    tab === 'done'
      ? [['Done in the last two months', shown]]
      : [
          ['Late', shown.filter(isLate)],
          ['Today', shown.filter((t) => t.due === today)],
          ['Coming up', shown.filter((t) => t.due && t.due > today)],
          ['No date', shown.filter((t) => !t.due)],
        ];

  return (
    <>
      {isAdmin ? <QuickAdd list={list} lists={lists} /> : null}
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'todo', label: `To do${todo.length ? ` (${todo.length})` : ''}` },
          ...(isAdmin ? [{ value: 'given' as const, label: `For others${given.length ? ` (${given.length})` : ''}` }] : []),
          { value: 'done', label: 'Done' },
        ]}
        style={{ marginBottom: space.md }}
      />
      {isAdmin ? (
        <Row wrap style={{ marginBottom: space.md }}>
          <Chip label="All" selected={!list} onPress={() => setList(null)} />
          {lists.map((l) => <Chip key={l} label={l} selected={list === l} onPress={() => setList(list === l ? null : l)} />)}
        </Row>
      ) : null}
      {groups.filter(([, ts]) => ts.length).map(([label, ts]) => (
        <View key={label} style={{ marginBottom: space.lg }}>
          <Txt variant="label" style={{ marginBottom: space.sm }}>{label}</Txt>
          <Group>
            {ts.map((t, i) => <TaskRow key={t.id} t={t} me={me} last={i === ts.length - 1} />)}
          </Group>
        </View>
      ))}
      {!shown.length ? (
        <Empty
          icon="checkbox-outline"
          title={tab === 'done' ? 'Nothing finished yet' : tab === 'given' ? 'Nothing for others right now' : 'Nothing to do'}
          message={
            tab === 'given' ? 'Open a task, or make a new one, and choose who it’s for. They’re told about it and check it off themselves.'
            : tab === 'todo' && !isAdmin ? 'When the pastor or an administrator gives you something to do, it shows here.'
            : list ? `In ${list}.` : undefined
          }
        />
      ) : null}
    </>
  );
}

/** Type it, choose a list, Add. "More" opens the whole form with what was typed. */
function QuickAdd({ list, lists }: { list: string | null; lists: string[] }) {
  const [title, setTitle] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const into = picked ?? list ?? lists[0];
  const add = async () => {
    if (!title.trim() || busy) return;
    setBusy(true);
    const ok = await attempt(() => api.saveTask({ title: title.trim(), notes: '', list: into, due: null, reminders: ['0d'], remind_time: '08:00', repeat: 'none', assigned_to: null }).then(() => true));
    setBusy(false);
    if (!ok) return;
    setTitle('');
    invalidate('tasks');
  };
  return (
    <Card style={{ marginBottom: space.lg }}>
      <Field value={title} onChangeText={setTitle} placeholder="Something to do…" maxLength={300} onSubmitEditing={add} submitBehavior="submit" returnKeyType="done" accessibilityLabel="Something to do" style={{ marginBottom: space.sm }} />
      {title.trim() ? (
        <Row wrap style={{ marginBottom: space.sm }}>
          {lists.map((l) => <Chip key={l} label={l} selected={into === l} onPress={() => setPicked(l)} />)}
        </Row>
      ) : null}
      <Row wrap>
        <Button small icon="add" title={title.trim() ? `Add to ${into}` : 'Add'} disabled={!title.trim()} loading={busy} onPress={add} />
        <Button
          small
          variant="secondary"
          icon="options-outline"
          title="Date, reminders, give to someone"
          onPress={() => {
            router.push({ pathname: '/tasks/[id]', params: { id: 'new', title: title.trim(), list: into } });
            setTitle('');
          }}
        />
      </Row>
    </Card>
  );
}
