import type {
  AcademyArticleDraft,
  AcademyArticleStatus,
  AdminAcademyArticle,
  AdminAcademyArticlePage,
  AdminAcademyTopic,
  AcademyArticle,
  AcademyArticlePage,
  AcademyArticleQuery,
  AcademyArticleSummary,
  AcademyCompletedLesson,
  AcademyProgress,
  AcademyTerm,
  AcademyTopic,
  AdminLog,
  AccountAction,
  AccountRole,
  AdminPair,
  AdminDashboard,
  AdminPeriod,
  AdminReport,
  AdminUserDetail,
  ReportGrouping,
  AdminUserPage,
  AuditLogExport,
  AuditLogPage,
  BracketTemplate,
  AuditLogQuery,
  SystemEventPage,
  SystemEventQuery,
  SystemHealth,
  AdminUserQuery,
  AiAnswerPush,
  AiAskResult,
  AiConfiguration,
  AiConfigurationDraft,
  AiKeyOverview,
  AiConversation,
  AiConversationTopic,
  AiConversationPage,
  AiMessagePage,
  AiQuestion,
  AiQuota,
  Alert,
  AlertListQuery,
  AlertPage,
  AlertRule,
  AnnouncementDraft,
  CoinDiscussion,
  CoinMarket,
  CoinSentiment,
  CommentPage,
  Engagement,
  FeedQuery,
  Influencer,
  InfluencerRank,
  MemberCommentPage,
  MemberProfile,
  PostAuthor,
  PostSentiment,
  PostVotes,
  PostComment,
  PostDetail,
  PostDraft,
  PostMediaKind,
  PostMediaRef,
  PostPage,
  PostReport,
  OfficialCategory,
  AppNotification,
  CommentModerationAction,
  CommentModerationCase,
  CommentModerationResult,
  CommentQueuePage,
  ModeratedComment,
  ModerationAction,
  ModerationCase,
  ModerationQueuePage,
  ModerationResult,
  NotificationPage,
  EquityPoint,
  JournalEntry,
  JournalPage,
  JournalReview,
  ManualTradeInput,
  Strategy,
  PerformanceBreakdownKind,
  PerformanceBreakdownRow,
  PerformanceFilter,
  PerformanceInsights,
  PerformanceLeak,
  PerformanceLessonCode,
  PerformanceReview,
  PerformanceReviewLanguage,
  PerformanceSummary,
  Candle,
  CandleTimeframe,
  ChartTimeframe,
  FuturesMetrics,
  ISODateTime,
  KlineUpdate,
  MarketOverview,
  MarketPair,
  MarketTicker,
  MarketTrade,
  OrderBook,
  MarketType,
  PairAnalysis,
  PaperAccount,
  PaperAccountEvent,
  PaperEquity,
  SpotPnl,
  PaperFill,
  Decimal,
  PaperHistoryExport,
  PaperHistoryQuery,
  PaperPnlAnalysis,
  PaperReplacedOrder,
  PaperLedgerEntry,
  PaperLedgerQuery,
  PaperOrder,
  PaperPage,
  PaperResetQuota,
  PaperTransfer,
  PaperWalletReset,
  PaperWallet,
  PaperWalletType,
  PlacePaperOrder,
  PlacePaperOrderList,
  PaperOrderList,
  PlanCalculation,
  PlanInputs,
  PositionLevels,
  PositionUpdate,
  CloseEstimate,
  PlanListQuery,
  PlanPage,
  PositionStatus,
  NewsArticleDetail,
  NewsPage,
  NewsQuery,
  NewsCrawlLog,
  NewsCrawlLogPage,
  NewsSource,
  NewsSourceDraft,
  AdminNewsArticle,
  AdminNewsArticlePage,
  NewsSentimentCounts,
  AdminNewsArticleQuery,
  ProfileUpdate,
  RiskProfile,
  RiskProfileParams,
  RiskQuestion,
  RiskSuggestion,
  UserProfile,
  SubscriptionPackage,
  PaymentGateway,
  PaymentGatewayCode,
  OrderQuote,
  CreatedOrder,
  SubscriptionOrder,
  SubscriptionOrderPage,
  CurrentSubscription,
  TradingPlan,
  Watchlist,
  WatchlistItem,
  WatchlistItemUpdate,
  ExchangeSymbol,
  LeverageBracketInput,
  PairBrackets,
  PairSettings,
  PairStatus,
  SystemSetting,
  SharedPlanRecord,
  TokenMention,
  CommunityProfileUpdate,
  OpenInterestPoint,
} from '../../types/domain';

