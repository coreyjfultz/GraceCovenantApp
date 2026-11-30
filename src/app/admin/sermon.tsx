import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { AdminOnly } from '@/components/MemberGate';
import { Button, Field, Screen } from '@/components/ui';
import { api } from '@/lib/data';
import { attempt } from '@/lib/dialogs';
import { toYMD } from '@/lib/format';
import { invalidate } from '@/lib/useAsync';

export default function SermonForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [f, setF] = useState({ title: '', preacher: '', preached_on: toYMD(new Date()), series: '', scripture: '', description: '', audio_url: '', video_url: '', notes: '' });
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    if (id) api.getSermon(id).then((s) => s && setF({ title: s.title, preacher: s.preacher, preached_on: s.preached_on, series: s.series ?? '', scripture: s.scripture ?? '', description: s.description ?? '', audio_url: s.audio_url ?? '', video_url: s.video_url ?? '', notes: s.notes ?? '' }));
  }, [id]);

  const save = async () => {
    const n = (v: string) => v.trim() || null;
    let ok = false;
    await attempt(async () => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f.preached_on)) throw new Error('Date must look like 2026-03-15.');
      await api.saveSermon({ id, title: f.title.trim(), preacher: f.preacher.trim(), preached_on: f.preached_on, series: n(f.series), scripture: n(f.scripture), description: n(f.description), audio_url: n(f.audio_url), video_url: n(f.video_url), notes: n(f.notes) });
      ok = true;
    });
    if (ok) {
      invalidate('sermons');
      router.back();
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: id ? 'Edit Sermon' : 'New Sermon' }} />
      <AdminOnly>
        <Field label="Title" value={f.title} onChangeText={set('title')} />
        <Field label="Preacher" value={f.preacher} onChangeText={set('preacher')} />
        <Field label="Date preached" value={f.preached_on} onChangeText={set('preached_on')} placeholder="YYYY-MM-DD" />
        <Field label="Series (optional)" value={f.series} onChangeText={set('series')} />
        <Field label="Scripture" value={f.scripture} onChangeText={set('scripture')} placeholder="Romans 8:28-39" />
        <Field label="Audio link (MP3)" value={f.audio_url} onChangeText={set('audio_url')} autoCapitalize="none" placeholder="https://…/sermon.mp3" hint="Upload the MP3 to your Supabase storage “sermons” bucket (or any host) and paste its link." />
        <Field label="Video link (optional)" value={f.video_url} onChangeText={set('video_url')} autoCapitalize="none" placeholder="https://youtube.com/…" />
        <Field label="Summary" value={f.description} onChangeText={set('description')} multiline />
        <Field label="Sermon notes / outline" value={f.notes} onChangeText={set('notes')} multiline hint="Leave a blank line between paragraphs." />
        <Button title="Save sermon" icon="checkmark" disabled={!f.title.trim() || !f.preacher.trim()} onPress={save} />
      </AdminOnly>
    </Screen>
  );
}
