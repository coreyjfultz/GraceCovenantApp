import { api } from './data';
import { useSession } from './session';
import { useAsync } from './useAsync';

/** For pastors and admins: how many new accounts are waiting to be approved (0 for everyone else). */
export function usePendingMembers() {
  const { isAdmin, profile } = useSession();
  const live = isAdmin && !!profile?.approved;
  return useAsync(async () => (live ? (await api.listMembers()).filter((m) => !m.approved).length : 0), [live], ['members']).data ?? 0;
}

/** For pastors and admins: how many reported messages are waiting to be looked at (0 for everyone else). */
export function useOpenReports() {
  const { isAdmin, profile } = useSession();
  const live = isAdmin && !!profile?.approved;
  return useAsync(async () => (live ? (await api.listOpenReports()).length : 0), [live], ['reports']).data ?? 0;
}
