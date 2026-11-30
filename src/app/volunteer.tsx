import { router, Stack } from 'expo-router';

import { MemberGate } from '@/components/MemberGate';
import { Button, Card, Empty, ErrorNote, Loading, Row, Screen, Txt } from '@/components/ui';
import { api } from '@/lib/data';
import { attempt, confirm } from '@/lib/dialogs';
import { formatDate, formatTime } from '@/lib/format';
import { useSession } from '@/lib/session';
import { space, useTheme } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

export default function Volunteer() {
  const { colors } = useTheme();
  const { isAdmin } = useSession();
  const { data, error, loading, reload } = useAsync(() => api.listOpportunities(), [], ['volunteer']);

  return (
    <Screen refreshing={loading && !!data} onRefresh={reload}>
      <Stack.Screen options={{ title: 'Volunteer' }} />
      <Txt variant="muted" style={{ marginBottom: space.lg }}>“As every man hath received the gift, even so minister the same one to another.” — 1 Peter 4:10</Txt>
      {isAdmin ? <Button small variant="secondary" icon="add" title="New opportunity" style={{ alignSelf: 'flex-start', marginBottom: space.md }} onPress={() => router.push('/admin/opportunity')} /> : null}
      <MemberGate what="volunteer sign-ups">
        {error ? <ErrorNote message={error} onRetry={reload} /> : null}
        {!data && loading ? <Loading /> : null}
        {data && !data.length ? <Empty icon="people-outline" title="No open opportunities" message="Check back soon, or talk to a deacon about ways to serve." /> : null}
        {(data ?? []).map((o) => {
          const filled = o.filled ?? 0;
          const full = filled >= o.slots;
          const d = new Date(o.starts_at);
          return (
            <Card key={o.id} style={{ marginBottom: space.md }}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <Txt variant="label" color={colors.accent}>{o.ministry ?? 'Serve'}</Txt>
                <Txt variant="small">{formatDate(d, { weekday: true })} · {formatTime(d)}</Txt>
              </Row>
              <Txt variant="h2" style={{ marginTop: 4 }}>{o.title}</Txt>
              {o.description ? <Txt variant="muted" style={{ marginTop: 4 }}>{o.description}</Txt> : null}
              <Row style={{ marginTop: space.md, justifyContent: 'space-between' }}>
                <Txt variant="small">{filled} of {o.slots} filled{o.volunteers?.length ? ` · ${o.volunteers.join(', ')}` : ''}</Txt>
              </Row>
              <Row style={{ marginTop: space.md }}>
                {o.i_signed_up ? (
                  <Button
                    small
                    variant="secondary"
                    icon="checkmark-circle"
                    title="You’re serving · Cancel"
                    onPress={async () => {
                      if (await confirm('Cancel your spot?', o.title)) {
                        await attempt(() => api.unvolunteer(o.id));
                        invalidate('volunteer');
                      }
                    }}
                  />
                ) : (
                  <Button small icon="hand-right-outline" title={full ? 'Full' : 'I’ll serve'} disabled={full} onPress={async () => { await attempt(() => api.volunteer(o.id)); invalidate('volunteer'); }} />
                )}
                {isAdmin ? <Button small variant="ghost" title="Edit" onPress={() => router.push({ pathname: '/admin/opportunity', params: { id: o.id } })} /> : null}
              </Row>
            </Card>
          );
        })}
      </MemberGate>
    </Screen>
  );
}
