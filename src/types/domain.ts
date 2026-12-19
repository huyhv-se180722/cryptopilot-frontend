/**
 * Frontend domain vocabulary derived from the requirement baseline.
 * These are NOT approved backend wire schemas. Adapters must validate and map DTOs.
 * Financial decimal values remain strings until an agreed decimal calculation layer exists.
 */
export type Decimal = string;
export type ISODateTime = string;
export type MarketType = 'spot' | 'futures';
export type Role = 'Guest' | 'Trader' | 'Admin';
export type AccountRole = Exclude<Role, 'Guest'>;
/** Account status (SRS 3.2.3 / BR-06): LOCKED and BANNED accounts cannot sign in. */
export type AccountStatus = 'active' | 'locked' | 'banned';

export interface User {
  id: string;
  email: string;
  displayName: string;
  role: AccountRole;
  status: AccountStatus;
}
/** Subscription plan tiers (ADR-009). Package names and prices are backend data. */
export type PlanTier = 'FREE' | 'PRO' | 'PREMIUM';
/** Plan feature gates; which tier includes which is decided by the backend. */
export type PlanFeature =
  | 'FUTURES_ANALYSIS'
  | 'SCORE_COMPONENTS'
  | 'INDICATOR_ALERT'
  | 'EXTERNAL_ALERT_CHANNELS'
  | 'ADVANCED_PERFORMANCE'
  | 'NEWS_AI_INSIGHT'
  | 'AI_PERFORMANCE_CONTEXT'
  | 'VIDEO_POST';
/** Numeric plan limits. */
export type PlanLimit =
  'ACTIVE_PLAN_MAX' | 'WATCHLIST_MAX' | 'ACTIVE_ALERT_MAX' | 'AI_CHAT_DAILY';
export interface PlanEntitlements {
  tier: PlanTier;
  features: readonly PlanFeature[];
  /** null means unlimited; a missing key means not reported. */
  limits: Readonly<Partial<Record<PlanLimit, number | null>>>;
}
/**
 * 'unknown' while no backend source reports the caller's plan (FEQ-02):
 * the UI then gates nothing up front and relies on the server refusal.
 */
export type Entitlements = PlanEntitlements | 'unknown';
export interface Session {
  user: User;
  entitlements: Entitlements;
  /** The profile read to open the session, so the first screen need not read it again. */
  profile?: { data: UserProfile; readAt: number };
}
/** A pair enabled by Admin on one market, in admin display order (BR-07). */
export interface MarketPair {
  /**
   * The id requests name the pair by (watchlist, alerts, plans, demo
   * orders); one id per symbol on both markets (FEQ-01).
   */
  pairId: string;
  symbol: string;
  market: MarketType;
  baseAsset: string | null;
  quoteAsset: string | null;
  baseAssetName: string | null;
  logoUrl: string | null;
  /** Price precision (CR-02); null until the exchange filters are synced. */
  tickSize: Decimal | null;
  /** Quantity increment; null until the exchange filters are synced. */
  stepSize: Decimal | null;
  /** Smallest order value in the quote asset; null until the filters are synced. */
  minNotional: Decimal | null;
  displayOrder: number;
}

/**
 * Latest ticker of a pair. Spot carries last price and 24h statistics;
 * Futures carries mark, index and funding only (no 24h data, M-09).
 */
export interface MarketTicker {
  market: MarketType;
  symbol: string;
  /** Exchange event time (stream) or snapshot time (REST fallback). */
  sourceTime: ISODateTime;
  lastPrice: Decimal | null;
  bestBid: Decimal | null;
  bestAsk: Decimal | null;
  high24h: Decimal | null;
  low24h: Decimal | null;
  /** Already a percent, e.g. "1.25". */
  changePercent24h: Decimal | null;
  /** 24h volume in the base asset, e.g. BTC of BTCUSDT. */
  baseVolume24h: Decimal | null;
  quoteVolume24h: Decimal | null;
  markPrice: Decimal | null;
  indexPrice: Decimal | null;
  /** A fraction: "0.0001" is 0.01 %. */
  fundingRate: Decimal | null;
  nextFundingTime: ISODateTime | null;
}

export interface MarketOverview {
  market: MarketType;
  serverTime: ISODateTime;
  tickers: readonly MarketTicker[];
}

export type CandleTimeframe = '15m' | '1h' | '4h' | '1d';

/**
 * The trading chart's sixteen intervals (TR-35): the four stored ones
 * (BR-08) and twelve the backend reads from the exchange; 1s on Spot only.
 */
export type ChartTimeframe =
  | '1s'
  | '1m'
  | '3m'
  | '5m'
  | CandleTimeframe
  | '30m'
  | '2h'
  | '6h'
  | '8h'
  | '12h'
  | '3d'
  | '1w'
  | '1M';

/** A candle; prices stay decimal strings. */
export interface Candle {
  openTime: ISODateTime;
  open: Decimal;
  high: Decimal;
  low: Decimal;
  close: Decimal;
  /** Volume in the base asset (the Volume panel and its SMA20, BR-12). */
  baseVolume: Decimal;
  quoteVolume: Decimal;
}

/**
 * A candle as the stream reports it (`/topic/kline.*`): `closed: false`
 * is the forming candle, drawn as provisional (SRS 3.3.2).
 */
export interface KlineUpdate {
  market: MarketType;
  symbol: string;
  timeframe: CandleTimeframe;
  closed: boolean;
  candle: Candle;
}
/** Style preset the setup score is read with (D-53); its timeframe in the score. */
export type SetupPreset = 'SCALPING' | 'DAY_TRADING' | 'SWING';

/** Component scores 0–100 (BR-13); null where history is insufficient. */
export interface ComponentScores {
  formulaVersion: string | null;
  trend: Decimal | null;
  momentum: Decimal | null;
  volume: Decimal | null;
  level: Decimal | null;
  /** Futures only (BR-13); absent on Spot. */
  derivatives?: Decimal | null;
}

/** Side whose evaluation gave the Futures score; not part of it (BR-13). */
export type DominantSide = 'LONG' | 'SHORT' | 'NEUTRAL';

export interface SetupScore {
  /** 0–100 integer; null = insufficient data (never shown as 0). */
  score: number | null;
  preset: SetupPreset;
  presetVersion: string;
  /** The preset's timeframe, which may differ from the chart's. */
  timeframe: CandleTimeframe;
  openTime: ISODateTime | null;
  components: ComponentScores;
  /**
   * The server left the components out for the caller's plan (CR-08):
   * shown locked with MSG29 even when the session does not know the plan.
   */
  componentsLocked: boolean;
  /** Futures only; null when the score is insufficient. */
  dominantSide?: DominantSide | null;
}

export type IndicatorName =
  | 'sma20'
  | 'ema20'
  | 'ema50'
  | 'ema200'
  | 'rsi14'
  | 'macdLine'
  | 'macdSignal'
  | 'macdHistogram'
  | 'bbUpper'
  | 'bbMiddle'
  | 'bbLower'
  | 'volumeSma20';

/** `GET /analysis/{market}/{symbol}` of one timeframe (UC-10). */
export interface PairAnalysis {
  symbol: string;
  market: MarketType;
  timeframe: CandleTimeframe;
  /** Candle the values belong to; null = no data yet. */
  openTime: ISODateTime | null;
  indicators: Readonly<Record<IndicatorName, Decimal | null>>;
  /** BR-14 swing levels; null when none. */
  nearestSupport: Decimal | null;
  nearestResistance: Decimal | null;
  setupScore: SetupScore;
}

/** A stored 5-minute open interest point (NSF-04, BR-10). */
export interface OpenInterestPoint {
  time: ISODateTime;
  /** In contracts (base asset). */
  openInterest: Decimal;
  /** In the quote asset; null when the source gave none. */
  openInterestValue: Decimal | null;
}

/** A stored 5-minute global long/short account ratio point (BR-10). */
export interface LongShortPoint {
  time: ISODateTime;
  longShortRatio: Decimal;
  /** Fractions of accounts, e.g. "0.6481". */
  longAccountRatio: Decimal;
  shortAccountRatio: Decimal;
}

/** A settled funding (BR-11): rate as a fraction at the source's instant. */
export interface FundingSettlement {
  fundingTime: ISODateTime;
  fundingRate: Decimal;
  markPrice: Decimal | null;
}

/**
 * Futures metric series over `[from, to)`; sparse, no point assumed every
 * 5 minutes. `availableFrom` is the earliest stored point of each series
 * (null when none), used to state the available period (SRS 3.3.3).
 */
export interface FuturesMetrics {
  symbol: string;
  from: ISODateTime;
  to: ISODateTime;
  openInterest: readonly OpenInterestPoint[];
  longShortRatio: readonly LongShortPoint[];
  fundingSettlements: readonly FundingSettlement[];
  availableFrom: {
    openInterest: ISODateTime | null;
    longShortRatio: ISODateTime | null;
    fundingSettlements: ISODateTime | null;
  };
}
/**
 * Plan lifecycle (BR-32): DRAFT → ACTIVE | CANCELLED; ACTIVE → EXECUTED |
 * CANCELLED | EXPIRED | INVALIDATED (BR-68, D-111).
 */
export type PlanStatus =
  'DRAFT' | 'ACTIVE' | 'EXECUTED' | 'CANCELLED' | 'EXPIRED' | 'INVALIDATED';
/** SCR-16 tabs; the last one holds CANCELLED, EXPIRED and INVALIDATED. */
export type PlanTab = 'DRAFT' | 'ACTIVE' | 'EXECUTED' | 'CANCELLED_EXPIRED';
export type PlanDirection = 'LONG' | 'SHORT';
/** STOP: a stop-market entry for breakouts, `entryPrice` its stop (D-111). */
export type PlanEntryType = 'LIMIT' | 'MARKET' | 'STOP';
/** The timeframe a plan was analysed on (BR-70, D-112). */
export type PlanTimeframe = '15m' | '1h' | '4h' | '1d';
/** Why a waiting plan became INVALIDATED (BR-68). */
export type PlanInvalidationReason =
  'TAKE_PROFIT_REACHED' | 'STOP_LOSS_REACHED' | 'INVALIDATION_PRICE';
export type WarningSeverity = 'INFO' | 'WARNING' | 'BLOCKING';
/** BR-28, BR-29; the UI words each type itself. */
export type PlanWarningType =
  | 'INSUFFICIENT_CAPITAL'
  | 'SL_BEYOND_LIQUIDATION'
  | 'LOW_RR'
  | 'OVERSIZED_POSITION'
  | 'HIGH_LEVERAGE'
  | 'TOTAL_OPEN_RISK'
  | 'WIDE_STOP_LOSS'
  | 'HIGH_FUNDING_RATE'
  | 'HIGH_FEE_SHARE';

export interface PlanWarning {
  type: PlanWarningType;
  severity: WarningSeverity;
}

/** Risk calculation stored with the plan (BR-31); Futures adds margin, MMR and liquidation. */
export interface PlanSnapshot {
  positionQuantity: Decimal;
  notionalValue: Decimal;
  initialMargin: Decimal | null;
  maintenanceMarginRateUsed: Decimal | null;
  riskAmount: Decimal;
  rewardAmount: Decimal;
  riskRewardRatio: Decimal;
  estimatedLiquidationPrice: Decimal | null;
  /**
   * Expected trading costs (BR-29, D-116), read from each answer and never
   * computed here; all null on a plan saved before the backend had them.
   * Funding and the liquidation fee are not in them.
   */
  estimatedEntryFee: Decimal | null;
  estimatedStopLossExitFee: Decimal | null;
  estimatedTakeProfitExitFee: Decimal | null;
  estimatedSlippage: Decimal | null;
  /** The risk amount plus the costs of a stop loss exit. */
  lossAtStopLoss: Decimal | null;
  /** The costs over the risk amount, a fraction ("0.19950000"). */
  feeShareOfRisk: Decimal | null;
  /** The reward over the real loss, both after costs. */
  netRiskReward: Decimal | null;
}

/**
 * A row of SCR-16. The pair is named by its id only, which the market lists
 * resolve to a symbol (FEQ-01).
 */
export interface TradingPlanSummary {
  id: string;
  pairId: string;
  market: MarketType;
  direction: PlanDirection;
  entryType: PlanEntryType;
  entryPrice: Decimal;
  /**
   * MARKET only: the reference price moved by the configured slippage, the
   * price the quantity is sized on (D-112); null for LIMIT and STOP.
   */
  expectedFillPrice: Decimal | null;
  stopLoss: Decimal;
  takeProfit: Decimal;
  /** Null on Spot. */
  leverage: number | null;
  riskAmount: Decimal;
  riskRewardRatio: Decimal;
  status: PlanStatus;
  createdAt: ISODateTime;
  activatedAt: ISODateTime | null;
  expiresAt: ISODateTime | null;
  invalidatedAt: ISODateTime | null;
  invalidationReason: PlanInvalidationReason | null;
  /** EXECUTED rows only (T-048a); null otherwise and for a plan filled before. */
  positionStatus: PositionStatus | null;
}

