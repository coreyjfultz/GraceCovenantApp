import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';

import { AdminOnly } from '@/components/MemberGate';
import { OutlineView } from '@/components/Outline';
import { Button, Card, Field, Note, Screen, Section } from '@/components/ui';
import { api } from '@/lib/data';
import { attempt } from '@/lib/dialogs';
import { toYMD } from '@/lib/format';
import { sermonPassage } from '@/lib/notes';
import { parseOutline } from '@/lib/outline';
import { isWebsiteSermonId } from '@/lib/sermons/website';
import { space } from '@/lib/theme';
import { invalidate } from '@/lib/useAsync';

export default function SermonForm() {
  // A new sermon can arrive prefilled from the Sermon Workshop (title, scripture, outline, date).
  const { id, ...pre } = useLocalSearchParams<{ id?: string; title?: string; scripture?: string; outline?: string; preached_on?: string }>();
  const fromWebsite = !!id && isWebsiteSermonId(id);
  const [f, setF] = useState({ title: pre.title ?? '', preacher: '', preached_on: pre.preached_on || toYMD(new Date()), series: '', scripture: pre.scripture ?? '', description: '', audio_url: '', video_url: '', notes: '', outline: pre.outline ?? '' });
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    if (id) api.getSermon(id).then((s) => s && setF({ title: s.title, preacher: s.preacher, preached_on: s.preached_on, series: s.series ?? '', scripture: s.scripture ?? '', description: s.description ?? '', audio_url: s.audio_url ?? '', video_url: s.video_url ?? '', notes: s.notes ?? '', outline: s.outline ?? '' }));
  }, [id]);

  const preview = useMemo(() => parseOutline(f.outline, sermonPassage({ scripture: f.scripture })), [f.outline, f.scripture]);

  const save = async () => {
    const n = (v: string) => v.trim() || null;
    let ok = false;
    await attempt(async () => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f.preached_on)) throw new Error('Date must look like 2026-03-15.');
      await api.saveSermon({ id, title: f.title.trim(), preacher: f.preacher.trim(), preached_on: f.preached_on, series: n(f.series), scripture: n(f.scripture), description: n(f.description), audio_url: n(f.audio_url), video_url: n(f.video_url), notes: n(f.notes), outline: n(f.outline) });
      ok = true;
    });
    if (ok) {
      invalidate('sermons');
      router.back();
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: fromWebsite ? 'Outline & Notes' : id ? 'Edit Sermon' : 'New Sermon' }} />
      <AdminOnly>
        {fromWebsite ? (
          <>
            <Section title={f.title || 'Sermon'} style={{ marginTop: 0 }}>
              <Note icon="globe-outline">
                {[f.scripture, f.preacher, f.preached_on].filter(Boolean).join(' · ')}. The title, audio, video and date come from the church website; change them there. Here you add what members see with it in the app.
              </Note>
            </Section>
          </>
        ) : (
          <>
            <Field label="Title" value={f.title} onChangeText={set('title')} />
            <Field label="Preacher" value={f.preacher} onChangeText={set('preacher')} />
            <Field label="Date preached" value={f.preached_on} onChangeText={set('preached_on')} placeholder="YYYY-MM-DD" />
            <Field label="Series (optional)" value={f.series} onChangeText={set('series')} />
            <Field label="Scripture" value={f.scripture} onChangeText={set('scripture')} placeholder="Romans 8:28-39" />
            <Field label="Audio link (MP3)" value={f.audio_url} onChangeText={set('audio_url')} autoCapitalize="none" placeholder="https://…/sermon.mp3" hint="Upload the MP3 to your Supabase storage “sermons” bucket (or any host) and paste its link." />
            <Field label="Video link (optional)" value={f.video_url} onChangeText={set('video_url')} autoCapitalize="none" placeholder="https://youtube.com/…" />
          </>
        )}
        <Field label="Summary" value={f.description} onChangeText={set('description')} multiline />
        <Field
          label="Outline"
          value={f.outline}
          onChangeText={set('outline')}
          multiline
          style={{ minHeight: 200, fontFamily: undefined }}
          placeholder={'I. The Shepherd’s Provision — vv. 1-3\n   A. He gives rest — v. 2\nII. The Shepherd’s Presence — v. 4\nIII. The Shepherd’s Promise — Psalm 23:5-6'}
          hint="One point per line, numbered I., II. (or 1., 2.); sub-points A., B. Lines without a number become explanation. Passages like “Romans 5:1” or “v. 4” become links, and members get a notes box under each main point."
        />
        {preview.sections.length ? (
          <Section title="Preview — what members see" style={{ marginTop: 0, marginBottom: space.lg }}>
            <Card>
              <OutlineView outline={preview} />
            </Card>
          </Section>
        ) : null}
        <Field label="Additional notes (optional)" value={f.notes} onChangeText={set('notes')} multiline hint="Shown under “From the pastor”. Leave a blank line between paragraphs." />
        <Button title={fromWebsite ? 'Save' : 'Save sermon'} icon="checkmark" disabled={!f.title.trim() || !f.preacher.trim()} onPress={save} />
      </AdminOnly>
    </Screen>
  );
}