/** UI-facing contracts only. Pagination and transport DTOs need backend agreement. */
export interface ListRequest {
  cursor?: string;
  limit?: number;
  signal?: AbortSignal;
}
export interface ListResponse<T> {
  items: readonly T[];
  nextCursor: string | null;
}
export interface ReadService<T> {
  list(request?: ListRequest): Promise<ListResponse<T>>;
}
export interface CandlesRequest {
  market: MarketType;
  symbol: string;
  timeframe: CandleTimeframe;
  limit: number;
  /** Only candles opened before this instant (the backend's `to`). */
  before?: ISODateTime;
  signal?: AbortSignal;
}
/** A page of the trading chart (`/market/{market}/{symbol}/chart-candles`, TR-35). */
export interface ChartCandlesRequest {
  market: MarketType;
  symbol: string;
  timeframe: ChartTimeframe;
  limit: number;
  /** Only candles opened before this instant (the backend's `to`). */
  before?: ISODateTime;
  signal?: AbortSignal;
}
export interface ChartCandlesPage {
  /** Closed candles, oldest first. */
  candles: readonly Candle[];
  /** The exchange's forming candle, on the latest page only. */
  forming: Candle | null;
}
/** Public market data (`/market/**`, SRS 3.3.1); no token needed. */
export interface MarketService {
  /** The market list of coins and the whole market's figures (SCR-09). */
  getCoinMarket(signal?: AbortSignal): Promise<CoinMarket>;
  /** Every enabled pair of a market, in admin display order. */
  listPairs(
    market: MarketType,
    signal?: AbortSignal,
  ): Promise<readonly MarketPair[]>;
  /** Closed candles, oldest first. */
  getCandles(request: CandlesRequest): Promise<readonly Candle[]>;
  /**
   * The trading chart at any of its sixteen timeframes (TR-35): stored
   * ones from the database, the others from the exchange. 503 while the
   * exchange cannot be read.
   */
  getChartCandles(request: ChartCandlesRequest): Promise<ChartCandlesPage>;
  /**
   * Stored ticker snapshot (up to about a minute old) for the Delayed
   * fallback (CR-09); null until the backend has one.
   */
  getTicker(
    market: MarketType,
    symbol: string,
    signal?: AbortSignal,
  ): Promise<MarketTicker | null>;
  /**
   * The latest stored open interest of a Futures pair (NSF-04), from the
   * pair's stats; null without a reading or without FUTURES_ANALYSIS (D-60).
   */
  getFuturesOpenInterest(
    symbol: string,
    signal?: AbortSignal,
  ): Promise<OpenInterestPoint | null>;
  /**
   * Open interest, long/short ratio and settled funding series of a
   * Futures pair from `from` to now (at most 7 days; SRS 3.3.3).
   */
  getFuturesMetrics(
    symbol: string,
    from: ISODateTime,
    signal?: AbortSignal,
  ): Promise<FuturesMetrics>;
}

export type FeedStatus = 'connecting' | 'open' | 'closed' | 'unavailable';
/** Realtime market topics over STOMP (TD 9); public, no token. */
export interface MarketFeed {
  status(): FeedStatus;
  onStatus(listener: () => void): () => void;
  subscribeOverview(
    market: MarketType,
    listener: (overview: MarketOverview) => void,
  ): () => void;
  /** One pair's ticker, at most once a second (`/topic/ticker.*`). */
  subscribeTicker(
    market: MarketType,
    symbol: string,
    listener: (ticker: MarketTicker) => void,
  ): () => void;
  /** Closed and forming candles of one series (`/topic/kline.*`). */
  subscribeKline(
    market: MarketType,
    symbol: string,
    timeframe: CandleTimeframe,
    listener: (update: KlineUpdate) => void,
  ): () => void;
}
/**
 * Order book and market trades of the trading screens (TR-03, public):
 * `GET /market/{market}/{symbol}/depth` and `/trades`, then the topics
 * `/topic/depth.*` (a whole newer book each time) and `/topic/trades.*`
 * (the trades since the previous push, oldest first).
 */
