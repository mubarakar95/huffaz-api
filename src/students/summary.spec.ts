import { summarise } from './summary.js';
import type { DayLog } from './summary.js';

const goals = { sabaq: 1, sabqi: 2, manzil: 3 };
const full = (day: string): DayLog[] => [
  { day, track: 'sabaq', pages: 1 },
  { day, track: 'sabqi', pages: 2 },
  { day, track: 'manzil', pages: 3 },
];

describe('summarise', () => {
  it('adds several logs of one day together', () => {
    const logs: DayLog[] = [...full('2026-06-01'), { day: '2026-06-01', track: 'sabaq', pages: 0.5 }];
    expect(summarise(logs, goals, [], '2026-06-01')).toEqual({
      today: { sabaq: 1.5, sabqi: 2, manzil: 3 }, metToday: true, streak: 1,
    });
  });

  it('needs all three goals', () => {
    expect(summarise(full('2026-06-01').slice(0, 2), goals, [], '2026-06-01').metToday).toBe(false);
  });

  it('is not broken by today still being open, but is by a missed day', () => {
    const logs = [...full('2026-06-01'), ...full('2026-06-03'), ...full('2026-06-04')];
    expect(summarise(logs, goals, [], '2026-06-05').streak).toBe(2);
  });

  it('carries over a weekly day off', () => {
    const logs = [...full('2026-06-02'), ...full('2026-06-04')]; // 3 June 2026 is a Wednesday
    expect(summarise(logs, goals, [3], '2026-06-04').streak).toBe(2);
  });
});
