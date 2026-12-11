import * as Clipboard from 'expo-clipboard';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Platform, Pressable, StyleSheet, Text, TextInput, View, type ViewInstance } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionSheet, type SheetAction } from '@/components/ActionSheet';
import { MemberGate } from '@/components/MemberGate';
import { Button, Empty, Icon, IconButton, Loading, Txt } from '@/components/ui';
import { api, type Message } from '@/lib/data';
import { attempt, confirm, notify } from '@/lib/dialogs';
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
  // How far down the screen this page starts (below the header), so the message box sits just
  // above the keyboard (Android draws edge to edge, so the screen doesn't shrink for it).
  const page = useRef<ViewInstance>(null);
  const [top, setTop] = useState(Platform.OS === 'ios' ? 90 : 0);
  // Report and block (App Store guideline 1.2): press and hold a message, or "⋯" in a private chat.
  const blockedList = useAsync(() => api.listBlocked(), [], ['blocks']);
  const blocked = new Set((blockedList.data ?? []).map((b) => b.id));
  const [sheet, setSheet] = useState<{ title?: string; message?: string; actions: SheetAction[] } | null>(null);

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

  const block = async (userId: string, name: string) => {
    const ok = await confirm(
      `Block ${name}?`,
      'You won’t see what they write, here or in any group, and neither of you can message the other privately. They aren’t told. You can unblock them from your profile.',
      'Block',
      true,
    );
    if (!ok) return;
    if (!(await attempt(async () => { await api.blockMember(userId); return true; }))) return;
    setMessages((prev) => prev?.filter((m) => m.sender_id !== userId) ?? prev);
    invalidate('blocks');
    invalidate('chat');
  };
  const unblock = async (userId: string) => {
    if (!(await attempt(async () => { await api.unblockMember(userId); return true; }))) return;
    invalidate('blocks');
    invalidate('chat');
    api.listMessages(id).then(setMessages).catch(() => {});
  };
  const report = (m: Message) =>
    setSheet({
      title: 'Why are you reporting this?',
      message: 'The pastor and church administrators will see this message and who sent it. They’ll look at it within a day.',
      actions: (
        [
          ['Unkind, abusive or threatening', 'sad-outline'],
          ['Sexual or inappropriate', 'eye-off-outline'],
          ['Spam, selling or a scam', 'megaphone-outline'],
          ['Something else', 'flag-outline'],
        ] as const
      ).map(([reason, icon]) => ({
        label: reason,
        icon,
        onPress: async () => {
          if (!(await attempt(async () => { await api.reportMessage(m.id, reason); return true; }))) return;
          const name = m.sender_name ?? 'this member';
          if (blocked.has(m.sender_id)) return notify('Thank you', 'The pastor will look at it.');
          if (await confirm('Thank you', `The pastor will look at it. Do you also want to block ${name}?`, 'Block', true)) block(m.sender_id, name);
        },
      })),
    });
  const messageMenu = (m: Message) => {
    const mine = m.sender_id === profile?.id;
    const name = m.sender_name ?? 'this member';
    setSheet({
      actions: [
        { label: 'Copy', icon: 'copy-outline', onPress: () => Clipboard.setStringAsync(m.body) },
        ...(mine ? [] : [
          { label: 'Report message', icon: 'flag-outline', onPress: () => report(m), destructive: true } as SheetAction,
          { label: `Block ${name}`, icon: 'ban-outline', onPress: () => block(m.sender_id, name), destructive: true } as SheetAction,
        ]),
      ],
    });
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

  const other = c.kind === 'direct' ? c.other_id ?? null : null;
  const otherBlocked = !!other && blocked.has(other);
  const shown = (messages ?? []).filter((m) => !blocked.has(m.sender_id));

  return (
    <View ref={page} style={{ flex: 1 }} onLayout={() => page.current?.measureInWindow((_x, y) => setTop(Math.max(0, Math.round(y))))}>
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior="padding" keyboardVerticalOffset={top}>
        <Stack.Screen
          options={{
            title: c.name,
            headerRight: () =>
              c.kind === 'group' ? (
                <IconButton name="information-circle-outline" label="Group info" color={colors.primary} onPress={() => router.push({ pathname: '/chat/info/[id]', params: { id } })} />
              ) : other ? (
                <IconButton
                  name="ellipsis-horizontal"
                  label="More"
                  color={colors.primary}
                  onPress={() =>
                    setSheet({
                      title: c.name,
                      message: 'To report a message, press and hold it.',
                      actions: [
                        otherBlocked
                          ? { label: `Unblock ${c.name}`, icon: 'checkmark-circle-outline', onPress: () => unblock(other) }
                          : { label: `Block ${c.name}`, icon: 'ban-outline', onPress: () => block(other, c.name), destructive: true },
                      ],
                    })
                  }
                />
              ) : null,
          }}
        />
        {!messages ? <Loading /> : null}
        <FlatList
          ref={listRef}
          data={shown}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: space.md, gap: 6, maxWidth: 760, width: '100%', alignSelf: 'center', flexGrow: 1 }}
          ListEmptyComponent={messages && !otherBlocked ? <Empty icon="chatbubbles-outline" title="Say hello" message={c.kind === 'group' ? c.description ?? undefined : undefined} /> : undefined}
          renderItem={({ item, index }) => {
            const mine = item.sender_id === profile?.id;
            const prev = shown[index - 1];
            const d = new Date(item.created_at);
            const newDay = !prev || !sameDay(new Date(prev.created_at), d);
            const showName = c.kind === 'group' && !mine && (newDay || prev?.sender_id !== item.sender_id);
            return (
              <View>
                {newDay ? <Txt variant="small" style={{ textAlign: 'center', marginVertical: space.sm }}>{formatDate(d, { weekday: true })}</Txt> : null}
                <View style={[styles.bubbleRow, { justifyContent: mine ? 'flex-end' : 'flex-start' }]}>
                  <Pressable onLongPress={() => messageMenu(item)} delayLongPress={350} accessibilityHint="Press and hold for copy, report and block" style={[styles.bubble, mine ? { backgroundColor: colors.primary, borderBottomRightRadius: 4 } : { backgroundColor: colors.card, borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth, borderBottomLeftRadius: 4 }]}>
                    {showName ? <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 13, marginBottom: 2 }}>{item.sender_name}</Text> : null}
                    {/* Selectable text would take the press-and-hold on phones; "Copy" is in its menu there. */}
                    <Text selectable={Platform.OS === 'web'} style={{ color: mine ? colors.primaryText : colors.text, fontSize: 16, lineHeight: 22 }}>{item.body}</Text>
                    <Text style={{ color: mine ? colors.primaryText : colors.textMuted, opacity: 0.75, fontSize: 11, marginTop: 2, alignSelf: 'flex-end' }}>{formatTime(d)}</Text>
                  </Pressable>
                </View>
              </View>
            );
          }}
        />
        {otherBlocked && other ? (
          <View style={[styles.composer, { backgroundColor: colors.card, borderTopColor: colors.border, paddingBottom: insets.bottom + 8, alignItems: 'center' }]}>
            <Txt variant="small" style={{ flex: 1 }}>You’ve blocked {c.name}. Neither of you can send messages here.</Txt>
            <Button small variant="secondary" title="Unblock" onPress={() => unblock(other)} />
          </View>
        ) : (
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
        )}
        <ActionSheet visible={!!sheet} title={sheet?.title} message={sheet?.message} actions={sheet?.actions ?? []} onClose={() => setSheet(null)} />
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  bubbleRow: { flexDirection: 'row' },
  bubble: { maxWidth: '80%', paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.lg },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, paddingHorizontal: space.md, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, maxHeight: 120, minHeight: 40, borderRadius: 20, borderWidth: 1, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, fontSize: 16 },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
