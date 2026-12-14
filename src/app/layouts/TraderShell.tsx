import { useEffect, useState } from 'react';
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import {
  Command,
  CreditCard,
  LogOut,
  Receipt,
  Search,
  User,
} from 'lucide-react';
import { CryptoPilotLogo } from '../../components/brand/CryptoPilotLogo';
import { useTopBarProfile } from '../../features/community/hooks/use-member-profile-edit';
import { AiChatBubble } from '../../features/ai-assistant/components/AiChatBubble';
import { useFuturesPush } from '../../features/futures-trading/hooks/use-futures';
import { NotificationBell } from '../../features/notifications/components/NotificationBell';
import { usePaperPush } from '../../features/paper-trading/hooks/use-paper-orders';
import { DisclaimerFooter } from '../../components/layout/DisclaimerFooter';
import { LanguageToggle } from '../../components/layout/LanguageToggle';
import { ThemeToggle } from '../../components/layout/ThemeToggle';
import { Menu } from '../../components/ui/Menu';
import { useAuth } from '../../hooks/use-auth';
import { useCopy } from '../../hooks/use-copy';
import { classNames } from '../../utils/class-names';
import { CommandPalette } from './CommandPalette';
import { MobileDock } from './MobileDock';
import { NavDropdown } from './NavDropdown';
import { flatNav, traderAccountNav, traderDock, traderNav } from './navigation';

const paletteItems = [...flatNav(traderNav), ...traderAccountNav];
const dockPaths = new Set(traderDock.map((item) => item.to));
const moreItems = paletteItems.filter((item) => !dockPaths.has(item.to));
// The trading screens use the whole width, as an exchange's do.
const FULL_WIDTH = /^\/trade\/(spot|futures)(\/|$)/;
/**
 * Room under the footer so the last line is never under a fixed control at
 * the end of a page (T-141): below lg the dock and the AI button above it
 * (96 px + 56 px from the bottom), from lg the AI button alone (24 px + 56 px).
 */
const BOTTOM_CLEARANCE = 'pb-36 lg:pb-20';

/** Figma trader TopNav (52px, horizontal) with mobile dock below md. */
export function TraderShell() {
  const copy = useCopy();
  const auth = useAuth();
  const navigate = useNavigate();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const user = auth.session?.user;
  const ownProfile = useTopBarProfile(auth.session ?? null);
  const avatarUrl = ownProfile?.avatarUrl ?? null;
  // Here and not on the trading screens, so nothing is missed while the
  // Trader visits another screen and what they read stays good (TR-08).
  usePaperPush();
  useFuturesPush();
  const fullWidth = FULL_WIDTH.test(useLocation().pathname);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  async function signOut() {
    try {
      await auth.logout();
    } finally {
      navigate('/', { replace: true });
    }
  }

  return (
    <div className="flex min-h-[calc(100dvh-var(--cp-banner-h))] flex-col">
      <header className="sticky top-0 z-30 flex h-[52px] shrink-0 items-center border-b border-line bg-page-alt px-3 dark:bg-(--cp-dock-bg) dark:shadow-panel dark:backdrop-blur-xl">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 hidden h-px bg-linear-to-r from-transparent via-primary/50 to-transparent dark:block"
        />
        <Link
          to="/dashboard"
          aria-label={copy.nav.home}
          className="mr-4 flex shrink-0 items-center hover:opacity-85"
        >
          <CryptoPilotLogo size="sm" />
        </Link>

        <nav
          aria-label={copy.nav.primary}
          className="hidden min-w-0 flex-1 items-center overflow-x-auto lg:flex"
        >
          {traderNav.map((item) => {
            if (item.children) return <NavDropdown key={item.to} item={item} />;
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                title={copy.nav[item.labelKey]}
                className={({ isActive }) =>
                  classNames(
                    // Twelve entries with the demo Trade one: from 1400px the
                    // labels fit only with tighter padding (and the search
                    // trigger without its text) until 2xl gives room again.
                    'relative flex h-[52px] shrink-0 items-center gap-1.5 px-2.5 text-xs font-medium whitespace-nowrap no-underline min-[1400px]:px-1.5 2xl:px-2',
                    isActive ? 'text-primary' : 'text-muted hover:text-fg-2',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      size={13}
                      aria-hidden="true"
                      className={isActive ? undefined : 'opacity-60'}
                    />
                    {/* Icons only until the labels fit (1400px); the name stays for screen readers. */}
                    <span className="sr-only min-[1400px]:not-sr-only">
                      {copy.nav[item.labelKey]}
                    </span>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-primary dark:bg-linear-to-r dark:from-primary dark:to-accent dark:shadow-glow-primary"
                      />
                    )}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-2 pl-3">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label={copy.palette.open}
            className="flex items-center gap-2 rounded-lg border border-line bg-raised px-2.5 py-1.5 text-muted-x hover:border-line-strong hover:text-muted-dim"
          >
            <Search size={11} aria-hidden="true" />
            <span className="hidden text-xs sm:block min-[1400px]:max-2xl:sr-only">
              {copy.palette.trigger}
            </span>
            <kbd className="hidden items-center gap-0.5 rounded border border-line bg-surface px-1.5 font-mono text-xs sm:inline-flex">
              <Command size={8} aria-hidden="true" />K
            </kbd>
          </button>

          <div
            aria-hidden="true"
            className="hidden h-5 w-px bg-line sm:block"
          />
          <div className="hidden items-center gap-2 sm:flex">
            <LanguageToggle />
            <ThemeToggle />
          </div>

          <NotificationBell />

          <Link
            to="/subscription"
            className="hidden rounded-full border border-primary-line bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary no-underline sm:inline-block"
          >
            {copy.nav.plansChip}
          </Link>

          <Menu
            label={copy.nav.account}
            trigger={
              <span className="inline-flex size-8 items-center justify-center overflow-hidden rounded-full border border-line bg-raised text-muted-dim hover:border-line-strong pointer-coarse:size-11">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt=""
                    className="size-full object-cover"
                  />
                ) : (
                  <User size={13} aria-hidden="true" />
                )}
              </span>
            }
            header={
              user ? (
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-fg">
                    {ownProfile?.displayName ?? user.displayName}
                  </div>
                  <div className="truncate text-xs text-muted-dim">
                    {user.email}
                  </div>
                  <div className="mt-2 flex items-center gap-2 sm:hidden">
                    <LanguageToggle />
                    <ThemeToggle />
                  </div>
                </div>
              ) : undefined
            }
            items={[
              {
                id: 'profile',
                label: copy.nav.profile,
                icon: <User size={14} />,
                onSelect: () => navigate('/profile'),
              },
              {
                id: 'subscription',
                label: copy.nav.subscription,
                icon: <CreditCard size={14} />,
                onSelect: () => navigate('/subscription'),
              },
              {
                id: 'payments',
                label: copy.nav.payments,
                icon: <Receipt size={14} />,
                onSelect: () => navigate('/subscription/payments'),
              },
              {
                id: 'sign-out',
                label: copy.nav.signOut,
                icon: <LogOut size={14} />,
                tone: 'danger',
                onSelect: () => void signOut(),
              },
            ]}
          />
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 pb-24 outline-none lg:pb-0"
      >
        <div
          className={
            fullWidth ? 'w-full px-1 py-1' : 'w-full px-4 py-6 sm:px-6'
          }
        >
          <Outlet />
        </div>
      </main>
      <div className={BOTTOM_CLEARANCE}>
        <DisclaimerFooter />
      </div>

      <MobileDock items={traderDock} more={moreItems} />
      <AiChatBubble />
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        items={paletteItems}
      />
    </div>
  );
}
