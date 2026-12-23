import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Pill } from '@/components/pastoral/parts';
import { Sheet } from '@/components/services/parts';
import { Button, Card, Field, Icon, IconButton, Loading, Row, Txt } from '@/components/ui';
import { api, type ChurchEvent, type Profile, type ServeStatus, type SupplyNeed, type VolunteerOpportunity } from '@/lib/data';
import { attempt, confirm } from '@/lib/dialogs';
import { formatDate, formatTime, parseLocalDate } from '@/lib/format';
import { isNear } from '@/lib/reminders';
import { useSession } from '@/lib/session';
import { radius, space, useTheme } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

export const whenLabel = (o: VolunteerOpportunity) => {
  const d = new Date(o.starts_at);
  return `${formatDate(d, { weekday: true })} · ${formatTime(d)}`;
};

/** "This week", "Next week", "Week of Dec 20". */
export function weekLabel(iso: string, now = new Date()) {
  const start = (d: Date) => {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() - x.getDay());
    return x;
  };
  const weeks = Math.round((start(new Date(iso)).getTime() - start(now).getTime()) / (7 * 86400000));
  if (weeks <= 0) return 'This week';
  if (weeks === 1) return 'Next week';
  return `Week of ${formatDate(start(new Date(iso)))}`;
}

export function StatusIcon({ status }: { status: ServeStatus }) {
  const { colors } = useTheme();
  const map = { confirmed: ['checkmark-circle', colors.success], asked: ['help-circle-outline', colors.accent], declined: ['close-circle-outline', colors.danger] } as const;
  const [name, color] = map[status];
  return <Icon name={name} size={15} color={color} />;
}
export const statusWord = (s: ServeStatus) => ({ confirmed: 'Serving', asked: 'Asked, no answer yet', declined: 'Can’t make it' })[s];

/** "2 of 3", coloured by how full it is. */
export function FillPill({ o }: { o: VolunteerOpportunity }) {
  const { colors } = useTheme();
  const filled = o.filled ?? 0;
  const color = filled >= o.slots ? colors.success : filled ? colors.accent : colors.danger;
  return <Pill label={`${filled} of ${o.slots}`} color={color} />;
}

