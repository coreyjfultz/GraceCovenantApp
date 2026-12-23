import { router } from 'expo-router';

import { useCloset } from '@/lib/closet/store';
import { api, type PrayerRequest } from '@/lib/data';
import { attempt } from '@/lib/dialogs';
import { timeAgo } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';
import { invalidate } from '@/lib/useAsync';

import { Button, Card, Icon, Row, Txt } from './ui';

export function PrayerCard({ p, mine, onChanged }: { p: PrayerRequest; mine?: boolean; onChanged?: () => void }) {
  const { colors } = useTheme();
  const own = mine || p.is_mine;
  const { entries, addEntry } = useCloset();
  const onList = entries.find((e) => e.request_id === p.id);
  const openEntry = (id: string) => router.push({ pathname: '/closet/entry/[id]', params: { id } });
  const keep = async () => {
    const who = p.author_name ?? '';
    const line = p.body.trim().split('\n')[0];
    const first = (line.match(/^.*?[.!?](\s|$)/)?.[0] ?? line).trim();
    const title = who ? `${who}: ${first.length > 60 ? `${first.slice(0, 57)}…` : first}` : first.length > 70 ? `${first.slice(0, 67)}…` : first;
    const e = await addEntry({ title, request_id: p.id, request_text: p.body, request_from: who, category: mine ? 'Myself' : '' });
    openEntry(e.id);
  };
  return (
    <Card style={{ marginBottom: space.md }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Txt variant="h3">{p.author_name ?? 'Anonymous'}</Txt>
        <Txt variant="small">{timeAgo(p.created_at)}{p.edited_at ? ' · edited' : ''}</Txt>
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
        {own ? (
          <Row gap={4}>
            <Button small variant="ghost" icon="create-outline" title="Edit" onPress={() => router.push({ pathname: '/prayer/edit', params: { id: p.id } })} />
            {p.status === 'open' ? (
              <Button small variant="ghost" icon="sparkles-outline" title="Mark answered" onPress={() => router.push({ pathname: '/prayer/answered', params: { id: p.id } })} />
            ) : null}
          </Row>
        ) : null}
      </Row>
      {p.status === 'open' ? (
        onList ? (
          <Button small variant="ghost" icon="lock-closed-outline" title="On my prayer list" style={{ alignSelf: 'flex-start', marginTop: space.xs }} onPress={() => openEntry(onList.id)} />
        ) : (
          <Button small variant="ghost" icon="add-circle-outline" title="Add to my prayer list" style={{ alignSelf: 'flex-start', marginTop: space.xs }} onPress={keep} />
        )
      ) : null}
    </Card>
  );
}