export interface TradingMarketService {
  getDepth(
    market: MarketType,
    symbol: string,
    signal?: AbortSignal,
  ): Promise<OrderBook>;
  /** The latest trades, newest first (at most 50). */
  getTrades(
    market: MarketType,
    symbol: string,
    limit: number,
    signal?: AbortSignal,
  ): Promise<readonly MarketTrade[]>;
  subscribeDepth(
    market: MarketType,
    symbol: string,
    listener: (book: OrderBook) => void,
  ): () => void;
  subscribeTrades(
    market: MarketType,
    symbol: string,
    listener: (trades: readonly MarketTrade[]) => void,
  ): () => void;
}
/** `GET /analysis/{market}/{symbol}` (Trader; SRS 3.3.2, 3.3.3). */
export interface AnalysisService {
  get(
    market: MarketType,
    symbol: string,
    timeframe: CandleTimeframe,
    signal?: AbortSignal,
  ): Promise<PairAnalysis>;
}
/** Trading plans of the signed-in Trader (`/plans/**`; SRS 3.5.1–3.5.3). */
export interface TradingPlanService {
  list(query: PlanListQuery, signal?: AbortSignal): Promise<PlanPage>;
  get(id: string, signal?: AbortSignal): Promise<TradingPlan>;
  /**
   * DRAFT → ACTIVE after the server re-checks price, warnings and limit
   * (UC-18). A MARKET entry moved since the last save asks to confirm
   * (MSG51) or refuses (MSG52, BR-69); `confirmDeviation` repeats the
   * request with the Trader's confirmation.
   */
  activate(id: string, confirmDeviation?: boolean): Promise<TradingPlan>;
  /** DRAFT or ACTIVE → CANCELLED (UC-19). */
  cancel(id: string): Promise<TradingPlan>;
  /**
   * A new plan on a pair of the market lists (UC-16): a DRAFT, or ACTIVE
   * with `activate`; nothing is saved when activation is refused (MSG18,
   * MSG27, MSG51, MSG52). 403 MSG29 for a Futures plan outside the
   * caller's plan.
   */
  create(
    pairId: string,
    inputs: PlanInputs,
    activate: boolean,
    confirmDeviation?: boolean,
  ): Promise<TradingPlan>;
  /** SCR-17 risk panel for the values entered; nothing is saved. */
  calculate(
    pairId: string,
    inputs: PlanInputs,
    signal?: AbortSignal,
  ): Promise<PlanCalculation>;
  /**
   * Replaces a DRAFT's inputs (UC-17); with `activate` it is activated in the
   * same request, and nothing is saved when activation is refused.
   */
  update(
    id: string,
    inputs: PlanInputs,
    activate: boolean,
    confirmDeviation?: boolean,
  ): Promise<TradingPlan>;
  /**
   * TP-E: moves the stop loss and/or take profit of the plan's OPEN
   * position (D-124), checked against the current last price (MSG16 on the
   * field); the answer's position carries the new levels, their history
   * and `levelWarnings`. 409 MSG43 once the position is no longer open.
   */
  changeLevels(id: string, levels: PositionLevels): Promise<TradingPlan>;
  /**
   * SCR-19: the estimated exit of the plan's OPEN position now (UC-21);
   * 409 MSG43 without an open position, 503 without a current price.
   */
  closeEstimate(id: string, signal?: AbortSignal): Promise<CloseEstimate>;
  /** Closes the OPEN position at market (taker, slippage); MANUAL close. */
  closePosition(id: string): Promise<TradingPlan>;
  /** `/user/queue/positions` on the signed-in connection; returns unsubscribe. */
  subscribePositions(listener: (update: PositionUpdate) => void): () => void;
}
/** The signed-in Trader's watchlist (`/watchlist/**`; SRS 3.4.1). */
export interface WatchlistService {
  get(signal?: AbortSignal): Promise<Watchlist>;
  /** Appends a pair, named by the id the market list gives (FEQ-01). */
  add(pairId: string): Promise<WatchlistItem>;
  update(id: string, update: WatchlistItemUpdate): Promise<WatchlistItem>;
  /**
   * Removes the row and all its alerts (BR-16). Without `confirmedAlerts`
   * the server refuses with MSG26 when the row has alerts; pass the `n` the
   * Trader confirmed, and it refuses again if the count changed meanwhile.
   */
  remove(id: string, confirmedAlerts?: number): Promise<void>;
}
/** The signed-in Trader's alerts (`/alerts/**`; SRS 3.4.2, 3.4.3). */
export interface AlertsService {
  list(query: AlertListQuery, signal?: AbortSignal): Promise<AlertPage>;
  /** ACTIVE at once; the pair joins the watchlist if needed (BR-16). */
  create(pairId: string, rule: AlertRule): Promise<Alert>;
  /** A TRIGGERED or EXPIRED alert becomes ACTIVE; a PAUSED one stays PAUSED. */
  update(id: string, rule: AlertRule): Promise<Alert>;
  remove(id: string): Promise<void>;
  pause(id: string): Promise<Alert>;
  /** PAUSED → ACTIVE within the current plan's limits (BR-17, BR-64). */
  resume(id: string): Promise<Alert>;
}
/**
 * Demo trading (`/paper/**`, D-86, Trader only): virtual funds, never an
 * exchange. Grows with TR-F2…F5 (wallets, orders, positions).
 */
