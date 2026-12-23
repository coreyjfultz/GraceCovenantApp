import { useState } from 'react';
import { View } from 'react-native';

import { formatTime24 } from '@/lib/format';
import { isDays, MAX_REMINDERS, reminderLabel, remindersLine, sortReminders } from '@/lib/reminders';
import { space } from '@/lib/theme';

import { Button, Chip, Field, Row, Txt } from './ui';

const TIMES = ['08:00', '12:00', '17:00', '19:00'];

/**
 * Choose one reminder, several or none: 7 days before, 3 days before, 1 day before… `choices` are
 * the ones offered; any other number of days can be typed.
 */
export function ReminderPicker({ value, time, onChange, onTime, choices, hint }: { value: string[]; time: string; onChange: (v: string[]) => void; onTime: (t: string) => void; choices: string[]; hint: string }) {
  const [other, setOther] = useState<string | null>(null);
  const days = Number(other);
  const ok = /^\d{1,2}$/.test(other ?? '') && days > 0;
  const full = value.length >= MAX_REMINDERS;
  const toggle = (r: string) => {
    if (value.includes(r)) onChange(value.filter((x) => x !== r));
    else if (!full) onChange(sortReminders([...value, r]));
  };
  const line = remindersLine(value, time);
  return (
    <View style={{ marginBottom: space.lg }}>
      <Txt variant="label" style={{ marginBottom: 6 }}>Reminders before (choose one or more)</Txt>
      <Row wrap>
        <Chip label="None" selected={!value.length} onPress={() => onChange([])} />
        {sortReminders([...choices, ...value]).map((r) => (
          <Chip key={r} icon={value.includes(r) ? 'checkmark' : undefined} label={reminderLabel(r)} selected={value.includes(r)} onPress={() => toggle(r)} />
        ))}
        <Chip icon="add" label="Other" onPress={() => setOther(other === null ? '' : null)} />
      </Row>
      {other !== null ? (
        <Row style={{ marginTop: space.sm }}>
          <Field value={other} onChangeText={setOther} placeholder="How many days before" keyboardType="number-pad" style={{ marginBottom: 0, minWidth: 200 }} autoFocus />
          <Button
            small
            title="Add"
            disabled={!ok || full}
            onPress={() => {
              onChange(sortReminders([...value, `${days}d`]));
              setOther(null);
            }}
          />
        </Row>
      ) : null}
      {value.some(isDays) ? (
        <Row wrap style={{ marginTop: space.md }}>
          <Txt variant="small">Sent at</Txt>
          {[...new Set([...TIMES, time])].sort().map((t) => <Chip key={t} label={formatTime24(t)} selected={t === time} onPress={() => onTime(t)} />)}
        </Row>
      ) : null}
      <Txt variant="small" style={{ marginTop: space.sm }}>{line ? `${line[0].toUpperCase()}${line.slice(1)}. ${hint}` : 'No reminders.'}</Txt>
    </View>
  );
}
