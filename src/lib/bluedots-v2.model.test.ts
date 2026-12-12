import { describe, expect, it } from 'vitest';
import { aggregateV2Seekers, v2MonthOptions, v2TimeRange, type V2Profile, type V2User } from './bluedots-v2.model';
const now = Date.parse('2026-12-02T08:19:00Z');
const ago = (days: number) => new Date(now - days * 86400000).toISOString();
const user = (id: string, days = 100): V2User => ({ id, created_at: ago(days), domains: ['seeker'], onboarded_by_org_id: 'c', onboarded_via: 'link' });
const profile = (id: string, status = 'live', filled = true): V2Profile => ({ item_id: id, created_by: id, created_at: ago(100), lifecycle_status: status, role_wanted_raw: filled ? 'Driver' : 'any', age_masked: '25–34', education_category: filled ? 'Secondary' : null, work_experience: filled ? 'None' : null, is_default_geo: false });
describe('pilot-only count modes', () => {
  it('reconciles the supplied 15,045 live / 5,483 draft / 60 other headline without counting other in either mode', () => {
    const users = Array.from({ length: 20588 }, (_, i) => user(String(i)));
    const profiles = users.map((u, i) => profile(u.id, i < 15045 ? 'live' : i < 20528 ? 'draft' : 'paused'));
    const { totals } = aggregateV2Seekers(users, profiles, [], ['c'], {}, now);
    expect(totals.live.stats.dots).toBe(15045);
    expect(totals.combined.stats.dots).toBe(20528);
    expect(users.length - totals.combined.stats.dots).toBe(60);
    for (const mode of [totals.live, totals.combined]) {
      expect(mode.stats.new7d + mode.stats.active + mode.stats.atRisk + mode.stats.inactive).toBe(mode.stats.dots);
      expect(mode.stats.strong + mode.stats.moderate + mode.stats.weak).toBe(mode.stats.dots);
    }
  });
  it('uses the same mutually exclusive 7/30/90-day lifecycle for both eligible cohorts', () => {
    const users = [user('new', 1), user('active'), user('risk'), user('inactive')];
    const profiles = users.map((u, i) => profile(u.id, i === 3 ? 'draft' : 'live'));
    const { totals } = aggregateV2Seekers(users, profiles, [{ source_item_owner: 'new', created_at: ago(1) }, { source_item_owner: 'active', created_at: ago(30) }, { source_item_owner: 'risk', created_at: ago(90) }], ['c'], {}, now);
    expect(totals.live.stats).toMatchObject({ dots: 3, new7d: 1, active: 1, atRisk: 1, inactive: 0 });
    expect(totals.combined.stats).toMatchObject({ dots: 4, new7d: 1, active: 1, atRisk: 1, inactive: 1 });
  });
  it('counts each participant once for signal, but all eligible profiles for field bars', () => {
    const live = profile('u', 'live', false);
    const draft = { ...profile('u', 'draft'), item_id: 'draft-u' };
    const { totals } = aggregateV2Seekers([user('u')], [live, draft, { ...profile('u'), item_id: 'paused-u', lifecycle_status: 'paused' }], [], ['c'], {}, now);
    expect(totals.live.stats).toMatchObject({ dots: 1, weak: 1, strong: 0 });
    expect(totals.combined.stats).toMatchObject({ dots: 1, weak: 0, strong: 1 });
    expect(totals.live.fields).toEqual({ total: 1, role: 0, location: 1, age: 1, experience: 0, education: 0 });
    expect(totals.combined.fields).toEqual({ total: 2, role: 1, location: 2, age: 2, experience: 1, education: 1 });
  });
  it('keeps scope isolated by coordinator, source and inclusive-from/exclusive-to dates', () => {
    const users = [user('qr', 1), { ...user('bulk', 1), onboarded_via: 'jobstack_migration' }, { ...user('outside', 1), onboarded_by_org_id: 'excluded' }, user('old')];
    const profiles = users.map(u => profile(u.id));
    const { totals, byCoord } = aggregateV2Seekers(users, profiles, [], ['c'], { from: ago(2), to: ago(0), source: 'bulk' }, now);
    expect(totals.live.stats.dots).toBe(1);
    expect(totals.live.fields.total).toBe(1);
    expect(byCoord['excluded']).toBeUndefined();
    expect(byCoord['c']?.combined.stats.dots).toBe(1);
  });
});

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
    expect(v2MonthOptions(readAt)[0]).toEqual({ value: 'month:2026-11', label: 'Nov 2026' });
  });
});