export type PositionStatus = 'OPEN' | 'CLOSED';
/** How a position ended (BR-35, BR-37, UC-21). */
export type PositionCloseReason =
  'TAKE_PROFIT' | 'STOP_LOSS' | 'MANUAL' | 'LIQUIDATION';

/** One change of the levels of an open position (D-124), oldest first. */
export interface PositionLevelChange {
  changedAt: ISODateTime;
  oldStopLoss: Decimal | null;
  oldTakeProfit: Decimal | null;
  newStopLoss: Decimal | null;
  newTakeProfit: Decimal | null;
}

/**
 * The simulated position of an EXECUTED plan (SCR-18, UC-20, BR-34…BR-38).
 * Every amount is the server's: the UI never computes P/L or fees (D-97).
 */
export interface PlanPosition {
  status: PositionStatus;
  /** The entry as filled, slippage included. */
  fillPrice: Decimal;
  quantity: Decimal;
  entryTime: ISODateTime;
  entryFee: Decimal;
  /** Futures, at the fill price; null on Spot. */
  liquidationPrice: Decimal | null;
  /** OPEN only: Futures mark, Spot last price; null when not cached. */
  currentPrice: Decimal | null;
  /** OPEN only: by the current price, no fees and no funding (Q-55). */
  unrealizedPnl: Decimal | null;
  /** CLOSED only from here to `provisional`. */
  exitPrice: Decimal | null;
  exitTime: ISODateTime | null;
  closeReason: PositionCloseReason | null;
  /** The price result, no fees, no funding (BR-35). */
  realizedPnl: Decimal | null;
  /** Entry and exit fee, or the clearance fee of a liquidation (BR-36). */
  feeAmount: Decimal | null;
  /** Futures: + received / − paid so far; null on Spot. */
  fundingFeeAmount: Decimal | null;
  /** The headline P/L: realized − fees + funding (BR-38). */
  netPnl: Decimal | null;
  /** A funding settlement may still change `netPnl`. */
  provisional: boolean;
  /** The levels the exits use now (D-124); null from a backend before TP-E. */
  stopLoss: Decimal | null;
  takeProfit: Decimal | null;
  /** The levels at the fill; never change. */
  originalStopLoss: Decimal | null;
  originalTakeProfit: Decimal | null;
  /** A stop loss was once moved further from the entry than the original. */
  stopWidened: boolean;
  levelChangeCount: number;
  levelChanges: readonly PositionLevelChange[];
  /** OPEN only: the stop at which the net P/L is about zero. */
  breakevenPrice: Decimal | null;
  breakevenProvisional: boolean;
  /** Only in the answer of a change: the risk limits a widened stop breaks. */
  levelWarnings: readonly PlanWarning[];
  /** The first 1-minute candle the current levels act on; null if never changed. */
  levelsEffectiveFrom: ISODateTime | null;
  /**
   * The plan was carried out with paper orders (RF-33): the position is held
   * on the demo account; close and level changes still work from the plan detail.
   */
  onDemoAccount: boolean;
}

/**
 * A MARKET activation refused for the entry's move since the last save
 * (BR-69, TP-C), in R (positive = worse): MSG51 asks to confirm with the
 * re-sized plan; MSG52 refuses (beyond the limit or past the take profit).
 */
export type EntryDeviation =
  | {
      kind: 'confirm';
      deviationR: Decimal;
      maxDeviationR: Decimal;
      expectedFillPrice: Decimal;
      positionQuantity: Decimal;
      riskRewardRatio: Decimal;
      /** The R:R after fees (TP-0). */
      netRiskReward: Decimal | null;
    }
  | {
      kind: 'refused';
      deviationR: Decimal;
      maxDeviationR: Decimal;
      expectedFillPrice: Decimal | null;
      takeProfitReached: boolean;
    };

/**
 * SCR-19: what closing the position now would give (UC-21, T-046), by the
 * current last price moved by the slippage; not stored, not reserved.
 */
export interface CloseEstimate {
  currentPrice: Decimal;
  estimatedExitPrice: Decimal;
  /** The price result, no fees, no funding. */
  priceResult: Decimal;
  entryFee: Decimal;
  /** At the taker rate. */
  estimatedExitFee: Decimal;
  /** Futures: + received / − paid so far; null on Spot. */
  fundingSoFar: Decimal | null;
  fundingProvisional: boolean;
  estimatedNetPnl: Decimal;
  at: ISODateTime;
}

/** `/user/queue/positions`: a position of the Trader changed (it closed). */
export interface PositionUpdate {
  planId: string;
  status: PositionStatus;
  closeReason: PositionCloseReason | null;
  netPnl: Decimal | null;
  provisional: boolean;
}

/** New levels of an OPEN position (D-124); null keeps the current one. */
export interface PositionLevels {
  stopLoss: Decimal | null;
  takeProfit: Decimal | null;
}

/** SCR-18: inputs, snapshot, warnings and status history of one plan. */
export interface TradingPlan {
  id: string;
  pairId: string;
  market: MarketType;
  direction: PlanDirection;
  entryType: PlanEntryType;
  entryPrice: Decimal;
  /**
   * MARKET only: the reference price moved by the configured slippage, the
   * price the quantity is sized on (D-112); null for LIMIT and STOP.
   */
  expectedFillPrice: Decimal | null;
  stopLoss: Decimal;
  takeProfit: Decimal;
  capital: Decimal;
  riskPercent: Decimal;
  leverage: number | null;
  marginMode: 'ISOLATED' | null;
  expiresAt: ISODateTime | null;
  note: string | null;
  /**
   * The entry the deviation is measured from: the entered price (LIMIT,
   * STOP), the price of the last save (MARKET) (BR-69).
   */
  plannedEntryPrice: Decimal | null;
  /** LIMIT and STOP only (BR-68). */
  invalidationPrice: Decimal | null;
  /** The plan's own entry deviation limit in R; null for the system's. */
  maxEntryDeviationR: Decimal | null;
  /** Always set by a backend with plan validity (TP-A); null from one without. */
  analysisTimeframe: PlanTimeframe | null;
  status: PlanStatus;
  invalidationReason: PlanInvalidationReason | null;
  /**
   * The setup score taken at activation, 0–100 (D-112); null before it or
   * when none could be read. Shown as given, never computed here.
   */
  setupScoreAtPlan: Decimal | null;
  /** The preset it was read under, e.g. "DAY_TRADING v1". */
  setupScorePreset: string | null;
  /** True only for DRAFT. */
  editable: boolean;
  snapshot: PlanSnapshot;
  warnings: readonly PlanWarning[];
  blocksActivation: boolean;
  /** Oldest first. */
  statusHistory: readonly { status: PlanStatus; at: ISODateTime }[];
  /** EXECUTED only (T-048a); null before the fill and for a plan filled before. */
  position: PlanPosition | null;
}

/**
 * SCR-17 inputs (SRS 3.5.1, UC-16, UC-17). Editing replaces them whole;
 * the pair never changes. Null leaves a value to the server's default
 * (entry price for MARKET, risk % from the profile, a 7-day expiry for
 * LIMIT and STOP, the analysis timeframe of the trading style). The
 * capital is never sent: every plan is sized on the profile's default
 * capital (D-121).
 */
export interface PlanInputs {
  market: MarketType;
  /** LONG only on Spot (BR-21). */
  direction: PlanDirection;
  entryType: PlanEntryType;
  entryPrice: Decimal | null;
  stopLoss: Decimal;
  takeProfit: Decimal;
  riskPercent: Decimal | null;
  /** Futures only; null on Spot. */
  leverage: number | null;
  expiresAt: ISODateTime | null;
  note: string | null;
  /** LIMIT and STOP only; on the far side of the last price (BR-68). */
  invalidationPrice: Decimal | null;
  /** Above 0 and at most the system's 0.75 R (BR-69). */
  maxEntryDeviationR: Decimal | null;
  /** Null for the trading style's (BR-70). */
  analysisTimeframe: PlanTimeframe | null;
}

/** The live risk panel of SCR-17 (`POST /plans/calculate`); nothing is saved. */
export interface PlanCalculation {
  /** On the tick; for MARKET the current last price. */
  entryPrice: Decimal;
  /**
   * MARKET only: the reference price moved by the configured slippage, the
   * price the quantity is sized on (D-112); null for LIMIT and STOP.
   */
  expectedFillPrice: Decimal | null;
  /** After the profile defaults. */
  capital: Decimal;
  riskPercent: Decimal;
  snapshot: PlanSnapshot;
  warnings: readonly PlanWarning[];
  blocksActivation: boolean;
}

export interface PlanListQuery {
  tab: PlanTab;
  /** One pair, by the id the market list gives (FEQ-01). */
  pairId?: string;
  market?: MarketType;
  /** Created at or after. */
  from?: ISODateTime;
  page: number;
  pageSize: number;
}

export interface PlanPage {
  items: readonly TradingPlanSummary[];
  page: number;
  pageSize: number;
  total: number;
}
/**
 * One trade of the journal (SCR-20, UC-22): the record a filled plan opened
 * (SIMULATED) or a manual one. The exit and its amounts are set once CLOSED;
 * `netPnl` is the one the plan detail shows (BR-38).
 */
export interface JournalTrade {
  id: string;
  /** The plan the trade carried out; null for a manual trade. */
  planId: string | null;
  pairId: string;
  market: MarketType;
  direction: PlanDirection;
  /** SIMULATED: a plan's order; DEMO_ORDER: a paper order placed directly (RF-35); MANUAL: entered by hand. */
  source: 'SIMULATED' | 'MANUAL' | 'DEMO_ORDER';
  status: PositionStatus;
  leverage: number | null;
  entryPrice: Decimal;
  quantity: Decimal;
  entryTime: ISODateTime;
  /** Null when unknown (a manual trade). */
  entryFee: Decimal | null;
  /** The current levels; the last ones once CLOSED. */
  stopLoss: Decimal | null;
  takeProfit: Decimal | null;
  exitPrice: Decimal | null;
  exitTime: ISODateTime | null;
  closeReason: PositionCloseReason | null;
  realizedPnl: Decimal | null;
  feeAmount: Decimal | null;
  fundingFeeAmount: Decimal | null;
  netPnl: Decimal | null;
  /** A funding settlement may still be missing from `netPnl`. */
  provisional: boolean;
}
/** `GET /journal`: a page of trades, the latest entry first. */
export interface JournalPage {
  items: readonly JournalTrade[];
  page: number;
  pageSize: number;
  total: number;
}
/** A strategy a Trader can tag a plan or a trade with (`GET /strategies`). */
export interface Strategy {
  id: string;
  name: string;
}
export type LiquidityRole = 'MAKER' | 'TAKER';
/** The indicators of the latest closed candle at the fill (BR-70). */
export interface JournalIndicators {
  timeframe: string | null;
  openTime: ISODateTime | null;
  macdLine: Decimal | null;
  macdSignal: Decimal | null;
  macdHistogram: Decimal | null;
}
/**
 * What a simulated trade teaches (BR-70, D-111): the plan against the
 * fill and the path of the price while open; null where not known.
 */
export interface JournalLearning {
  plannedEntryPrice: Decimal | null;
  /** In R; positive is a worse entry than planned. */
  entryDeviationR: Decimal | null;
  entryLiquidity: LiquidityRole | null;
  riskAmount: Decimal | null;
  analysisTimeframe: string | null;
  /** Preset name and version of both scores, e.g. "DAY_TRADING v1". */
  setupScorePreset: string | null;
  setupScoreAtPlan: Decimal | null;
  setupScoreAtFill: Decimal | null;
  /** The score fell by at least the warning threshold (MSG55). */
  setupScoreDropWarned: boolean | null;
  indicators: JournalIndicators | null;
  maxAdversePrice: Decimal | null;
  maxFavorablePrice: Decimal | null;
  /** Net P/L over the planned risk; CLOSED only. */
  rMultiple: Decimal | null;
  maeR: Decimal | null;
  mfeR: Decimal | null;
}
/** `GET /journal/{id}` (SCR-21): a trade with its review. */
export interface JournalEntry {
  trade: JournalTrade;
  strategyId: string | null;
  strategyName: string | null;
  setupDescription: string | null;
  lessonsLearned: string | null;
  mistakes: string | null;
  chartImageUrl: string | null;
  /**
   * The storage key of the image, read back from its address until the
   * detail returns it (Q-97); null without an image or when the address
   * has another shape, in which case the review cannot keep the image.
   */
  chartImageKey: string | null;
  /** Null for a manual trade. */
  learning: JournalLearning | null;
}
/**
 * `PUT /journal/{id}/review` (UC-23). The whole review is replaced: a null
 * clears its field, the chart image included.
 */
