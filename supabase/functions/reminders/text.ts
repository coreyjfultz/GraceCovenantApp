// The words of a reminder. `days`: how many days away it is, by the church's calendar.
export type DueReminder = { user_id: string; kind: 'serving' | 'event' | 'task'; ref: string; title: string; starts_at: string; days: number; location: string | null; status: string };

const away = (days: number) => (days <= 0 ? 'today' : days === 1 ? 'tomorrow' : days === 7 ? 'in a week' : days === 14 ? 'in two weeks' : `in ${days} days`);

export function reminderMessage(r: DueReminder, timeZone: string) {
  const when = away(r.days);
  if (r.kind === 'task') return { title: `Due ${when}`, body: r.title, url: `/tasks/${r.ref}` };
  const at = new Date(r.starts_at).toLocaleString('en-US', { timeZone, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const body = `${r.title}, ${at}${r.location ? `, ${r.location}` : ''}`;
  if (r.kind === 'event') return { title: `You’re signed up: ${when}`, body, url: `/events/${r.ref}` };
  if (r.status === 'asked') return { title: `Can you serve ${when}?`, body: `${body}. Please answer in the app.`, url: '/volunteer?tab=mine' };
  return { title: `You’re serving ${when}`, body, url: '/volunteer?tab=mine' };
}
