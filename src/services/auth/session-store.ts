/**
 * What the browser keeps about a sign-in (D-174, replacing D-109): only the
 * signed-in email, because an Admin has no profile endpoint to read it back.
 * No token is ever stored: the refresh token lives in the backend's
 * `HttpOnly` cookie, out of reach of script, and the access token in memory.
 *
 * The email is kept in `localStorage`, which every tab of the site shares,
 * as the cookie is shared: a new tab names the account like the one it
 * came from. It is also the hint that a session may exist, so a guest's page
 * does not ask the server to renew a session it never had. A session
 * without Remember me ends with the browser while the email stays; the next
 * start then asks once, is refused, and forgets it.
 */
export interface SessionStore {
  readEmail(): string;
  /**
   * False only when the browser certainly holds no session: nothing has
   * been kept since the last sign-out. Storage that cannot be read says
   * true, so the server decides.
   */
  maybeSignedIn(): boolean;
  saveEmail(email: string): void;
  /** Forgets the account. A sign-out still to be sent stays. */
  clear(): void;
  /**
   * Whether somebody signed out here and the server has not answered yet:
   * script cannot delete the cookie, so the session may still be alive in it.
   */
  signOutPending(): boolean;
  setSignOutPending(pending: boolean): void;
}

/** Keeps nothing and so cannot tell: the server decides (tests, no storage). */
export const memorySessionStore: SessionStore = {
  readEmail: () => '',
  maybeSignedIn: () => true,
  saveEmail: () => undefined,
  clear: () => undefined,
  signOutPending: () => false,
  setSignOutPending: () => undefined,
};

const KEY = 'cp-account';
/** Set while a sign-out waits to reach the server. */
const SIGN_OUT_KEY = 'cp-sign-out';
/** D-109's key, which held the refresh token: removed on every start. */
export const LEGACY_KEY = 'cp-session';

export interface Storages {
  local: () => Storage;
  /** Read only to remove what earlier versions kept per tab. */
  session: () => Storage;
}

const browserStorages: Storages = {
  local: () => window.localStorage,
  session: () => window.sessionStorage,
};

/** Storage that throws (private window, blocked site data) keeps nothing. */
function quietly(action: () => void): void {
  try {
    action();
  } catch {
    // Not kept: the top bar then names the account by what the server says.
  }
}

export function browserSessionStore(
  storages: Storages = browserStorages,
): SessionStore {
  // Earlier versions: D-109's token, and the email a tab once kept alone.
  quietly(() => storages.local().removeItem(LEGACY_KEY));
  quietly(() => storages.session().removeItem(LEGACY_KEY));
  quietly(() => storages.session().removeItem(KEY));
  /** The kept email, '' when none, null when storage cannot be read. */
  const read = (): string | null => {
    try {
      return storages.local().getItem(KEY) ?? '';
    } catch {
      return null;
    }
  };
  return {
    readEmail: () => read() ?? '',
    maybeSignedIn: () => read() !== '',
    saveEmail: (email) => quietly(() => storages.local().setItem(KEY, email)),
    clear: () => quietly(() => storages.local().removeItem(KEY)),
    signOutPending() {
      try {
        return storages.local().getItem(SIGN_OUT_KEY) !== null;
      } catch {
        return false;
      }
    },
    setSignOutPending: (pending) =>
      quietly(() =>
        pending
          ? storages.local().setItem(SIGN_OUT_KEY, '1')
          : storages.local().removeItem(SIGN_OUT_KEY),
      ),
  };
}