export interface JournalReview {
  strategyId: string | null;
  setupDescription: string | null;
  lessonsLearned: string | null;
  mistakes: string | null;
  /** The storage key of the image to keep or attach; null removes it. */
  chartImageKey: string | null;
}
/** A trade made outside CryptoPilot (SCR-22, UC-24); source MANUAL. */
export interface ManualTradeInput {
  pairId: string;
  market: MarketType;
  direction: PlanDirection;
  leverage: number | null;
  entryPrice: Decimal;
  quantity: Decimal;
  entryTime: ISODateTime;
  stopLoss: Decimal | null;
  takeProfit: Decimal | null;
  /** With `exitTime`, the trade is CLOSED; without both, OPEN. */
  exitPrice: Decimal | null;
  exitTime: ISODateTime | null;
  feeAmount: Decimal | null;
  /** Signed: + received. */
  fundingFeeAmount: Decimal | null;
  strategyId: string | null;
  setupDescription: string | null;
  lessonsLearned: string | null;
  mistakes: string | null;
}
export type PerformanceSource = 'SIMULATED' | 'DEMO_ORDER' | 'MANUAL' | 'ALL';
/** The filters of every `/journal/performance/*` read (SCR-23, UC-25). */
export interface PerformanceFilter {
  /** First day counted, `yyyy-MM-dd` in UTC+7; absent from the first trade. */
  from?: string;
  /** First day no longer counted; absent up to and including today. */
  to?: string;
  /** Absent for both markets. */
  market?: MarketType;
  source: PerformanceSource;
  pairId?: string;
  strategyId?: string;
}
/** The metrics of PRO and PREMIUM (BR-42); null when nothing to compute. */
export interface PerformanceAdvanced {
  averageWin: Decimal | null;
  averageLoss: Decimal | null;
  profitFactor: Decimal | null;
  averagePlannedRiskReward: Decimal | null;
  averageRealizedR: Decimal | null;
  tradesWithR: number;
  largestWin: Decimal | null;
  largestLoss: Decimal | null;
  maxConsecutiveLosses: number;
  /** A positive amount. */
  maxDrawdown: Decimal | null;
  averageEntryDeviationR: Decimal | null;
  costOfLateEntryR: Decimal | null;
  averageMaeR: Decimal | null;
  averageMfeR: Decimal | null;
}
/** `GET /journal/performance/summary`; `advanced` is null on FREE. */
export interface PerformanceSummary {
  from: string | null;
  to: string | null;
  trades: number;
  wins: number;
  losses: number;
  breakeven: number;
  /** 0 to 1. */
  winRate: Decimal | null;
  totalNetPnl: Decimal | null;
  provisionalTrades: number;
  totalFees: Decimal | null;
  /** Signed: + received. */
  totalFunding: Decimal | null;
  advanced: PerformanceAdvanced | null;
}
export type PerformanceBreakdownKind = 'coin' | 'strategy' | 'market';
/** One row of a breakdown; `key` is null on the Unassigned strategy row. */
export interface PerformanceBreakdownRow {
  key: string | null;
  label: string;
  trades: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRate: Decimal | null;
  netPnl: Decimal | null;
  profitFactor: Decimal | null;
  averageRealizedR: Decimal | null;
}
/** A way a closed trade left its plan (D-169). */
export type PerformanceBreach =
  'NO_STOP_LOSS' | 'STOP_WIDENED' | 'LATE_ENTRY' | 'MANUAL_CLOSE';
export type PerformanceLessonCode =
  PerformanceBreach | 'LOSS_BEYOND_STOP' | 'AFTER_LOSS';
/** A leak whose trades the journal lists, counted as the insights count it. */
export type PerformanceLeak = 'LATE_ENTRY' | 'LOSS_BEYOND_STOP' | 'GIVEBACK';
/** What a lesson is compared with: the trades as planned, or 0R. */
export type InsightBaseline = 'AS_PLANNED' | 'BREAKEVEN';
/** Whether the Trader has an edge, and whether the sample can tell. */
export interface InsightVerdict {
  trades: number;
  tradesWithR: number;
  minTrades: number;
  enoughTrades: boolean;
  /** 0 to 1. */
  winRate: Decimal | null;
  averageWinR: Decimal | null;
  /** Negative. */
  averageLossR: Decimal | null;
  expectancyR: Decimal | null;
  totalNetPnl: Decimal | null;
}
/** One measured leak; amount and R are 0 or more. */
export interface InsightLeak {
  trades: number;
  amount: Decimal;
  r: Decimal;
}
/** The waterfall: the net P/L and what leaked out of the plans' result. */
export interface InsightLeaks {
  netPnl: Decimal;
  lateEntry: InsightLeak;
  lossBeyondStop: InsightLeak;
  givebackBeforeManualClose: InsightLeak;
  /** 0 or more. */
  fees: Decimal;
  /** Signed: + received. */
  funding: Decimal;
}
export interface InsightGroup {
  trades: number;
  wins: number;
  losses: number;
  winRate: Decimal | null;
  netPnl: Decimal;
  tradesWithR: number;
  expectancyR: Decimal | null;
}
export interface InsightDiscipline {
  asPlanned: InsightGroup;
  offPlan: InsightGroup;
  breaches: readonly { breach: PerformanceBreach; figures: InsightGroup }[];
}
/** A lesson; the screen words it from the code and the figures. */
export interface InsightLesson {
  code: PerformanceLessonCode;
  trades: number;
  expectancyR: Decimal | null;
  baseline: InsightBaseline | null;
  baselineR: Decimal | null;
  impactR: Decimal | null;
  /** Above 0. */
  impactAmount: Decimal;
}
/** `GET /journal/performance/insights`; leaks and discipline null on FREE. */
export interface PerformanceInsights {
  from: string | null;
  to: string | null;
  verdict: InsightVerdict;
  leaks: InsightLeaks | null;
  discipline: InsightDiscipline | null;
  /** The costliest first; FREE gets the first only. */
  lessons: readonly InsightLesson[];
  lessonMinTrades: number;
  /** Lessons the plan leaves out. */
  lessonsHidden: number;
  /** The period of the same length just before; null without `from` or on FREE. */
  previous: InsightPrevious | null;
  /** Null on FREE (D-172). */
  afterLoss: InsightAfterLoss | null;
  /** Null on FREE (D-172). */
  edges: InsightEdges | null;
}
/** The verdict of the period just before the one shown (D-169 (1)). */
export interface InsightPrevious {
  from: string;
  to: string;
  verdict: InsightVerdict;
}
/** The trades entered soon after a loss against the others (D-172). */
export interface InsightAfterLoss {
  windowMinutes: number;
  soonAfterLoss: InsightGroup;
  otherTrades: InsightGroup;
  averageRiskAfterLoss: Decimal | null;
  averageRiskOtherwise: Decimal | null;
  /** Above 1 when more was risked after a loss. */
  riskRatio: Decimal | null;
}
/** One value of a dimension and its trades, e.g. `60-79`, `LONG`, `4h`, `08-12`. */
export interface InsightEdge {
  key: string;
  figures: InsightGroup;
}
/** Where the edge is: by setup score band, direction, timeframe, hour of entry (UTC+7). */
export interface InsightEdges {
  setupScore: readonly InsightEdge[];
  direction: readonly InsightEdge[];
  timeframe: readonly InsightEdge[];
  hour: readonly InsightEdge[];
}
/** One point of the AI performance review and the figures it cites (D-169 (5)). */
export interface PerformanceReviewPoint {
  text: string;
  /** Codes of the figures it rests on, e.g. `LESSON_STOP_WIDENED_AMOUNT`. */
  evidence: readonly string[];
}
export type PerformanceReviewLanguage = 'vi' | 'en';
/** `/ai/performance-review` (D-169 (5), PREMIUM). */
export interface PerformanceReview {
  summary: string;
  strengths: readonly PerformanceReviewPoint[];
  weaknesses: readonly PerformanceReviewPoint[];
  actions: readonly PerformanceReviewPoint[];
  disclaimer: string | null;
  /** The closed trades it was written on. */
  trades: number;
  /** The closed trades the filters count now (D-173). */
  currentTrades: number;
  language: PerformanceReviewLanguage;
  createdAt: string;
  /** Read back without using the quota; both languages come from one review (D-173). */
  cached: boolean;
  /** The figures changed since it was written: writing it again would differ (D-173). */
  stale: boolean;
  quota: AiQuota;
}
/** One day with an exit of `GET /journal/performance/equity-curve`. */
export interface EquityPoint {
  day: string;
  trades: number;
  netPnl: Decimal;
  cumulativeNetPnl: Decimal;
}
/** A watched pair (SCR-12, SRS 3.4.1); prices and scores are not in the row (M-08). */
export interface WatchlistItem {
  id: string;
  pairId: string;
  symbol: string;
  /** Both false: an admin disabled the pair; kept, greyed and removable (Q-29). */
  spotListed: boolean;
  futuresListed: boolean;
  label: string | null;
  note: string | null;
  sortOrder: number;
  /** ACTIVE alerts only; MSG26 counts every alert of the row. */
  activeAlerts: number;
  addedAt: ISODateTime;
}
export interface Watchlist {
  /** Ordered by `sortOrder`, then `addedAt`. */
  items: readonly WatchlistItem[];
  /** WATCHLIST_MAX of the caller's plan; null = unlimited. */
  limit: number | null;
}
/** Absent = unchanged; an empty label or note clears it. */
export interface WatchlistItemUpdate {
  label?: string;
  note?: string;
  sortOrder?: number;
}

/** Alerts (SCR-13, SCR-14; SRS 3.4.2, 3.4.3, BR-17…BR-20). */
export type AlertType = 'PRICE' | 'INDICATOR';
export type AlertIndicator =
  | 'RSI_14'
  | 'MACD_CROSS'
  | 'EMA_CROSS'
  | 'FUNDING_RATE'
  | 'OPEN_INTEREST_CHANGE';
export type AlertCondition =
  'CROSS_ABOVE' | 'CROSS_BELOW' | 'GREATER_THAN' | 'LESS_THAN';
export type AlertTriggerMode = 'ONCE' | 'ONCE_PER_BAR' | 'EVERY_TIME';
export type AlertStatus = 'ACTIVE' | 'PAUSED' | 'TRIGGERED' | 'EXPIRED';
/** The rule a Trader enters; editing replaces it whole (the pair never changes). */
export interface AlertRule {
  market: MarketType;
  type: AlertType;
  indicator: AlertIndicator | null;
  /** RSI_14, MACD_CROSS, EMA_CROSS; the server sets 1h for the Futures indicators. */
  timeframe: CandleTimeframe | null;
  condition: AlertCondition;
  /** PRICE target (rounded to the tick by the server), RSI level or % change. */
  threshold: Decimal | null;
  triggerMode: AlertTriggerMode;
  /** Minutes; EVERY_TIME needs at least 1 (BR-19). */
  cooldownMinutes: number | null;
  notifyEmail: boolean;
  notifyPush: boolean;
  /** At most 90 days ahead. */
  expiresAt: ISODateTime | null;
}
export interface Alert extends AlertRule {
  id: string;
  watchlistId: string;
  pairId: string;
  symbol: string;
  status: AlertStatus;
  triggerCount: number;
  lastTriggeredAt: ISODateTime | null;
  createdAt: ISODateTime;
}
export interface AlertListQuery {
  status?: AlertStatus;
  type?: AlertType;
  page: number;
  pageSize: number;
}
export interface AlertPage {
  items: readonly Alert[];
  page: number;
  pageSize: number;
  total: number;
}
/**
 * Community feed tabs (SRS 3.7.1, D-99): TRENDING is "For You", the most
 * discussed posts of the week; SAVED, MINE and FOLLOWING are the Trader's.
 */
export type FeedTab =
  'TRENDING' | 'LATEST' | 'MOST_LIKED' | 'FOLLOWING' | 'SAVED' | 'MINE';
/** Which way a post leans: its author's stance, a reader's vote (D-99). */
export type PostSentiment = 'BULLISH' | 'BEARISH';
/** HIDDEN shows only in the author's own views; DELETED never (BR-47). */
export type PostStatus = 'PUBLISHED' | 'HIDDEN' | 'DELETED';
export type PostType = 'TEXT' | 'VIDEO';
export type PostMediaKind = 'IMAGE' | 'VIDEO';
/** What an official post is (D-99). */
export type OfficialCategory = 'ANNOUNCEMENT' | 'PLATFORM_UPDATE' | 'EDUCATION';
export type ReportReason = 'SPAM' | 'SCAM' | 'ABUSE' | 'MISLEADING' | 'OTHER';

