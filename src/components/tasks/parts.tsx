import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Pill } from '@/components/pastoral/parts';
import { Card, Icon, Row, Txt } from '@/components/ui';
import { api, type Task } from '@/lib/data';
import { attempt } from '@/lib/dialogs';
import { formatDate } from '@/lib/format';
import { dueLabel } from '@/lib/pastoral/rhythm';
import { isDue, isLate, useTasks } from '@/lib/tasks';
import { space, useTheme } from '@/lib/theme';
import { invalidate } from '@/lib/useAsync';

const REPEAT = { none: '', daily: 'every day', weekly: 'every week', monthly: 'every month' };

export async function toggleTask(t: Task) {
  await attempt(() => api.setTaskDone(t.id, !t.done_at));
  invalidate('tasks');
}

/** A task: check it off, or tap it to open it. */
export function TaskRow({ t, me, last }: { t: Task; me?: string; last?: boolean }) {
  const { colors } = useTheme();
  const late = isLate(t);
  const from = t.created_by !== me ? `From ${t.creator_name ?? 'the church'}` : t.assigned_to ? `For ${t.assignee_name ?? 'a member'}` : '';
  const when = t.done_at ? `Done ${formatDate(new Date(t.done_at))}` : t.due ? dueLabel(t.due) : '';
  const rest = [REPEAT[t.repeat], from].filter(Boolean).join(' · ');
  return (
    <View style={[styles.row, { borderBottomColor: colors.border, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth }]}>
      <Pressable onPress={() => toggleTask(t)} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: !!t.done_at }} aria-checked={!!t.done_at} accessibilityLabel={`Done: ${t.title}`}>
        <Icon name={t.done_at ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={t.done_at ? colors.success : colors.textMuted} />
      </Pressable>
      <Pressable style={{ flex: 1 }} onPress={() => router.push({ pathname: '/tasks/[id]', params: { id: t.id } })}>
        <Txt variant="h3" style={t.done_at ? { color: colors.textMuted, textDecorationLine: 'line-through' } : null}>{t.title}</Txt>
        {when || rest ? (
          <Txt variant="small">
            {when ? <Txt variant="small" color={late ? colors.danger : undefined}>{when}</Txt> : null}
            {when && rest ? ' · ' : ''}
            {rest}
          </Txt>
        ) : null}
        {t.notes ? <Txt variant="small" color={colors.text} numberOfLines={2}>{t.notes}</Txt> : null}
      </Pressable>
      <Pill label={t.list} />
    </View>
  );
}

/** On Home: what's due today or late, and anything someone gave me to do. */
export function TasksCard() {
  const { colors } = useTheme();
  const { todo, me } = useTasks();
  const now = todo.filter((t) => isDue(t) || t.created_by !== me);
  if (!now.length) return null;
  const late = now.filter(isLate).length;
  return (
    <Card style={{ marginTop: space.md }} onPress={() => router.push('/tasks')}>
      <Row>
        <Icon name="checkbox-outline" size={18} color={colors.accent} />
        <Txt variant="h3" style={{ flex: 1 }}>{now.length === 1 ? '1 thing to do' : `${now.length} things to do`}{late ? ` · ${late} late` : ''}</Txt>
        <Icon name="chevron-forward" size={16} color={colors.textMuted} />
      </Row>
      {now.slice(0, 4).map((t) => (
        <Txt key={t.id} variant="small" color={colors.text} style={{ marginTop: 2 }} numberOfLines={1}>
          {t.title}{t.due ? ` · ${dueLabel(t.due)}` : ''}{t.created_by !== me ? ` · from ${t.creator_name}` : ''}
        </Txt>
      ))}
      {now.length > 4 ? <Txt variant="small" style={{ marginTop: 2 }}>and {now.length - 4} more</Txt> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12, paddingHorizontal: space.lg },
});
