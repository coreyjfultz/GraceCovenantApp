import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Button, ErrorNote, Field, Group, ListItem, Loading, Screen, Section, ToggleRow, Txt } from '@/components/ui';
import { api, type PrayerVisibility } from '@/lib/data';
import { confirm, notify } from '@/lib/dialogs';
import { space } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

/** The author changes a prayer request after sending it: fix a name, add news, change who sees it. */
export default function EditPrayer() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, reload } = useAsync(() => api.listPrayerRequests('mine'), [], []);
  const request = data?.find((r) => r.id === id);
  const [body, setBody] = useState('');
  const [visibility, setVisibility] = useState<PrayerVisibility>('public');
  const [anon, setAnon] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);

  useEffect(() => {
    if (!request) return;
    setBody(request.body);
    setVisibility(request.visibility);
    setAnon(request.is_anonymous);
    setNote(request.answer_note ?? '');
  }, [request]);

  const save = async () => {
    if (!request) return;
    setBusy('save');
    try {
      await api.updatePrayerRequest(request.id, {
        body: body.trim(),
        visibility,
        is_anonymous: visibility === 'public' && anon,
        ...(request.status === 'answered' ? { answer_note: note.trim() || null } : {}),
      });
    } catch (e) {
      notify('Could not save', e instanceof Error ? e.message : String(e));
      return;
    } finally {
      setBusy(null);
    }
    invalidate('prayer');
    router.back();
  };

  const remove = async () => {
    if (!request) return;
    if (!(await confirm('Delete this request?', 'It will be taken off the prayer list and the pastor will no longer see it.', 'Delete', true))) return;
    setBusy('delete');
    try {
      await api.deletePrayerRequest(request.id);
    } catch (e) {
      notify('Could not delete', e instanceof Error ? e.message : String(e));
      return;
    } finally {
      setBusy(null);
    }
    invalidate('prayer');
    router.back();
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Edit Prayer Request', presentation: 'modal' }} />
      {error ? <ErrorNote message={error} onRetry={reload} /> : null}
      {!data && !error ? <Loading /> : null}
      {data && !request ? <Txt variant="muted">This request can’t be found. Only the person who sent a request can change it.</Txt> : null}
      {request ? (
        <>
          <Field label="Your request" value={body} onChangeText={setBody} multiline maxLength={2000} />
          <Section title="Who should see this?" style={{ marginTop: 0 }}>
            <Group>
              <ListItem icon={visibility === 'public' ? 'radio-button-on' : 'radio-button-off'} title="The pastor and the church prayer list" subtitle="Members can see it and pray" onPress={() => setVisibility('public')} />
              <ListItem icon={visibility === 'pastor' ? 'radio-button-on' : 'radio-button-off'} title="Only the pastor" subtitle="Taken off the church prayer list" onPress={() => setVisibility('pastor')} last />
            </Group>
          </Section>
          {visibility === 'public' ? (
            <Group style={{ marginTop: space.md }}>
              <ToggleRow label="Post anonymously" hint="Your name is hidden on the prayer list (the pastor still sees it)" value={anon} onChange={setAnon} last />
            </Group>
          ) : null}
          {request.status === 'answered' ? (
            <View style={{ marginTop: space.md }}>
              <Field label="Praise report" value={note} onChangeText={setNote} multiline />
            </View>
          ) : null}
          <Button title="Save changes" icon="checkmark" style={{ marginTop: space.xl }} disabled={body.trim().length < 3 || busy !== null} loading={busy === 'save'} onPress={save} />
          <Button variant="ghost" icon="trash-outline" title="Delete this request" style={{ marginTop: space.md, alignSelf: 'center' }} disabled={busy !== null} loading={busy === 'delete'} onPress={remove} />
        </>
      ) : null}
    </Screen>
  );
}