export interface PostAuthor {
  userId: string;
  /** null for an account without a profile. */
  displayName: string | null;
  avatarUrl: string | null;
}
/** How the author of a post counts in the community (D-99). */
export interface AuthorStanding {
  influenceScore: number;
  followers: number;
  /** The caller follows them, so the card offers Following. */
  followedByMe: boolean;
}
export interface PostMedia {
  /** The key an edit names to keep the file. */
  publicId: string;
  kind: PostMediaKind;
  url: string;
  /** A still of a video; null for an image. */
  thumbnailUrl: string | null;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
}
interface PostBase {
  id: string;
  author: PostAuthor;
  authorStanding: AuthorStanding;
  title: string;
  postType: PostType;
  market: MarketType | null;
  /** Announcements are pinned above the feed (BR-61). */
  official: boolean;
  officialCategory: OfficialCategory | null;
  status: PostStatus;
  /** The author's stance, or null (D-99). */
  sentiment: PostSentiment | null;
  /** Coin symbols, alphabetical. */
  coins: readonly string[];
  likeCount: number;
  commentCount: number;
  /** Signed-in members other than the author who opened it (D-99). */
  viewCount: number;
  bullishCount: number;
  bearishCount: number;
  /** The caller's Bullish or Bearish vote, or null. */
  myVote: PostSentiment | null;
  likedByMe: boolean;
  savedByMe: boolean;
  createdAt: ISODateTime;
  /** Any change, moderation included: not the "edited" label. */
  updatedAt: ISODateTime;
  /** When the author last saved an edit, or null if never (OBS-5). */
  editedAt: ISODateTime | null;
  /** The author's plan the post shares, or null (D-165). */
  plan: SharedPlan | null;
}
/**
 * Where a shared plan stands now (D-165): WAITING for its entry, OPEN once
 * filled, CLOSED with its result, or ended without a fill.
 */
export type SharedPlanState =
  'WAITING' | 'OPEN' | 'CLOSED' | 'CANCELLED' | 'EXPIRED' | 'INVALIDATED';
/** When the plan was shared against its fill and close (D-165). */
export type SharedWhen = 'BEFORE_FILL' | 'WHILE_OPEN' | 'AFTER_CLOSE';
/** The live outcome of a shared plan, read on every request (D-165). */
export interface SharedPlanOutcome {
  state: SharedPlanState;
  closeReason: PositionCloseReason | null;
  /** Realized R after fees and funding, two places; null until closed. */
  realizedR: Decimal | null;
  /** The stop loss was moved away from the entry after the fill. */
  stopWidened: boolean;
  /** The stop loss or take profit was changed after the fill. */
  levelsChanged: boolean;
  sharedWhen: SharedWhen;
  filledAt: ISODateTime | null;
  closedAt: ISODateTime | null;
}
/**
 * A plan as its post shares it (D-165): the levels and ratios frozen when it
 * was shared, never an amount of money or a quantity, and its live outcome.
 */
export interface SharedPlan {
  planId: string;
  symbol: string;
  market: MarketType;
  direction: PlanDirection;
  entryType: PlanEntryType;
  entryPrice: Decimal;
  stopLoss: Decimal;
  takeProfit: Decimal;
  invalidationPrice: Decimal | null;
  riskPercent: Decimal | null;
  leverage: number | null;
  analysisTimeframe: string | null;
  setupScoreAtPlan: Decimal | null;
  setupScorePreset: string | null;
  riskRewardRatio: Decimal;
  netRiskReward: Decimal | null;
  statusAtShare: PlanStatus;
  activatedAt: ISODateTime | null;
  sharedAt: ISODateTime;
  outcome: SharedPlanOutcome;
}
/** A feed card (SCR-24): the start of the text and the first media. */
export interface PostSummary extends PostBase {
  excerpt: string;
  cover: PostMedia | null;
}
/** A post as SCR-25 shows it. */
export interface PostDetail extends PostBase {
  content: string;
  media: readonly PostMedia[];
  /** The caller wrote it, so Edit and Delete are offered. */
  mine: boolean;
}
export interface PostPage {
  items: readonly PostSummary[];
  page: number;
  pageSize: number;
  total: number;
}
export interface FeedQuery {
  tab: FeedTab;
  coin?: string;
  market?: MarketType;
  /** Only the posts of this member (D-99). */
  author?: string;
  /** Search in titles and texts, 2–100 characters (D-99). */
  q?: string;
  /** Only posts that share a plan: a member's Plans tab (D-165). */
  withPlan?: boolean;
  /** Only the post that shares this plan; with MINE, whether it was shared (D-165, T-166). */
  planId?: string;
  page: number;
  pageSize: number;
}
/** A file uploaded for a post, named by its key (D-98). */
export interface PostMediaRef {
  publicId: string;
  kind: PostMediaKind;
}
/** The SCR-26 form: up to 4 images or 1 video (BR-44). */
export interface PostDraft {
  title: string;
  content: string;
  market: MarketType | null;
  coins: readonly string[];
  media: readonly PostMediaRef[];
  /** The author's stance; absent or null for none (D-99). */
  sentiment?: PostSentiment | null;
  /** Set only on an official post, which only an Admin publishes (BR-61). */
  officialCategory?: OfficialCategory;
  /** The author's plan to share, on a new post only (D-165). */
  planId?: string | null;
}
/** An official post of the administration console (UC-44, BR-61). */
export interface AnnouncementDraft extends PostDraft {
  officialCategory: OfficialCategory;
}
/**
 * A comment with its replies (one level, SRS 3.7.3). A deleted comment is
 * listed only while it has replies, without its text or author.
 */
export interface PostComment {
  id: string;
  postId: string;
  parentCommentId: string | null;
  author: PostAuthor | null;
  content: string | null;
  deleted: boolean;
  likeCount: number;
  likedByMe: boolean;
  mine: boolean;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  /** When the author last changed the text, or null if never (OBS-5). */
  editedAt: ISODateTime | null;
  replies: readonly PostComment[];
}
export interface CommentPage {
  items: readonly PostComment[];
  page: number;
  pageSize: number;
  total: number;
}
/** Where a like or save stands after a click (BR-45). */
export interface Engagement {
  active: boolean;
  count: number;
}
export interface PostReport {
  reason: ReportReason;
  /** Required for OTHER, at most 500 characters. */
  description: string | null;
}
/** How much the community talks about a coin (D-99). */
export interface CoinDiscussion {
  symbol: string;
  name: string;
  postsLastDay: number;
  postsLastWeek: number;
  totalPosts: number;
  lastPostAt: ISODateTime | null;
}
/** A member's public page (D-99); nothing of their trading. */
export interface MemberProfile {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  joinedAt: ISODateTime;
  posts: number;
  likesReceived: number;
  followers: number;
  following: number;
  followedByMe: boolean;
  blockedByMe: boolean;
  me: boolean;
  /** An administrator: neither followed nor blocked (D-125, TC_MEM_010). */
  administrator: boolean;
  /** What the member wrote about themselves, or null (D-99). */
  bio: string | null;
  /** One https link the member gave, or null (D-99). */
  websiteUrl: string | null;
  /** The cover image of the page, or null for the default one (D-99). */
  bannerUrl: string | null;
  /** Social Influence (D-125); 0 when they published nothing. */
  influenceScore: number;
  /** Analytical Depth (D-125); 0 when they published nothing. */
  depthScore: number;
}
/**
 * How the plans a member shared went (D-165, D-171), read now as each card
 * shows it. Only plans shared before their trade closed count; those shared
 * after are only `sharedAfterClose`. Counts and R only, never an amount.
 */
export interface SharedPlanRecord {
  shared: number;
  waiting: number;
  open: number;
  closed: number;
  takeProfit: number;
  stopLoss: number;
  /** Closed by hand or liquidated. */
  otherCloses: number;
  /** Cancelled, expired or invalidated before a fill. */
  notFilled: number;
  closedWithR: number;
  /** Decimal string, 2 places, or null with no closed plan with R. */
  averageRealizedR: string | null;
  sharedAfterClose: number;
}
/** A coin a member's posts talk about: Token Mentions on their page (D-99). */
export interface TokenMention {
  symbol: string;
  name: string;
  posts: number;
  /** Its share of all their coin tags, in percent (mindshare). */
  sharePercent: number;
  /** Their own posts on it marked Bullish or Bearish. */
  bullishPosts: number;
  bearishPosts: number;
  lastPostAt: ISODateTime;
}
/** A comment on the Comments tab of a member page, with its post (D-99). */
export interface MemberComment {
  commentId: string;
  postId: string;
  reply: boolean;
  content: string;
  likes: number;
  createdAt: ISODateTime;
  postTitle: string;
  postExcerpt: string;
}
export interface MemberCommentPage {
  items: readonly MemberComment[];
  page: number;
  pageSize: number;
  total: number;
}
/** A post's Bullish and Bearish votes after the caller voted (D-99). */
export interface PostVotes {
  myVote: PostSentiment | null;
  bullishCount: number;
  bearishCount: number;
}
/** Social Influence or Analytical Depth (D-99). */
export type InfluencerRank = 'INFLUENCE' | 'DEPTH';
/** One row of Top Influencers (D-99). */
export interface Influencer {
  userId: string;
  displayName: string | null;
  avatarUrl: string | null;
  influenceScore: number;
  depthScore: number;
  followers: number;
  /** Their posts of the last 30 days marked Bullish. */
  bullishPosts: number;
  bearishPosts: number;
  followedByMe: boolean;
  me: boolean;
}
/** Where a report stands (SRS 3.11.3): filed, opened by a moderator, decided. */
export type ReportStatus = 'OPEN' | 'REVIEWING' | 'RESOLVED';
/**
 * A moderator's decision on all open reports of a post (UC-43); REMOVE_POST
 * deletes it for everyone but Admin (D-99).
 */
export type ModerationAction =
  'HIDE_POST' | 'REMOVE_POST' | 'DISMISS' | 'WARN_USER' | 'BAN_USER';
/** One post of the SCR-36 queue with its open reports gathered. */
export interface ModerationQueueItem {
  post: PostSummary;
  reportCount: number;
  reasons: readonly ReportReason[];
  firstReportedAt: ISODateTime;
  lastReportedAt: ISODateTime;
}
export interface ModerationQueuePage {
  items: readonly ModerationQueueItem[];
  page: number;
  pageSize: number;
  total: number;
}
export interface ModerationReport {
  id: string;
  reporter: PostAuthor;
  reason: ReportReason;
  description: string | null;
  status: ReportStatus;
  createdAt: ISODateTime;
}
/** A reported post as a moderator opens it; its reports become REVIEWING. */
export interface ModerationCase {
  post: PostDetail;
  reports: readonly ModerationReport[];
}
/** A decision on the open reports of a comment (D-125). */
export type CommentModerationAction =
  'HIDE_COMMENT' | 'REMOVE_COMMENT' | 'DISMISS' | 'WARN_USER' | 'BAN_USER';
export type CommentStatus = 'PUBLISHED' | 'HIDDEN' | 'DELETED';
/** A comment as a moderator sees it, whatever its status (D-125). */
export interface ModeratedComment {
  id: string;
  postId: string;
  postTitle: string;
  author: PostAuthor;
  content: string;
  status: CommentStatus;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}
/** One comment of the reported-comments queue with its open reports gathered. */
export interface CommentQueueItem {
  comment: ModeratedComment;
  reportCount: number;
  reasons: readonly ReportReason[];
  firstReportedAt: ISODateTime;
  lastReportedAt: ISODateTime;
}
export interface CommentQueuePage {
  items: readonly CommentQueueItem[];
  page: number;
  pageSize: number;
  total: number;
}
/** A report of a comment, with the text the comment had when reported. */
export interface CommentModerationReport extends ModerationReport {
  reportedContent: string;
}
/** A reported comment as a moderator opens it; its reports become REVIEWING. */
export interface CommentModerationCase {
  comment: ModeratedComment;
  reports: readonly CommentModerationReport[];
}
export interface CommentModerationResult {
  commentId: string;
  action: CommentModerationAction;
  commentStatus: CommentStatus;
  resolvedReports: number;
  /** True when this decision banned the author (not one banned before). */
  authorBanned: boolean;
}
export interface ModerationResult {
  postId: string;
  action: ModerationAction;
  postStatus: PostStatus;
  resolvedReports: number;
  /** True when this decision banned the author (not one banned before). */
  authorBanned: boolean;
}
/**
 * What a notification is about (SRS 3.4.5; COMMENT from SRS 3.7.3; SYSTEM,
 * a fault an administrator acts on such as a failing news source, NSF-10;
 * FOLLOW and MENTION, D-125; FUTURES, TR-43; MARKET, a market's trading
 * paused or reopened, D-159).
 */
