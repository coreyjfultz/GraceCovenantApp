import { planSources } from '../../content/registry';
import { loadOnce, useContent } from './content';
import { useStoredState } from './storage';

export type PlanReading = {
  track: string; label: string; book: string; chapter: number;
  startVerse?: number; endVerse?: number; endChapter?: number;
  extra?: { book: string; chapter: number }[];
};
export type PlanDay = { day: number; month: number; date: number; readings: PlanReading[] };
export type Plan = { id: string; title: string; author: string; description: string; tracks: { id: string; label: string }[]; days: PlanDay[] };

export function loadPlan(id: string): Promise<Plan | null> {
  const src = planSources[id];
  if (!src) return Promise.resolve(null);
  return loadOnce<Plan>(`plan:${id}`, src.load);
}
/** The plan, or undefined while it loads (null if there is no such plan). */
export function usePlan(id: string) {
  return useContent<Plan | null>(`plan:${id}`, () => loadPlan(id)).value;
}
export const availablePlans = () => Object.entries(planSources).map(([id, p]) => ({ id, ...p }));

/** Calendar-based plans (like M'Cheyne) — Feb 29 repeats Feb 28. */
export function planDayForDate(plan: Plan, d: Date): PlanDay {
  let m = d.getMonth() + 1;
  let day = d.getDate();
  if (m === 2 && day === 29) day = 28;
  return plan.days.find((x) => x.month === m && x.date === day) ?? plan.days[0];
}

export function readingKey(day: number, track: string) {
  return `${day}:${track}`;
}

/** Which readings are done, per plan, saved on the device (keyed by year so it starts fresh each January). */
export function usePlanProgress(planId: string, year = new Date().getFullYear()) {
  const [done, setDone] = useStoredState<Record<string, true>>(`plan-progress:${planId}:${year}`, {});
  const toggle = (day: number, track: string) =>
    setDone((d) => {
      const k = readingKey(day, track);
      const n = { ...d };
      if (n[k]) delete n[k];
      else n[k] = true;
      return n;
    });
  const isDone = (day: number, track: string) => !!done[readingKey(day, track)];
  return { done, toggle, isDone, count: Object.keys(done).length };
}
