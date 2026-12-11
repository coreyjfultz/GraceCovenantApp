import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';

import { Allowed } from '@/components/MemberGate';
import { OutlineView } from '@/components/Outline';
import { Button, Card, Field, Note, Screen, Section } from '@/components/ui';
import { api } from '@/lib/data';
import { attempt, notify } from '@/lib/dialogs';
import { formatDate, nextSunday, parseLocalDate } from '@/lib/format';
import { sermonPassage } from '@/lib/notes';
import { parseOutline } from '@/lib/outline';
import { isWebsiteSermonId, websiteSermonsEnabled } from '@/lib/sermons/website';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';
import { invalidate } from '@/lib/useAsync';

const sunday = (ymd: string) => formatDate(parseLocalDate(ymd), { weekday: true });

export default function SermonForm() {
  // A new sermon can arrive prefilled from the Sermon Workshop (title, scripture, outline, date).
  const { id, ...pre } = useLocalSearchParams<{ id?: string; title?: string; scripture?: string; outline?: string; preached_on?: string }>();
  const { profile } = useSession();
  const fromWebsite = !!id && isWebsiteSermonId(id);
  // An outline sent again for the same Sunday replaces the one already posted, rather than adding a second.
  const [editId, setEditId] = useState(id);
  const [replacing, setReplacing] = useState(false);
  const [f, setF] = useState(() => ({
    title: pre.title ?? '',
    preacher: profile?.full_name ?? '',
    preached_on: pre.preached_on || nextSunday(new Date()),
    series: '',
    scripture: pre.scripture ?? '',
    description: '',
    audio_url: '',
    video_url: '',
    notes: '',
    outline: pre.outline ?? '',
  }));
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    if (id) {
      api.getSermon(id).then((s) => s && setF({ title: s.title, preacher: s.preacher, preached_on: s.preached_on, series: s.series ?? '', scripture: s.scripture ?? '', description: s.description ?? '', audio_url: s.audio_url ?? '', video_url: s.video_url ?? '', notes: s.notes ?? '', outline: s.outline ?? '' }));
      return;
    }
    let live = true;
    const date = pre.preached_on || nextSunday(new Date());
    api.listSermons().then((all) => {
      const s = all.find((x) => !isWebsiteSermonId(x.id) && x.preached_on === date);
      if (!live || !s) return;
      setEditId(s.id);
      setReplacing(true);
      setF((x) => ({
        ...x,
        title: x.title || s.title,
        preacher: s.preacher || x.preacher,
        series: s.series ?? '',
        scripture: x.scripture || (s.scripture ?? ''),
        description: s.description ?? '',
        notes: s.notes ?? '',
        outline: x.outline || (s.outline ?? ''),
      }));
    }).catch(() => {});
    return () => {
      live = false;
    };
    // Only when the screen opens: later edits to the date shouldn't switch which sermon is being changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  useEffect(() => {
    if (!f.preacher && profile?.full_name) setF((x) => ({ ...x, preacher: x.preacher || profile.full_name }));
  }, [profile?.full_name, f.preacher]);

  const preview = useMemo(() => parseOutline(f.outline, sermonPassage({ scripture: f.scripture })), [f.outline, f.scripture]);
  const posting = !id && websiteSermonsEnabled;

  const save = async () => {
    const n = (v: string) => v.trim() || null;
    let ok = false;
    await attempt(async () => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f.preached_on)) throw new Error('Date must look like 2026-03-15.');
      // With sermons from the website, the recording comes from there; don't copy it into the app's record.
      const recording = websiteSermonsEnabled && !fromWebsite ? {} : { audio_url: n(f.audio_url), video_url: n(f.video_url) };
      await api.saveSermon({ id: editId, title: f.title.trim(), preacher: f.preacher.trim(), preached_on: f.preached_on, series: n(f.series), scripture: n(f.scripture), description: n(f.description), notes: n(f.notes), outline: n(f.outline), ...recording } as Parameters<typeof api.saveSermon>[0]);
      ok = true;
    });
    if (!ok) return;
    invalidate('sermons');
    if (posting && f.outline.trim()) notify(replacing ? 'Outline updated' : 'Outline sent', `Members will find it at the top of their Notes tab under “${sunday(f.preached_on)}”, ready to take notes on.`);
    router.back();
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: fromWebsite ? 'Outline & Notes' : id ? 'Edit Sermon' : posting ? 'Send Outline to Members' : 'New Sermon' }} />
      <Allowed to="sermons">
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
            {posting ? (
              <Note icon="megaphone-outline">
                {replacing
                  ? `You already sent an outline for ${sunday(f.preached_on)}. Saving replaces it; members’ notes stay with it.`
                  : 'Members will see this outline at the top of their Notes tab and can write under each point during the sermon. When the recording goes up on the church website, it joins this sermon by itself.'}
              </Note>
            ) : null}
            <Field label="Title" value={f.title} onChangeText={set('title')} />
            <Field label="Preacher" value={f.preacher} onChangeText={set('preacher')} />
            <Field label="Date to be preached" value={f.preached_on} onChangeText={set('preached_on')} placeholder="YYYY-MM-DD" hint={/^\d{4}-\d{2}-\d{2}$/.test(f.preached_on) ? sunday(f.preached_on) : undefined} />
            <Field label="Scripture" value={f.scripture} onChangeText={set('scripture')} placeholder="Romans 8:28-39" />
            <Field label="Series (optional)" value={f.series} onChangeText={set('series')} />
            {websiteSermonsEnabled ? null : (
              <>
                <Field label="Audio link (MP3)" value={f.audio_url} onChangeText={set('audio_url')} autoCapitalize="none" placeholder="https://…/sermon.mp3" hint="Upload the MP3 to your Supabase storage “sermons” bucket (or any host) and paste its link." />
                <Field label="Video link (optional)" value={f.video_url} onChangeText={set('video_url')} autoCapitalize="none" placeholder="https://youtube.com/…" />
              </>
            )}
          </>
        )}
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
        <Field label="Summary (optional)" value={f.description} onChangeText={set('description')} multiline />
        <Field label="Additional notes (optional)" value={f.notes} onChangeText={set('notes')} multiline hint="Shown under “From the pastor”. Leave a blank line between paragraphs." />
        <Button
          title={fromWebsite ? 'Save' : posting ? (replacing ? 'Update the outline' : 'Send to members') : 'Save sermon'}
          icon={posting ? 'paper-plane-outline' : 'checkmark'}
          disabled={!f.title.trim() || !f.preacher.trim()}
          onPress={save}
        />
      </Allowed>
    </Screen>
  );
}