export type NotificationType =
  | 'ALERT'
  | 'PLAN'
  | 'MODERATION'
  | 'SUBSCRIPTION'
  | 'COMMENT'
  | 'SYSTEM'
  | 'FOLLOW'
  | 'MENTION'
  | 'FUTURES'
  | 'MARKET';
/**
 * What opening a notification navigates to (SRS 3.4.5; NEWS_SOURCE, SCR-41;
 * MEMBER, a member page, D-99).
 */
export type NotificationReferenceType =
  'ALERT' | 'PLAN' | 'POST' | 'SUBSCRIPTION' | 'NEWS_SOURCE' | 'MEMBER';
/** One entry of the notification center (SCR-15, UC-15). */
export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  content: string;
  reference: { type: NotificationReferenceType; id: string } | null;
  read: boolean;
  readAt: ISODateTime | null;
  createdAt: ISODateTime;
}
export interface NotificationPage {
  items: readonly AppNotification[];
  page: number;
  pageSize: number;
  total: number;
}
/** How a crawl of a news source ended (NSF-10). */
export type CrawlStatus = 'SUCCESS' | 'PARTIAL' | 'FAILED';
/**
 * An RSS source of SCR-41 (UC-49) as the console shows it: its settings,
 * its last crawl and when it is crawled next (null while switched off, or
 * before its first crawl).
 */
export interface NewsSource {
  id: string;
  sourceName: string;
  feedUrl: string;
  crawlIntervalMinutes: number;
  active: boolean;
  categoryFilter: string | null;
  bodySelector: string | null;
  excludedSelectors: string | null;
  userAgent: string | null;
  lastCrawledAt: ISODateTime | null;
  lastCrawl: {
    startedAt: ISODateTime;
    status: CrawlStatus;
    articlesFound: number | null;
    articlesInserted: number | null;
  } | null;
  nextCrawlAt: ISODateTime | null;
}
/** What an administrator sets on a source; blank optional values are none. */
export interface NewsSourceDraft {
  sourceName: string;
  feedUrl: string;
  crawlIntervalMinutes: number;
  active: boolean;
  categoryFilter: string | null;
  bodySelector: string | null;
  excludedSelectors: string | null;
  userAgent: string | null;
}
export interface NewsCrawlLog {
  id: string;
  startedAt: ISODateTime;
  finishedAt: ISODateTime | null;
  status: CrawlStatus;
  articlesFound: number | null;
  articlesInserted: number | null;
  errorMessage: string | null;
}
export interface NewsCrawlLogPage {
  items: readonly NewsCrawlLog[];
  page: number;
  pageSize: number;
  total: number;
}
/**
 * Where a collected article stands for the console (T-080b, D-124):
 * FAILED once NSF-11 has used its attempts without a summary.
 */
export type NewsArticleStatus = 'PENDING' | 'FAILED' | 'SUMMARIZED' | 'HIDDEN';
/**
 * How many shown articles of the last 24 hours carry each sentiment
 * (D-126): the administrators' view of the feed's tone. Articles not
 * summarized yet are not counted.
 */
export interface NewsSentimentCounts {
  since: ISODateTime;
  bullish: number;
  neutral: number;
  bearish: number;
}
export interface AdminNewsArticle {
  id: string;
  sourceId: string;
  source: string;
  title: string;
  aiTitle: string | null;
  /** An http(s) address. */
  originalUrl: string;
  excerpt: string | null;
  aiSummary: string | null;
  sentiment: 'BULLISH' | 'NEUTRAL' | 'BEARISH' | null;
  publishedAt: ISODateTime;
  collectedAt: ISODateTime;
  status: NewsArticleStatus;
  summaryAttempts: number;
  summaryError: string | null;
  summaryAttemptedAt: ISODateTime | null;
  hiddenAt: ISODateTime | null;
}
export interface AdminNewsArticleQuery {
  status?: NewsArticleStatus;
  sourceId?: string;
  page: number;
  pageSize: number;
}
export interface AdminNewsArticlePage {
  items: readonly AdminNewsArticle[];
  page: number;
  pageSize: number;
  total: number;
}
/** The tone the AI reads in an article (NSF-11). */
export type NewsSentiment = 'BULLISH' | 'NEUTRAL' | 'BEARISH';
/** How far back the news feed reaches (SRS 3.8.1); 7d when none is named. */
export type NewsRange = '24h' | '7d' | '30d';
export interface NewsCoinTag {
  symbol: string;
  /** The first coin the headline names. */
  primary: boolean;
}
/**
 * One item of the news feed (SCR-28, UC-34), the same on every plan
 * (D-122). Once summarized, title and summary are the AI's Vietnamese text
 * (D-123); until then the collected headline and the feed's excerpt.
 * Selecting it opens the article's page in the app (D-125).
 */
export interface NewsArticle {
  id: string;
  title: string;
  /** The headline as the outlet wrote it. */
  originalTitle: string;
  source: string;
  /** An http(s) address, linked at the end of the article's page. */
  originalUrl: string;
  publishedAt: ISODateTime;
  summary: string | null;
  aiSummarized: boolean;
  /** Absent until the article is summarized. */
  sentiment: NewsSentiment | null;
  /** Primary coin first. */
  coins: readonly NewsCoinTag[];
  /** The outlet's cover image, an http(s) address shown from the outlet; null for a placeholder. */
  imageUrl: string | null;
}
/**
 * An article read on its own page (D-125): the item with the article the AI
 * wrote again in its own words, paragraphs split by a blank line; null until
 * then, when the page shows the summary.
 */
export interface NewsArticleDetail extends NewsArticle {
  body: string | null;
}
export interface NewsQuery {
  coin?: string;
  sentiment?: NewsSentiment;
  range?: NewsRange;
  page: number;
  pageSize: number;
}
export interface NewsPage {
  items: readonly NewsArticle[];
  page: number;
  pageSize: number;
  total: number;
}
/** SCR-29 (UC-35, UC-36). */
export type AiSenderRole = 'USER' | 'ASSISTANT';
/** A question waits as PENDING until its answer is COMPLETED or FAILED (60 s at most). */
export type AiMessageStatus = 'PENDING' | 'COMPLETED' | 'FAILED';
/**
 * What a conversation is about; it never changes. SCR-29 keeps MARKET and
 * MY_TRADING in two tabs, the floating chat keeps the GENERAL ones.
 */
export type AiConversationTopic = 'GENERAL' | 'MARKET' | 'MY_TRADING';
export interface AiConversation {
  id: string;
  /** Null until the first question names it. */
  title: string | null;
  topic: AiConversationTopic;
  /** The pair it started from, when started from an analysis screen. */
  pairId: string | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}
export interface AiConversationPage {
  items: readonly AiConversation[];
  page: number;
  pageSize: number;
  total: number;
}
/** A news article an answer cites as `[ref]` (T-074); the link opens the original. */
export interface AiMessageSource {
  ref: number;
  /** SYSTEM for the outlets the news module reads. */
  origin: string;
  headline: string | null;
  outlet: string | null;
  publishedAt: ISODateTime | null;
  /** Always an http(s) link. */
  url: string;
}
export interface AiMessage {
  id: string;
  conversationId: string;
  role: AiSenderRole;
  /** The answer already ends with the disclaimer (BR-51). */
  content: string;
  status: AiMessageStatus;
  createdAt: ISODateTime;
  /** The articles the answer cites, in citation order; empty on a question. */
  sources: readonly AiMessageSource[];
}
export interface AiMessagePage {
  /** The newest first. */
  items: readonly AiMessage[];
  page: number;
  pageSize: number;
  total: number;
}
/** The daily question quota (BR-50); `limit` null is unlimited, 0 is a plan without the assistant. */
export interface AiQuota {
  limit: number | null;
  used: number;
  remaining: number | null;
  resetsAt: ISODateTime;
  canAsk: boolean;
  /** PREMIUM: the Trader's performance may be sent with a question. */
  performanceContext: boolean;
}
/** What a question is asked about (the context selector of SCR-29). */
export interface AiQuestion {
  question: string;
  pairId?: string;
  market?: MarketType;
  timeframe?: PlanTimeframe;
  planId?: string;
  includePerformance?: boolean;
}
export interface AiAskResult {
  question: AiMessage;
  quota: AiQuota;
}
/** `/user/queue/ai`: the outcome of one question. */
export interface AiAnswerPush {
  conversationId: string;
  questionId: string;
  status: AiMessageStatus;
  answer: AiMessage | null;
}
/** One version of the AI configuration (SCR-42, UC-50). */
export interface AiConfiguration {
  id: string;
  modelName: string;
  systemPrompt: string;
  temperature: Decimal;
  maxOutputTokens: number;
  disclaimer: string;
  active: boolean;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  updatedBy: string | null;
}
/** What a key of the AI Service serves (UC-50). */
export type AiKeyGroup = 'NEWS' | 'CHAT' | 'OPENROUTER' | 'NEWS_BACKUP';
/**
 * What the last call through a key, or its check, showed. IN_USE: it
 * answered a real call in the last 15 minutes. OK: it works but is standing
 * by. UNKNOWN: the AI Service could not be asked, so only the counts are
 * known.
 */
export type AiKeyState =
  'UNUSED' | 'IN_USE' | 'OK' | 'RATE_LIMITED' | 'REFUSED' | 'UNKNOWN';
/** What a key or a model spent over some days; cost in US dollars. */
export interface AiUsage {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cost: Decimal;
}
/** One key of the AI Service, named by its last four characters only. */
export interface AiKeyStatus {
  id: string;
  group: AiKeyGroup;
  last4: string;
  state: AiKeyState;
  lastUsedAt: ISODateTime | null;
  lastErrorAt: ISODateTime | null;
  /** The HTTP status of the last failure ("429"), or its kind ("TIMEOUT"). */
  lastError: string | null;
  today: AiUsage;
  total: AiUsage;
}
export interface AiModelUsage {
  model: string;
  today: AiUsage;
  total: AiUsage;
}
/** The paid OpenRouter key; a credit figure OpenRouter did not give is null. */
export interface AiOpenRouterStatus {
  key: AiKeyStatus;
  totalCredits: Decimal | null;
  totalUsage: Decimal | null;
  keyLimit: Decimal | null;
  keyLimitRemaining: Decimal | null;
  keyLimitReset: string | null;
  keyUsageDaily: Decimal | null;
  keyUsageMonthly: Decimal | null;
  keyExpiresAt: ISODateTime | null;
  models: readonly AiModelUsage[];
}
/** `GET /admin/ai-keys` (SCR-42, UC-50). */
/**
 * The news summaries' paid backup on OpenRouter: only an administrator
 * turns it on, and then it answers only when every free news key fails, at
 * most `dailyLimit` articles a day.
 */
export interface AiNewsBackup {
  enabled: boolean;
  dailyLimit: number;
  usedToday: number;
  /** Its model on OpenRouter; null when there is no OpenRouter key or the AI Service did not answer. */
  model: string | null;
  key: AiKeyStatus | null;
}
export interface AiKeyOverview {
  checkedAt: ISODateTime;
  serviceReachable: boolean;
  openRouter: AiOpenRouterStatus | null;
  /** The Gemini keys, the news keys first. */
  keys: readonly AiKeyStatus[];
  /** Null from a backend that has no backup yet. */
  newsBackup: AiNewsBackup | null;
}
export interface AiConfigurationDraft {
  modelName: string;
  systemPrompt: string;
  /** From 0 to 1, as entered. */
  temperature: Decimal;
  maxOutputTokens: number;
  disclaimer: string;
}
/** A package of `GET /billing/packages` with the rights it gives (SCR-30). */
export interface SubscriptionPackage {
  code: string;
  name: string;
  tier: PlanTier;
  price: Decimal;
  currency: string;
  /** null for FREE, which never ends. */
  durationDays: number | null;
  purchasable: boolean;
  futuresAnalysis: boolean;
  scoreComponents: boolean;
  /** null means unlimited. */
  activePlanMax: number | null;
  watchlistMax: number | null;
  activeAlertMax: number | null;
  indicatorAlert: boolean;
  externalAlertChannels: boolean;
  advancedPerformance: boolean;
  newsAiInsight: boolean;
  aiDailyQuota: number;
  aiPerformanceContext: boolean;
  videoPost: boolean;
}
export type PaymentGatewayCode = 'MOMO' | 'SEPAY' | 'VNPAY';
export interface PaymentGateway {
  code: PaymentGatewayCode;
  enabled: boolean;
}
/** NEW from FREE, RENEW on the same tier, UPGRADE to a higher one. */
export type OrderType = 'NEW' | 'RENEW' | 'UPGRADE';
export type OrderStatus = 'PENDING' | 'PAID' | 'FAILED' | 'EXPIRED';
/** What buying a package would cost and give, before any order exists. */
export interface OrderQuote {
  packageCode: string;
  orderType: OrderType;
  amount: Decimal;
  currency: string;
  /** Unused value of the current plan turned into extra days. */
  carriedValueVnd: Decimal;
  bonusDays: number;
  startAt: ISODateTime;
  endAt: ISODateTime;
}
export interface SubscriptionOrder {
  orderCode: string;
  packageCode: string;
  packageName: string;
  orderType: OrderType;
  amount: Decimal;
  currency: string;
  gateway: PaymentGatewayCode;
  status: OrderStatus;
  createdAt: ISODateTime;
  expiresAt: ISODateTime;
  paidAt: ISODateTime | null;
}
export interface SubscriptionOrderPage {
  items: readonly SubscriptionOrder[];
  page: number;
  pageSize: number;
  total: number;
}
/** How the browser reaches the gateway: a GET link or a form to POST. */
export interface CheckoutForm {
  method: 'GET' | 'POST';
  url: string;
  fields: Readonly<Record<string, string>>;
}
export interface CreatedOrder {
  order: SubscriptionOrder;
  checkout: CheckoutForm;
}
/** The plan held now; package and dates are null on FREE. */
export interface CurrentSubscription {
  tier: PlanTier;
  packageCode: string | null;
  packageName: string | null;
  startAt: ISODateTime | null;
  endAt: ISODateTime | null;
  carriedValueVnd: Decimal | null;
  bonusDays: number | null;
}
export interface AdminLog {
  id: string;
  action: string;
  createdAt: ISODateTime;
}

