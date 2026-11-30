import { describe, expect, it } from 'vitest';
import type {
  CurrentSubscription,
  PlanEntitlements,
  Session,
  SubscriptionPackage,
} from '../../types/domain';
import {
  canAccessRole,
  featureAccess,
  packageFeatureAccess,
  planLimit,
} from './access';

/** Test-only plans, never imported by application modules. */
const free: PlanEntitlements = {
  tier: 'FREE',
  features: [],
  limits: { WATCHLIST_MAX: 5, AI_CHAT_DAILY: 0 },
};
const pro: PlanEntitlements = {
  tier: 'PRO',
  features: ['FUTURES_ANALYSIS', 'SCORE_COMPONENTS'],
  limits: { WATCHLIST_MAX: 50, ACTIVE_PLAN_MAX: null },
};
function session(entitlements: Session['entitlements']): Session {
  return {
    user: {
      id: 'test-user',
      email: 'trader@example.test',
      displayName: 'Test trader',
      role: 'Trader',
      status: 'active',
    },
    entitlements,
  };
}

describe('role access', () => {
  it('blocks guests and other roles', () => {
    expect(canAccessRole(null, ['Trader'])).toBe(false);
    expect(canAccessRole(session(free), ['Admin'])).toBe(false);
    expect(canAccessRole(session(free), ['Trader'])).toBe(true);
  });
  it('blocks locked and banned accounts regardless of role or plan', () => {
    for (const status of ['locked', 'banned'] as const) {
      const base = session(pro);
      const blocked = { ...base, user: { ...base.user, status } };
      expect(canAccessRole(blocked, ['Trader'])).toBe(false);
      expect(featureAccess(blocked, 'FUTURES_ANALYSIS')).toBe('locked');
    }
  });
});

describe('plan tier gates (ADR-009)', () => {
  it('locks features the tier lacks and allows those it includes', () => {
    expect(featureAccess(session(free), 'FUTURES_ANALYSIS')).toBe('locked');
    expect(featureAccess(session(pro), 'FUTURES_ANALYSIS')).toBe('allowed');
    expect(featureAccess(session(pro), 'VIDEO_POST')).toBe('locked');
  });
  it('does not lock up front while the plan is unknown', () => {
    expect(featureAccess(session('unknown'), 'SCORE_COMPONENTS')).toBe(
      'unknown',
    );
    expect(planLimit(session('unknown'), 'WATCHLIST_MAX')).toBeUndefined();
  });
  it('reports limits, unlimited as null and unreported as undefined', () => {
    expect(planLimit(session(free), 'WATCHLIST_MAX')).toBe(5);
    expect(planLimit(session(free), 'AI_CHAT_DAILY')).toBe(0);
    expect(planLimit(session(pro), 'ACTIVE_PLAN_MAX')).toBeNull();
    expect(planLimit(session(pro), 'ACTIVE_ALERT_MAX')).toBeUndefined();
    expect(planLimit(null, 'WATCHLIST_MAX')).toBeUndefined();
  });
  it('keeps the plan independent of role access', () => {
    expect(canAccessRole(session(free), ['Trader'])).toBe(true);
  });
});

describe('feature access from the billing plan', () => {
  const pkg = (
    code: string,
    tier: SubscriptionPackage['tier'],
    videoPost: boolean,
  ): SubscriptionPackage => ({
    code,
    name: code,
    tier,
    price: '0',
    currency: 'VND',
    durationDays: tier === 'FREE' ? null : 30,
    purchasable: tier !== 'FREE',
    futuresAnalysis: false,
    scoreComponents: false,
    activePlanMax: null,
    watchlistMax: null,
    activeAlertMax: null,
    indicatorAlert: false,
    externalAlertChannels: false,
    advancedPerformance: false,
    newsAiInsight: false,
    aiDailyQuota: 0,
    aiPerformanceContext: false,
    videoPost,
  });
  const packages = [pkg('FREE', 'FREE', false), pkg('PRO_M', 'PRO', true)];
  const plan = (
    tier: CurrentSubscription['tier'],
    packageCode: string | null,
  ): CurrentSubscription => ({
    tier,
    packageCode,
    packageName: packageCode,
    startAt: null,
    endAt: null,
    carriedValueVnd: null,
    bonusDays: null,
  });

  it('locks a feature the FREE package lacks', () => {
    expect(
      packageFeatureAccess(plan('FREE', null), packages, 'VIDEO_POST'),
    ).toBe('locked');
  });
  it('allows a feature of the held package', () => {
    expect(
      packageFeatureAccess(plan('PRO', 'PRO_M'), packages, 'VIDEO_POST'),
    ).toBe('allowed');
  });
  it('stays unknown before both reads load', () => {
    expect(packageFeatureAccess(undefined, packages, 'VIDEO_POST')).toBe(
      'unknown',
    );
    expect(
      packageFeatureAccess(plan('FREE', null), undefined, 'VIDEO_POST'),
    ).toBe('unknown');
  });
  it('stays unknown for a held package the list does not show', () => {
    expect(
      packageFeatureAccess(plan('PRO', 'PRO_OLD'), packages, 'VIDEO_POST'),
    ).toBe('unknown');
  });
});