/** A need to serve, for members: sign up, answer when asked, or cancel. */
export function OpportunityCard({ o }: { o: VolunteerOpportunity }) {
  const { colors } = useTheme();
  const { can, profile } = useSession();
  const isAdmin = can('serving');
  const filled = o.filled ?? 0;
  const full = filled >= o.slots;
  const run = async (fn: () => Promise<void>) => {
    await attempt(fn);
    invalidate('volunteer');
  };
  return (
    <Card style={{ marginBottom: space.md }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <Txt variant="label" color={colors.accent}>{o.ministry || 'Serve'}</Txt>
        <Txt variant="small">{whenLabel(o)}</Txt>
      </Row>
      <Txt variant="h2" style={{ marginTop: 4 }}>{o.title}</Txt>
      {o.location ? <Txt variant="small"><Icon name="location-outline" size={12} /> {o.location}</Txt> : null}
      {o.description ? <Txt variant="muted" style={{ marginTop: 4 }}>{o.description}</Txt> : null}
      <Row style={{ marginTop: space.sm }} gap={6}>
        <FillPill o={o} />
        {o.volunteers?.length ? <Txt variant="small" style={{ flex: 1 }}>{o.volunteers.join(', ')}</Txt> : null}
      </Row>

      {o.my_status === 'asked' ? (
        <View style={[styles.ask, { backgroundColor: colors.accent + '1A' }]}>
          <Txt variant="h3">You’ve been asked to serve. Can you?</Txt>
          <Row wrap style={{ marginTop: space.sm }}>
            <Button small icon="checkmark" title="Yes, I’ll be there" onPress={() => run(() => api.answerServing(o.id, true))} />
            <Button small variant="secondary" title="I can’t make it" onPress={() => run(() => api.answerServing(o.id, false))} />
          </Row>
        </View>
      ) : null}

      <Row wrap style={{ marginTop: space.md }}>
        {o.my_status === 'confirmed' ? (
          <Button
            small
            variant="secondary"
            icon="checkmark-circle"
            title="You’re serving · Cancel"
            onPress={async () => {
              if (!(await confirm('Cancel your spot?', `${o.title}, ${whenLabel(o)}`))) return;
              // Someone the schedule was made with says so, so the admin sees it; a sign-up is simply withdrawn.
              const assigned = o.people?.find((p) => p.user_id === profile?.id)?.assigned;
              run(() => (assigned ? api.answerServing(o.id, false) : api.unvolunteer(o.id)));
            }}
          />
        ) : o.my_status === 'declined' ? (
          <Button small variant="secondary" icon="refresh" title={full ? 'You said you can’t · Full now' : 'I can make it after all'} disabled={full} onPress={() => run(() => api.volunteer(o.id))} />
        ) : o.my_status !== 'asked' ? (
          <Button small icon="hand-right-outline" title={full ? 'Full' : 'I’ll serve'} disabled={full} onPress={() => run(() => api.volunteer(o.id))} />
        ) : null}
        {isAdmin ? <Button small variant="ghost" icon="create-outline" title="Manage" onPress={() => router.push({ pathname: '/admin/opportunity', params: { id: o.id } })} /> : null}
      </Row>
    </Card>
  );
}

/** On Home: being asked to serve, and serving in the next week. */
export function ServeCard() {
  const { colors } = useTheme();
  const { profile } = useSession();
  const approved = !!profile?.approved;
  const { data } = useAsync(() => (approved ? api.listOpportunities() : Promise.resolve([] as VolunteerOpportunity[])), [approved], ['volunteer']);
  const [now] = useState(() => new Date());
  const asked = (data ?? []).filter((o) => o.my_status === 'asked');
  const soon = (data ?? []).filter((o) => o.my_status === 'confirmed' && isNear(new Date(o.starts_at), o.reminders, o.remind_time, now));
  if (!asked.length && !soon.length) return null;
  return (
    <Card style={{ marginTop: space.md }} onPress={() => router.push({ pathname: '/volunteer', params: { tab: 'mine' } })}>
      <Row>
        <Icon name="people-outline" size={18} color={colors.accent} />
        <Txt variant="h3" style={{ flex: 1 }}>{asked.length ? 'You’ve been asked to serve' : 'You’re serving'}</Txt>
        <Icon name="chevron-forward" size={16} color={colors.textMuted} />
      </Row>
      {[...asked, ...soon].slice(0, 3).map((o) => (
        <Txt key={o.id} variant="small" color={colors.text} style={{ marginTop: 2 }}>
          {o.my_status === 'asked' ? 'Asked: ' : ''}{o.title}, {whenLabel(o)}
        </Txt>
      ))}
      {asked.length ? <Txt variant="small" color={colors.accent} style={{ marginTop: 4 }}>Tap to say whether you can.</Txt> : null}
    </Card>
  );
}

/** On Home: events I've signed up for whose reminders have begun. */
export function SignedUpCard() {
  const { colors } = useTheme();
  const { isApproved } = useSession();
  const [now] = useState(() => new Date());
  const { data } = useAsync(() => (isApproved ? api.listEvents(now.toISOString(), new Date(now.getTime() + 60 * 86400000).toISOString()) : Promise.resolve([] as ChurchEvent[])), [isApproved], ['events']);
  const soon = (data ?? []).filter((e) => e.my_signup && e.reminders?.length && isNear(new Date(e.starts_at), e.reminders, e.remind_time, now));
  if (!soon.length) return null;
  return (
    <Card style={{ marginTop: space.md }} onPress={() => router.push(soon.length === 1 ? { pathname: '/events/[id]', params: { id: soon[0].id } } : '/events')}>
      <Row>
        <Icon name="calendar-outline" size={18} color={colors.accent} />
        <Txt variant="h3" style={{ flex: 1 }}>You’re signed up</Txt>
        <Icon name="chevron-forward" size={16} color={colors.textMuted} />
      </Row>
      {soon.slice(0, 3).map((e) => (
        <Txt key={e.id} variant="small" color={colors.text} style={{ marginTop: 2 }}>{e.title}, {formatDate(new Date(e.starts_at), { weekday: true })} · {formatTime(new Date(e.starts_at))}</Txt>
      ))}
    </Card>
  );
}

/** A bar for how much of a supply need has been promised. */
export function Progress({ value, total }: { value: number; total: number }) {
  const { colors } = useTheme();
  const pct = Math.max(0, Math.min(1, total ? value / total : 0));
  return (
    <View style={[styles.bar, { backgroundColor: colors.cardAlt }]}>
      <View style={{ width: `${pct * 100}%`, height: '100%', backgroundColor: pct >= 1 ? colors.success : colors.accent, borderRadius: radius.pill }} />
    </View>
  );
}

export const amount = (q: number, unit?: string | null) => `${q}${unit ? ` ${unit}` : ''}`;

/** Something the church needs given, for members: say what you'll bring. */
export function SupplyCard({ n }: { n: SupplyNeed }) {
  const { colors } = useTheme();
  const { can } = useSession();
  const isAdmin = can('serving');
  const mine = n.my_pledge;
  const left = n.quantity ? Math.max(0, n.quantity - (n.pledged ?? 0)) : null;
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState(mine?.quantity ?? (left ? Math.min(left, 1) || 1 : 1));
  const [note, setNote] = useState(mine?.note ?? '');
  const done = n.quantity != null && (n.pledged ?? 0) >= n.quantity;
  const run = async (fn: () => Promise<void>) => {
    await attempt(fn);
    invalidate('supplies');
  };
  return (
    <Card style={{ marginBottom: space.md }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <Txt variant="label" color={colors.accent}>{n.ministry || 'Supplies'}</Txt>
        {n.needed_by ? <Txt variant="small">Needed by {formatDate(parseLocalDate(n.needed_by), { weekday: true })}</Txt> : null}
      </Row>
      <Txt variant="h2" style={{ marginTop: 4 }}>{n.title}</Txt>
      {n.details ? <Txt variant="muted" style={{ marginTop: 4 }}>{n.details}</Txt> : null}
      {n.quantity ? (
        <View style={{ marginTop: space.sm }}>
          <Progress value={n.pledged ?? 0} total={n.quantity} />
          <Txt variant="small" style={{ marginTop: 4 }}>
            {done ? `All ${amount(n.quantity, n.unit)} promised. Thank you!` : `${n.pledged ?? 0} of ${amount(n.quantity, n.unit)} promised · ${left} still needed`}
          </Txt>
        </View>
      ) : (
        <Txt variant="small" style={{ marginTop: space.sm }}>{n.pledged ? `${amount(n.pledged, n.unit)} promised so far` : 'Any amount helps.'}</Txt>
      )}
      {n.pledges?.length ? (
        <Txt variant="small" color={colors.text} style={{ marginTop: 4 }}>
          Bringing: {n.pledges.map((p) => `${p.user_id === mine?.user_id ? 'you' : p.name} (${p.quantity}${p.received_at ? ', received' : ''})`).join(', ')}
        </Txt>
      ) : null}

      {open ? (
        <View style={[styles.ask, { backgroundColor: colors.cardAlt }]}>
          <Txt variant="h3">How many will you bring?</Txt>
          <Row style={{ marginTop: space.sm }}>
            <IconButton name="remove-circle-outline" label="Fewer" onPress={() => setQty(Math.max(1, qty - 1))} />
            <Txt variant="h2" style={{ minWidth: 40, textAlign: 'center' }}>{qty}</Txt>
            <IconButton name="add-circle-outline" label="More" onPress={() => setQty(qty + 1)} />
            {n.unit ? <Txt>{n.unit}</Txt> : null}
          </Row>
          <Field value={note} onChangeText={setNote} placeholder="A note (optional): brand, when you’ll bring it" style={{ marginTop: space.sm, marginBottom: space.sm }} />
          <Row wrap>
            <Button small icon="checkmark" title={mine ? 'Save' : 'I’ll bring it'} onPress={() => run(() => api.pledgeSupply(n.id, qty, note.trim() || null)).then(() => setOpen(false))} />
            <Button small variant="ghost" title="Cancel" onPress={() => setOpen(false)} />
          </Row>
        </View>
      ) : (
        <Row wrap style={{ marginTop: space.md }}>
          {mine ? (
            <>
              <Button small variant="secondary" icon="gift-outline" title={`You’re bringing ${amount(mine.quantity, n.unit)}${mine.received_at ? ' · received' : ''}`} disabled={!!mine.received_at} onPress={() => setOpen(true)} />
              {!mine.received_at ? (
                <Button
                  small
                  variant="ghost"
                  title="Cancel"
                  onPress={async () => {
                    if (await confirm('Take back your promise?', n.title)) run(() => api.withdrawPledge(n.id));
                  }}
                />
              ) : null}
            </>
          ) : (
            <Button small icon="gift-outline" title={done ? 'I’ll bring some anyway' : 'I’ll bring some'} variant={done ? 'secondary' : 'primary'} onPress={() => setOpen(true)} />
          )}
          {isAdmin ? <Button small variant="ghost" icon="create-outline" title="Manage" onPress={() => router.push({ pathname: '/admin/supply', params: { id: n.id } })} /> : null}
        </Row>
      )}
    </Card>
  );
}

/** Choose a member: to put on the schedule, or to give a task to. */
export function MemberPicker({ visible, title = 'Put someone on', empty = 'Someone without the app can be written in by name instead.', exclude, onPick, onClose }: { visible: boolean; title?: string; empty?: string; exclude: string[]; onPick: (p: Profile) => void; onClose: () => void }) {
  const { colors } = useTheme();
  const [q, setQ] = useState('');
  const members = useAsync(() => (visible ? api.listMembers() : Promise.resolve([] as Profile[])), [visible]);
  const list = (members.data ?? [])
    .filter((p) => p.approved && p.role !== 'guest' && !exclude.includes(p.id))
    .filter((p) => !q.trim() || p.full_name.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => a.full_name.localeCompare(b.full_name));
  return (
    <Sheet visible={visible} title={title} onClose={onClose}>
      <Field value={q} onChangeText={setQ} placeholder="Search the members" autoFocus />
      {members.loading && !members.data ? <Loading /> : null}
      {list.map((p) => (
        <Pressable
          key={p.id}
          onPress={() => {
            onPick(p);
            setQ('');
            onClose();
          }}
          style={({ pressed }) => [styles.pick, { borderBottomColor: colors.border, opacity: pressed ? 0.6 : 1 }]}>
          <Icon name="person-add-outline" size={18} color={colors.primary} />
          <Txt style={{ flex: 1 }}>{p.full_name}</Txt>
        </Pressable>
      ))}
      {members.data && !list.length ? <Txt variant="small">No one {q ? 'matches' : 'else to add'}. {empty}</Txt> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  ask: { marginTop: space.md, padding: space.md, borderRadius: radius.md },
  bar: { height: 8, borderRadius: radius.pill, overflow: 'hidden' },
  pick: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
});
