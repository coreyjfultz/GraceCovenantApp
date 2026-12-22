/** A translation's copyright notice, with the publisher's address as a link (Lockman's license asks for one). */
import { Linking, Text, type StyleProp, type TextStyle } from 'react-native';

import { useTheme } from '@/lib/theme';

export function BibleNotice({ text, style }: { text?: string; style?: StyleProp<TextStyle> }) {
  const { colors } = useTheme();
  if (!text) return null;
  return (
    <Text style={[{ color: colors.textMuted, fontSize: 11, lineHeight: 16 }, style]}>
      {text.split(/((?:https:\/\/)?www\.Lockman\.org)/).map((part, i) =>
        /Lockman\.org$/.test(part) && !part.includes(' ') ? (
          <Text key={i} style={{ textDecorationLine: 'underline' }} onPress={() => Linking.openURL('https://www.lockman.org')} accessibilityRole="link">
            {part}
          </Text>
        ) : (
          part
        ),
      )}
    </Text>
  );
}