/** Profile & Settings (SCR-07, SRS 3.2.5). */
export type TradingStyle = 'SCALPING' | 'DAY' | 'SWING' | 'POSITION';
export type RiskProfile = 'CONSERVATIVE' | 'BALANCED' | 'AGGRESSIVE';
export interface UserProfile {
  email: string;
  displayName: string;
  avatarUrl: string | null;
  defaultCapital: Decimal | null;
  defaultRiskPercent: Decimal | null;
  tradingStyle: TradingStyle | null;
  riskProfile: RiskProfile;
  notifyEmail: boolean;
  notifyPush: boolean;
  /** What the community member page says (D-99); null when never set. */
  bio: string | null;
  websiteUrl: string | null;
  bannerUrl: string | null;
  /** The keys of the stored images, sent back unchanged to keep them. */
  avatarPublicId: string | null;
  bannerPublicId: string | null;
}
/**
 * The Edit dialog of a member page, replaced as a whole (D-99): an image is
 * named by its key, the one the profile has keeps it, null removes it.
 */
export interface CommunityProfileUpdate {
  bio: string | null;
  websiteUrl: string | null;
  avatarPublicId: string | null;
  bannerPublicId: string | null;
}
/** Full replacement of the profile fields (fields left null are cleared). */
export interface ProfileUpdate {
  displayName: string;
  defaultCapital: Decimal | null;
  defaultRiskPercent: Decimal | null;
  tradingStyle: TradingStyle | null;
}
/** Parameters of a risk profile (BR-66). */
export interface RiskProfileParams {
  riskProfile: RiskProfile;
  riskPerTradePercent: Decimal;
  maxFuturesLeverage: number;
  maxTotalOpenRiskPercent: Decimal;
}
export interface RiskQuestion {
  code: string;
  group: 'CAPACITY' | 'ATTITUDE';
  text: string;
  options: readonly { code: string; text: string }[];
}
/** Questionnaire result: a suggestion only, nothing is saved (BR-67). */
export interface RiskSuggestion {
  capacityScore: number;
  attitudeScore: number;
  suggestedProfile: RiskProfile;
}

/**
 * Demo trading (D-86): the Trader's paper account, virtual funds only;
 * nothing reaches an exchange. It is the Trader's own and has no key of
 * its own (D-117): only when its funds were granted.
 */
export interface PaperAccount {
  openedAt: ISODateTime;
}

/** A paper wallet: Spot holds coins, Futures USDT only (USDⓈ-M, TR-04). */
export type PaperWalletType = 'SPOT' | 'FUTURES';
export interface PaperBalance {
  coinId: string;
  asset: string;
  free: Decimal;
  /** Held by working orders. */
  locked: Decimal;
  total: Decimal;
  /** Valued at the Spot last price; null without a current price. */
  usdtValue: Decimal | null;
}
/**
 * One coin of the Spot wallet with its cost and worth (TR-13), as the
 * exchange's Spot PnL shows it; each null when the backend does not know it.
 */
export interface CoinPnl {
  coinId: string;
  asset: string;
  /** Free plus locked. */
  quantity: Decimal;
  /** Of one unit, in USDT. */
  averageCost: Decimal | null;
  costBasis: Decimal | null;
  lastPrice: Decimal | null;
  value: Decimal | null;
  unrealizedPnl: Decimal | null;
  /** 2 decimals; null with no cost or a zero cost. */
  unrealizedPnlPercent: Decimal | null;
}
/** The Spot wallet's coins, largest value first; USDT is not listed. */
export interface SpotPnl {
  coins: readonly CoinPnl[];
  totalValue: Decimal;
  totalUnrealizedPnl: Decimal;
  /** False when a coin had no cost or price: the sums leave it out. */
  complete: boolean;
}
/** What a cancel-replace of a Spot order did (B4): both, or neither. */
export interface PaperReplacedOrder {
  canceled: PaperOrder;
  placed: PaperOrder;
}
/** A CSV file of the order or trade history (B7). */
export interface PaperHistoryExport {
  csv: string;
  /** Cut at the backend's limit of 10,000 rows. */
  truncated: boolean;
  /** How many rows matched, when the file was cut and the backend said. */
  matched: number | null;
}
/** One UTC day of the PnL analysis (TR-28). */
export interface PaperPnlDay {
  /** `YYYY-MM-DD`, UTC. */
  date: string;
  pnl: Decimal;
  cumulativePnl: Decimal;
}
/** The trades closed in the period, each by its net result (TR-28). */
export interface PaperPnlTrades {
  closed: number;
  wins: number;
  losses: number;
  /** Percent, 2 decimals; null when none closed. */
  winRate: Decimal | null;
  totalPnl: Decimal;
  averageWin: Decimal | null;
  /** Negative; null without a loss. */
  averageLoss: Decimal | null;
  /** Null without a loss. */
  profitFactor: Decimal | null;
}
/** `GET /paper/pnl/analysis` (TR-28): the period ending today. */
export interface PaperPnlAnalysis {
  /** SPOT, FUTURES, or null for both wallets. */
  market: 'SPOT' | 'FUTURES' | null;
  days: number;
  todayPnl: Decimal | null;
  cumulativePnl: Decimal;
  /** The deepest fall from a running high of the account's worth; negative or 0. */
  maxDrawdown: Decimal;
  maxDrawdownPercent: Decimal | null;
  /** False when a day lacked a snapshot: its PnL is left out. */
  complete: boolean;
  /** Oldest first. */
  daily: readonly PaperPnlDay[];
  trades: PaperPnlTrades;
}
/** The account at the start of one UTC day. */
export interface PaperEquityPoint {
  /** `YYYY-MM-DD`, UTC. */
  date: string;
  spotEquity: Decimal;
  futuresEquity: Decimal;
  totalEquity: Decimal;
}
/** What the demo account is worth now and was worth each day (TR-13). */
export interface PaperEquity {
  spotEquity: Decimal;
  futuresEquity: Decimal;
  totalEquity: Decimal;
  /** Now less the day's snapshot; null while the day has none. */
  todayPnl: Decimal | null;
  todayPnlPercent: Decimal | null;
  /** Oldest first. */
  history: readonly PaperEquityPoint[];
}
/** A balance that moved, as the account's push names it (TR-08). */
export interface PaperBalanceUpdate {
  wallet: PaperWalletType;
  coinId: string;
  asset: string;
  free: Decimal;
  locked: Decimal;
  total: Decimal;
}
/**
 * What a committed change of the caller's demo account pushes (TR-08): each
 * order whose state changed, each new fill, each balance that moved.
 */
export type PaperAccountEvent =
  | { kind: 'order'; order: PaperOrder }
  | { kind: 'fill'; fill: PaperFill }
  | { kind: 'balance'; balance: PaperBalanceUpdate };
export interface PaperWallet {
  wallet: PaperWalletType;
  /** Largest value first. */
  balances: readonly PaperBalance[];
  estimatedUsdt: Decimal;
  estimatedBtc: Decimal | null;
  /** False when some balance had no price, so the estimates leave it out. */
  complete: boolean;
}
/** The demo wallet resets of the current paid period (D-86, Q-T5 revised). */
export interface PaperResetQuota {
  tier: string;
  /** 0 on FREE. */
  allowed: number;
  used: number;
  remaining: number;
  /** The last payment for a subscription; null on FREE. */
  periodStart: ISODateTime | null;
}
/** Both wallets just reset to their opening grants, counted once. */
export interface PaperWalletReset {
  spot: PaperWallet;
  futures: PaperWallet;
  quota: PaperResetQuota;
}
export interface PaperTransfer {
  transferId: string;
  clientTransferId: string;
  asset: string;
  from: PaperWalletType;
  to: PaperWalletType;
  amount: Decimal;
  transferredAt: ISODateTime;
}
export type OrderSide = 'BUY' | 'SELL';
/**
 * The Spot order types of the exchange's Spot API (STOP_LOSS and
 * TAKE_PROFIT execute at the market once triggered, the _LIMIT kinds work
 * as a limit; LIMIT_MAKER is the post-only order).
 */
export type SpotOrderType =
  | 'MARKET'
  | 'LIMIT'
  | 'LIMIT_MAKER'
  | 'STOP_LOSS'
  | 'STOP_LOSS_LIMIT'
  | 'TAKE_PROFIT'
  | 'TAKE_PROFIT_LIMIT';
/** Every type the backend knows: the Spot ones, and those of Futures. */
export type PaperOrderType =
  | SpotOrderType
  | 'STOP'
  | 'STOP_MARKET'
  | 'TAKE_PROFIT_MARKET'
  | 'TRAILING_STOP_MARKET';
/** GTX is the post-only of Futures; Spot takes GTC, IOC and FOK. */
export type TimeInForce = 'GTC' | 'IOC' | 'FOK' | 'GTX';
export type PaperOrderStatus =
  | 'NEW'
  | 'PENDING_NEW'
  | 'PARTIALLY_FILLED'
  | 'FILLED'
  | 'CANCELED'
  | 'EXPIRED'
  | 'REJECTED';
export interface PaperOrder {
  orderId: string;
  clientOrderId: string;
  pairId: string;
  symbol: string;
  market: MarketType;
  side: OrderSide;
  type: PaperOrderType;
  timeInForce: TimeInForce | null;
  /** LIMIT only. */
  price: Decimal | null;
  /** Null for a MARKET buy by total. */
  quantity: Decimal | null;
  /** MARKET buy by total only: what it spends. */
  quoteOrderQty: Decimal | null;
  executedQuantity: Decimal;
  /** What the executions cost or brought, before fees. */
  cumQuote: Decimal;
  avgPrice: Decimal | null;
  status: PaperOrderStatus;
  /** Why it ended other than by filling, e.g. NOT_FILLABLE_ON_ARRIVAL. */
  statusReason: string | null;
  placedAt: ISODateTime;
  closedAt: ISODateTime | null;
  /** A stop's stopPrice: its trigger, or where a trailing stop starts. */
  stopPrice?: Decimal | null;
  /** A trailing stop's delta in basis points (100 = 1 %). */
  trailingDelta?: number | null;
  /** When a stop triggered. */
  triggeredAt?: ISODateTime | null;
  /** The OCO, OTO or OTOCO it belongs to. */
  listId?: string | null;
}
export interface PaperFill {
  fillId: string;
  orderId: string;
  pairId: string;
  symbol: string;
  market: MarketType;
  side: OrderSide;
  price: Decimal;
  quantity: Decimal;
  quoteAmount: Decimal;
  fee: Decimal;
  feeAsset: string;
  liquidity: 'MAKER' | 'TAKER';
  /** REPLAY: decided by candles replayed after a restart (Q-T6). */
  source: 'LIVE' | 'REPLAY';
  tradedAt: ISODateTime;
}
/**
 * A Spot order to place, as the exchange's Spot API takes it. LIMIT:
 * price and quantity, GTC unless IOC or FOK. LIMIT_MAKER: price and
 * quantity, refused if it would fill at once. MARKET: quantity, or the
 * quote amount to spend (BUY) or receive (SELL). STOP_LOSS / TAKE_PROFIT:
 * quantity and a stopPrice and/or trailingDelta; the _LIMIT kinds also a
 * price. The `clientOrderId` is the idempotency key: keep it when sending
 * again.
 */
