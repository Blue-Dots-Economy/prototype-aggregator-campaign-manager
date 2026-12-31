import { describe, expect, it } from 'vitest';
import { hasJobRole, v2TimeRange } from './bluedots-v2.model';
describe('pilot IST period windows', () => {
  const readAt = Date.parse('2026-12-02T20:00:00.000Z'); // 03 Dec, 01:30 IST
  it('uses IST rather than the browser or UTC day', () => {
    expect(v2TimeRange('today', readAt)).toEqual({ from: '2026-12-02T18:30:00.000Z', to: '2026-12-02T20:00:00.000Z' });
    expect(v2TimeRange('yesterday', readAt)).toEqual({ from: '2026-12-01T18:30:00.000Z', to: '2026-12-02T18:30:00.000Z' });
  });
  it('uses Monday-start IST weeks and calendar months', () => {
    expect(v2TimeRange('this_week', readAt).from).toBe('2026-11-29T18:30:00.000Z');
    expect(v2TimeRange('last_month', readAt)).toEqual({ from: '2026-10-31T18:30:00.000Z', to: '2026-11-30T18:30:00.000Z' });
  });
  it('supports complete month-picker windows', () => {
    expect(v2TimeRange('month:2026-11', readAt)).toEqual({ from: '2026-10-31T18:30:00.000Z', to: '2026-11-30T18:30:00.000Z' });
  });
});

describe("hasJobRole", () => {
  it("does not count NA, Any, None or signs as a job role, for posts and profiles alike", () => {
    for (const r of [null, "", "  ", "NA", "n/a", "N.A.", "n a", "Any", "none", "-", "..."]) expect([r, hasJobRole(r)]).toEqual([r, false]);
    for (const r of ["Tailor", "Nanny", "Any helper", "दर्जी"]) expect([r, hasJobRole(r)]).toEqual([r, true]);
  });
});
