/**
 * What the browser keeps about a sign-in (D-174, replacing D-109): only the
 * signed-in email, because an Admin has no profile endpoint to read it back.
 * No token is ever stored: the refresh token lives in the backend's
 * `HttpOnly` cookie, out of reach of script, and the access token in memory.
 *
 * The email goes to `localStorage` when the sign-in asked to be remembered
 * (the session then outlives the browser), to `sessionStorage` otherwise.
 */
export interface SessionStore {
  readEmail(): string;
  saveEmail(email: string, remembered: boolean): void;
  clear(): void;
}

/** Keeps nothing (tests, no storage). */
export const memorySessionStore: SessionStore = {
  readEmail: () => '',
  saveEmail: () => undefined,
  clear: () => undefined,
};

const KEY = 'cp-account';
/** D-109's key, which held the refresh token: removed on every start. */
export const LEGACY_KEY = 'cp-session';

export interface Storages {
  local: () => Storage;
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
  const both = [storages.local, storages.session];
  both.forEach((storage) => quietly(() => storage().removeItem(LEGACY_KEY)));
  const clear = () =>
    both.forEach((storage) => quietly(() => storage().removeItem(KEY)));
  return {
    readEmail() {
      for (const storage of both) {
        try {
          const email = storage().getItem(KEY);
          if (email) return email;
        } catch {
          // Try the other one.
        }
      }
      return '';
    },
    saveEmail(email, remembered) {
      clear();
      const storage = remembered ? storages.local : storages.session;
      quietly(() => storage().setItem(KEY, email));
    },
    clear,
  };
}
