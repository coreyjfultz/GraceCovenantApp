import { Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { DeskScreen } from '@/components/pastoral/parts';
import { Button, Card, Field, Group, Icon, IconButton, Loading, Row, Section, Txt } from '@/components/ui';
import { api } from '@/lib/data';
import { confirm } from '@/lib/dialogs';
import { formatDate, parseLocalDate } from '@/lib/format';
import { usePastoral, usePastoralSync } from '@/lib/pastoral/store';
import type { Leader } from '@/lib/pastoral/types';
import { suggestMen } from '@/lib/services/plan';
import { space, useTheme } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';

export default function PrayingMen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Praying men' }} />
      <DeskScreen>
        <Men />
      </DeskScreen>
    </>
  );
}

function Men() {
  usePastoralSync();
  const { rhythm, services, ready, setRhythm } = usePastoral();
  const { colors } = useTheme();
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState('');
  const members = useAsync(() => api.listMembers(), [], ['members']);
  if (!ready) return <Loading />;
  const men = rhythm.praying_men;
  const ranked = suggestMen(services, men, '9999-12-31');
  const add = (l: Leader) => setRhythm((r) => ({ ...r, praying_men: [...r.praying_men.filter((m) => (l.member_id ? m.member_id !== l.member_id : m.name !== l.name)), l] }));
  const drop = async (l: Leader) => {
    if (await confirm(`Take ${l.name} off the list?`, 'Plans he is already in stay as they are.', 'Take off')) setRhythm((r) => ({ ...r, praying_men: r.praying_men.filter((m) => !(m.name === l.name && m.member_id === l.member_id)) }));
  };
  const candidates = (members.data ?? [])
    .filter((p) => p.approved && !men.some((m) => m.member_id === p.id))
    .filter((p) => !q.trim() || p.full_name.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <>
      <Txt variant="muted">
        The men you may ask to lead the congregation in prayer. When you plan a prayer meeting, those who have waited longest are suggested first, so the asking goes round all the faithful men, younger and quieter ones too, and not only the most eloquent.
      </Txt>

      <Section title={`On the list · ${men.length}`} action={<Button small icon="add" title="Add" onPress={() => setAdding(true)} />}>
        {men.length ? (
          <Group>
            {ranked.map((r, i) => (
              <View key={r.man.member_id ?? r.man.name} style={[styles.row, { borderBottomColor: colors.border, borderBottomWidth: i === ranked.length - 1 ? 0 : StyleSheet.hairlineWidth }]}>
                <Icon name={r.man.member_id ? 'person-circle-outline' : 'person-outline'} size={22} color={colors.textMuted} />
                <View style={{ flex: 1 }}>
                  <Txt variant="h3">{r.man.name}</Txt>
                  <Txt variant="small">
                    {r.last ? `Last led ${formatDate(parseLocalDate(r.last), { year: true })} · ${r.count} time${r.count === 1 ? '' : 's'}` : 'Hasn’t led yet'}
                    {r.man.member_id ? '' : ' · no app account'}
                  </Txt>
                </View>
                <IconButton name="close" size={18} color={colors.textMuted} label={`Take ${r.man.name} off the list`} onPress={() => drop(r.man)} />
              </View>
            ))}
          </Group>
        ) : (
          <Txt variant="small">No one yet. Add the men you might ask.</Txt>
        )}
      </Section>

      {adding ? (
        <Section title="Add">
          <Card>
            <Field label="Search the members, or type a name" value={q} onChangeText={setQ} placeholder="Name" autoFocus />
            {candidates.slice(0, q.trim() ? 30 : 10).map((p) => (
              <Pressable key={p.id} onPress={() => add({ name: p.full_name, member_id: p.id })} style={({ pressed }) => [styles.pick, { borderBottomColor: colors.border, opacity: pressed ? 0.6 : 1 }]}>
                <Icon name="add-circle-outline" size={18} color={colors.primary} />
                <Txt style={{ flex: 1 }}>{p.full_name}</Txt>
              </Pressable>
            ))}
            {q.trim() && !candidates.some((p) => p.full_name.toLowerCase() === q.trim().toLowerCase()) ? (
              <Button small variant="secondary" icon="add" title={`Add “${q.trim()}” (not in the app)`} style={{ alignSelf: 'flex-start', marginTop: space.md }} onPress={() => { add({ name: q.trim(), member_id: null }); setQ(''); }} />
            ) : null}
            <Row style={{ marginTop: space.md }}>
              <Button small variant="ghost" title="Done" onPress={() => { setAdding(false); setQ(''); }} />
            </Row>
            <Txt variant="small" style={{ marginTop: space.sm }}>Men with an app account can be sent their burden as a message in the app; for others the note is shared by text or email.</Txt>
          </Card>
        </Section>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 11, paddingHorizontal: space.lg },
  pick: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
});
