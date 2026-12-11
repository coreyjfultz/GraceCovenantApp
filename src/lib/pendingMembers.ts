import { api, type Profile } from './data';
import { useSession } from './session';
import { useAsync } from './useAsync';

/** Waiting for an admin's approval (guests aren't: they use the app without it). */
export const isWaiting = (m: Profile) => !m.approved && m.role !== 'guest';

/** For pastors and admins: how many new accounts are waiting to be approved (0 for everyone else). */
export function usePendingMembers() {
  const { isAdmin, profile } = useSession();
  const live = isAdmin && !!profile?.approved;
  return useAsync(async () => (live ? (await api.listMembers()).filter(isWaiting).length : 0), [live], ['members']).data ?? 0;
}

/** For pastors and admins: how many reported messages are waiting to be looked at (0 for everyone else). */
export function useOpenReports() {
  const { isAdmin, profile } = useSession();
  const live = isAdmin && !!profile?.approved;
  return useAsync(async () => (live ? (await api.listOpenReports()).length : 0), [live], ['reports']).data ?? 0;
}
