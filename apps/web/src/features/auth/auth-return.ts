import { isModerator, type Role } from '../administration/workspace-types';

export function loginDestination(path: string, roles: readonly Role[]): string {
  if (
    isModerator(roles) &&
    (path === '/account' ||
      /^\/(?:sell|account\/listings)(?:[/?#]|$)/.test(path))
  )
    return '/moderation';
  return path;
}

export function loginHref(returnTo: string): string {
  return `/login?returnTo=${encodeURIComponent(returnTo)}`;
}

export function safeReturnTo(candidate: string | null, origin: string): string {
  if (!candidate || !candidate.startsWith('/') || candidate.startsWith('//'))
    return '/account';
  try {
    const target = new URL(candidate, origin);
    if (target.origin !== origin || target.pathname === '/login')
      return '/account';
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return '/account';
  }
}
