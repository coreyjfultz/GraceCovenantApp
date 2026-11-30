import { router, Stack } from 'expo-router';
import { useState } from 'react';

import { MemberGate } from '@/components/MemberGate';
import { Button, Field, Group, ListItem, Screen, Section, ToggleRow, Txt } from '@/components/ui';
import { api, type PrayerVisibility } from '@/lib/data';
import { notify } from '@/lib/dialogs';
import { space } from '@/lib/theme';
import { invalidate } from '@/lib/useAsync';

export default function NewPrayer() {
  const [body, setBody] = useState('');
  const [visibility, setVisibility] = useState<PrayerVisibility>('public');
  const [anon, setAnon] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      await api.submitPrayerRequest({ body: body.trim(), visibility, is_anonymous: anon });
    } catch (e) {
      notify('Could not send', e instanceof Error ? e.message : String(e));
      return;
    } finally {
      setBusy(false);
    }
    invalidate('prayer');
    notify('Request shared', visibility === 'pastor' ? 'Your request was sent privately to the pastor.' : 'Your request was sent to the pastor and added to the church prayer list.');
    router.back();
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Prayer Request', presentation: 'modal' }} />
      <MemberGate what="prayer requests">
        <Field label="How can we pray for you?" value={body} onChangeText={setBody} multiline maxLength={2000} placeholder="Share as much or as little as you like." />
        <Section title="Who should see this?" style={{ marginTop: 0 }}>
          <Group>
            <ListItem icon={visibility === 'public' ? 'radio-button-on' : 'radio-button-off'} title="The pastor and the church prayer list" subtitle="Members can see it and pray" onPress={() => setVisibility('public')} />
            <ListItem icon={visibility === 'pastor' ? 'radio-button-on' : 'radio-button-off'} title="Only the pastor" subtitle="Kept private" onPress={() => setVisibility('pastor')} last />
          </Group>
        </Section>
        {visibility === 'public' ? (
          <Group style={{ marginTop: space.md }}>
            <ToggleRow label="Post anonymously" hint="Your name is hidden on the prayer list (the pastor still sees it)" value={anon} onChange={setAnon} last />
          </Group>
        ) : null}
        <Button title="Send request" icon="send" style={{ marginTop: space.xl }} disabled={body.trim().length < 3} loading={busy} onPress={submit} />
        <Txt variant="small" style={{ marginTop: space.md, textAlign: 'center' }}>“Confess your faults one to another, and pray one for another.” — James 5:16</Txt>
      </MemberGate>
    </Screen>
  );
}
