import {
  createHttpChartDrawingService,
  createPendingChartDrawingService,
} from '../../services/api/chart-drawings';
import {
  createHttpChartLayoutService,
  createPendingChartLayoutService,
} from '../../services/api/chart-layouts';
import {
  createHttpFuturesTradingService,
  createPendingFuturesTradingService,
} from '../../services/api/futures';
import type { Environment } from '../config/env';
import { createHttpClient } from '../../services/api/http-client';
import type { Services } from '../../services/api/services';
import { unconfiguredAuth } from '../../services/auth/unconfigured-auth';
import {
  browserAuthChannel,
  browserOnline,
  createHttpAuthService,
  createRefresher,
} from '../../services/auth/http-auth';
import { browserRefreshLock } from '../../services/auth/refresh-lock';
import { browserSessionStore } from '../../services/auth/session-store';
import { TokenSession } from '../../services/auth/token-session';
import {
  createHttpProfileService,
  createPendingProfileService,
} from '../../services/api/profile';
import {
  createHttpMarketService,
  createPendingMarketService,
  unavailableMarketFeed,
} from '../../services/api/market';
import {
  createStompMarketFeed,
  signedInStompClient,
} from '../../services/websocket/stomp-market-feed';
import {
  createHttpTradingMarketService,
  createPendingTradingMarketService,
} from '../../services/api/trading-market';
import {
  createHttpAnalysisService,
  createPendingAnalysisService,
} from '../../services/api/analysis';
import {
  createHttpTradingPlanService,
  createPendingTradingPlanService,
} from '../../services/api/trading-plan';
import {
  createHttpJournalService,
  createJournalService,
} from '../../services/api/journal';
import {
  createHttpPerformanceService,
  createPendingPerformanceService,
} from '../../services/api/performance';
import {
  createHttpAlertsService,
  createPendingAlertsService,
} from '../../services/api/alerts';
import {
  createHttpWatchlistService,
  createPendingWatchlistService,
} from '../../services/api/watchlist';
import {
  createHttpPaperTradingService,
  createPendingPaperTradingService,
} from '../../services/api/paper-trading';
import {
  createHttpCommunityService,
  createPendingCommunityService,
} from '../../services/api/community';
import {
  createHttpNewsService,
  createPendingNewsService,
} from '../../services/api/news';
import {
  createHttpAcademyService,
  createPendingAcademyService,
} from '../../services/api/academy';
import {
  createHttpAcademyAdminService,
  createPendingAcademyAdminService,
} from '../../services/api/academy-admin';
import {
  createHttpNewsAdminService,
  createPendingNewsAdminService,
} from '../../services/api/news-admin';
import {
  createHttpNotificationService,
  createPendingNotificationService,
} from '../../services/api/notifications';
import {
  createHttpModerationService,
  createPendingModerationService,
} from '../../services/api/moderation';
import {
  createHttpAnnouncementService,
  createPendingAnnouncementService,
} from '../../services/api/announcements';
import {
  createHttpAiAdminService,
  createHttpAiService,
  createPendingAiAdminService,
  createPendingAiService,
} from '../../services/api/ai';
import {
  createHttpSubscriptionService,
  createPendingSubscriptionService,
} from '../../services/api/subscription';
import { createAdminService } from '../../services/api/admin';
import {
  createHttpAdminPairService,
  createPendingAdminPairService,
} from '../../services/api/admin-pairs';
import {
  createHttpAdminSettingService,
  createPendingAdminSettingService,
} from '../../services/api/admin-settings';
import {
  createHttpAdminDashboardService,
  createPendingAdminDashboardService,
} from '../../services/api/admin-dashboard';
import {
  createHttpAdminAuditService,
  createPendingAdminAuditService,
} from '../../services/api/admin-audit';
import {
  createHttpAdminUserService,
  createPendingAdminUserService,
} from '../../services/api/admin-users';
import {
  createHttpAdminOrderService,
  createPendingAdminOrderService,
} from '../../services/api/admin-orders';
import {
  createHttpAdminPackageService,
  createPendingAdminPackageService,
} from '../../services/api/admin-packages';

import {
  createHttpMarketStatusService,
  createPendingMarketStatusService,
} from '../../services/api/market-status';
import {
  createHttpMarketTestToolsService,
  createPendingMarketTestToolsService,
} from '../../services/api/market-test-tools';