export interface PlacePaperOrder {
  pairId: string;
  market: MarketType;
  side: OrderSide;
  type: SpotOrderType;
  timeInForce?: 'GTC' | 'IOC' | 'FOK';
  price?: Decimal;
  quantity?: Decimal;
  quoteOrderQty?: Decimal;
  stopPrice?: Decimal;
  /** Basis points, 10 to 2000 (0.1 % to 20 %). */
  trailingDelta?: number;
  clientOrderId: string;
}
export type PaperOrderListType = 'OCO' | 'OTO' | 'OTOCO';
/** One order of an OTO or OTOCO. */
export interface PaperOrderListLeg {
  side: OrderSide;
  type: SpotOrderType;
  price?: Decimal;
  stopPrice?: Decimal;
  quantity: Decimal;
}
/** The take profit kinds of an OCO (B1). */
export type PaperOcoTakeProfitType =
  'LIMIT_MAKER' | 'TAKE_PROFIT_LIMIT' | 'TAKE_PROFIT';
/**
 * The take profit and stop of an OCO, on one side and quantity. The take
 * profit is a LIMIT_MAKER at `takeProfitPrice`, or (B1) a TAKE_PROFIT_LIMIT
 * or TAKE_PROFIT triggered at `takeProfitStopPrice`; the stop waits at
 * `stopPrice` or trails by `stopTrailingDelta` from its placement.
 */
export interface PaperOcoLegs {
  side: OrderSide;
  /**
   * Required for an OCO. Absent in an OTOCO, the backend takes what the
   * working order leaves once its fee is paid.
   */
  quantity?: Decimal;
  /** LIMIT_MAKER when absent. */
  takeProfitType?: PaperOcoTakeProfitType;
  /** The limit price; absent for a TAKE_PROFIT (executed at the market). */
  takeProfitPrice?: Decimal;
  /** A TAKE_PROFIT_LIMIT's or TAKE_PROFIT's trigger. */
  takeProfitStopPrice?: Decimal;
  /** Absent for a trailing stop. */
  stopPrice?: Decimal;
  /** Absent: the stop is a STOP_LOSS, executed at the market. */
  stopLimitPrice?: Decimal;
  /** Basis points (100 = 1 %); a BUY trailing stop needs a limit price. */
  stopTrailingDelta?: number;
}
/**
 * A group of Spot orders to place together: OCO (`oco`), OTO (`working`
 * and `pending`), OTOCO (`working` and `oco`, a limit with TP/SL).
 */
export interface PlacePaperOrderList {
  pairId: string;
  market: MarketType;
  type: PaperOrderListType;
  working?: PaperOrderListLeg;
  pending?: PaperOrderListLeg;
  oco?: PaperOcoLegs;
  /**
   * The idempotency key, as `clientOrderId` for one order: the same group
   * sent again with the same key returns the group already placed.
   */
  listClientOrderId?: string;
}
export interface PaperOrderList {
  listId: string;
  type: PaperOrderListType;
  status: 'EXECUTING' | 'ALL_DONE' | 'REJECTED';
  pairId: string;
  symbol: string;
  /** The working order first, then the take profit and the stop. */
  orders: readonly PaperOrder[];
}
export interface PaperPage<T> {
  items: readonly T[];
  page: number;
  pageSize: number;
  total: number;
}
export interface PaperHistoryQuery {
  /** One pair; every pair when absent. */
  pairId?: string;
  /** Trade history only: the fills of one order (B5). */
  orderId?: string;
  /** Order history only: one status. */
  status?: PaperOrderStatus;
  /** Order history only: one order type (B6). */
  type?: PaperOrderType;
  /** BUY or SELL; both when absent (B6). */
  side?: OrderSide;
  /** At or after / before, ISO 8601 UTC. */
  from?: ISODateTime;
  to?: ISODateTime;
  page: number;
  pageSize: number;
}
/** What changed a paper balance (TR-04 ledger). */
export type PaperLedgerType =
  | 'INITIAL_GRANT'
  | 'TRADE'
  | 'FEE'
  | 'REALIZED_PNL'
  | 'FUNDING_FEE'
  | 'TRANSFER'
  | 'LIQUIDATION_FEE'
  | 'INSURANCE_COVER'
  | 'RESET';
/** One change of a balance: the transaction history. */
export interface PaperLedgerEntry {
  entryId: string;
  wallet: PaperWalletType;
  asset: string;
  type: PaperLedgerType;
  /** Signed: negative leaves the balance. */
  amount: Decimal;
  /** The balance's total after it. */
  balanceAfter: Decimal;
  /** USER: the opening grant, which points at the Trader (D-117). */
  refType:
    | 'ORDER'
    | 'FILL'
    | 'TRANSFER'
    | 'USER'
    | 'POSITION'
    | 'FUNDING'
    | 'RESET'
    | null;
  refId: string | null;
  createdAt: ISODateTime;
}
export interface PaperLedgerQuery {
  wallet?: PaperWalletType;
  type?: PaperLedgerType;
  from?: ISODateTime;
  to?: ISODateTime;
  page: number;
  pageSize: number;
}

/** One level of an order book: a price and the base quantity resting there. */
export interface OrderBookLevel {
  price: Decimal;
  quantity: Decimal;
}
/**
 * The top levels of a pair's book (TR-03, exchange depth20): bids highest
 * first, asks lowest first. A newer `lastUpdateId` replaces an older book;
 * both sides are empty and the id null when no current depth is held.
 */
export interface OrderBook {
  market: MarketType;
  symbol: string;
  lastUpdateId: number | null;
  /** Null when no current depth is held (empty sides). */
  receivedAt: ISODateTime | null;
  bids: readonly OrderBookLevel[];
  asks: readonly OrderBookLevel[];
}
/** One aggregated market trade; `buyerMaker` means the taker sold. */
export interface MarketTrade {
  id: number;
  price: Decimal;
  quantity: Decimal;
  time: ISODateTime;
  buyerMaker: boolean;
}

/** How much a reader should already know before an Academy lesson (T-114). */
export type AcademyLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
export interface AcademyTopic {
  slug: string;
  name: string;
  description: string;
  /** Published lessons in the topic. */
  articles: number;
}
export interface AcademyArticleSummary {
  slug: string;
  title: string;
  summary: string;
  level: AcademyLevel;
  readingMinutes: number;
  topicSlug: string;
  topicName: string;
  /** Place on the beginner path, or null when the lesson is not on it. */
  pathOrder: number | null;
  /** The cover photo, or null for a lesson that has none yet. */
  coverImageUrl: string | null;
}
export interface AcademyArticlePage {
  items: readonly AcademyArticleSummary[];
  page: number;
  pageSize: number;
  total: number;
}
export interface AcademyArticleQuery {
  topic?: string;
  level?: AcademyLevel;
  q?: string;
  page: number;
  pageSize: number;
}
export interface AcademyArticleLink {
  slug: string;
  title: string;
}
export interface AcademyArticle extends AcademyArticleSummary {
  /** Markdown. */
  body: string;
  /** A screen of the app the lesson leads to, such as /trade/spot. */
  appLink: string | null;
  publishedAt: string;
  updatedAt: string;
  previous: AcademyArticleLink | null;
  next: AcademyArticleLink | null;
  related: readonly AcademyArticleSummary[];
  /** Who took the cover photo, e.g. "Jane Doe / Unsplash". */
  coverCredit: string | null;
}
export interface AcademyTerm {
  slug: string;
  term: string;
  definition: string;
  articleSlug: string | null;
  articleTitle: string | null;
}
export interface AcademyCompletedLesson {
  slug: string;
  completedAt: string;
}
/** How far a Trader is in the Academy (T-114). */
export interface AcademyProgress {
  completed: readonly AcademyCompletedLesson[];
  publishedTotal: number;
  pathCompleted: number;
  pathTotal: number;
}

/** Where an Academy lesson stands for readers: only PUBLISHED is shown (T-114). */
export type AcademyArticleStatus = 'DRAFT' | 'PUBLISHED' | 'HIDDEN';
/** A row of the Academy console's lesson list, any status. */
export interface AdminAcademyArticleSummary {
  id: string;
  slug: string;
  title: string;
  topicSlug: string;
  topicName: string;
  level: AcademyLevel;
  status: AcademyArticleStatus;
  sortOrder: number;
  pathOrder: number | null;
  publishedAt: ISODateTime | null;
  updatedAt: ISODateTime;
}
export interface AdminAcademyArticlePage {
  items: readonly AdminAcademyArticleSummary[];
  page: number;
  pageSize: number;
  total: number;
}
/** What the Academy lesson form sends; `version` names the copy edited. */
export interface AcademyArticleDraft {
  topic: string;
  slug: string;
  title: string;
  summary: string;
  body: string;
  level: AcademyLevel;
  readingMinutes: number;
  sortOrder: number;
  pathOrder: number | null;
  appLink: string | null;
  coverImageUrl: string | null;
  coverCredit: string | null;
}
/** A lesson as the editor opens it, whatever its status. */
export interface AdminAcademyArticle extends AcademyArticleDraft {
  id: string;
  status: AcademyArticleStatus;
  publishedAt: ISODateTime | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  version: number;
}
/** A topic of the Academy console with its number of lessons. */
export interface AdminAcademyTopic {
  id: string;
  slug: string;
  name: string;
  description: string;
  sortOrder: number;
  articles: number;
  version: number;
}

/** Whether a pair is offered at all (UC-45); its markets switch on and off apart. */
export type PairStatus = 'ACTIVE' | 'INACTIVE';
/** What the exchange reports for a pair on one market (NSF-01). */
export type ExchangeStatus = 'TRADING' | 'NOT_TRADING' | 'DELISTED';

/** One market of a pair as the exchange lists it; all null when never listed there. */
export interface ExchangeMarketInfo {
  exchangeStatus: ExchangeStatus | null;
  /** The exchange's own word, e.g. "BREAK". */
  exchangeStatusRaw: string | null;
  tickSize: Decimal | null;
  stepSize: Decimal | null;
  minNotional: Decimal | null;
}

/** SCR-37: a pair as the administration console manages it (UC-45, BR-59). */
export interface AdminPair {
  pairId: string;
  symbol: string;
  baseAsset: string | null;
  quoteAsset: string | null;
  status: PairStatus;
  spotEnabled: boolean;
  futuresEnabled: boolean;
  /** The pair's leverage ceiling (BR-26); null while Futures was never set up. */
  maxLeverage: number | null;
  displayOrder: number;
  spot: ExchangeMarketInfo;
  futures: ExchangeMarketInfo;
  bracketCount: number;
  lastSyncedAt: ISODateTime | null;
  updatedAt: ISODateTime;
}

/** A symbol the exchange trades, to register as a new pair. */
export interface ExchangeSymbol {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  spotTrading: boolean;
  futuresTrading: boolean;
}

/** The settings of a pair the Admin may change; the whole set is sent. */
export interface PairSettings {
  status: PairStatus;
  spotEnabled: boolean;
  futuresEnabled: boolean;
  /** 1–125; required while Futures is enabled, at most the first bracket's. */
  maxLeverage: number | null;
  displayOrder: number;
}

/** SCR-38: one leverage bracket of a Futures pair (UC-46, BR-26, BR-27). */
export interface LeverageBracket {
  bracketNo: number;
  notionalFloor: Decimal;
  notionalCap: Decimal;
  maxLeverage: number;
  /** A fraction: "0.004" is 0.4 %. */
  maintenanceMarginRate: Decimal;
  /** Worked out by the server from the brackets before it (BR-27). */
  maintenanceAmount: Decimal;
}

/** Ready-made brackets SCR-38 offers to start from (UC-46). */
export interface BracketTemplate {
  id: 'MAJOR' | 'ALTCOIN' | 'SMALL_CAP';
  /** The template's highest leverage; a ceiling above it cannot use it (BR-26). */
  firstLeverage: number;
  brackets: readonly LeverageBracket[];
}

/** A bracket as entered; the server works out the maintenance amount. */
export type LeverageBracketInput = Omit<
  LeverageBracket,
  'bracketNo' | 'maintenanceAmount'
>;

export interface PairBrackets {
  pairId: string;
  symbol: string;
  /** In order from the first, notional 0 upwards. */
  brackets: readonly LeverageBracket[];
}

/** How a system setting's value is written and checked (UC-51). */
export type SettingValueType = 'INT' | 'DECIMAL' | 'BOOLEAN' | 'STRING';

