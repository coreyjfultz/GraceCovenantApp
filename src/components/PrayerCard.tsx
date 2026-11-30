import { router } from 'expo-router';

import { api, type PrayerRequest } from '@/lib/data';
import { attempt } from '@/lib/dialogs';
import { timeAgo } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';
import { invalidate } from '@/lib/useAsync';

import { Button, Card, Icon, Row, Txt } from './ui';

export function PrayerCard({ p, mine, onChanged }: { p: PrayerRequest; mine?: boolean; onChanged?: () => void }) {
  const { colors } = useTheme();
  return (
    <Card style={{ marginBottom: space.md }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Txt variant="h3">{p.author_name ?? 'Anonymous'}</Txt>
        <Txt variant="small">{timeAgo(p.created_at)}</Txt>
      </Row>
      {p.visibility === 'pastor' ? (
        <Row gap={4} style={{ marginTop: 4 }}>
          <Icon name="lock-closed" size={12} color={colors.accent} />
          <Txt variant="small" color={colors.accent}>Shared only with the pastor</Txt>
        </Row>
      ) : null}
      <Txt variant="serif" style={{ marginTop: space.sm }}>{p.body}</Txt>
      {p.status === 'answered' ? (
        <Row gap={6} style={{ marginTop: space.sm, alignItems: 'flex-start' }}>
          <Icon name="sparkles" size={16} color={colors.success} />
          <Txt variant="small" color={colors.success} style={{ flex: 1, fontWeight: '600' }}>Answered{p.answer_note ? ` — ${p.answer_note}` : ''}</Txt>
        </Row>
      ) : null}
      <Row style={{ marginTop: space.md, justifyContent: 'space-between' }}>
        {p.visibility === 'public' ? (
          <Button
            small
            variant={p.i_prayed ? 'secondary' : 'primary'}
            icon={p.i_prayed ? 'checkmark' : 'hand-left-outline'}
            title={p.i_prayed ? `Prayed · ${p.prayed_count}` : `I prayed${p.prayed_count ? ` · ${p.prayed_count}` : ''}`}
            disabled={p.i_prayed}
            onPress={async () => { await attempt(() => api.markPrayed(p.id)); invalidate('prayer'); onChanged?.(); }}
          />
        ) : <Txt variant="small"> </Txt>}
        {mine && p.status === 'open' ? (
          <Button small variant="ghost" icon="sparkles-outline" title="Mark answered" onPress={() => router.push({ pathname: '/prayer/answered', params: { id: p.id } })} />
        ) : null}
      </Row>
    </Card>
  );
}