export interface PaperTradingService {
  /** Opens the caller's account with its virtual funds, once; idempotent (TR-04). */
  openAccount(signal?: AbortSignal): Promise<PaperAccount>;
  /** One wallet with its balances valued in USDT and BTC (TR-04). */
  getWallet(
    wallet: PaperWalletType,
    signal?: AbortSignal,
  ): Promise<PaperWallet>;
  /** Moves USDT out of `from` into the other wallet, once per `clientTransferId`. */
  transfer(transfer: {
    asset: 'USDT';
    from: PaperWalletType;
    amount: string;
    clientTransferId: string;
  }): Promise<PaperTransfer>;
  /**
   * Sets both wallets, Spot and Futures, back to their opening grants in one
   * go (D-86, Q-T5 revised): PRO and PREMIUM a few times per paid period,
   * counted once; refused, with neither wallet changed, while either wallet
   * has a working order or the Futures wallet an open position.
   */
  resetWallets(): Promise<PaperWalletReset>;
  /** The demo wallet resets of the current paid period. */
  resetQuota(signal?: AbortSignal): Promise<PaperResetQuota>;
  /** Transfers between the wallets, newest first. */
  transfers(
    query: { page: number; pageSize: number },
    signal?: AbortSignal,
  ): Promise<PaperPage<PaperTransfer>>;
  /** Every balance change (transaction history), newest first. */
  ledger(
    query: PaperLedgerQuery,
    signal?: AbortSignal,
  ): Promise<PaperPage<PaperLedgerEntry>>;
  /** Places a Spot order of any Spot type, once per `clientOrderId` (TR-06, TR-09, TR-11, TR-12). */
  placeOrder(order: PlacePaperOrder): Promise<PaperOrder>;
  /** Places an OCO, OTO or OTOCO (TR-10). */
  placeOrderList(list: PlacePaperOrderList): Promise<PaperOrderList>;
  /** Cancels a working order and releases what it locked; for an order of a group, the group. */
  cancelOrder(orderId: string): Promise<PaperOrder>;
  /** Cancels every order of a group that works or waits. */
  cancelOrderList(listId: string): Promise<PaperOrderList>;
  /** Cancels every working order on one pair. */
  cancelAll(pairId: string): Promise<readonly PaperOrder[]>;
  /** Working orders, newest first; every pair when `pairId` is null (TR-07). */
  openOrders(
    pairId: string | null,
    signal?: AbortSignal,
  ): Promise<readonly PaperOrder[]>;
  /** Order history, newest first. */
  orders(
    query: PaperHistoryQuery,
    signal?: AbortSignal,
  ): Promise<PaperPage<PaperOrder>>;
  /** Trade history (every fill), newest first; of one order with `orderId` (B5). */
  fills(
    query: PaperHistoryQuery,
    signal?: AbortSignal,
  ): Promise<PaperPage<PaperFill>>;
  /**
   * B4: cancels a working LIMIT or LIMIT_MAKER order outside a group and
   * places one at the new price (and quantity; else what was left), in one
   * transaction: a refused new order leaves the old one working.
   */
  replaceOrder(
    orderId: string,
    terms: { price: Decimal; quantity?: Decimal },
  ): Promise<PaperReplacedOrder>;
  /** B7: the order history of the filters as a CSV file (10,000 rows at most). */
  exportOrders(
    query: Omit<PaperHistoryQuery, 'page' | 'pageSize'>,
  ): Promise<PaperHistoryExport>;
  /** B7: the trade history of the filters as a CSV file (10,000 rows at most). */
  exportFills(
    query: Omit<PaperHistoryQuery, 'page' | 'pageSize'>,
  ): Promise<PaperHistoryExport>;
  /** TR-28: the period's daily PnL, deepest fall and closed trades; both wallets when `market` is null. */
  pnlAnalysis(
    market: 'SPOT' | 'FUTURES' | null,
    days: 7 | 30 | 90,
    signal?: AbortSignal,
  ): Promise<PaperPnlAnalysis>;
  /** Each Spot coin's average cost, value and unrealised PnL (TR-13). */
  spotPnl(signal?: AbortSignal): Promise<SpotPnl>;
  /** The account's worth now, today's PnL and the last `days` days (1–365). */
  equity(days: number, signal?: AbortSignal): Promise<PaperEquity>;
  /**
   * The pushes of the caller's account (TR-08), each after its change was
   * committed. A push missed (while not open) shows on the next read.
   */
  subscribeAccount(listener: (event: PaperAccountEvent) => void): () => void;
  /** 'open' while the pushes arrive; screens read on a rhythm otherwise. */
  accountFeedStatus(): FeedStatus;
  onAccountFeedStatus(listener: () => void): () => void;
}
/** Filters of `GET /journal` (SCR-20); every one optional but the page. */
export interface JournalListRequest {
  status?: PositionStatus;
  pairId?: string;
  market?: MarketType;
  /**
   * R1-05: SIMULATED (plans), DEMO_ORDER or MANUAL; all when absent. With a
   * lesson the API reads absent as SIMULATED, so ALL is sent instead.
   */
  source?: 'SIMULATED' | 'DEMO_ORDER' | 'MANUAL' | 'ALL';
  /** First day counted, yyyy-MM-dd (UTC+7). */
  from?: string;
  /** First day no longer counted, yyyy-MM-dd (UTC+7). */
  to?: string;
  /** By net P/L; only CLOSED trades match. */
  result?: 'WIN' | 'LOSS' | 'BREAKEVEN';
  strategyId?: string;
  /** Only the closed trades this lesson counts, the period on exit (D-172). */
  lesson?: PerformanceLessonCode;
  /** Only the closed trades this leak counts, read as a lesson; not with it. */
  leak?: PerformanceLeak;
  page: number;
  pageSize: number;
}
/** The Trader's journal (`/journal`, Trader only). */
export interface JournalService {
  list(request: JournalListRequest, signal?: AbortSignal): Promise<JournalPage>;
  /** SCR-21; 404 MSG41 when the trade is not the caller's. */
  get(id: string, signal?: AbortSignal): Promise<JournalEntry>;
  /** SCR-22, UC-24: records a manual trade. */
  record(input: ManualTradeInput): Promise<JournalEntry>;
  /** Replaces a manual trade; 409 MSG43 on a simulated one (BR-40). */
  edit(id: string, input: ManualTradeInput): Promise<JournalEntry>;
  /** Deletes a manual trade with its image; 409 MSG43 on a simulated one. */
  remove(id: string): Promise<void>;
  /** UC-23: replaces the whole review (a null clears its field). */
  review(id: string, review: JournalReview): Promise<JournalEntry>;
  /**
   * Uploads a chart image for the trade's review with a signed form and
   * resolves with its storage key, to be sent with the review (MSG32 when
   * the file or the storage refuses it).
   */
  uploadChartImage(
    id: string,
    file: File,
    onProgress?: (share: number) => void,
    signal?: AbortSignal,
  ): Promise<string>;
  /** `GET /strategies`: the strategies a trade can be tagged with. */
  strategies(signal?: AbortSignal): Promise<readonly Strategy[]>;
}
/** `/journal/performance/*` (SCR-23, Trader only). */
export interface PerformanceService {
  summary(
    filter: PerformanceFilter,
    signal?: AbortSignal,
  ): Promise<PerformanceSummary>;
  /** PRO and PREMIUM; FREE gets 403 MSG29. */
  breakdown(
    kind: PerformanceBreakdownKind,
    filter: PerformanceFilter,
    signal?: AbortSignal,
  ): Promise<readonly PerformanceBreakdownRow[]>;
  /** PRO and PREMIUM; FREE gets 403 MSG29. */
  equityCurve(
    filter: PerformanceFilter,
    signal?: AbortSignal,
  ): Promise<readonly EquityPoint[]>;
  /**
   * Every plan (D-169): FREE gets the verdict and the first lesson, with
   * `leaks` and `discipline` null.
   */
  insights(
    filter: PerformanceFilter,
    signal?: AbortSignal,
  ): Promise<PerformanceInsights>;
  /**
   * The AI review already written for these filters, language and trades,
   * or null (D-169 (5)); free. PREMIUM; others get 403 MSG29.
   */
  review(
    filter: PerformanceFilter,
    language: PerformanceReviewLanguage,
    signal?: AbortSignal,
  ): Promise<PerformanceReview | null>;
  /**
   * Writes the review for one question of the day's AI quota, or reads it
   * back free (MSG30 when used up, MSG31 when it failed).
   */
  writeReview(
    filter: PerformanceFilter,
    language: PerformanceReviewLanguage,
  ): Promise<PerformanceReview>;
}
/** What a reaction is on: a post (like, save) or a comment (like only). */
export type ReactionTarget =
  | { kind: 'post'; id: string; action: 'like' | 'save' }
  | { kind: 'comment'; id: string; action: 'like' };

