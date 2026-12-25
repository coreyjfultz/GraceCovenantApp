import { Stack } from 'expo-router';
import { useState } from 'react';

import { FinanceScreen, PlacePicker } from '@/components/finance/parts';
import { Button, Card, ErrorNote, Field, Group, IconButton, ListItem, Loading, Note, Section, Txt } from '@/components/ui';
import { attempt } from '@/lib/dialogs';
import { finance, fullName, usePlan } from '@/lib/finance';
import { invalidate, useAsync } from '@/lib/useAsync';

export default function Rules() {
  return (
    <FinanceScreen>
      <Stack.Screen options={{ title: 'Sorting rules' }} />
      <List />
    </FinanceScreen>
  );
}

function List() {
  const plan = usePlan(new Date().getFullYear());
  const rules = useAsync(() => finance.rules(), [], ['finance']);
  const [match, setMatch] = useState('');
  const [picking, setPicking] = useState(false);
  const cats = plan.data?.categories ?? [];
  return (
    <>
      <Note icon="git-branch-outline">When a payee’s name has these words, the transaction goes to that category by itself. If two rules fit, the longer one is used. Deleting a rule leaves what it already sorted.</Note>
      <Card style={{ marginTop: 8 }}>
        <Field label="When the payee has" value={match} onChangeText={setMatch} placeholder="Duke Energy" autoCorrect={false} maxLength={120} />
        <Button small icon="add" title="Choose where it goes" disabled={match.trim().length < 2} style={{ alignSelf: 'flex-start' }} onPress={() => setPicking(true)} />
      </Card>
      {rules.error ? <ErrorNote message={rules.error} onRetry={rules.reload} /> : null}
      <Section title="Rules">
        {rules.data?.length ? (
          <Group>
            {rules.data.map((r, i, a) => (
              <ListItem
                key={r.id}
                title={r.match}
                subtitle={r.transfer ? 'Not counted: between our own accounts' : fullName(cats.find((c) => c.id === r.category_id), cats)}
                right={<IconButton name="trash-outline" size={18} label={`Delete the rule for ${r.match}`} onPress={async () => { await attempt(() => finance.deleteRule(r.id)); invalidate('finance'); }} />}
                last={i === a.length - 1}
              />
            ))}
          </Group>
        ) : rules.data ? (
          <Txt variant="small">None yet. After you sort a transaction, the app offers to always do the same for that payee.</Txt>
        ) : rules.loading ? <Loading /> : null}
      </Section>
      <PlacePicker
        visible={picking}
        title={`“${match.trim()}” goes to`}
        categories={cats}
        moneyIn={false}
        onClose={() => setPicking(false)}
        onPick={async (p) => {
          if (!p) return;
          if (await attempt(() => finance.saveRule(match, p).then(() => true))) setMatch('');
          invalidate('finance');
        }}
      />
    </>
  );
}
