import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, RefreshControl, StyleSheet, Switch, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { KeyboardScroll } from './KeyboardScroll';

import { fonts, radius, space, useTheme } from '@/lib/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];
export const Icon = Ionicons;

export const MAX_WIDTH = 760;

export function Screen({
  children, scroll = true, padded = true, refreshing, onRefresh, style,
}: { children: ReactNode; scroll?: boolean; padded?: boolean; refreshing?: boolean; onRefresh?: () => void; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const inner = <View style={[styles.inner, padded && styles.padded, style]}>{children}</View>;
  if (!scroll) return <View style={[{ flex: 1, backgroundColor: colors.background }]}>{inner}</View>;
  return (
    <KeyboardScroll
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ paddingBottom: space.xxl * 2 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} /> : undefined}>
      {inner}
    </KeyboardScroll>
  );
}

type TxtVariant = 'display' | 'title' | 'h2' | 'h3' | 'body' | 'muted' | 'small' | 'label' | 'serif';
export function Txt({
  children, variant = 'body', style, color, numberOfLines, selectable,
}: { children: ReactNode; variant?: TxtVariant; style?: StyleProp<TextStyle>; color?: string; numberOfLines?: number; selectable?: boolean }) {
  const { colors } = useTheme();
  const v: Record<TxtVariant, TextStyle> = {
    display: { fontFamily: fonts.serif, fontSize: 30, fontWeight: '600', color: colors.text, letterSpacing: -0.3 },
    title: { fontFamily: fonts.serif, fontSize: 24, fontWeight: '600', color: colors.text },
    h2: { fontSize: 19, fontWeight: '700', color: colors.text },
    h3: { fontSize: 16, fontWeight: '600', color: colors.text },
    body: { fontSize: 16, color: colors.text, lineHeight: 23 },
    muted: { fontSize: 15, color: colors.textMuted, lineHeight: 21 },
    small: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },
    label: { fontSize: 12, fontWeight: '700', color: colors.textMuted, letterSpacing: 0.8, textTransform: 'uppercase' },
    serif: { fontFamily: fonts.serif, fontSize: 18, color: colors.text, lineHeight: 28 },
  };
  return (
    <Text style={[v[variant], color ? { color } : null, style]} numberOfLines={numberOfLines} selectable={selectable}>
      {children}
    </Text>
  );
}

export function Card({ children, style, onPress, accent }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; accent?: boolean }) {
  const { colors } = useTheme();
  const base = [styles.card, { backgroundColor: accent ? colors.primary : colors.card, borderColor: accent ? colors.primary : colors.border }, style];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [base, pressed && { opacity: 0.85 }]}>
      {children}
    </Pressable>
  );
}

export function Button({
  title, onPress, variant = 'primary', icon, disabled, loading, small, style,
}: {
  title: string; onPress?: () => void; variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; icon?: IconName;
  disabled?: boolean; loading?: boolean; small?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const bg = { primary: colors.primary, secondary: colors.cardAlt, ghost: 'transparent', danger: colors.danger }[variant];
  const fg = { primary: colors.primaryText, secondary: colors.text, ghost: colors.primary, danger: '#fff' }[variant];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button, small && styles.buttonSmall, { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }, style,
      ]}>
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={small ? 16 : 18} color={fg} /> : null}
      <Text style={{ color: fg, fontWeight: '600', fontSize: small ? 14 : 16 }}>{title}</Text>
    </Pressable>
  );
}

export function IconButton({ name, onPress, color, size = 22, label }: { name: IconName; onPress?: () => void; color?: string; size?: number; label: string }) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityLabel={label} accessibilityRole="button" hitSlop={10} onPress={onPress} style={({ pressed }) => [{ padding: 6, opacity: pressed ? 0.6 : 1 }]}>
      <Ionicons name={name} size={size} color={color ?? colors.text} />
    </Pressable>
  );
}

export function ListItem({
  title, subtitle, icon, iconColor, right, onPress, last, badge,
}: { title: string; subtitle?: string | null; icon?: IconName; iconColor?: string; right?: ReactNode; onPress?: () => void; last?: boolean; badge?: number }) {
  const { colors } = useTheme();
  const line = [styles.listItem, { borderBottomColor: colors.border, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth }];
  const inside = (
    <>
      {icon ? (
        <View style={[styles.listIcon, { backgroundColor: (iconColor ?? colors.primary) + '1A' }]}>
          <Ionicons name={icon} size={19} color={iconColor ?? colors.primary} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <Txt variant="h3" numberOfLines={2}>{title}</Txt>
        {subtitle ? <Txt variant="small" numberOfLines={2}>{subtitle}</Txt> : null}
      </View>
      {badge ? (
        <View style={[styles.badge, { backgroundColor: colors.accent }]}>
          <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>{badge}</Text>
        </View>
      ) : null}
      {right}
      {onPress && !right ? <Ionicons name="chevron-forward" size={18} color={colors.textMuted} /> : null}
    </>
  );
  // A row with nothing to open isn't a disabled button: any button inside it would seem disabled too.
  if (!onPress) return <View style={line}>{inside}</View>;
  return <Pressable onPress={onPress} style={({ pressed }) => [line, { backgroundColor: pressed ? colors.cardAlt : 'transparent' }]}>{inside}</Pressable>;
}

export function Section({ title, children, action, style }: { title?: string; children: ReactNode; action?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ marginTop: space.xl }, style]}>
      {title ? (
        <View style={styles.sectionHeader}>
          <Txt variant="label">{title}</Txt>
          {action}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** A section whose heading opens and closes it. `always` stays in view when it is closed. */
export function FoldSection({ title, open, onToggle, always, children }: { title: string; open: boolean; onToggle: () => void; always?: ReactNode; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={{ marginTop: open ? space.lg : space.sm }}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        style={({ pressed }) => [styles.fold, { backgroundColor: open ? 'transparent' : colors.card, borderColor: open ? 'transparent' : colors.border, opacity: pressed ? 0.6 : 1 }]}>
        <Txt variant="label" style={{ flex: 1 }}>{title}</Txt>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
      </Pressable>
      {always}
      {open ? children : null}
    </View>
  );
}

export function Group({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return <View style={[styles.group, { backgroundColor: colors.card, borderColor: colors.border }, style]}>{children}</View>;
}

export function Field({ label, hint, style, ...props }: TextInputProps & { label?: string; hint?: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ marginBottom: space.lg }}>
      {label ? <Txt variant="label" style={{ marginBottom: 6 }}>{label}</Txt> : null}
      <TextInput
        placeholderTextColor={colors.textMuted}
        {...props}
        style={[styles.input, { color: colors.text, backgroundColor: colors.card, borderColor: colors.border }, props.multiline && { minHeight: 110, textAlignVertical: 'top' }, style]}
      />
      {hint ? <Txt variant="small" style={{ marginTop: 4 }}>{hint}</Txt> : null}
    </View>
  );
}

export function ToggleRow({ label, value, onChange, hint, last }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string; last?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.listItem, { borderBottomColor: colors.border, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth }]}>
      <View style={{ flex: 1 }}>
        <Txt variant="h3">{label}</Txt>
        {hint ? <Txt variant="small">{hint}</Txt> : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.primary, false: colors.border }} />
    </View>
  );
}

