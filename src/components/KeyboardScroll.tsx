/**
 * A ScrollView that keeps the box you're typing in above the keyboard.
 *
 * On Android the app is drawn edge to edge (Expo SDK 54 and later), so the screen no longer
 * shrinks when the keyboard opens: without this, the keyboard covers the lower boxes and the
 * page can't scroll far enough to show them. react-native-keyboard-controller (with its
 * KeyboardProvider in src/app/_layout.tsx) scrolls the box being typed in, and the caret as it
 * moves down, into view on Android and iOS. Browsers do this themselves.
 */
import { Platform, ScrollView, type ScrollViewProps } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

export function KeyboardScroll(props: ScrollViewProps) {
  if (Platform.OS === 'web') return <ScrollView {...props} />;
  return <KeyboardAwareScrollView bottomOffset={32} {...props} />;
}