export async function createServices(env: Environment): Promise<Services> {
  // The session renews through the same client it authorizes (anonymous call).
  // The refresh token is the backend's HttpOnly cookie (D-174); refreshes run
  // one at a time across the site's tabs.
  const store = browserSessionStore();
  const tokens = new TokenSession(
    createRefresher(() => http),
    undefined,
    browserRefreshLock,
  );
  const http = createHttpClient({ baseUrl: env.apiBaseUrl, session: tokens });
  const connected = env.apiBaseUrl !== '';
  const stomp = env.wsUrl ? createStompMarketFeed(env.wsUrl) : null;
  // The account's pushes ride on their own signed-in connection (TR-08); the
  // public market feed stays anonymous.
  const accountFeed =
    connected && env.wsUrl
      ? createStompMarketFeed(
          env.wsUrl,
          signedInStompClient(() => tokens.validAccessToken()),
        )
      : null;
  const services: Services = {
    mode: connected ? 'backend' : 'backend-pending',
    http,
    auth: connected
      ? createHttpAuthService(
          http,
          tokens,
          store,
          browserRefreshLock,
          browserAuthChannel(),
          browserOnline,
        )
      : unconfiguredAuth,
    profile: connected
      ? createHttpProfileService(http)
      : createPendingProfileService(),
    market: connected
      ? createHttpMarketService(http)
      : createPendingMarketService(),
    marketFeed: stomp ?? unavailableMarketFeed,
    marketStatus: connected
      ? createHttpMarketStatusService(http, stomp)
      : createPendingMarketStatusService(),
    marketTestTools: connected
      ? createHttpMarketTestToolsService(http)
      : createPendingMarketTestToolsService(),
    tradingMarket: connected
      ? createHttpTradingMarketService(http, stomp)
      : createPendingTradingMarketService(),
    analysis: connected
      ? createHttpAnalysisService(http)
      : createPendingAnalysisService(),
    tradingPlan: connected
      ? createHttpTradingPlanService(http, accountFeed)
      : createPendingTradingPlanService(),
    journal: connected
      ? createHttpJournalService(http)
      : createJournalService(),
    performance: connected
      ? createHttpPerformanceService(http)
      : createPendingPerformanceService(),
    watchlist: connected
      ? createHttpWatchlistService(http)
      : createPendingWatchlistService(),
    chartDrawings: connected
      ? createHttpChartDrawingService(http)
      : createPendingChartDrawingService(),
    chartLayouts: connected
      ? createHttpChartLayoutService(http)
      : createPendingChartLayoutService(),
    alerts: connected
      ? createHttpAlertsService(http)
      : createPendingAlertsService(),
    paperTrading: connected
      ? createHttpPaperTradingService(http, accountFeed)
      : createPendingPaperTradingService(),
    futuresTrading: connected
      ? createHttpFuturesTradingService(http, accountFeed)
      : createPendingFuturesTradingService(),
    community: connected
      ? createHttpCommunityService(http)
      : createPendingCommunityService(),
    news: connected ? createHttpNewsService(http) : createPendingNewsService(),
    academy: connected
      ? createHttpAcademyService(http)
      : createPendingAcademyService(),
    academyAdmin: connected
      ? createHttpAcademyAdminService(http)
      : createPendingAcademyAdminService(),
    newsAdmin: connected
      ? createHttpNewsAdminService(http)
      : createPendingNewsAdminService(),
    // New notifications are pushed on the signed-in connection (Q-75
    // answered: the backend admits the queue); the bell polls only while
    // that connection is not open (TD 9 fallback).
    notifications: connected
      ? createHttpNotificationService(http, accountFeed)
      : createPendingNotificationService(),
    moderation: connected
      ? createHttpModerationService(http)
      : createPendingModerationService(),
    announcements: connected
      ? createHttpAnnouncementService(http)
      : createPendingAnnouncementService(),
    // Answers arrive on the signed-in connection (`/user/queue/ai`); the
    // screen reads the conversation again while one is pending.
    ai: connected
      ? createHttpAiService(http, accountFeed)
      : createPendingAiService(),
    aiAdmin: connected
      ? createHttpAiAdminService(http)
      : createPendingAiAdminService(),
    subscription: connected
      ? createHttpSubscriptionService(http)
      : createPendingSubscriptionService(),
    admin: createAdminService(),
    adminPairs: connected
      ? createHttpAdminPairService(http)
      : createPendingAdminPairService(),
    adminSettings: connected
      ? createHttpAdminSettingService(http)
      : createPendingAdminSettingService(),
    adminUsers: connected
      ? createHttpAdminUserService(http)
      : createPendingAdminUserService(),
    adminDashboard: connected
      ? createHttpAdminDashboardService(http)
      : createPendingAdminDashboardService(),
    adminAudit: connected
      ? createHttpAdminAuditService(http)
      : createPendingAdminAuditService(),
    adminOrders: connected
      ? createHttpAdminOrderService(http)
      : createPendingAdminOrderService(),
    adminPackages: connected
      ? createHttpAdminPackageService(http)
      : createPendingAdminPackageService(),
  };
  // Compile-time DEV guard removes the import and all fixtures from production.
  if (import.meta.env.DEV && env.useDevFixtures) {
    const { createDevelopmentServices } =
      await import('../../dev/create-development-services');
    return createDevelopmentServices(services);
  }
  return services;
}
