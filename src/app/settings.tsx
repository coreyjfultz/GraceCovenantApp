import Constants from 'expo-constants';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Platform, View } from 'react-native';

import { Button, Chip, Group, ListItem, Note, Row, Screen, Section, Segmented, ToggleRow, Txt } from '@/components/ui';
import { isTranslationAvailable, TRANSLATIONS } from '@/lib/bible/source';
import { availableDevotionals } from '@/lib/devotionals';
import { remoteCommentaryFiles } from '@/lib/commentaries';
import { attempt, confirm, notify } from '@/lib/dialogs';
import { remoteBooks } from '@/lib/library';
import { downloadedSummary, removeAllDownloads, saveAllForOffline, useDownloads } from '@/lib/remote';
import { formatMB } from '@/lib/sermons/downloads';
import { formatTime24 } from '@/lib/format';
import { scheduleDailyVerseReminders } from '@/lib/notifications';
import { usePrefs } from '@/lib/prefs';
import { space, useTheme } from '@/lib/theme';

const TIMES = ['05:30', '06:00', '06:30', '07:00', '07:30', '08:00', '12:00', '18:00', '21:00'];

export default function Settings() {
  const { prefs, setPref } = usePrefs();
  const { colors } = useTheme();

  const setReminder = async (on: boolean, time = prefs.dailyVerseTime) => {
    const ok = await scheduleDailyVerseReminders(on, time);
    if (on && !ok) {
      notify('Notifications are off', Platform.OS === 'web' ? 'Daily reminders are available in the phone app.' : 'Allow notifications for this app in your phone’s Settings to get the daily verse.');
      return;
    }
    setPref('dailyVerseReminder', on);
    setPref('dailyVerseTime', time);
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Settings' }} />
      <Section title="Appearance" style={{ marginTop: 0 }}>
        <Segmented value={prefs.appearance} onChange={(v) => setPref('appearance', v)} options={[{ value: 'system', label: 'Automatic' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
      </Section>

      <Section title="Bible translation">
        <Group>
          {TRANSLATIONS.map((t, i) => (
            <ListItem
              key={t.id}
              title={t.name}
              subtitle={t.id === 'nasb1995' && !isTranslationAvailable('nasb1995') ? 'Coming soon — awaiting license' : t.id === 'kjv' ? t.note : 'Requires an internet connection'}
              icon={prefs.translation === t.id ? 'radio-button-on' : 'radio-button-off'}
              onPress={() => setPref('translation', t.id)}
              last={i === TRANSLATIONS.length - 1}
            />
          ))}
        </Group>
      </Section>

      <Section title="Devotional on the Home page">
        <Group>
          {[...availableDevotionals().map((d) => ({ id: d.id, title: d.title, subtitle: d.author })), { id: 'none', title: 'None', subtitle: 'Don’t show a devotional on the Home page' }].map((d, i, all) => (
            <ListItem
              key={d.id}
              title={d.title}
              subtitle={d.subtitle}
              icon={prefs.homeDevotional === d.id ? 'radio-button-on' : 'radio-button-off'}
              onPress={() => setPref('homeDevotional', d.id)}
              last={i === all.length - 1}
            />
          ))}
        </Group>
        <Note>A reading for each morning and evening. All of them are always in the Library under Daily devotionals.</Note>
      </Section>

      <Section title="Verse of the day">
        <Group>
          <ToggleRow label="Daily reminder" hint="A notification each day with that day’s verse" value={prefs.dailyVerseReminder} onChange={(v) => setReminder(v)} last />
        </Group>
        {prefs.dailyVerseReminder ? (
          <View style={{ marginTop: space.md }}>
            <Txt variant="small" style={{ marginBottom: space.sm }}>Remind me at</Txt>
            <Row wrap>
              {TIMES.map((t) => (
                <Chip key={t} label={formatTime24(t)} selected={prefs.dailyVerseTime === t} onPress={() => setReminder(true, t)} />
              ))}
            </Row>
          </View>
        ) : null}
        {Platform.OS === 'web' ? <Note>Reminders are delivered by the iPhone and Android apps.</Note> : null}
      </Section>

      <Section title="Reading">
        <Group>
          <ToggleRow label="Verse numbers" value={prefs.showVerseNumbers} onChange={(v) => setPref('showVerseNumbers', v)} />
          <ToggleRow label="Paragraph layout for the Bible" value={prefs.paragraphMode} onChange={(v) => setPref('paragraphMode', v)} last />
        </Group>
        <Txt variant="small" style={{ marginTop: space.sm, color: colors.textMuted }}>Text size and page colour are under “Aa” in any reader.</Txt>
      </Section>

      {Platform.OS !== 'web' ? <OfflineLibrary /> : null}

      <Txt variant="small" style={{ marginTop: space.xl, textAlign: 'center', color: colors.textMuted }}>Version {Constants.expoConfig?.version ?? '?'}</Txt>
    </Screen>
  );
}

/**
 * Most library books and the commentaries download the first time they're opened. Here a member
 * can see what's on the phone, fetch everything at once (on Wi-Fi), or free the space.
 */
function OfflineLibrary() {
  useDownloads();
  const { colors } = useTheme();
  const [busy, setBusy] = useState<{ done: number; of: number } | null>(null);
  const books = remoteBooks();
  const comments = remoteCommentaryFiles();
  const b = downloadedSummary(books);
  const c = downloadedSummary(comments);
  const total = (list: { bytes: number }[]) => list.reduce((n, f) => n + f.bytes, 0);
  const getAll = async (files: typeof books, label: string) => {
    const left = files.filter((f) => !downloadedSummary([f]).count);
    if (!left.length) return;
    if (!(await confirm(`Download ${label}?`, `${left.length} files, ${formatMB(total(left))}. Best done on Wi-Fi. You can keep using the app meanwhile.`, 'Download'))) return;
    setBusy({ done: 0, of: left.length });
    await attempt(() => saveAllForOffline(left, (done) => setBusy({ done, of: left.length })));
    setBusy(null);
  };
  return (
    <Section title="Offline library">
      <Group>
        <ListItem icon="library-outline" title="Library books on this phone" subtitle={`${b.count} of ${books.length} · ${formatMB(b.bytes) || '0 MB'} (the rest download when opened)`} />
        <ListItem icon="book-outline" title="Commentaries on this phone" subtitle={`${c.count} of ${comments.length} Bible books · ${formatMB(c.bytes) || '0 MB'}`} last />
      </Group>
      {busy ? (
        <Txt variant="small" style={{ marginTop: space.sm }}>Downloading {busy.done} of {busy.of}…</Txt>
      ) : (
        <Row wrap style={{ marginTop: space.sm, gap: space.sm }}>
          <Button small variant="secondary" icon="download-outline" title={`All books (${formatMB(total(books))})`} onPress={() => getAll(books, 'the whole library')} />
          <Button small variant="secondary" icon="download-outline" title={`All commentaries (${formatMB(total(comments))})`} onPress={() => getAll(comments, 'all the commentaries')} />
          {b.count + c.count ? (
            <Button
              small
              variant="ghost"
              icon="trash-outline"
              title="Remove downloads"
              onPress={async () => {
                if (await confirm('Remove downloaded books and commentaries?', 'They download again when you next open them. Your notes and reading places are kept.', 'Remove', true)) removeAllDownloads();
              }}
            />
          ) : null}
        </Row>
      )}
      <Txt variant="small" style={{ marginTop: space.sm, color: colors.textMuted }}>The Bible, confessions, catechisms, devotionals and a few favourite books are always built in.</Txt>
    </Section>
  );
}