/**
 * The community (SRS 3.7, D-98, D-99): Guests read the feed, a post, its
 * comments and member pages; writing, reacting and reporting are a
 * Trader's. Media goes straight from the browser to the media storage on a
 * form the backend signs, and the post names it by its key.
 */
export interface CommunityService {
  feed(query: FeedQuery, signal?: AbortSignal): Promise<PostPage>;
  /** Published announcements, newest first (BR-61). */
  pinned(
    query: { category?: OfficialCategory; page: number; pageSize: number },
    signal?: AbortSignal,
  ): Promise<PostPage>;
  coinDiscussion(symbol: string, signal?: AbortSignal): Promise<CoinDiscussion>;
  post(id: string, signal?: AbortSignal): Promise<PostDetail>;
  create(draft: PostDraft): Promise<PostDetail>;
  /** Files of the post not named again are deleted. */
  update(id: string, draft: PostDraft): Promise<PostDetail>;
  remove(id: string): Promise<void>;
  react(target: ReactionTarget, active: boolean): Promise<Engagement>;
  comments(
    postId: string,
    page: number,
    pageSize: number,
    signal?: AbortSignal,
  ): Promise<CommentPage>;
  comment(
    postId: string,
    content: string,
    parentCommentId: string | null,
  ): Promise<PostComment>;
  editComment(id: string, content: string): Promise<PostComment>;
  removeComment(id: string): Promise<void>;
  report(postId: string, report: PostReport): Promise<void>;
  /** Reports a comment that is not the caller's (D-125). */
  reportComment(commentId: string, report: PostReport): Promise<void>;
  member(id: string, signal?: AbortSignal): Promise<MemberProfile>;
  /**
   * How the plans a member shared went (D-165, D-171); public, MSG41 as the
   * member page.
   */
  planRecord(memberId: string, signal?: AbortSignal): Promise<SharedPlanRecord>;
  /** The coins a member's posts talk about, most posted first (D-99). */
  tokenMentions(
    memberId: string,
    limit: number,
    signal?: AbortSignal,
  ): Promise<readonly TokenMention[]>;
  /** A member's comments, newest first, each with its post (D-99). */
  memberComments(
    memberId: string,
    page: number,
    pageSize: number,
    signal?: AbortSignal,
  ): Promise<MemberCommentPage>;
  /** The posts a member liked or voted on, newest reaction first (D-99). */
  memberReactions(
    memberId: string,
    page: number,
    pageSize: number,
    signal?: AbortSignal,
  ): Promise<PostPage>;
  /** Votes a post Bullish or Bearish, or takes the vote back with null (D-99). */
  vote(postId: string, sentiment: PostSentiment | null): Promise<PostVotes>;
  /** Follows a member or stops; the count is their followers (D-99). */
  follow(memberId: string, active: boolean): Promise<Engagement>;
  /** Blocks a member or stops; the count is the caller's blocks (D-99). */
  block(memberId: string, active: boolean): Promise<Engagement>;
  /** Top Influencers, by influence or analytical depth (D-99). */
  influencers(
    rank: InfluencerRank,
    limit: number,
    signal?: AbortSignal,
  ): Promise<readonly Influencer[]>;
  /** The coins the week's posts talk about most (D-99). */
  trendingCoins(
    limit: number,
    signal?: AbortSignal,
  ): Promise<readonly CoinDiscussion[]>;
  /** How the community leans on each coin over 30 days (D-125); public. */
  coinSentiment(signal?: AbortSignal): Promise<readonly CoinSentiment[]>;
  /** Traders whose name starts with the text (D-99); a Trader's search. */
  searchMembers(
    text: string,
    signal?: AbortSignal,
  ): Promise<readonly PostAuthor[]>;
  /**
   * Signs a form, checks the file against its limits (MSG32) and uploads
   * it; the key goes into the post. `onProgress` gets 0–1.
   */
  upload(
    file: File,
    kind: PostMediaKind,
    onProgress?: (share: number) => void,
    signal?: AbortSignal,
  ): Promise<PostMediaRef>;
}
/**
 * The news feed of SCR-28 (SRS 3.8.1, UC-34), Trader only and the same on
 * every plan (D-122): newest first, filtered by coin, sentiment and period,
 * and the 24-hour count per sentiment.
 */
