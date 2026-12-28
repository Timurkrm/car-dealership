import { ApiException } from '../../../platform/http/api-error';
import type { AuthenticatedPrincipal } from '../../auth';

export function assertIndependentReviewer(
  actorId: string,
  sellerId: string,
): void {
  if (actorId === sellerId)
    throw new ApiException(
      403,
      'MODERATION_OWN_LISTING',
      'Another reviewer is required',
    );
}

export function assertModerator(principal: AuthenticatedPrincipal): void {
  if (
    !principal.roles.includes('MODERATOR') &&
    !principal.roles.includes('ADMIN')
  )
    throw new ApiException(403, 'FORBIDDEN', 'Insufficient permissions');
}
