import { router, Stack } from 'expo-router';

import { Card, Icon, Loading, Row, Screen, Txt } from '@/components/ui';
import { useCloset } from '@/lib/closet/store';
import { formatDate, parseLocalDate } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';

export default function Answered() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Answered prayers' }} />
      <List />
    </Screen>
  );
}

function List() {
  const { entries, ready } = useCloset();
  const { colors } = useTheme();
  if (!ready) return <Loading />;
  const answered = entries.filter((e) => e.answered_at).sort((a, b) => b.answered_at!.localeCompare(a.answered_at!));
  return (
    <>
      <Txt variant="serif">“Then Samuel took a stone… and called the name of it Ebenezer, saying, Hitherto hath the LORD helped us.” 1 Samuel 7:12</Txt>
      <Txt variant="muted" style={{ marginTop: space.sm, marginBottom: space.lg }}>
        {answered.length ? `${answered.length} answered prayer${answered.length === 1 ? '' : 's'}.` : 'When God answers something on your list, tap “God answered” on it, and it is kept here as a record of His faithfulness.'}
      </Txt>
      {answered.map((e) => (
        <Card key={e.id} style={{ marginBottom: space.sm }} onPress={() => router.push({ pathname: '/closet/entry/[id]', params: { id: e.id } })}>
          <Row gap={6}>
            <Icon name="sparkles" size={16} color={colors.success} />
            <Txt variant="h3" style={{ flex: 1 }}>{e.title}</Txt>
          </Row>
          <Txt variant="small">
            Prayed for from {formatDate(parseLocalDate(e.created_at.slice(0, 10)), { year: true })}, answered {formatDate(parseLocalDate(e.answered_at!.slice(0, 10)), { year: true })}
          </Txt>
          {e.answer ? <Txt color={colors.text} style={{ marginTop: space.xs }}>{e.answer}</Txt> : null}
        </Card>
      ))}
    </>
  );
}
