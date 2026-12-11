import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { Allowed } from '@/components/MemberGate';
import { Button, Field, Group, Row, Screen, ToggleRow } from '@/components/ui';
import { api } from '@/lib/data';
import { attempt } from '@/lib/dialogs';
import { localDateTimeToISO, toYMD } from '@/lib/format';
import { space } from '@/lib/theme';
import { invalidate } from '@/lib/useAsync';

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export default function EventForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [f, setF] = useState({ title: '', description: '', location: '', category: '', date: toYMD(new Date()), start: '18:00', end: '', signup: false, capacity: '' });
  const set = (k: keyof typeof f) => (v: string | boolean) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    if (!id) return;
    api.getEvent(id).then((e) => {
      if (!e) return;
      const s = new Date(e.starts_at);
      setF({ title: e.title, description: e.description ?? '', location: e.location ?? '', category: e.category ?? '', date: toYMD(s), start: hhmm(s), end: e.ends_at ? hhmm(new Date(e.ends_at)) : '', signup: e.signup_enabled, capacity: e.capacity ? String(e.capacity) : '' });
    });
  }, [id]);

  const save = async () => {
    let ok = false;
    await attempt(async () => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) throw new Error('Date must look like 2026-03-15.');
      if (!/^\d{1,2}:\d{2}$/.test(f.start) || (f.end && !/^\d{1,2}:\d{2}$/.test(f.end))) throw new Error('Times must look like 18:30 (24-hour).');
      await api.saveEvent({
        id, title: f.title.trim(), description: f.description.trim() || null, location: f.location.trim() || null, category: f.category.trim() || null,
        starts_at: localDateTimeToISO(f.date, f.start), ends_at: f.end ? localDateTimeToISO(f.date, f.end) : null,
        signup_enabled: f.signup, capacity: f.capacity ? Number(f.capacity) : null,
      });
      ok = true;
    });
    if (ok) {
      invalidate('events');
      router.back();
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: id ? 'Edit Event' : 'New Event' }} />
      <Allowed to="events">
        <Field label="Title" value={f.title} onChangeText={set('title')} />
        <Field label="Date" value={f.date} onChangeText={set('date')} placeholder="YYYY-MM-DD" />
        <Row gap={space.md}>
          <Field label="Starts" value={f.start} onChangeText={set('start')} placeholder="18:00" style={{ minWidth: 120 }} />
          <Field label="Ends (optional)" value={f.end} onChangeText={set('end')} placeholder="20:00" style={{ minWidth: 120 }} />
        </Row>
        <Field label="Location" value={f.location} onChangeText={set('location')} />
        <Field label="Category" value={f.category} onChangeText={set('category')} placeholder="Fellowship, Men’s Ministry, Missions…" />
        <Field label="Details" value={f.description} onChangeText={set('description')} multiline />
        <Group style={{ marginBottom: space.lg }}>
          <ToggleRow label="Allow sign-ups" hint="Members can RSVP and bring guests" value={f.signup} onChange={set('signup')} last />
        </Group>
        {f.signup ? <Field label="Capacity (optional)" value={f.capacity} onChangeText={set('capacity')} keyboardType="number-pad" /> : null}
        <Button title="Save event" icon="checkmark" disabled={!f.title.trim()} onPress={save} />
      </Allowed>
    </Screen>
  );
}
