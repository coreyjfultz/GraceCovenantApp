import { Image } from 'expo-image';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Allowed, MemberGate } from '@/components/MemberGate';
import { Button, Icon, IconButton, Row, Screen, Txt, type IconName } from '@/components/ui';
import type { Permission } from '@/lib/data';
import { attempt } from '@/lib/dialogs';
import { finance, offered, PERS, perOf, signedUsd, usd, type Category, type Invoice, type Per, type PickedFile, type Place, type Tx } from '@/lib/finance';
import { photographInvoice, pickInvoice } from '@/lib/finance/files';
import { formatDate, formatLongDate, MONTHS, parseLocalDate } from '@/lib/format';
import { radius, space, useTheme } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

/** A Finances page: for pastors, and people with a role that allows it. */
export function FinanceScreen({ children, to = 'finance', maxWidth }: { children: ReactNode; to?: Permission; maxWidth?: number }) {
  return (
    <Screen onRefresh={() => invalidate('finance')} style={maxWidth ? { maxWidth } : undefined}>
      <MemberGate what="the finances">
        <Allowed to={to}>{children}</Allowed>
      </MemberGate>
    </Screen>
  );
}

/** ‹ December 2026 › */
export function Stepper({ label, onStep, canNext = true }: { label: string; onStep: (by: number) => void; canNext?: boolean }) {
  const { colors } = useTheme();
  return (
    <Row style={{ justifyContent: 'center' }}>
      <IconButton name="chevron-back" label="Earlier" onPress={() => onStep(-1)} />
      <Txt variant="h2" style={{ minWidth: 170, flexShrink: 1, textAlign: 'center' }}>{label}</Txt>
      <IconButton name="chevron-forward" label="Later" color={canNext ? colors.text : colors.border} onPress={canNext ? () => onStep(1) : undefined} />
    </Row>
  );
}
export const monthLabel = (year: number, month: number) => `${MONTHS[month - 1]} ${year}`;
export const monthRange = (year: number, month: number) => {
  const p = String(month).padStart(2, '0');
  return { from: `${year}-${p}-01`, to: `${year}-${p}-${new Date(year, month, 0).getDate()}` };
};

export function Stat({ label, value, icon, color }: { label: string; value: string; icon?: IconName; color?: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.stat, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Row gap={4}>
        {icon ? <Icon name={icon} size={14} color={color ?? colors.textMuted} /> : null}
        <Txt variant="small">{label}</Txt>
      </Row>
      <Txt variant="h2" numberOfLines={1} style={{ marginTop: 2 }}>{value}</Txt>
    </View>
  );
}

/** How much of an amount is used: one color, and red (always with words beside it) when over. */
export function Meter({ value, of, over, label }: { value: number; of: number; over?: boolean; label: string }) {
  const { colors } = useTheme();
  const part = of > 0 ? Math.max(0, Math.min(1, value / of)) : 0;
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(part * 100), text: `${usd(value)} of ${usd(of)}` }}
      style={[styles.track, { backgroundColor: colors.cardAlt }]}>
      <View style={{ width: `${part * 100}%`, height: '100%', borderRadius: 4, backgroundColor: over ? colors.danger : colors.primary }} />
    </View>
  );
}

export const TX_DRAG = 'application/x-grace-transaction';

