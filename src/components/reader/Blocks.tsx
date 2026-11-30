import { Text, View } from 'react-native';

import { fonts, useReaderTheme } from '@/lib/theme';

export type Block = string | { t: 'h' | 'q' | 'v' | 'sig'; text: string };

/** Renders book/devotional text blocks in the reader's font, size and colours. */
export function Blocks({ blocks }: { blocks: Block[] }) {
  const { colors, fontSize, lineHeight } = useReaderTheme();
  return (
    <View>
      {blocks.map((b, i) => {
        if (typeof b === 'string') {
          return (
            <Text key={i} selectable style={{ fontFamily: fonts.serif, fontSize, lineHeight, color: colors.text, marginBottom: fontSize * 0.9 }}>
              {b}
            </Text>
          );
        }
        switch (b.t) {
          case 'h':
            return (
              <Text key={i} selectable style={{ fontFamily: fonts.serif, fontSize: fontSize * 1.08, lineHeight: lineHeight * 1.05, fontWeight: '700', color: colors.text, marginTop: fontSize * 0.6, marginBottom: fontSize * 0.6 }}>
                {b.text}
              </Text>
            );
          case 'q':
            return (
              <Text key={i} selectable style={{ fontFamily: fonts.serif, fontSize: fontSize * 0.94, lineHeight, color: colors.text, marginBottom: fontSize * 0.9, paddingLeft: fontSize, borderLeftWidth: 2, borderLeftColor: colors.verseNum }}>
                {b.text}
              </Text>
            );
          case 'v':
            return (
              <Text key={i} selectable style={{ fontFamily: fonts.serif, fontSize, lineHeight, color: colors.text, paddingLeft: fontSize * 1.2, fontStyle: 'italic' }}>
                {b.text}
              </Text>
            );
          case 'sig':
            return (
              <Text key={i} selectable style={{ fontFamily: fonts.serif, fontSize: fontSize * 0.98, lineHeight, color: colors.muted, fontStyle: 'italic', textAlign: 'center', marginVertical: fontSize * 0.8, paddingHorizontal: fontSize }}>
                {b.text}
              </Text>
            );
          default:
            return null;
        }
      })}
    </View>
  );
}
