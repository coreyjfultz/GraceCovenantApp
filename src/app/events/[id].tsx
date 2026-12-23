import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { MemberGate } from '@/components/MemberGate';
import { Button, Card, Empty, Field, Group, Icon, IconButton, ListItem, Loading, Note, Row, Screen, Section, Txt } from '@/components/ui';
import { api } from '@/lib/data';
import { attempt, confirm } from '@/lib/dialogs';
import { formatLongDate, formatTime } from '@/lib/format';
import { comingLine, remindersLine } from '@/lib/reminders';
import { useSession } from '@/lib/session';
import { space, useTheme } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

export default function EventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const { can, profile } = useSession();
  const isAdmin = can('events');
  const { data: e, loading, reload } = useAsync(() => api.getEvent(id), [id, profile?.id], ['events']);
  const signups = useAsync(() => (isAdmin ? api.listEventSignups(id) : Promise.resolve([])), [id, isAdmin], ['events']);
  const [guests, setGuests] = useState(0);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setGuests(e?.my_signup?.guests ?? 0);
    setNote(e?.my_signup?.note ?? '');
  }, [e?.my_signup]);

  if (loading && !e) return <Loading />;
  if (!e) return <Empty title="Event not found" />;
  const start = new Date(e.starts_at);
  const end = e.ends_at ? new Date(e.ends_at) : null;
  const full = e.capacity != null && (e.signup_count ?? 0) >= e.capacity && !e.my_signup;

  const coming = e.my_signup ? comingLine(start, e.reminders, e.remind_time) : null;
  const reminders = remindersLine(e.reminders, e.remind_time);

  const save = async () => {
    setBusy(true);
    await attempt(() => api.signUpForEvent(e.id, guests, note.trim() || undefined));
    setBusy(false);
    invalidate('events');
    reload();
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: e.category ?? 'Event' }} />
      <Txt variant="display">{e.title}</Txt>
      <Card style={{ marginTop: space.lg, gap: space.sm }}>
        <Row><Icon name="calendar-outline" size={18} color={colors.accent} /><Txt variant="body">{formatLongDate(start)}</Txt></Row>
        <Row><Icon name="time-outline" size={18} color={colors.accent} /><Txt variant="body">{formatTime(start)}{end ? ` – ${formatTime(end)}` : ''}</Txt></Row>
        {e.location ? <Row><Icon name="location-outline" size={18} color={colors.accent} /><Txt variant="body">{e.location}</Txt></Row> : null}
      </Card>
      {e.description ? <Txt variant="serif" style={{ marginTop: space.lg }}>{e.description}</Txt> : null}

      {e.signup_enabled ? (
        <Section title="Sign up">
          <MemberGate what="event sign-ups">
            <Card>
              {e.capacity ? <Txt variant="small" style={{ marginBottom: space.md }}>{e.signup_count ?? 0} of {e.capacity} spots taken</Txt> : null}
              {e.my_signup ? <Note icon="checkmark-circle-outline">You’re signed up{e.my_signup.guests ? ` with ${e.my_signup.guests} guest${e.my_signup.guests > 1 ? 's' : ''}` : ''}.{coming ? ` Reminders: ${coming}.` : ''}</Note> : null}
              {full ? (
                <Note icon="alert-circle-outline">This event is full.</Note>
              ) : (
                <>
                  <Row style={{ justifyContent: 'space-between', marginBottom: space.md }}>
                    <Txt variant="h3">Guests coming with me</Txt>
                    <Row>
                      <IconButton name="remove-circle-outline" label="Fewer guests" onPress={() => setGuests(Math.max(0, guests - 1))} />
                      <Txt variant="h2" style={{ minWidth: 24, textAlign: 'center' }}>{guests}</Txt>
                      <IconButton name="add-circle-outline" label="More guests" onPress={() => setGuests(Math.min(20, guests + 1))} />
                    </Row>
                  </Row>
                  <Field label="Note (optional)" value={note} onChangeText={setNote} placeholder="e.g. bringing a dessert, dietary needs" />
                  <Button title={e.my_signup ? 'Update my sign-up' : 'Sign me up'} icon="checkmark" loading={busy} onPress={save} />
                </>
              )}
              {e.my_signup ? (
                <Button
                  title="Cancel my sign-up"
                  variant="ghost"
                  style={{ marginTop: space.sm }}
                  onPress={async () => {
                    if (await confirm('Cancel your sign-up?')) {
                      await attempt(() => api.cancelEventSignup(e.id));
                      invalidate('events');
                      reload();
                    }
                  }}
                />
              ) : null}
            </Card>
          </MemberGate>
        </Section>
      ) : null}

      {isAdmin ? (
        <Section title="Admin">
          <Row wrap>
            <Button small variant="secondary" icon="create-outline" title="Edit" onPress={() => router.push({ pathname: '/admin/event', params: { id: e.id } })} />
            <Button
              small
              variant="secondary"
              icon="trash-outline"
              title="Delete"
              onPress={async () => {
                if (await confirm('Delete this event?', e.title, 'Delete', true)) {
                  await attempt(() => api.deleteEvent(e.id));
                  invalidate('events');
                  router.back();
                }
              }}
            />
          </Row>
          {e.signup_enabled && e.reminders ? <Txt variant="small" style={{ marginTop: space.sm }}>Reminders: {reminders ?? 'none'}.</Txt> : null}
          {e.signup_enabled ? (
            <View style={{ marginTop: space.md }}>
              <Txt variant="label" style={{ marginBottom: space.sm }}>Sign-ups ({signups.data?.reduce((n, s) => n + 1 + s.guests, 0) ?? 0} people)</Txt>
              <Group>
                {(signups.data ?? []).map((s, i, a) => (
                  <ListItem key={s.id} title={s.profile?.full_name ?? 'Member'} subtitle={[s.guests ? `+${s.guests} guest${s.guests > 1 ? 's' : ''}` : null, s.note].filter(Boolean).join(' · ') || undefined} last={i === a.length - 1} />
                ))}
                {signups.data && !signups.data.length ? <ListItem title="No sign-ups yet" last /> : null}
              </Group>
            </View>
          ) : null}
        </Section>
      ) : null}
    </Screen>
  );
}