export interface NewsService {
  feed(query: NewsQuery, signal?: AbortSignal): Promise<NewsPage>;
  /** One article for its page in the app (D-125); a hidden one is not found. */
  article(id: string, signal?: AbortSignal): Promise<NewsArticleDetail>;
}

/**
 * The Academy console (T-114), Admin only: lessons in every status, the
 * lesson form (a new lesson is a draft; an edit names the version it was
 * made on), publish, hide, delete of a lesson that is not published, and
 * the topics with their number of lessons.
 */
export interface AcademyAdminService {
  articles(
    query: {
      status?: AcademyArticleStatus;
      topic?: string;
      page: number;
      pageSize: number;
    },
    signal?: AbortSignal,
  ): Promise<AdminAcademyArticlePage>;
  article(id: string, signal?: AbortSignal): Promise<AdminAcademyArticle>;
  create(draft: AcademyArticleDraft): Promise<AdminAcademyArticle>;
  update(
    id: string,
    draft: AcademyArticleDraft,
    version: number,
  ): Promise<AdminAcademyArticle>;
  publish(id: string): Promise<AdminAcademyArticle>;
  hide(id: string): Promise<AdminAcademyArticle>;
  remove(id: string): Promise<void>;
  topics(signal?: AbortSignal): Promise<readonly AdminAcademyTopic[]>;
  removeTopic(id: string): Promise<void>;
  /**
   * Uploads a cover photo straight to the media storage with a form the
   * backend signs, and gives the stored photo's address to send as
   * `coverImageUrl`. Rejects with `CoverUploadError` for a file the storage
   * would refuse or a failed upload.
   */
  uploadCover(
    file: File,
    onProgress?: (share: number) => void,
  ): Promise<string>;
}

/**
 * The Academy (T-114): lessons of crypto theory and a glossary that
 * everyone, a Guest included, reads. Only published lessons are served.
 */
export interface AcademyService {
  topics(signal?: AbortSignal): Promise<readonly AcademyTopic[]>;
  articles(
    query: AcademyArticleQuery,
    signal?: AbortSignal,
  ): Promise<AcademyArticlePage>;
  article(slug: string, signal?: AbortSignal): Promise<AcademyArticle>;
  /** The beginner path, in order. */
  path(signal?: AbortSignal): Promise<readonly AcademyArticleSummary[]>;
  terms(
    query: { q?: string; letter?: string },
    signal?: AbortSignal,
  ): Promise<readonly AcademyTerm[]>;
  /** A Trader's marked lessons and totals; the rest of the service is public. */
  progress(signal?: AbortSignal): Promise<AcademyProgress>;
  /** Idempotent: marking again keeps the first instant. */
  mark(slug: string): Promise<AcademyCompletedLesson>;
  unmark(slug: string): Promise<void>;
}

/**
 * The news part of the administration console, Admin only: the RSS
 * sources of SCR-41 (UC-49) with their crawl log and a crawl now
 * (T-080b), and the collected articles with their summary status, hide /
 * restore and summarize again (D-124).
 */
export interface NewsAdminService {
  sources(signal?: AbortSignal): Promise<readonly NewsSource[]>;
  createSource(draft: NewsSourceDraft): Promise<NewsSource>;
  updateSource(id: string, draft: NewsSourceDraft): Promise<NewsSource>;
  deleteSource(id: string): Promise<void>;
  crawlLogs(
    id: string,
    page: number,
    pageSize: number,
    signal?: AbortSignal,
  ): Promise<NewsCrawlLogPage>;
  /** Refused within a minute of the source's last crawl (MSG50). */
  crawlNow(id: string): Promise<NewsCrawlLog>;
  articles(
    query: AdminNewsArticleQuery,
    signal?: AbortSignal,
  ): Promise<AdminNewsArticlePage>;
  hide(id: string): Promise<AdminNewsArticle>;
  restore(id: string): Promise<AdminNewsArticle>;
  /** Waits for the model; a refusal comes back in `summaryError`. */
  summarize(id: string): Promise<AdminNewsArticle>;
  /** The 24-hour count of shown articles per sentiment (D-126). */
  sentimentSummary(signal?: AbortSignal): Promise<NewsSentimentCounts>;
}

/**
 * The report moderation queue of SCR-36 (SRS 3.11.3, UC-43), Admin only:
 * posts with open reports, opening one (its reports become REVIEWING),
 * deciding all its reports at once, reading any post and restoring a
 * hidden one. Every decision is audited by the backend (BR-57).
 */