/** SCR-43: one system setting, its value as text and the range it may take. */
export interface SystemSetting {
  /** e.g. SPOT_TAKER_FEE. */
  key: string;
  /** As the server writes it: "0.00100000", "15", "true". */
  value: string;
  valueType: SettingValueType;
  /** What the setting does, from the server. */
  description: string;
  /** Inclusive bounds; null when only the type is checked. */
  min: Decimal | null;
  max: Decimal | null;
  /** The administrator who last changed it; null for the seeded value. */
  updatedBy: string | null;
  updatedAt: ISODateTime;
}

/** SCR-34: one account as the administration console lists it (UC-42). */
export interface AdminUserSummary {
  userId: string;
  email: string;
  displayName: string | null;
  role: AccountRole;
  status: AccountStatus;
  /** The effective plan now. */
  plan: PlanTier;
  emailVerified: boolean;
  lastLoginAt: ISODateTime | null;
  createdAt: ISODateTime;
}

export interface AdminUserQuery {
  /** Part of the email or display name. */
  q?: string;
  role?: AccountRole;
  status?: AccountStatus;
  plan?: PlanTier;
  /** One-based. */
  page: number;
}

export interface AdminUserPage {
  items: readonly AdminUserSummary[];
  page: number;
  pageSize: number;
  total: number;
}

/** One audit entry about an account, newest first (BR-57). */
export interface AuditEntry {
  recordedAt: ISODateTime;
  /** Null for the system. */
  actorId: string | null;
  /** e.g. ACCOUNT_LOCKED; kept as sent so a new action still shows. */
  action: string;
  /** The changed fields as JSON text. */
  oldValue: string | null;
  newValue: string | null;
  ipAddress: string | null;
}

/** SCR-35: an account with its profile, activity counts and audit. */
export interface AdminUserDetail {
  account: AdminUserSummary;
  tradingStyle: TradingStyle | null;
  riskProfile: RiskProfile | null;
  /** Named counts, e.g. plans, trades, posts. */
  activity: Readonly<Record<string, number>>;
  /** The latest 20 entries. */
  recentAudit: readonly AuditEntry[];
}

/** The status changes of UC-42; each needs a reason (MSG39). */
export type AccountAction = 'lock' | 'unlock' | 'ban';

/** A period of the administration console: business days, UTC+7, both included. */
export interface AdminPeriod {
  /** e.g. 2026-10-01; absent = the server's last 30 days. */
  from?: string;
  to?: string;
}

/**
 * SCR-33 indicators (UC-40): counts of now and of the period. Each module
 * answers its own, so one it does not run reads as null.
 */
export interface AdminDashboard {
  from: string;
  to: string;
  totalUsers: number | null;
  /** Signed in during the last 7 days. */
  activeUsers: number | null;
  activeSubscriptions: number | null;
  openReports: number | null;
  newUsers: number | null;
  paidOrders: number | null;
  /** VND, of the period. */
  revenue: Decimal | null;
  revenueByPackage: readonly { code: string; revenue: Decimal }[];
  newPosts: number | null;
  newComments: number | null;
  aiQuestions: number | null;
  /** The close time of the newest stored candle per market. */
  latestCandle: { spot: ISODateTime | null; futures: ISODateTime | null };
}

export type ReportGrouping = 'DAY' | 'WEEK' | 'MONTH';

/** SCR-33 management report (UC-41): one row per day, week or month. */
export interface AdminReport {
  from: string;
  to: string;
  groupBy: ReportGrouping;
  /** In the order of the CSV export; `revenue:<package>` per package sold. */
  columns: readonly string[];
  /** Oldest first; every row has every column. */
  rows: readonly {
    /** The first day of the group, its label. */
    period: string;
    /** The days the row really counts (a first or last group may be cut). */
    coveredFrom: string;
    coveredTo: string;
    values: Readonly<Record<string, Decimal>>;
  }[];
}

/** SCR-44 (UC-46): who recorded an audit entry. */
export type AuditActorType = 'USER' | 'SYSTEM';

/** The account behind an audit entry; only the id when it no longer exists. */
export interface AuditActor {
  id: string;
  email: string | null;
  displayName: string | null;
  /** TRADER or ADMIN, null when the account is gone. */
  role: 'TRADER' | 'ADMIN' | null;
}

/** A JSON value as the audit trail stored it (secrets already redacted). */
export type AuditValue =
  | string
  | number
  | boolean
  | null
  | readonly AuditValue[]
  | { readonly [key: string]: AuditValue };

/** One entry of the audit log (SRS 3.11.9, BR-57). */
export interface AuditLogEntry {
  id: string;
  recordedAt: ISODateTime;
  /** Null when the system acted. */
  actor: AuditActor | null;
  /** An AuditAction name, kept as sent so a new action still shows. */
  action: string;
  entityType: string | null;
  entityId: string | null;
  ipAddress: string | null;
  oldValue: AuditValue | null;
  newValue: AuditValue | null;
}

/** The filters of the audit log; every field absent is no restriction. */
export interface AuditLogQuery {
  page: number;
  actor?: string;
  actorId?: string;
  actorType?: AuditActorType;
  actions?: readonly string[];
  entityType?: string;
  entityId?: string;
  /** Business days, UTC+7, both included, e.g. 2026-11-01. */
  from?: string;
  to?: string;
}

export interface AuditLogPage {
  items: readonly AuditLogEntry[];
  page: number;
  pageSize: number;
  total: number;
  /**
   * The actor text matched more than 500 accounts and only the newest 500
   * were searched (`X-Result-Truncated: actor`).
   */
  actorsTruncated: boolean;
}

/** An audit export (CSV text) and what the server said it left out. */
export interface AuditLogExport {
  csv: string;
  /** The actor text was cut to the newest 500 accounts. */
  actorsTruncated: boolean;
  /** More entries matched than an export holds (10,000). */
  truncated: boolean;
  /** How many entries matched, when the export was cut (`X-Total-Count`). */
  matched: number | null;
}

/** One listed coin of the market list (SCR-09): what the live tickers do not carry. */
export interface CoinMarketRow {
  symbol: string;
  name: string;
  logoUrl: string | null;
  /** Rank by market cap on CoinPaprika, or null. */
  rank: number | null;
  /** Its pair on Spot, e.g. BTCUSDT, or null. */
  spotSymbol: string | null;
  futuresSymbol: string | null;
  circulatingSupply: Decimal | null;
  price1hAgo: Decimal | null;
  price7dAgo: Decimal | null;
  /** Hourly closes of the last seven days, oldest first. */
  sparkline7d: readonly Decimal[];
}

/** The market list of coins and the whole market's figures (SCR-09). */
export interface CoinMarket {
  asOf: ISODateTime;
  global: {
    marketCapUsd: Decimal;
    marketCapChange24hPercent: Decimal | null;
    volume24hUsd: Decimal | null;
    bitcoinDominancePercent: Decimal | null;
  } | null;
  fearGreed: {
    value: number;
    classification: string;
    asOf: ISODateTime;
  } | null;
  /** Share (0–100) of listed altcoins that beat Bitcoin over `days`. */
  altcoinSeason: { index: number; altcoins: number; days: number } | null;
  openInterest: {
    valueUsd: Decimal;
    change24hPercent: Decimal | null;
    lastDay: readonly { at: ISODateTime; valueUsd: Decimal }[];
  } | null;
  coins: readonly CoinMarketRow[];
}

/** How the community leans on a coin over 30 days (D-125). */
export interface CoinSentiment {
  symbol: string;
  bullish: number;
  bearish: number;
}

export type SystemEventCategory = 'SYSTEM_ERROR' | 'EXTERNAL_API_FAILURE';

export type SystemEventSource =
  | 'APPLICATION'
  | 'SCHEDULED_JOB'
  | 'BINANCE_REST'
  | 'AI_SERVICE'
  | 'MEDIA_STORAGE'
  | 'NEWS_SOURCE'
  | 'MAIL'
  | 'COINPAPRIKA'
  | 'FEAR_GREED';

/** One row of the system log: a failure and how often it repeated (UC-46). */
export interface SystemEvent {
  id: string;
  category: SystemEventCategory;
  source: SystemEventSource;
  operation: string;
  errorType: string;
  message: string | null;
  /** The reference a caller was answered with, for an error of a request. */
  reference: string | null;
  occurrences: number;
  firstSeenAt: ISODateTime;
  lastSeenAt: ISODateTime;
}

export interface SystemEventQuery {
  page: number;
  category?: SystemEventCategory;
  source?: SystemEventSource;
  from?: string;
  to?: string;
}

export interface SystemEventPage {
  items: readonly SystemEvent[];
  page: number;
  pageSize: number;
  total: number;
}

export type ServiceStatus = 'UP' | 'DEGRADED' | 'DOWN' | 'UNKNOWN';

/** One external service on the health panel. */
export interface ServiceHealth {
  source: SystemEventSource;
  status: ServiceStatus;
  lastSuccessAt: ISODateTime | null;
  lastFailureAt: ISODateTime | null;
  failures24h: number;
  lastError: string | null;
  /** Binance only: when its IP ban of the server ends. */
  bannedUntil: ISODateTime | null;
}

/** The market data feed of one market. */
export interface FeedHealth {
  market: 'SPOT' | 'FUTURES';
  latestCandleAt: ISODateTime | null;
  lagSeconds: number | null;
  stale: boolean;
}

/** The health panel of SCR-44 (UC-46). */
export interface SystemHealth {
  checkedAt: ISODateTime;
  recentWindowMinutes: number;
  staleAfterMinutes: number;
  services: readonly ServiceHealth[];
  feeds: readonly FeedHealth[];
}

/** The tools a Trader draws with on the chart (D-149). */
export type DrawingType =
  | 'TREND_LINE'
  | 'HORIZONTAL_LINE'
  | 'HORIZONTAL_RAY'
  | 'VERTICAL_LINE'
  | 'RECTANGLE'
  | 'FIB_RETRACEMENT'
  | 'LONG_POSITION'
  | 'SHORT_POSITION'
  | 'TEXT'
  | 'PARALLEL_CHANNEL'
  | 'FIB_EXTENSION'
  | 'PRICE_RANGE'
  | 'DATE_RANGE'
  | 'ARROW'
  | 'XABCD_PATTERN'
  | 'CYPHER_PATTERN'
  | 'ABCD_PATTERN'
  | 'THREE_DRIVES_PATTERN'
  | 'HEAD_AND_SHOULDERS'
  | 'TRIANGLE_PATTERN'
  | 'ELLIOTT_IMPULSE_WAVE'
  | 'ELLIOTT_CORRECTION_WAVE'
  | 'ELLIOTT_TRIANGLE_WAVE'
  | 'ELLIOTT_DOUBLE_COMBO'
  | 'ELLIOTT_TRIPLE_COMBO';

export type DrawingLineStyle = 'SOLID' | 'DASHED' | 'DOTTED';

/** One anchor of a drawing: a candle open time and a price (D-149 (4)). */
export interface DrawingPoint {
  time: ISODateTime;
  price: Decimal;
}

/** How a drawing looks; only these values are stored. */
export interface DrawingStyle {
  /** `#RRGGBB` or `#RRGGBBAA`. */
  lineColor: string;
  /** 1 to 4 pixels. */
  lineWidth: number;
  lineStyle: DrawingLineStyle;
  fillColor: string | null;
  extendLeft: boolean;
  extendRight: boolean;
  fontSize: number | null;
  /** The Fibonacci ratios shown; null for the tool's default set. */
  fibLevels: readonly Decimal[] | null;
}

/**
 * One of the signed-in Trader's layouts on a pair's chart
 * (`/chart-layouts`): a set of drawings the chart switches between. Shown
 * as "Copy {number}" while it has no name.
 */
export interface ChartLayout {
  id: string;
  pairId: string;
  /** From 1; a new layout takes the smallest number still free. */
  number: number;
  name: string | null;
  /** How many drawings it holds. */
  drawings: number;
}

/** A new layout: empty, or a copy of another layout of the same pair. */
export interface NewChartLayout {
  pairId: string;
  name?: string | null;
  copyFrom?: string | null;
}

/** A drawing of the signed-in Trader in one of their layouts (`/chart-drawings`). */
export interface ChartDrawing {
  id: string;
  layoutId: string;
  type: DrawingType;
  points: readonly DrawingPoint[];
  style: DrawingStyle;
  text: string | null;
  locked: boolean;
  hidden: boolean;
  /** Sent back with the next change; a stale one is refused (409). */
  version: number;
}

/** What the Trader may change on a drawing; every field is replaced. */
export interface ChartDrawingChange {
  points: readonly DrawingPoint[];
  style: DrawingStyle;
  text: string | null;
  locked: boolean;
  hidden: boolean;
}

/** A new drawing in one of the Trader's layouts. */
export interface NewChartDrawing extends ChartDrawingChange {
  layoutId: string;
  type: DrawingType;
}
