/**
 * Reported messages, for the pastor and administrators. Nothing in the menus leads here: a report
 * sends them a notification that opens this page, and More shows a line while any report is open.
 */
import { router, Stack } from 'expo-router';
import { View } from 'react-native';

import { AdminOnly } from '@/components/MemberGate';
import { Button, Card, Empty, Loading, Note, Row, Screen, Txt } from '@/components/ui';
import { api, type MessageReport } from '@/lib/data';
import { attempt, confirm } from '@/lib/dialogs';
import { formatDate, formatTime, timeAgo } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

export default function Reports() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Reported Messages' }} />
      <AdminOnly>
        <List />
      </AdminOnly>
    </Screen>
  );
}

function List() {
  const reports = useAsync(() => api.listOpenReports(), [], ['reports']);
  const done = () => {
    invalidate('reports');
    invalidate('chat');
  };
  if (reports.loading && !reports.data) return <Loading />;
  if (!reports.data?.length) {
    return <Empty icon="checkmark-circle-outline" title="Nothing to look at" message="When a member reports a message, it appears here and you’re sent a notification." action={<Button variant="secondary" title="Back" onPress={() => router.back()} />} />;
  }
  return (
    <>
      <Note icon="shield-checkmark-outline">
        Members report messages they think break the church’s terms of use. The church has promised to look at each one within a day. Whoever sent it isn’t told it was reported.
      </Note>
      {reports.data.map((r) => <ReportCard key={r.id} r={r} onDone={done} />)}
    </>
  );
}

function ReportCard({ r, onDone }: { r: MessageReport; onDone: () => void }) {
  const { colors } = useTheme();
  const sent = new Date(r.sent_at);
  return (
    <Card style={{ marginTop: space.md }}>
      <Txt variant="h3">{r.reported_name}</Txt>
      <Txt variant="small">
        {r.conversation_name} · {formatDate(sent)}, {formatTime(sent)}
      </Txt>
      <View style={{ borderLeftWidth: 3, borderLeftColor: colors.border, paddingLeft: space.md, marginVertical: space.md }}>
        <Txt style={{ fontSize: 16, lineHeight: 23 }}>{r.body}</Txt>
      </View>
      <Txt variant="small">
        Reported by {r.reporter_name} {timeAgo(r.created_at)}
        {r.reason ? `: ${r.reason}` : ''}
      </Txt>
      {!r.message_id ? <Txt variant="small" style={{ marginTop: 4 }}>The message has since been deleted.</Txt> : null}
      <Row wrap style={{ marginTop: space.md }}>
        {r.message_id ? (
          <Button
            small
            variant="danger"
            icon="trash-outline"
            title="Remove the message"
            onPress={async () => {
              if (!(await confirm('Remove this message?', `It will be deleted for everyone in ${r.conversation_name === 'Private chat' ? 'the private chat' : r.conversation_name}.`, 'Remove', true))) return;
              await attempt(() => api.settleReport(r.id, true));
              onDone();
            }}
          />
        ) : null}
        <Button
          small
          variant="secondary"
          title={r.message_id ? 'Leave it' : 'Close the report'}
          onPress={async () => {
            await attempt(() => api.settleReport(r.id, false));
            onDone();
          }}
        />
      </Row>
      {r.reported_user_id ? (
        <Button
          small
          variant="ghost"
          icon="person-remove-outline"
          title={`Remove ${r.reported_name}’s access`}
          style={{ alignSelf: 'flex-start', marginTop: 4 }}
          onPress={async () => {
            if (!(await confirm(`Remove ${r.reported_name}’s access?`, 'They will no longer see messages, the directory or the prayer list. You can approve them again later in Members.', 'Remove', true))) return;
            if (!(await attempt(async () => { await api.setMemberApproved(r.reported_user_id!, false); return true; }))) return;
            invalidate('members');
          }}
        />
      ) : null}
    </Card>
  );
}