export interface ModerationService {
  queue(
    page: number,
    pageSize: number,
    signal?: AbortSignal,
  ): Promise<ModerationQueuePage>;
  open(postId: string, signal?: AbortSignal): Promise<ModerationCase>;
  decide(
    postId: string,
    action: ModerationAction,
    note: string | null,
  ): Promise<ModerationResult>;
  post(id: string, signal?: AbortSignal): Promise<PostDetail>;
  /** The hidden posts, hidden most recently first (DEF-04). */
  hidden(
    page: number,
    pageSize: number,
    signal?: AbortSignal,
  ): Promise<PostPage>;
  restore(id: string): Promise<PostDetail>;
  /** The comments with open reports, reported longest ago first (D-125). */
  commentQueue(
    page: number,
    pageSize: number,
    signal?: AbortSignal,
  ): Promise<CommentQueuePage>;
  /** Opens a reported comment; its open reports become REVIEWING. */
  openComment(commentId: string): Promise<CommentModerationCase>;
  decideComment(
    commentId: string,
    action: CommentModerationAction,
    note: string | null,
  ): Promise<CommentModerationResult>;
  /** Shows a hidden comment again. */
  restoreComment(commentId: string): Promise<ModeratedComment>;
}

/**
 * The official announcements of the administration console (UC-44,
 * BR-61), Admin only: published and hidden ones, newest first; written
 * with the SCR-26 form and a category, pinned above the community feed.
 */
export interface AnnouncementService {
  list(
    query: { category?: OfficialCategory; page: number; pageSize: number },
    signal?: AbortSignal,
  ): Promise<PostPage>;
  /** Any post by id, whatever its status (BR-47). */
  get(id: string, signal?: AbortSignal): Promise<PostDetail>;
  create(draft: AnnouncementDraft): Promise<PostDetail>;
  update(id: string, draft: AnnouncementDraft): Promise<PostDetail>;
  remove(id: string): Promise<void>;
}

/**
 * The pairs of the administration console (UC-45, UC-46), Admin only: the
 * pairs with their markets, a new pair from the exchange's symbols, a
 * pair's settings (status, market switches, leverage ceiling, order) and
 * its leverage brackets, replaced as a whole.
 */
export interface AdminPairService {
  list(
    query: { q?: string; status?: PairStatus },
    signal?: AbortSignal,
  ): Promise<AdminPair[]>;
  exchangeSymbols(q: string, signal?: AbortSignal): Promise<ExchangeSymbol[]>;
  register(symbol: string): Promise<AdminPair>;
  update(pairId: string, settings: PairSettings): Promise<AdminPair>;
  brackets(pairId: string, signal?: AbortSignal): Promise<PairBrackets>;
  replaceBrackets(
    pairId: string,
    brackets: readonly LeverageBracketInput[],
  ): Promise<PairBrackets>;
  /** The ready-made brackets to start from, amounts worked out (BR-27). */
  bracketTemplates(signal?: AbortSignal): Promise<BracketTemplate[]>;
}

/**
 * The system settings of the administration console (UC-51), Admin only:
 * every setting with its range, and one setting changed at a time. New
 * operations use a new value at once.
 */
export interface AdminSettingService {
  list(signal?: AbortSignal): Promise<SystemSetting[]>;
  update(key: string, value: string): Promise<SystemSetting>;
}

/**
 * The user accounts of the administration console (UC-42), Admin only: a
 * page of accounts searched and filtered, one account with its activity
 * and audit, and the status and role changes, each with a reason. Locking,
 * banning and a new role end the account's sessions (BR-06).
 */
/**
 * SCR-33 of the administration console (UC-40, UC-41), Admin only: the
 * indicators of a period, the management report grouped by day, week or
 * month, and its CSV export. MSG15 on `from` when it is after `to`, or for
 * a report of more than 366 rows.
 */
export interface AdminDashboardService {
  dashboard(period: AdminPeriod, signal?: AbortSignal): Promise<AdminDashboard>;
  report(
    period: AdminPeriod,
    groupBy: ReportGrouping,
    signal?: AbortSignal,
  ): Promise<AdminReport>;
  /** The same report as CSV text (UTF-8, a header line then one per group). */
  exportReport(period: AdminPeriod, groupBy: ReportGrouping): Promise<string>;
}

/** SCR-44 (UC-46): the audit log, the system log and the health panel. */
export interface AdminAuditService {
  auditLog(query: AuditLogQuery, signal?: AbortSignal): Promise<AuditLogPage>;
  /** The same search as CSV text, at most 10,000 entries. */
  exportAuditLog(query: Omit<AuditLogQuery, 'page'>): Promise<AuditLogExport>;
  systemEvents(
    query: SystemEventQuery,
    signal?: AbortSignal,
  ): Promise<SystemEventPage>;
  health(signal?: AbortSignal): Promise<SystemHealth>;
}

export interface AdminUserService {
  search(query: AdminUserQuery, signal?: AbortSignal): Promise<AdminUserPage>;
  get(userId: string, signal?: AbortSignal): Promise<AdminUserDetail>;
  act(
    userId: string,
    action: AccountAction,
    reason: string,
  ): Promise<AdminUserDetail>;
  changeRole(
    userId: string,
    role: AccountRole,
    reason: string,
  ): Promise<AdminUserDetail>;
}

