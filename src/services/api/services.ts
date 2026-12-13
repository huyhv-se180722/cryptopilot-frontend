import type { AuthService } from '../auth/contracts';
import type {
  AcademyAdminService,
  AcademyService,
  AdminPairService,
  AdminService,
  AdminSettingService,
  AdminAuditService,
  AdminDashboardService,
  AdminUserService,
  AiAdminService,
  AiService,
  AlertsService,
  AnalysisService,
  AnnouncementService,
  CommunityService,
  NotificationService,
  ModerationService,
  JournalService,
  PerformanceService,
  MarketFeed,
  MarketService,
  NewsAdminService,
  NewsService,
  PaperTradingService,
  ProfileService,
  SubscriptionService,
  TradingMarketService,
  TradingPlanService,
  WatchlistService,
} from './contracts';
import type { AdminOrderService } from './admin-orders';
import type { AdminPackageService } from './admin-packages';
import type { ChartDrawingService } from './chart-drawings';
import type { ChartLayoutService } from './chart-layouts';
import type { FuturesTradingService } from './futures';
import type { MarketStatusService } from './market-status';
import type { MarketTestToolsService } from './market-test-tools';
import type { HttpClient } from './http-client';

export interface Services {
  mode: 'backend-pending' | 'development-fixtures' | 'backend';
  http: HttpClient;
  auth: AuthService;
  profile: ProfileService;
  market: MarketService;
  marketFeed: MarketFeed;
  /** The markets' data health, reference prices and maintenance (D-159). */
  marketStatus: MarketStatusService;
  /** Price replay and stream fault switch of a test environment (RF-07, RF-12). */
  marketTestTools: MarketTestToolsService;
  tradingMarket: TradingMarketService;
  analysis: AnalysisService;
  tradingPlan: TradingPlanService;
  journal: JournalService;
  performance: PerformanceService;
  watchlist: WatchlistService;
  chartDrawings: ChartDrawingService;
  chartLayouts: ChartLayoutService;
  alerts: AlertsService;
  paperTrading: PaperTradingService;
  futuresTrading: FuturesTradingService;
  community: CommunityService;
  news: NewsService;
  academy: AcademyService;
  academyAdmin: AcademyAdminService;
  newsAdmin: NewsAdminService;
  notifications: NotificationService;
  moderation: ModerationService;
  announcements: AnnouncementService;
  ai: AiService;
  aiAdmin: AiAdminService;
  subscription: SubscriptionService;
  admin: AdminService;
  adminPairs: AdminPairService;
  adminSettings: AdminSettingService;
  adminUsers: AdminUserService;
  adminDashboard: AdminDashboardService;
  adminAudit: AdminAuditService;
  /** SCR-40 (UC-48): the subscription orders. */
  adminOrders: AdminOrderService;
  /** SCR-39 (UC-42): the subscription packages and tier limits. */
  adminPackages: AdminPackageService;
}
