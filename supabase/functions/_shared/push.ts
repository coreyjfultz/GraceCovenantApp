// Sends Expo push notifications. https://docs.expo.dev/push-notifications/sending-notifications/
export type PushMessage = { to: string; title: string; body: string; data?: Record<string, unknown> };

export async function sendPush(messages: PushMessage[]) {
  const results: unknown[] = [];
  for (let i = 0; i < messages.length; i += 100) {
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(messages.slice(i, i + 100).map((m) => ({ sound: 'default', ...m }))),
    });
    results.push(await res.json().catch(() => null));
  }
  return results;
}

export const truncate = (s: string, n = 140) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
