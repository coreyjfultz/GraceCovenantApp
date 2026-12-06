import { Stack } from 'expo-router';
import { Platform, View } from 'react-native';

import { LiveField } from '@/components/LiveField';
import { Chip, Group, Loading, Note, Row, Screen, Section, ToggleRow, Txt } from '@/components/ui';
import { allowClosetNotifications } from '@/lib/closet/alerts';
import { useCloset } from '@/lib/closet/store';
import { notify } from '@/lib/dialogs';
import { formatTime24 } from '@/lib/format';
import { space } from '@/lib/theme';

export default function ClosetSettings() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Prayer closet settings' }} />
      <Settings />
    </Screen>
  );
}

const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TIMES = ['06:00', '07:00', '08:00', '12:00', '18:00', '21:00'];

function Settings() {
  const { settings: s, ready, setSettings } = useCloset();
  if (!ready) return <Loading />;
  const turnOn = async (on: boolean) => {
    if (on && !(await allowClosetNotifications())) {
      notify('Notifications are off', Platform.OS === 'web' ? 'Allow notifications for this site in your browser’s settings, then try again.' : 'Allow notifications for the app in your phone’s settings, then try again.');
      return;
    }
    setSettings((x) => ({ ...x, daily_on: on }));
  };
  const toggleDay = (d: number) => setSettings((x) => ({ ...x, daily_days: x.daily_days.includes(d) ? x.daily_days.filter((y) => y !== d) : [...x.daily_days, d].sort() }));

  return (
    <>
      <Section title="A time to pray each day" style={{ marginTop: 0 }}>
        <Group>
          <ToggleRow label="Remind me to pray" hint={s.daily_on ? `At ${formatTime24(s.daily_time)}, on the days below` : 'A notification at the time you set aside'} value={s.daily_on} onChange={turnOn} />
          <ToggleRow label="Name who is on today’s list" hint="Off: the notification says only how many, so nothing private shows on a locked screen." value={s.daily_names} onChange={(v) => setSettings((x) => ({ ...x, daily_names: v }))} last />
        </Group>
        {s.daily_on ? (
          <View style={{ marginTop: space.md }}>
            <Txt variant="label" style={{ marginBottom: 6 }}>Time</Txt>
            <Row wrap>
              {TIMES.map((t) => <Chip key={t} label={formatTime24(t)} selected={s.daily_time === t} onPress={() => setSettings((x) => ({ ...x, daily_time: t }))} />)}
            </Row>
            <LiveField
              value={s.daily_time}
              onCommit={(t) => /^\d{1,2}:\d{2}$/.test(t.trim()) && setSettings((x) => ({ ...x, daily_time: t.trim().padStart(5, '0') }))}
              placeholder="Or a time, e.g. 05:30"
              style={{ marginTop: space.sm }}
            />
            <Txt variant="label" style={{ marginBottom: 6 }}>Days</Txt>
            <Row wrap>
              {SHORT.map((label, d) => <Chip key={d} label={label} selected={s.daily_days.includes(d)} onPress={() => toggleDay(d)} />)}
            </Row>
          </View>
        ) : null}
        <View style={{ marginTop: space.md }}>
          <Note>
            {Platform.OS === 'web'
              ? 'In a browser or the Windows app, notifications come while the app is open. On a phone they come even when it is closed.'
              : 'Each of your devices has its own notifications. They are set up on the phone itself; nothing about them goes to the church’s server.'}
          </Note>
        </View>
      </Section>

      <Section title="Today">
        <Group>
          <ToggleRow label="Show a way to pray" hint="Adoration, confession, thanksgiving and supplication, with a psalm for each day" value={s.guide_on} onChange={(v) => setSettings((x) => ({ ...x, guide_on: v }))} last />
        </Group>
      </Section>
    </>
  );
}
