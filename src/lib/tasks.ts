/** Tasks: a pastor's or admin's own things to do, and ones given to others (docs/TASKS.md). */
import { api, type Task } from './data';
import { toYMD } from './format';
import { useSession } from './session';
import { useAsync } from './useAsync';

export const TASK_LISTS = ['Church', 'Sermon', 'Home'];

export function useTasks() {
  const { profile, isApproved } = useSession();
  const me = isApproved ? profile?.id : undefined;
  const q = useAsync(() => (me ? api.listTasks() : Promise.resolve([] as Task[])), [me], ['tasks']);
  const all = q.data ?? [];
  const mine = all.filter((t) => (t.assigned_to ?? t.created_by) === me);
  return {
    ...q,
    me,
    all,
    /** Mine to do: my own, and those given to me. */
    todo: mine.filter((t) => !t.done_at),
    /** Given to others by me, not done yet. */
    given: all.filter((t) => t.created_by === me && t.assigned_to && !t.done_at),
    done: all.filter((t) => t.done_at).sort((a, b) => b.done_at!.localeCompare(a.done_at!)),
  };
}

/** The lists in use: the usual ones, then their own. */
export const listsOf = (tasks: Task[]) => [...new Set([...TASK_LISTS, ...tasks.map((t) => t.list)])];

export const isLate = (t: Task) => !t.done_at && !!t.due && t.due < toYMD(new Date());
export const isDue = (t: Task) => !t.done_at && !!t.due && t.due <= toYMD(new Date());
