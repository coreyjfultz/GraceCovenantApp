import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MemberGate } from '@/components/MemberGate';
import { Button, Empty, Icon, IconButton, Loading, Txt } from '@/components/ui';
import { api, type Message } from '@/lib/data';
import { attempt } from '@/lib/dialogs';
import { formatDate, formatTime, sameDay } from '@/lib/format';
import { useSession } from '@/lib/session';
import { radius, space, useTheme } from '@/lib/theme';
import { invalidate, useAsync } from '@/lib/useAsync';

export default function ChatScreen() {
  return (
    <MemberGate what="messaging">
      <Chat />
    </MemberGate>
  );
}

function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { profile } = useSession();
  const conv = useAsync(() => api.getConversation(id), [id], ['chat']);
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const listRef = useRef<FlatList<Message>>(null);

  useEffect(() => {
    let alive = true;
    api.listMessages(id).then((m) => alive && setMessages(m)).catch(() => alive && setMessages([]));
    api.markRead(id).catch(() => {});
    const unsub = api.subscribeMessages(id, (m) => {
      setMessages((prev) => (prev?.some((x) => x.id === m.id) ? prev : [...(prev ?? []), m]));
      api.markRead(id).catch(() => {});
    });
    return () => {
      alive = false;
      unsub();
      invalidate('chat');
    };
  }, [id]);

  useEffect(() => {
    if (messages?.length) setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 50);
  }, [messages?.length]);

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setSending(true);
    setText('');
    await attempt(() => api.sendMessage(id, body));
    setSending(false);
  };

  const c = conv.data;
  if (conv.loading && !c) return <Loading />;
  if (!c) return <Empty title="Conversation not found" />;

  if (c.kind === 'group' && !c.is_member) {
    return (
      <Empty
        icon="people-outline"
        title={c.name}
        message={c.description ?? 'Join this group to read and send messages.'}
        action={<Button title="Join group" onPress={async () => { await attempt(() => api.joinGroup(id)); conv.reload(); invalidate('chat'); }} />}
      />
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
      <Stack.Screen
        options={{
          title: c.name,
          headerRight: () => (c.kind === 'group' ? <IconButton name="information-circle-outline" label="Group info" color={colors.primary} onPress={() => router.push({ pathname: '/chat/info/[id]', params: { id } })} /> : null),
        }}
      />
      {!messages ? <Loading /> : null}
      <FlatList
        ref={listRef}
        data={messages ?? []}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ padding: space.md, gap: 6, maxWidth: 760, width: '100%', alignSelf: 'center', flexGrow: 1 }}
        ListEmptyComponent={messages ? <Empty icon="chatbubbles-outline" title="Say hello" message={c.kind === 'group' ? c.description ?? undefined : undefined} /> : undefined}
        renderItem={({ item, index }) => {
          const mine = item.sender_id === profile?.id;
          const prev = messages?.[index - 1];
          const d = new Date(item.created_at);
          const newDay = !prev || !sameDay(new Date(prev.created_at), d);
          const showName = c.kind === 'group' && !mine && (newDay || prev?.sender_id !== item.sender_id);
          return (
            <View>
              {newDay ? <Txt variant="small" style={{ textAlign: 'center', marginVertical: space.sm }}>{formatDate(d, { weekday: true })}</Txt> : null}
              <View style={[styles.bubbleRow, { justifyContent: mine ? 'flex-end' : 'flex-start' }]}>
                <View style={[styles.bubble, mine ? { backgroundColor: colors.primary, borderBottomRightRadius: 4 } : { backgroundColor: colors.card, borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth, borderBottomLeftRadius: 4 }]}>
                  {showName ? <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 13, marginBottom: 2 }}>{item.sender_name}</Text> : null}
                  <Text selectable style={{ color: mine ? colors.primaryText : colors.text, fontSize: 16, lineHeight: 22 }}>{item.body}</Text>
                  <Text style={{ color: mine ? colors.primaryText : colors.textMuted, opacity: 0.75, fontSize: 11, marginTop: 2, alignSelf: 'flex-end' }}>{formatTime(d)}</Text>
                </View>
              </View>
            </View>
          );
        }}
      />
      <View style={[styles.composer, { backgroundColor: colors.card, borderTopColor: colors.border, paddingBottom: insets.bottom + 8 }]}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Message"
          placeholderTextColor={colors.textMuted}
          multiline
          maxLength={4000}
          style={[styles.input, { color: colors.text, backgroundColor: colors.background, borderColor: colors.border }]}
          onKeyPress={(e) => {
            // Enter sends on the web; Shift+Enter makes a new line.
            const ne = e.nativeEvent as unknown as { key: string; shiftKey?: boolean };
            if (Platform.OS === 'web' && ne.key === 'Enter' && !ne.shiftKey) {
              (e as unknown as { preventDefault: () => void }).preventDefault();
              send();
            }
          }}
        />
        <Pressable onPress={send} disabled={!text.trim() || sending} style={[styles.send, { backgroundColor: text.trim() ? colors.primary : colors.border }]} accessibilityLabel="Send">
          <Icon name="arrow-up" size={20} color={colors.primaryText} />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  bubbleRow: { flexDirection: 'row' },
  bubble: { maxWidth: '80%', paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.lg },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, paddingHorizontal: space.md, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, maxHeight: 120, minHeight: 40, borderRadius: 20, borderWidth: 1, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, fontSize: 16 },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
