import type {
  AccountRole,
  CurrentSubscription,
  PlanFeature,
  PlanLimit,
  Session,
  SubscriptionPackage,
} from '../../types/domain';

export function canAccessRole(
  session: Session | null,
  roles: readonly AccountRole[],
): boolean {
  return session?.user.status === 'active' && roles.includes(session.user.role);
}

/**
 * - allowed / locked: the plan is known.
 * - unknown: no plan source yet; do not lock up front, the server decides.
 * Gates new actions only — never hide history (AI conversations, videos).
 */
export type FeatureAccess = 'allowed' | 'locked' | 'unknown';

export function featureAccess(
  session: Session | null,
  feature: PlanFeature,
): FeatureAccess {
  if (session?.user.status !== 'active') return 'locked';
  if (session.entitlements === 'unknown') return 'unknown';
  return session.entitlements.features.includes(feature) ? 'allowed' : 'locked';
}

/** The package field that grants each feature (`GET /billing/packages`). */
const PACKAGE_FEATURE: Readonly<
  Record<PlanFeature, keyof SubscriptionPackage>
> = {
  FUTURES_ANALYSIS: 'futuresAnalysis',
  SCORE_COMPONENTS: 'scoreComponents',
  INDICATOR_ALERT: 'indicatorAlert',
  EXTERNAL_ALERT_CHANNELS: 'externalAlertChannels',
  ADVANCED_PERFORMANCE: 'advancedPerformance',
  NEWS_AI_INSIGHT: 'newsAiInsight',
  AI_PERFORMANCE_CONTEXT: 'aiPerformanceContext',
  VIDEO_POST: 'videoPost',
};

/**
 * A feature read from the caller's plan (`GET /billing/subscription`) and
 * the package list: the held package, or the FREE package on FREE, as the
 * backend resolves it (UC-53). A package the list does not show (taken off
 * sale) or data not loaded yet stays unknown, so the server decides.
 */
export function packageFeatureAccess(
  current: CurrentSubscription | undefined,
  packages: readonly SubscriptionPackage[] | undefined,
  feature: PlanFeature,
): FeatureAccess {
  if (!current || !packages) return 'unknown';
  const held =
    current.packageCode === null
      ? current.tier === 'FREE'
        ? packages.find((p) => p.tier === 'FREE')
        : undefined
      : packages.find((p) => p.code === current.packageCode);
  if (!held) return 'unknown';
  return held[PACKAGE_FEATURE[feature]] === true ? 'allowed' : 'locked';
}

/** null = unlimited, undefined = not known. */
export function planLimit(
  session: Session | null,
  limit: PlanLimit,
): number | null | undefined {
  if (!session || session.entitlements === 'unknown') return undefined;
  return session.entitlements.limits[limit];
}
