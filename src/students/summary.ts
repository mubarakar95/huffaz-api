import { addDays, weekday } from '../common/dates.js';
import type { Track } from '../database/entities.js';

export type DayLog = { day: string; track: Track; pages: number };
export type Goals = Record<Track, number>;
export type Summary = { today: Record<Track, number>; metToday: boolean; streak: number };

const TRACKS = ['sabaq', 'sabqi', 'manzil'] as const;

/**
 * A day counts when all three goals are met. The streak runs back from today
 * (or yesterday, while today is open); weekly days off neither count nor break it.
 */
export function summarise(logs: DayLog[], goals: Goals, weeklyOffDays: number[], today: string): Summary {
  const byDay = new Map<string, Record<Track, number>>();
  for (const log of logs) {
    const totals = byDay.get(log.day) ?? { sabaq: 0, sabqi: 0, manzil: 0 };
    totals[log.track] += log.pages;
    byDay.set(log.day, totals);
  }
  const met = (day: string) => {
    const totals = byDay.get(day);
    return !!totals && TRACKS.every((t) => totals[t] >= goals[t]);
  };

  let streak = 0;
  let day = met(today) ? today : addDays(today, -1);
  for (let i = 0; i < 365; i++, day = addDays(day, -1)) {
    if (weeklyOffDays.includes(weekday(day))) continue;
    if (!met(day)) break;
    streak++;
  }
  return { today: byDay.get(today) ?? { sabaq: 0, sabqi: 0, manzil: 0 }, metToday: met(today), streak };
}
