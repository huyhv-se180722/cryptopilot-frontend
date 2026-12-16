import {
  Activity,
  BarChart2,
  BookOpen,
  Bell,
  BellRing,
  CandlestickChart,
  ChartSpline,
  Bot,
  ClipboardList,
  Coins,
  CreditCard,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Layers,
  Megaphone,
  MessageSquare,
  Newspaper,
  Package,
  Receipt,
  ScrollText,
  Settings,
  ShieldCheck,
  Star,
  TrendingUp,
  User,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { Copy } from '../../i18n/locales/en';

/** Navigation is UI configuration; paths match app/router/route-definitions. */
export interface NavItem {
  to: string;
  labelKey: keyof Copy['nav'];
  icon: LucideIcon;
  /** Match only the exact path (for index-like destinations). */
  end?: boolean;
  /** A dropdown of these instead of one link (the AI topics). */
  children?: readonly NavItem[];
}

/** Every destination, a dropdown replaced by its entries (search, "More"). */
export function flatNav(items: readonly NavItem[]): NavItem[] {
  return items.flatMap((item) => item.children ?? [item]);
}

export interface AdminNavItem {
  to: string;
  labelKey: keyof Copy['admin'];
  icon: LucideIcon;
  end?: boolean;
}

export interface AdminNavGroup {
  headingKey?: keyof Copy['admin'];
  items: readonly AdminNavItem[];
}

/** Figma TopNav destinations (Alerts added from the Figma sidebar). */
export const traderNav: readonly NavItem[] = [
  { to: '/dashboard', labelKey: 'overview', icon: LayoutDashboard },
  { to: '/markets', labelKey: 'markets', icon: TrendingUp },
  // The full chart with the drawing tools (D-149).
  { to: '/chart', labelKey: 'chart', icon: ChartSpline },
  // Demo trading (D-86).
  { to: '/trade/spot', labelKey: 'trade', icon: CandlestickChart },
  { to: '/watchlist', labelKey: 'watchlist', icon: Star },
  { to: '/alerts', labelKey: 'alerts', icon: Bell },
  { to: '/plans', labelKey: 'plans', icon: FileText },
  { to: '/journal', labelKey: 'journal', icon: BookOpen },
  { to: '/performance', labelKey: 'performance', icon: BarChart2 },
  // SCR-29 keeps its two topics apart, each with its own conversations.
  {
    to: '/ai',
    labelKey: 'ai',
    icon: Bot,
    children: [
      { to: '/ai/market', labelKey: 'aiMarket', icon: CandlestickChart },
      { to: '/ai/my-trading', labelKey: 'aiMine', icon: ClipboardList },
    ],
  },
  { to: '/news', labelKey: 'news', icon: Newspaper },
  { to: '/community', labelKey: 'community', icon: Users },
  // The Academy (T-114).
  { to: '/academy', labelKey: 'academy', icon: GraduationCap },
];

/** Account destinations (avatar menu, bell, plan chip). */
export const traderAccountNav: readonly NavItem[] = [
  { to: '/notifications', labelKey: 'notifications', icon: BellRing },
  { to: '/profile', labelKey: 'profile', icon: User },
  {
    to: '/subscription',
    labelKey: 'subscription',
    icon: CreditCard,
    end: true,
  },
  { to: '/subscription/payments', labelKey: 'payments', icon: Receipt },
];

/** Figma floating mobile dock; the rest is under "More". */
export const traderDock: readonly NavItem[] = [
  { to: '/dashboard', labelKey: 'overview', icon: LayoutDashboard },
  { to: '/markets', labelKey: 'markets', icon: TrendingUp },
  { to: '/plans', labelKey: 'plansShort', icon: FileText },
  { to: '/ai', labelKey: 'ai', icon: Bot },
];

export const adminNav: readonly AdminNavGroup[] = [
  {
    items: [
      { to: '/admin', labelKey: 'overview', icon: LayoutDashboard, end: true },
    ],
  },
  {
    headingKey: 'groupPlatform',
    items: [
      { to: '/admin/users', labelKey: 'users', icon: Users },
      { to: '/admin/pairs', labelKey: 'pairs', icon: Coins },
      { to: '/admin/leverage-brackets', labelKey: 'brackets', icon: Layers },
      { to: '/admin/packages', labelKey: 'packages', icon: Package },
      { to: '/admin/payments', labelKey: 'payments', icon: CreditCard },
    ],
  },
  {
    headingKey: 'groupContent',
    items: [
      { to: '/admin/reports', labelKey: 'reports', icon: MessageSquare },
      {
        to: '/admin/announcements',
        labelKey: 'announcements',
        icon: Megaphone,
      },
      { to: '/admin/news-sources', labelKey: 'newsSources', icon: Newspaper },
      {
        to: '/admin/news-articles',
        labelKey: 'newsArticles',
        icon: FileText,
      },
      {
        to: '/admin/academy',
        labelKey: 'academyLessons',
        icon: GraduationCap,
      },
    ],
  },
  {
    headingKey: 'groupSystem',
    items: [
      { to: '/admin/ai-config', labelKey: 'aiConfig', icon: Bot },
      {
        to: '/admin/market-health',
        labelKey: 'marketHealth',
        icon: Activity,
      },
      { to: '/admin/settings', labelKey: 'settings', icon: Settings },
      { to: '/admin/audit-log', labelKey: 'auditLog', icon: ScrollText },
      { to: '/admin/account', labelKey: 'account', icon: ShieldCheck },
    ],
  },
];
