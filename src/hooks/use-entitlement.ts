import type { PlanFeature, PlanLimit } from '../types/domain';
import {
  featureAccess,
  packageFeatureAccess,
  planLimit,
  type FeatureAccess,
} from '../services/auth/access';
import {
  useCurrentSubscription,
  usePackages,
} from '../features/subscription/hooks/use-billing';
import { useAuth } from './use-auth';

/** Gate new paid actions, not access to previously created history. */
export function useFeature(feature: PlanFeature) {
  return featureAccess(useAuth().session, feature);
}

/**
 * Like `useFeature`, but while the session does not carry the plan
 * (FEQ-02) a Trader's plan is read from billing, so a FREE Trader sees the
 * feature locked before trying it. Not loaded or failed: unknown.
 */
export function usePlanFeature(feature: PlanFeature): FeatureAccess {
  const session = useAuth().session;
  const fromSession = featureAccess(session, feature);
  const ask = fromSession === 'unknown' && session?.user.role === 'Trader';
  const current = useCurrentSubscription(ask);
  const packages = usePackages(ask);
  if (!ask) return fromSession;
  return packageFeatureAccess(current.data, packages.data, feature);
}

export function usePlanLimit(limit: PlanLimit) {
  return planLimit(useAuth().session, limit);
}

export function usePlanTier() {
  const entitlements = useAuth().session?.entitlements;
  return entitlements && entitlements !== 'unknown'
    ? entitlements.tier
    : undefined;
}
