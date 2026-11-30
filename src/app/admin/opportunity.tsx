import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { AdminOnly } from '@/components/MemberGate';
import { Button, Field, Row, Screen } from '@/components/ui';
import { api } from '@/lib/data';
import { attempt, confirm } from '@/lib/dialogs';
import { localDateTimeToISO, toYMD } from '@/lib/format';
import { space } from '@/lib/theme';
import { invalidate } from '@/lib/useAsync';

export default function OpportunityForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [f, setF] = useState({ title: '', ministry: '', description: '', date: toYMD(new Date()), time: '10:00', slots: '2' });
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    if (!id) return;
    api.listOpportunities().then((all) => {
      const o = all.find((x) => x.id === id);
      if (!o) return;
      const d = new Date(o.starts_at);
      setF({ title: o.title, ministry: o.ministry ?? '', description: o.description ?? '', date: toYMD(d), time: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, slots: String(o.slots) });
    });
  }, [id]);

  const save = async () => {
    let ok = false;
    await attempt(async () => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date) || !/^\d{1,2}:\d{2}$/.test(f.time)) throw new Error('Use a date like 2026-03-15 and a time like 10:30.');
      await api.saveOpportunity({ id, title: f.title.trim(), ministry: f.ministry.trim() || null, description: f.description.trim() || null, starts_at: localDateTimeToISO(f.date, f.time), ends_at: null, slots: Math.max(1, Number(f.slots) || 1) });
      ok = true;
    });
    if (ok) {
      invalidate('volunteer');
      router.back();
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: id ? 'Edit Opportunity' : 'New Opportunity' }} />
      <AdminOnly>
        <Field label="What’s needed" value={f.title} onChangeText={set('title')} placeholder="Nursery (Morning Worship)" />
        <Field label="Ministry" value={f.ministry} onChangeText={set('ministry')} placeholder="Children, Hospitality, Facilities…" />
        <Row gap={space.md}>
          <Field label="Date" value={f.date} onChangeText={set('date')} placeholder="YYYY-MM-DD" style={{ minWidth: 150 }} />
          <Field label="Time" value={f.time} onChangeText={set('time')} placeholder="10:30" style={{ minWidth: 100 }} />
        </Row>
        <Field label="Volunteers needed" value={f.slots} onChangeText={set('slots')} keyboardType="number-pad" />
        <Field label="Details" value={f.description} onChangeText={set('description')} multiline />
        <Button title="Save" icon="checkmark" disabled={!f.title.trim()} onPress={save} />
        {id ? (
          <Button title="Delete" variant="ghost" icon="trash-outline" style={{ marginTop: space.md }} onPress={async () => {
            if (await confirm('Delete this opportunity?', f.title, 'Delete', true)) {
              await attempt(() => api.deleteOpportunity(id));
              invalidate('volunteer');
              router.back();
            }
          }} />
        ) : null}
      </AdminOnly>
    </Screen>
  );
}
