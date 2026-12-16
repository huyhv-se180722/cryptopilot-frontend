import { useEffect, useState, type PropsWithChildren } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AuthStore } from '../../services/auth/auth-store';
import { useServices } from '../../hooks/use-services';
import { AuthContext } from './auth-context';

export function AuthProvider({ children }: PropsWithChildren) {
  const { auth } = useServices();
  const [store] = useState(() => new AuthStore(auth));
  const queries = useQueryClient();
  // What one account read never shows to the next one in this tab. The
  // listener runs as the new session is set, before its screens mount.
  useEffect(() => {
    let last = store.getSnapshot().session?.user.id ?? null;
    return store.subscribe(() => {
      const next = store.getSnapshot().session?.user.id ?? null;
      if (!next || next === last) return;
      if (last) queries.removeQueries({ type: 'inactive' });
      last = next;
    });
  }, [store, queries]);
  useEffect(() => {
    void store.restore();
    return store.cancelPending;
  }, [store]);
  // A session the server ended (refused renewal) shows the MSG44 notice.
  useEffect(() => auth.onSessionEnded?.(store.invalidate), [auth, store]);
  // Another tab signed out: this one follows, without the MSG44 notice.
  useEffect(
    () => auth.onSignedOutElsewhere?.(store.signedOutElsewhere),
    [auth, store],
  );
  return <AuthContext.Provider value={store}>{children}</AuthContext.Provider>;
}