/** One transaction. On a computer it can be dragged onto a category. */
export function TxRow({ t, category, account, onSort, drag, last }: { t: Tx; category?: string; account?: string; onSort?: () => void; drag?: boolean; last?: boolean }) {
  const { colors } = useTheme();
  const ref = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    const el = ref.current as unknown as HTMLElement | null;
    if (Platform.OS !== 'web' || !drag || !el?.addEventListener) return;
    el.setAttribute('draggable', 'true');
    el.style.cursor = 'grab';
    const start = (e: DragEvent) => {
      e.dataTransfer?.setData(TX_DRAG, t.id);
      e.dataTransfer?.setData('text/plain', `${t.payee} ${signedUsd(t.amount)}`);
      if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
      el.style.opacity = '0.4';
    };
    const end = () => (el.style.opacity = '');
    el.addEventListener('dragstart', start);
    el.addEventListener('dragend', end);
    return () => {
      el.removeEventListener('dragstart', start);
      el.removeEventListener('dragend', end);
      el.removeAttribute('draggable');
      el.style.cursor = '';
      el.style.opacity = '';
    };
  }, [drag, t.id, t.payee, t.amount]);
  const where = t.transfer ? 'Transfer' : category;
  return (
    <View ref={ref} style={[styles.row, { borderBottomColor: colors.border, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth }]}>
      {drag ? <Icon name="reorder-two-outline" size={18} color={colors.textMuted} /> : null}
      <Pressable style={{ flex: 1, gap: 2 }} onPress={() => router.push({ pathname: '/finance/[id]', params: { id: t.id } })}>
        <Txt variant="h3" numberOfLines={1}>{t.payee || (t.amount > 0 ? 'Money in' : 'Money out')}</Txt>
        <Txt variant="small" numberOfLines={1}>{[formatDate(parseLocalDate(t.date)), account, t.pending ? 'pending' : ''].filter(Boolean).join(' · ')}</Txt>
      </Pressable>
      <View style={{ alignItems: 'flex-end', gap: 4, maxWidth: '48%' }}>
        <Row gap={6}>
          {t.invoices ? <Icon name="document-attach-outline" size={15} color={colors.accent} accessibilityLabel="Has an invoice" /> : null}
          <Txt variant="h3" color={t.amount > 0 ? colors.success : colors.text}>{signedUsd(t.amount)}</Txt>
        </Row>
        {onSort ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={where ? `In ${where}. Change` : `Put ${t.payee} in a category`}
            hitSlop={6}
            onPress={onSort}
            style={[styles.tag, { borderColor: where ? colors.border : colors.primary, backgroundColor: where ? 'transparent' : colors.primary + '14' }]}>
            <Txt variant="small" color={where ? colors.textMuted : colors.primary} numberOfLines={1} style={{ fontWeight: '600', flexShrink: 1 }}>{where ?? 'Choose'}</Txt>
            <Icon name="chevron-down" size={12} color={where ? colors.textMuted : colors.primary} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** Somewhere a transaction can be dropped (on a computer), or clicked to see what's in it. */
export function DropTile({ name, detail, icon, inside, onDrop, onPress }: { name: string; detail?: string; icon?: IconName; /** A subcategory. */ inside?: boolean; onDrop: (id: string) => void; onPress?: () => void }) {
  const { colors } = useTheme();
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [over, setOver] = useState(false);
  const latest = useRef(onDrop);
  useEffect(() => {
    latest.current = onDrop;
  });
  useEffect(() => {
    const el = ref.current as unknown as HTMLElement | null;
    if (Platform.OS !== 'web' || !el?.addEventListener) return;
    const ours = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes(TX_DRAG);
    const on = (e: DragEvent) => {
      if (!ours(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      setOver(true);
    };
    const off = (e: DragEvent) => {
      if (!el.contains(e.relatedTarget as Node | null)) setOver(false);
    };
    const drop = (e: DragEvent) => {
      if (!ours(e)) return;
      e.preventDefault();
      setOver(false);
      const id = e.dataTransfer?.getData(TX_DRAG);
      if (id) latest.current(id);
    };
    el.addEventListener('dragover', on);
    el.addEventListener('dragleave', off);
    el.addEventListener('drop', drop);
    return () => {
      el.removeEventListener('dragover', on);
      el.removeEventListener('dragleave', off);
      el.removeEventListener('drop', drop);
    };
  }, []);
  return (
    <View ref={ref} style={[styles.tile, inside && { marginLeft: space.lg, paddingVertical: 6 }, { borderColor: over ? colors.primary : colors.border, backgroundColor: over ? colors.primary + '22' : colors.card, borderStyle: over ? 'solid' : 'dashed' }]}>
      <Pressable onPress={onPress} disabled={!onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {icon ? <Icon name={icon} size={16} color={colors.textMuted} /> : null}
        <Txt variant="small" color={colors.text} numberOfLines={1} style={{ flex: 1, fontWeight: '600' }}>{name}</Txt>
        {detail ? <Txt variant="small">{detail}</Txt> : null}
      </Pressable>
    </View>
  );
}

/** Choices that come up from the bottom of the screen. */
function Sheet({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { backgroundColor: colors.card, paddingBottom: insets.bottom + space.md }]}>
        <Row>
          <Txt variant="h3" style={{ flex: 1 }} numberOfLines={2}>{title}</Txt>
          <IconButton name="close" label="Close" onPress={onClose} />
        </Row>
        <ScrollView>{children}</ScrollView>
      </View>
    </Modal>
  );
}

/** How often a budgeted amount comes: monthly, annual… */
export function PerPicker({ name, value, onChange }: { name: string; value: Per; onChange: (p: Per) => void }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`${name}: ${perOf(value).label}. Change how often`} onPress={() => setOpen(true)} style={[styles.per, { borderColor: colors.border }]}>
        <Txt variant="small" color={colors.text} style={{ flex: 1, fontWeight: '600' }}>{perOf(value).label}</Txt>
        <Icon name="chevron-down" size={14} color={colors.textMuted} />
      </Pressable>
      <Sheet visible={open} title={`How often: ${name}`} onClose={() => setOpen(false)}>
        {PERS.map((p) => (
          <Pressable key={p.value} accessibilityRole="button" onPress={() => { setOpen(false); onChange(p.value); }} style={({ pressed }) => [styles.option, { borderTopColor: colors.border, backgroundColor: pressed ? colors.cardAlt : 'transparent' }]}>
            <Icon name={p.value === value ? 'radio-button-on' : 'radio-button-off'} size={18} color={colors.primary} />
            <Txt>{p.label}</Txt>
          </Pressable>
        ))}
      </Sheet>
    </>
  );
}

/** Choose where a transaction goes. */
export function PlacePicker({ visible, title, categories, moneyIn, transfer = true, onPick, onClose, canClear }: { visible: boolean; title: string; categories: Category[]; moneyIn: boolean; transfer?: boolean; onPick: (p: Place) => void; onClose: () => void; canClear?: boolean }) {
  const { colors } = useTheme();
  const groups: [string, Category[]][] = [['Money in', offered(categories, 'income')], ['Money out', offered(categories, 'expense')]];
  if (!moneyIn) groups.reverse();
  const pick = (p: Place) => {
    onClose();
    onPick(p);
  };
  const line = (key: string, label: string, icon: IconName, p: Place, inside = false) => (
    <Pressable key={key} accessibilityRole="button" onPress={() => pick(p)} style={({ pressed }) => [styles.option, inside && { paddingLeft: space.xl }, { borderTopColor: colors.border, backgroundColor: pressed ? colors.cardAlt : 'transparent' }]}>
      <Icon name={icon} size={18} color={colors.primary} />
      <Txt>{label}</Txt>
    </Pressable>
  );
  return (
    <Sheet visible={visible} title={title} onClose={onClose}>
      {groups.map(([label, cs]) => (
        <View key={label} style={{ marginTop: space.md }}>
          <Txt variant="label" style={{ marginBottom: 4 }}>{label}</Txt>
          {cs.map((c) => line(c.id, c.name, c.parent_id ? 'return-down-forward-outline' : 'pricetag-outline', { category_id: c.id }, !!c.parent_id))}
        </View>
      ))}
      <View style={{ marginTop: space.md }}>
        {transfer ? line('transfer', 'Not counted: between our own accounts (paying the card)', 'swap-horizontal-outline', { transfer: true }) : null}
        {canClear ? line('none', transfer ? 'Back to “to sort”' : 'No category', 'arrow-undo-outline', null) : null}
      </View>
    </Sheet>
  );
}

/** The picture of an invoice, or a button to open its PDF. */
export function InvoiceFile({ i }: { i: Invoice }) {
  const { colors } = useTheme();
  const url = useAsync(() => (i.path ? finance.fileUrl(i.path) : Promise.resolve(null)), [i.path]);
  if (!i.path) return i.name ? <Txt variant="small">{i.name}</Txt> : null;
  if (url.error) return <Txt variant="small" color={colors.danger}>{url.error}</Txt>;
  if (!url.data) return <Txt variant="small">Getting the file…</Txt>;
  const u = url.data;
  const open = () => WebBrowser.openBrowserAsync(u).catch(() => {});
  return (
    <View style={{ gap: space.sm }}>
      {i.mime.startsWith('image/') ? (
        <Pressable onPress={open} accessibilityRole="imagebutton" accessibilityLabel={`Open ${i.name}`}>
          <Image source={{ uri: u }} contentFit="contain" style={{ width: '100%', height: 260, borderRadius: radius.md, backgroundColor: colors.cardAlt }} />
        </Pressable>
      ) : null}
      <Button small variant="secondary" icon="document-text-outline" title={`Open ${i.name || 'the file'}`} style={{ alignSelf: 'flex-start' }} onPress={open} />
    </View>
  );
}

/** Choose a PDF or picture, or (on a phone) take a photo. */
export function FileButtons({ onFile, verb = 'Add' }: { onFile: (f: PickedFile) => void; verb?: string }) {
  const [busy, setBusy] = useState(false);
  const get = async (from: () => Promise<PickedFile | null>) => {
    setBusy(true);
    const f = await attempt(from);
    setBusy(false);
    if (f) onFile(f);
  };
  return (
    <Row wrap>
      <Button small variant="secondary" icon="attach-outline" title={`${verb} a PDF or picture`} disabled={busy} onPress={() => get(pickInvoice)} />
      {Platform.OS !== 'web' ? <Button small variant="secondary" icon="camera-outline" title="Take a photo" disabled={busy} onPress={() => get(photographInvoice)} /> : null}
    </Row>
  );
}

export const dayHint = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? formatLongDate(parseLocalDate(d)) : 'YYYY-MM-DD');

const styles = StyleSheet.create({
  stat: { flex: 1, minWidth: 100, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, padding: space.md },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 10, paddingHorizontal: space.md },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 3, maxWidth: '100%' },
  per: { flexDirection: 'row', alignItems: 'center', gap: 4, width: 140, borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 10 },
  tile: { borderWidth: 1.5, borderRadius: radius.sm, paddingVertical: 9, paddingHorizontal: space.md, marginBottom: 6 },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: space.lg, paddingTop: space.lg, width: '100%', maxWidth: 560, maxHeight: '80%', alignSelf: 'center' },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
});
