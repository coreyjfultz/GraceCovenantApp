import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { radius, space, useTheme } from '@/lib/theme';

import { Icon, Txt, type IconName } from './ui';

export type SheetAction = { label: string; icon: IconName; onPress: () => void; destructive?: boolean };

/** A short list of choices that slides up from the bottom (press-and-hold menus and the like). */
export function ActionSheet({ visible, title, message, actions, onClose }: { visible: boolean; title?: string; message?: string; actions: SheetAction[]; onClose: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { backgroundColor: colors.card, paddingBottom: insets.bottom + space.md }]}>
        {title ? <Txt variant="h3" style={{ marginBottom: message ? 2 : space.sm }}>{title}</Txt> : null}
        {message ? <Txt variant="small" style={{ marginBottom: space.sm }} numberOfLines={4}>{message}</Txt> : null}
        {actions.map((a, i) => (
          <Pressable
            key={a.label}
            accessibilityRole="button"
            onPress={() => {
              onClose();
              // An iPhone won't show a dialog or another sheet until this one has finished closing.
              setTimeout(a.onPress, Platform.OS === 'ios' ? 450 : 0);
            }}
            style={({ pressed }) => [styles.row, { borderTopColor: colors.border, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, backgroundColor: pressed ? colors.cardAlt : 'transparent' }]}
          >
            <Icon name={a.icon} size={20} color={a.destructive ? colors.danger : colors.primary} />
            <Txt style={{ color: a.destructive ? colors.danger : colors.text, fontSize: 16 }}>{a.label}</Txt>
          </Pressable>
        ))}
        <Pressable accessibilityRole="button" onPress={onClose} style={({ pressed }) => [styles.cancel, { backgroundColor: pressed ? colors.cardAlt : colors.background }]}>
          <Txt style={{ fontWeight: '600', fontSize: 16 }}>Cancel</Txt>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: space.lg, paddingTop: space.lg, width: '100%', maxWidth: 560, alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 14, paddingHorizontal: 4 },
  cancel: { marginTop: space.sm, alignItems: 'center', paddingVertical: 13, borderRadius: radius.md },
});