/**
 * The notification center and the bell (SRS 3.4.5, UC-15): the caller's
 * notifications newest first, the unread count, marking read, and the
 * pushes of new ones on the signed-in connection.
 */
export interface NotificationService {
  list(
    query: { unreadOnly: boolean; page: number; pageSize: number },
    signal?: AbortSignal,
  ): Promise<NotificationPage>;
  unreadCount(signal?: AbortSignal): Promise<number>;
  /** Opening a notification marks it read; a read one keeps its time. */
  markRead(id: string): Promise<AppNotification>;
  /** Resolves with the unread count after, zero. */
  markAllRead(): Promise<number>;
  /** New notifications as they are written; a missed one shows on the next read. */
  subscribe(listener: (notification: AppNotification) => void): () => void;
  /** 'open' while the pushes arrive; the bell reads on a rhythm otherwise. */
  feedStatus(): FeedStatus;
  onFeedStatus(listener: () => void): () => void;
}
/**
 * The AI Assistant of SCR-29 (UC-35, UC-36): conversations, their messages,
 * asking a question (answered later, pushed on `/user/queue/ai`) and the
 * daily quota (BR-50).
 */
export interface AiService {
  /** Of one topic, or of every topic when null. */
  conversations(
    page: number,
    pageSize: number,
    topic: AiConversationTopic | null,
    signal?: AbortSignal,
  ): Promise<AiConversationPage>;
  /** A MY_TRADING conversation has no pair: its plan names one. */
  start(
    topic: AiConversationTopic,
    pairId: string | null,
  ): Promise<AiConversation>;
  rename(id: string, title: string): Promise<AiConversation>;
  remove(id: string): Promise<void>;
  /** The newest first. */
  messages(
    id: string,
    page: number,
    pageSize: number,
    signal?: AbortSignal,
  ): Promise<AiMessagePage>;
  /** Stores the question as PENDING; the answer comes later (MSG30 when the quota is used up). */
  ask(id: string, question: AiQuestion): Promise<AiAskResult>;
  quota(signal?: AbortSignal): Promise<AiQuota>;
  /** Answers as they are written; nothing without the signed-in connection. */
  subscribeAnswers(listener: (push: AiAnswerPush) => void): () => void;
}

/** The AI configuration versions of SCR-42 (UC-50), Admin only. */
export interface AiAdminService {
  list(signal?: AbortSignal): Promise<readonly AiConfiguration[]>;
  /** Saved inactive. */
  create(draft: AiConfigurationDraft): Promise<AiConfiguration>;
  /** Deactivates the previous active version. */
  activate(id: string): Promise<AiConfiguration>;
  /** The AI Service's keys: state, use today and in total, OpenRouter credit. */
  keys(signal?: AbortSignal): Promise<AiKeyOverview>;
}
/**
 * Packages, orders and the plan held (`/billing/**`, T-066..T-069). A
 * redirect back from the gateway proves nothing: only the order status the
 * backend reports after the gateway's IPN does.
 */
export interface SubscriptionService {
  packages(signal?: AbortSignal): Promise<readonly SubscriptionPackage[]>;
  gateways(signal?: AbortSignal): Promise<readonly PaymentGateway[]>;
  quote(packageCode: string): Promise<OrderQuote>;
  createOrder(
    packageCode: string,
    gateway: PaymentGatewayCode,
  ): Promise<CreatedOrder>;
  orders(
    request: { page: number; pageSize: number },
    signal?: AbortSignal,
  ): Promise<SubscriptionOrderPage>;
  order(orderCode: string, signal?: AbortSignal): Promise<SubscriptionOrder>;
  /**
   * The Trader cancelled the gateway's page (DS-04b): the backend asks the
   * gateway, cancels the order there and returns it, FAILED once nothing is
   * payable. Repeating it changes nothing.
   */
  cancelOrder(orderCode: string): Promise<SubscriptionOrder>;
  current(signal?: AbortSignal): Promise<CurrentSubscription>;
}
export type AdminService = ReadService<AdminLog>;

/** Account settings of the signed-in Trader (`/me/*`; the password is in `AuthService`). */
export interface ProfileService {
  get(signal?: AbortSignal): Promise<UserProfile>;
  update(update: ProfileUpdate): Promise<void>;
  updateNotifications(preferences: {
    email: boolean;
    push: boolean;
  }): Promise<void>;
  getRiskProfile(signal?: AbortSignal): Promise<RiskProfileParams>;
  /** AGGRESSIVE requires the MSG48 confirmation first. */
  chooseRiskProfile(
    profile: RiskProfile,
    confirmAggressive: boolean,
  ): Promise<void>;
  getQuestionnaire(signal?: AbortSignal): Promise<readonly RiskQuestion[]>;
  suggestRiskProfile(
    answers: Readonly<Record<string, string>>,
  ): Promise<RiskSuggestion>;
  /** Saves the Edit dialog of the member page, as a whole (D-99). */
  updateCommunityProfile(update: CommunityProfileUpdate): Promise<void>;
  /**
   * Uploads an avatar or banner straight to the media storage with a form
   * the backend signs, answering the key to save it under (D-98, D-99).
   */
  uploadProfileImage(
    file: File,
    onProgress?: (share: number) => void,
    signal?: AbortSignal,
  ): Promise<string>;
}
