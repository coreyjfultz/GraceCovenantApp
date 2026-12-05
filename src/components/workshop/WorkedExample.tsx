/**
 * The workbook's Romans 8:28 worked example for a step (src/lib/workshop/examples.ts, taken from
 * docs/sermon-workbook/workbook.html). The step screen shows it beside your work in place of the
 * tools; elsewhere it opens over the page.
 */
import { Fragment } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton, Txt } from '@/components/ui';
import { radius, space, useTheme } from '@/lib/theme';
import { EXAMPLES, type ExampleBlock } from '@/lib/workshop/examples';
import { getStep } from '@/lib/workshop/workbook';

export const hasExample = (n: number) => !!EXAMPLES[n]?.length;

export function WorkedExample({ n, onClose }: { n: number; onClose?: () => void }) {
  const { colors } = useTheme();
  const blocks = EXAMPLES[n] ?? [];
  return (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.sm }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt variant="label" color={colors.accent}>Worked example · Step {n}</Txt>
          <Txt variant="h3">Romans 8:28: {getStep(n)?.title}</Txt>
        </View>
        {onClose ? <IconButton name="close" label="Close the worked example" onPress={onClose} /> : null}
      </View>
      <Txt variant="small">The workbook carries Romans 8:28 through every step. It shows how the step is done, not what your text must say.</Txt>
      {blocks.map((b, i) => (
        <Block key={i} b={b} />
      ))}
    </View>
  );
}

/** The worked example over the page (beside a book, or on a narrow screen). */
export function WorkedExampleModal({ n, onClose }: { n: number; onClose: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.backdrop, { paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.lg }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.modal, { backgroundColor: colors.background, borderColor: colors.border }]}>
          <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: space.xl }}>
            <WorkedExample n={n} onClose={onClose} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Block({ b }: { b: ExampleBlock }) {
  const { colors } = useTheme();
  switch (b.t) {
    case 'p':
      return <Rich text={b.text} />;
    case 'h':
      return <Txt variant="h3">{plain(b.text)}</Txt>;
    case 'li':
      return (
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Txt style={styles.body} color={colors.textMuted}>{b.n ? `${b.n}.` : '•'}</Txt>
          <View style={{ flex: 1 }}>
            <Rich text={b.text} />
          </View>
        </View>
      );
    case 'table':
      // Rows as entries (fits a phone): the first cell as the heading, the rest under their column names.
      return (
        <View style={[styles.table, { borderColor: colors.border }]}>
          {b.rows.map((row, i) => (
            <View key={i} style={[styles.row, { borderColor: colors.border, borderTopWidth: i ? StyleSheet.hairlineWidth : 0 }]}>
              <Rich text={row[0].includes('**') ? row[0] : `**${row[0]}**`} />
              {row.slice(1).map((cell, j) => (
                <Fragment key={j}>
                  {b.head.length > 2 && b.head[j + 1] ? <Txt variant="label" style={{ marginTop: 4 }}>{plain(b.head[j + 1])}</Txt> : null}
                  <Rich text={cell} />
                </Fragment>
              ))}
            </View>
          ))}
        </View>
      );
    case 'box': {
      const edge = b.kind === 'doctrine' ? colors.accent : b.kind === 'guard' ? colors.danger : colors.primary;
      return (
        <View style={[styles.box, { backgroundColor: colors.card, borderColor: colors.border, borderLeftColor: edge }]}>
          {b.label ? <Txt variant="h3">{plain(b.label)}</Txt> : null}
          {b.blocks.map((x, i) => (
            <Block key={i} b={x} />
          ))}
        </View>
      );
    }
  }
}

const plain = (s: string) => s.replace(/\*\*/g, '');

/** Text with **bold** runs. Selectable, to copy and clip. */
function Rich({ text }: { text: string }) {
  const parts = text.split(/\*\*(.+?)\*\*/gs);
  return (
    <Txt style={styles.body} selectable>
      {parts.map((p, i) =>
        i % 2 ? (
          <Txt key={i} style={[styles.body, { fontWeight: '700' }]}>{p}</Txt>
        ) : (
          p
        ),
      )}
    </Txt>
  );
}

const styles = StyleSheet.create({
  body: { fontSize: 15, lineHeight: 22 },
  table: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, overflow: 'hidden' },
  row: { padding: space.md, gap: 4 },
  box: { gap: space.sm, padding: space.md, borderWidth: StyleSheet.hairlineWidth, borderLeftWidth: 4, borderRadius: radius.md },
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg, backgroundColor: 'rgba(0,0,0,0.4)' },
  modal: { width: '100%', maxWidth: 760, maxHeight: '100%', borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
});
