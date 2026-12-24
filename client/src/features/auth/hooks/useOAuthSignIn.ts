import {
  GithubAuthProvider,
  GoogleAuthProvider,
  linkWithCredential,
  signInWithPopup,
  type Auth,
  type AuthCredential,
  type AuthProvider,
} from 'firebase/auth';
import { useCallback, useRef, useState } from 'react';

import { AUTH_COPY } from '../constants';
import type { OAuthProviderId, PendingSignup } from '../types';
import { authErrorMessage, completeSignIn, isInviteError, savePendingSignup } from '../utils';

const providerFor = (id: OAuthProviderId): AuthProvider => {
  if (id === 'google') return new GoogleAuthProvider();
  // Asks for the account email even when it is private on GitHub.
  const github = new GithubAuthProvider();
  github.addScope('user:email');
  return github;
};

const otherProvider = (id: OAuthProviderId): OAuthProviderId => (id === 'google' ? 'github' : 'google');

const PROVIDER_NAME: Record<OAuthProviderId, string> = { google: 'Google', github: 'GitHub' };

/** The credential Firebase refused because the email already uses another provider. */
const refusedCredential = (provider: OAuthProviderId, reason: unknown): AuthCredential | null => {
  if ((reason as { code?: string })?.code !== 'auth/account-exists-with-different-credential') return null;
  const error = reason as Parameters<typeof GithubAuthProvider.credentialFromError>[0];
  return provider === 'github'
    ? GithubAuthProvider.credentialFromError(error)
    : GoogleAuthProvider.credentialFromError(error);
};

export interface OAuthOptions {
  /** Plan / invite to create the account with (signup page). */
  pending?: PendingSignup;
  /** Invite-only site: refuse before opening the popup when no code is given. */
  requireInvite?: boolean;
}

/** Google / GitHub popup sign-in followed by the Termates session exchange. */
export const useOAuthSignIn = (auth: Auth | null) => {
  const [pendingProvider, setPendingProvider] = useState<OAuthProviderId | null>(null);
  const [error, setError] = useState<string>();
  const [inviteError, setInviteError] = useState<string>();
  // A provider to link once the user signs in with the one their email already uses.
  const toLink = useRef<{ credential: AuthCredential; provider: OAuthProviderId } | null>(null);

  const signIn = useCallback(
    async (
      provider: OAuthProviderId,
      { pending = {}, requireInvite = false }: OAuthOptions = {},
    ) => {
      if (!auth) return;
      setError(undefined);
      if (requireInvite && !pending.inviteCode?.trim()) {
        setInviteError(AUTH_COPY.inviteRequired);
        return;
      }
      setInviteError(undefined);
      setPendingProvider(provider);
      try {
        const { user } = await signInWithPopup(auth, providerFor(provider));
        const link = toLink.current;
        if (link && link.provider !== provider) {
          toLink.current = null;
          // Best effort: the sign-in itself must not fail if linking does.
          await linkWithCredential(user, link.credential).catch(() => undefined);
        }
        savePendingSignup(pending);
        await completeSignIn(user, pending);
      } catch (reason) {
        setPendingProvider(null);
        const credential = refusedCredential(provider, reason);
        if (credential) {
          const other = otherProvider(provider);
          toLink.current = { credential, provider };
          setError(
            `This email already signs in with ${PROVIDER_NAME[other]}. Continue with ${PROVIDER_NAME[other]} once and ${PROVIDER_NAME[provider]} will be linked to the same account.`,
          );
          return;
        }
        const message = authErrorMessage(reason);
        if (isInviteError(reason)) setInviteError(message ?? undefined);
        else if (message) setError(message);
      }
    },
    [auth],
  );

  return { pendingProvider, error, inviteError, signIn };
};
