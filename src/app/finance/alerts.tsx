import { Stack } from 'expo-router';
import { useState } from 'react';
import { Platform } from 'react-native';

import { FinanceScreen } from '@/components/finance/parts';
import { Button, ErrorNote, Field, Group, Loading, Note, Section, ToggleRow } from '@/components/ui';
import { attempt } from '@/lib/dialogs';
import { finance, parseAmount, type AlertPrefs } from '@/lib/finance';
import { ensurePermission } from '@/lib/notifications';
import { space } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

export default function Alerts() {
  return (
    <FinanceScreen>
      <Stack.Screen options={{ title: 'My alerts' }} />
      <Load />
    </FinanceScreen>
  );
}

function Load() {
  const q = useAsync(() => finance.prefs(), [], ['finance']);
  if (q.error && !q.data) return <ErrorNote message={q.error} onRetry={q.reload} />;
  if (!q.data) return <Loading />;
  return <Edit saved={q.data} />;
}

const KINDS: { id: 'gift' | 'expense' | 'deposit' | 'over_budget'; label: string; hint: string }[] = [
  { id: 'gift', label: 'A new gift', hint: 'Online, or put in by someone else' },
  { id: 'expense', label: 'A purchase or payment', hint: 'On the cards or from the bank' },
  { id: 'deposit', label: 'A deposit', hint: 'Money coming into the bank' },
  { id: 'over_budget', label: 'A category goes over budget', hint: 'Once for each month (or year)' },
];

function Edit({ saved }: { saved: AlertPrefs }) {
  const [p, setP] = useState(saved);
  const [min, setMin] = useState(saved.min_amount ? String(saved.min_amount) : '');
  const save = async (next: AlertPrefs) => {
    const before = p;
    setP(next);
    if (!(await attempt(() => finance.savePrefs(next).then(() => true)))) return setP(before);
    invalidate('finance');
    if (KINDS.some((k) => next[k.id])) ensurePermission().catch(() => {});
  };
  const n = min.trim() ? parseAmount(min) : 0;
  const all = KINDS.every((k) => p[k.id]);
  const none = KINDS.every((k) => !p[k.id]);
  return (
    <>
      <Note icon="notifications-outline">
        {Platform.OS === 'web' ? 'These come to your phone, where you’re signed in to the app. ' : ''}Only you see what you choose here. A giver’s name is never in an alert, since it can show on a locked phone; open the app to see it.
      </Note>
      <Section title="Tell me about" action={<Button small variant="ghost" title={none ? 'Turn all on' : all ? 'Turn all off' : 'Turn all on'} onPress={() => save({ ...p, gift: !all, expense: !all, deposit: !all, over_budget: !all })} />}>
        <Group>
          {KINDS.map((k, i) => <ToggleRow key={k.id} label={k.label} hint={k.hint} value={p[k.id]} onChange={(v) => save({ ...p, [k.id]: v })} last={i === KINDS.length - 1} />)}
        </Group>
      </Section>
      {p.expense ? (
        <Section title="Only purchases over">
          <Field value={min} onChangeText={setMin} placeholder="$ (empty: every purchase)" keyboardType="decimal-pad" accessibilityLabel="Only purchases over this amount" />
          {n !== null && n >= 0 && n !== p.min_amount ? <Button small icon="checkmark" title="Save" style={{ alignSelf: 'flex-start', marginBottom: space.md }} onPress={() => save({ ...p, min_amount: n })} /> : null}
        </Section>
      ) : null}
      <Note icon="time-outline">Gifts are checked every ten minutes and the bank and cards every hour, though a bank can take a day to pass a purchase on. Several at once come as one message, and you aren’t told about what you put in yourself.</Note>
    </>
  );
}