export function Segmented<T extends string>({ options, value, onChange, style }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.segmented, { backgroundColor: colors.cardAlt }, style]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => onChange(o.value)} style={[styles.segment, on && { backgroundColor: colors.card, shadowOpacity: 0.08 }]}>
            <Text style={{ color: on ? colors.text : colors.textMuted, fontWeight: on ? '700' : '500', fontSize: 14 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chip({ label, selected, onPress, icon }: { label: string; selected?: boolean; onPress?: () => void; icon?: IconName }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} style={[styles.chip, { backgroundColor: selected ? colors.primary : colors.card, borderColor: selected ? colors.primary : colors.border }]}>
      {icon ? <Ionicons name={icon} size={14} color={selected ? colors.primaryText : colors.text} /> : null}
      <Text style={{ color: selected ? colors.primaryText : colors.text, fontSize: 14, fontWeight: '500' }}>{label}</Text>
    </Pressable>
  );
}

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const { colors } = useTheme();
  const initials = name.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
  const hues = ['#1E3A5F', '#7A5C2E', '#2E6B5A', '#6B2E4F', '#3E4C8A', '#8A4B2E'];
  const bg = hues[name.split('').reduce((n, c) => n + c.charCodeAt(0), 0) % hues.length];
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#fff', fontWeight: '700', fontSize: size * 0.38 }}>{initials}</Text>
      <View style={{ position: 'absolute', inset: 0, borderRadius: size / 2, borderWidth: 1, borderColor: colors.border, opacity: 0.4 }} />
    </View>
  );
}

export function Empty({ icon = 'leaf-outline', title, message, action }: { icon?: IconName; title: string; message?: string; action?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={styles.empty}>
      <Ionicons name={icon} size={40} color={colors.accent} />
      <Txt variant="h3" style={{ marginTop: space.md, textAlign: 'center' }}>{title}</Txt>
      {message ? <Txt variant="muted" style={{ textAlign: 'center', marginTop: 4 }}>{message}</Txt> : null}
      {action ? <View style={{ marginTop: space.lg }}>{action}</View> : null}
    </View>
  );
}

export function Loading() {
  const { colors } = useTheme();
  return (
    <View style={{ padding: space.xxl, alignItems: 'center' }}>
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.note, { backgroundColor: colors.danger + '18', borderColor: colors.danger + '55' }]}>
      <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
      <Txt variant="small" color={colors.text} style={{ flex: 1 }}>{message}</Txt>
      {onRetry ? <Button title="Retry" variant="ghost" small onPress={onRetry} /> : null}
    </View>
  );
}

export function Note({ children, icon = 'information-circle-outline' }: { children: ReactNode; icon?: IconName }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.note, { backgroundColor: colors.accent + '18', borderColor: colors.accent + '55' }]}>
      <Ionicons name={icon} size={18} color={colors.accent} />
      <Txt variant="small" color={colors.text} style={{ flex: 1 }}>{children}</Txt>
    </View>
  );
}

export function Row({ children, gap = space.sm, style, wrap }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle>; wrap?: boolean }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap, flexWrap: wrap ? 'wrap' : 'nowrap' }, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  inner: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' },
  padded: { padding: space.lg },
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.lg },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 13, paddingHorizontal: 18, borderRadius: radius.md },
  buttonSmall: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: radius.sm },
  listItem: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 13, paddingHorizontal: space.lg },
  listIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  fold: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: space.lg, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space.sm, paddingHorizontal: 4 },
  group: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  input: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  segmented: { flexDirection: 'row', borderRadius: radius.md, padding: 3 },
  segment: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.sm, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowRadius: 2, shadowOpacity: 0 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.pill, borderWidth: 1 },
  empty: { alignItems: 'center', padding: space.xxl },
  note: { flexDirection: 'row', gap: space.sm, alignItems: 'center', padding: space.md, borderRadius: radius.md, borderWidth: 1, marginVertical: space.sm },
});
