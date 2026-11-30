import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Empty, Field, Group, Icon, Screen, Txt } from '@/components/ui';
import { firstLine, hymnal } from '@/lib/hymnal';
import { fonts, space, useTheme } from '@/lib/theme';

export default function HymnalIndex() {
  const { colors } = useTheme();
  const [q, setQ] = useState('');
  const hymns = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!hymnal) return [];
    if (!s) return hymnal.hymns;
    return hymnal.hymns.filter((h) =>
      String(h.number) === s || [h.title, h.author, h.tune, firstLine(h), ...(h.topics ?? [])].join(' ').toLowerCase().includes(s),
    );
  }, [q]);

  if (!hymnal) return <Empty icon="musical-notes-outline" title="Hymnal not added yet" message="See docs/HYMNAL.md." />;

  return (
    <Screen>
      <View style={{ alignItems: 'center', marginBottom: space.lg }}>
        <Txt variant="display" style={{ textAlign: 'center' }}>{hymnal.title}</Txt>
        {hymnal.subtitle ? <Txt variant="muted">{hymnal.subtitle}</Txt> : null}
        {hymnal.description ? <Txt variant="muted" style={{ textAlign: 'center', marginTop: space.sm }}>{hymnal.description}</Txt> : null}
      </View>
      <Field value={q} onChangeText={setQ} placeholder="Number, title, first line, tune or topic" autoCorrect={false} keyboardType="default" />
      <Group>
        {hymns.map((h, i) => (
          <Pressable
            key={h.id}
            onPress={() => router.push({ pathname: '/hymnal/[id]', params: { id: h.id } })}
            style={({ pressed }) => [styles.row, { borderBottomColor: colors.border, borderBottomWidth: i === hymns.length - 1 ? 0 : StyleSheet.hairlineWidth, backgroundColor: pressed ? colors.cardAlt : 'transparent' }]}>
            <Txt variant="h2" style={{ width: 44, fontFamily: fonts.serif, color: colors.accent }}>{h.number}</Txt>
            <View style={{ flex: 1 }}>
              <Txt variant="h3" style={{ fontFamily: fonts.serif, fontSize: 17 }}>{h.title}</Txt>
              <Txt variant="small" numberOfLines={1}>{firstLine(h)}</Txt>
            </View>
            {h.audio ? <Icon name="musical-note" size={18} color={colors.primary} /> : null}
          </Pressable>
        ))}
      </Group>
      {!hymns.length ? <Empty title="No hymns match" /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 14, paddingHorizontal: space.lg } });
