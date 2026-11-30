import { Stack } from 'expo-router';
import { Platform, View } from 'react-native';

import { Chip, Group, ListItem, Note, Row, Screen, Section, Segmented, ToggleRow, Txt } from '@/components/ui';
import { isTranslationAvailable, TRANSLATIONS } from '@/lib/bible/source';
import { notify } from '@/lib/dialogs';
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
    </Screen>
  );
}
