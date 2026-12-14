import type { ComponentType } from 'react';

type PageModule = () => Promise<{ Component: ComponentType }>;

/** Routes whose real screen exists; every other route shows its placeholder. */
export const screenPages: Readonly<Record<string, PageModule>> = {
  '/': async () => ({
    Component: (await import('../../pages/guest/PublicHomePage'))
      .PublicHomePage,
  }),
  '/login': async () => ({
    Component: (await import('../../pages/guest/LoginPage')).LoginPage,
  }),
  '/register': async () => ({
    Component: (await import('../../pages/guest/RegisterPage')).RegisterPage,
  }),
  '/verify-email': async () => ({
    Component: (await import('../../pages/guest/VerifyEmailPage'))
      .VerifyEmailPage,
  }),
  '/forgot-password': async () => ({
    Component: (await import('../../pages/guest/ForgotPasswordPage'))
      .ForgotPasswordPage,
  }),
  '/reset-password': async () => ({
    Component: (await import('../../pages/guest/ResetPasswordPage'))
      .ResetPasswordPage,
  }),
  '/dashboard': async () => ({
    Component: (await import('../../pages/trader/DashboardPage')).DashboardPage,
  }),
  '/markets': async () => ({
    Component: (await import('../../pages/trader/MarketsPage')).MarketsPage,
  }),
  '/markets/spot/:symbol': async () => ({
    Component: (await import('../../pages/trader/SpotAnalysisPage'))
      .SpotAnalysisPage,
  }),
  '/markets/futures/:symbol': async () => ({
    Component: (await import('../../pages/trader/FuturesAnalysisPage'))
      .FuturesAnalysisPage,
  }),
  '/chart': async () => ({
    Component: (await import('../../pages/trader/ChartPage')).ChartPage,
  }),
  '/chart/:market': async () => ({
    Component: (await import('../../pages/trader/ChartPage')).ChartPage,
  }),
  '/chart/:market/:symbol': async () => ({
    Component: (await import('../../pages/trader/ChartPage')).ChartPage,
  }),
  '/trade/spot': async () => ({
    Component: (await import('../../pages/trader/TradeSpotPage')).TradeSpotPage,
  }),
  '/trade/spot/:symbol': async () => ({
    Component: (await import('../../pages/trader/TradeSpotPage')).TradeSpotPage,
  }),
  '/trade/futures': async () => ({
    Component: (await import('../../pages/trader/TradeFuturesPage'))
      .TradeFuturesPage,
  }),
  '/trade/futures/:symbol': async () => ({
    Component: (await import('../../pages/trader/TradeFuturesPage'))
      .TradeFuturesPage,
  }),
  '/trade/wallet': async () => ({
    Component: (await import('../../pages/trader/TradeWalletPage'))
      .TradeWalletPage,
  }),
  '/trade/orders': async () => ({
    Component: (await import('../../pages/trader/TradeOrdersPage'))
      .TradeOrdersPage,
  }),
  '/trade/pnl': async () => ({
    Component: (await import('../../pages/trader/TradePnlPage')).TradePnlPage,
  }),
  '/watchlist': async () => ({
    Component: (await import('../../pages/trader/WatchlistPage')).WatchlistPage,
  }),
  '/alerts': async () => ({
    Component: (await import('../../pages/trader/AlertsPage')).AlertsPage,
  }),
  '/notifications': async () => ({
    Component: (await import('../../pages/trader/NotificationsPage'))
      .NotificationsPage,
  }),
  '/journal': async () => ({
    Component: (await import('../../pages/trader/JournalPage')).JournalPage,
  }),
  '/journal/new': async () => ({
    Component: (await import('../../pages/trader/JournalManualPage'))
      .JournalManualPage,
  }),
  '/journal/:entryId': async () => ({
    Component: (await import('../../pages/trader/JournalEntryPage'))
      .JournalEntryPage,
  }),
  '/performance': async () => ({
    Component: (await import('../../pages/trader/PerformancePage'))
      .PerformancePage,
  }),
  '/plans': async () => ({
    Component: (await import('../../pages/trader/PlansPage')).PlansPage,
  }),
  '/plans/new': async () => ({
    Component: (await import('../../pages/trader/PlanCreatePage'))
      .PlanCreatePage,
  }),
  '/plans/:planId/edit': async () => ({
    Component: (await import('../../pages/trader/PlanEditPage')).PlanEditPage,
  }),
  '/plans/:planId': async () => ({
    Component: (await import('../../pages/trader/PlanDetailPage'))
      .PlanDetailPage,
  }),
  '/community': async () => ({
    Component: (await import('../../pages/trader/CommunityPage')).CommunityPage,
  }),
  '/community/topics': async () => ({
    Component: (await import('../../pages/trader/CommunityTopicsPage'))
      .CommunityTopicsPage,
  }),
  '/community/rules': async () => ({
    Component: (await import('../../pages/trader/CommunityRulesPage'))
      .CommunityRulesPage,
  }),
  '/community/articles': async () => ({
    Component: (await import('../../pages/trader/CommunityArticlesPage'))
      .CommunityArticlesPage,
  }),
  '/community/new': async () => ({
    Component: (await import('../../pages/trader/PostEditorPage'))
      .PostEditorPage,
  }),
  '/community/:postId/edit': async () => ({
    Component: (await import('../../pages/trader/PostEditorPage'))
      .PostEditorPage,
  }),
  '/community/:postId': async () => ({
    Component: (await import('../../pages/trader/PostDetailPage'))
      .PostDetailPage,
  }),
  '/community/members/:memberId': async () => ({
    Component: (await import('../../pages/trader/MemberPage')).MemberPage,
  }),
  '/subscription': async () => ({
    Component: (await import('../../pages/trader/SubscriptionPage'))
      .SubscriptionPage,
  }),
  '/subscription/payment-result': async () => ({
    Component: (await import('../../pages/trader/PaymentResultPage'))
      .PaymentResultPage,
  }),
  '/subscription/payments': async () => ({
    Component: (await import('../../pages/trader/PaymentHistoryPage'))
      .PaymentHistoryPage,
  }),
  // `/ai` stays the market analysis, for the links made before the split.
  '/ai': async () => ({
    Component: (await import('../../pages/trader/AiAssistantPage'))
      .AiMarketPage,
  }),
  '/ai/market': async () => ({
    Component: (await import('../../pages/trader/AiAssistantPage'))
      .AiMarketPage,
  }),
  '/ai/my-trading': async () => ({
    Component: (await import('../../pages/trader/AiAssistantPage'))
      .AiMyTradingPage,
  }),
  '/news': async () => ({
    Component: (await import('../../pages/trader/NewsPage')).NewsPage,
  }),
  '/news/:articleId': async () => ({
    Component: (await import('../../pages/trader/NewsArticlePage'))
      .NewsArticlePage,
  }),
  '/academy': async () => ({
    Component: (await import('../../pages/guest/AcademyPage')).AcademyPage,
  }),
  '/academy/glossary': async () => ({
    Component: (await import('../../pages/guest/AcademyGlossaryPage'))
      .AcademyGlossaryPage,
  }),
  '/academy/:slug': async () => ({
    Component: (await import('../../pages/guest/AcademyArticlePage'))
      .AcademyArticlePage,
  }),
  '/profile': async () => ({
    Component: (await import('../../pages/trader/ProfilePage')).ProfilePage,
  }),
  '/admin': async () => ({
    Component: (await import('../../pages/admin/AdminOverviewPage'))
      .AdminOverviewPage,
  }),
  '/admin/users': async () => ({
    Component: (await import('../../pages/admin/AdminUsersPage'))
      .AdminUsersPage,
  }),
  '/admin/users/:userId': async () => ({
    Component: (await import('../../pages/admin/AdminUserPage')).AdminUserPage,
  }),
  '/admin/reports': async () => ({
    Component: (await import('../../pages/admin/AdminReportsPage'))
      .AdminReportsPage,
  }),
  '/admin/packages': async () => ({
    Component: (await import('../../pages/admin/AdminPackagesPage'))
      .AdminPackagesPage,
  }),
  '/admin/payments': async () => ({
    Component: (await import('../../pages/admin/AdminPaymentsPage'))
      .AdminPaymentsPage,
  }),
  '/admin/pairs': async () => ({
    Component: (await import('../../pages/admin/AdminPairsPage'))
      .AdminPairsPage,
  }),
  '/admin/leverage-brackets': async () => ({
    Component: (await import('../../pages/admin/AdminBracketsPage'))
      .AdminBracketsPage,
  }),
  '/admin/market-health': async () => ({
    Component: (await import('../../pages/admin/AdminMarketHealthPage'))
      .AdminMarketHealthPage,
  }),
  '/admin/settings': async () => ({
    Component: (await import('../../pages/admin/AdminSettingsPage'))
      .AdminSettingsPage,
  }),
  '/admin/audit-log': async () => ({
    Component: (await import('../../pages/admin/AdminAuditLogPage'))
      .AdminAuditLogPage,
  }),
  '/admin/announcements': async () => ({
    Component: (await import('../../pages/admin/AdminAnnouncementsPage'))
      .AdminAnnouncementsPage,
  }),
  '/admin/announcements/new': async () => ({
    Component: (await import('../../pages/admin/AdminAnnouncementEditorPage'))
      .AdminAnnouncementEditorPage,
  }),
  '/admin/announcements/:postId': async () => ({
    Component: (await import('../../pages/admin/AdminAnnouncementEditorPage'))
      .AdminAnnouncementEditorPage,
  }),
  '/admin/ai-config': async () => ({
    Component: (await import('../../pages/admin/AdminAiConfigPage'))
      .AdminAiConfigPage,
  }),
  '/admin/news-sources': async () => ({
    Component: (await import('../../pages/admin/AdminNewsSourcesPage'))
      .AdminNewsSourcesPage,
  }),
  '/admin/news-articles': async () => ({
    Component: (await import('../../pages/admin/AdminNewsArticlesPage'))
      .AdminNewsArticlesPage,
  }),
  '/admin/academy': async () => ({
    Component: (await import('../../pages/admin/AdminAcademyPage'))
      .AdminAcademyPage,
  }),
  '/admin/academy/new': async () => ({
    Component: (await import('../../pages/admin/AdminAcademyEditorPage'))
      .AdminAcademyEditorPage,
  }),
  '/admin/academy/:articleId': async () => ({
    Component: (await import('../../pages/admin/AdminAcademyEditorPage'))
      .AdminAcademyEditorPage,
  }),
  '/admin/account': async () => ({
    Component: (await import('../../pages/admin/AdminAccountPage'))
      .AdminAccountPage,
  }),
};
