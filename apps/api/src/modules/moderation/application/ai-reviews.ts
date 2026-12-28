import { randomUUID } from 'node:crypto';
import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type BeforeApplicationShutdown,
} from '@nestjs/common';
import { In, type EntityManager } from 'typeorm';
import { APP_CONFIG, type AppConfig } from '../../../config/config';
import { DatabaseConnection } from '../../../platform/database/database.connection';
import { StructuredLogger } from '../../../platform/logging/structured-logger';
import { ApiException } from '../../../platform/http/api-error';
import type { AuthenticatedPrincipal } from '../../auth';
import { ListingModerationRecords } from '../../listings';
import { MediaReadService } from '../../media';
import { assertModerator, assertIndependentReviewer } from './moderation-auth';
import { AiReview } from '../infrastructure/persistence/ai-review.entity';
import { LocalVision } from '../infrastructure/local-vision';
import {
  assessment,
  explicitDeposit,
  type PhotoCheck,
  type ReviewResult,
} from '../domain/ai-policy';

@Injectable()
export class AiReviews
  implements OnApplicationBootstrap, BeforeApplicationShutdown
{
  private timer?: NodeJS.Timeout;
  private work?: Promise<void>;
  private readonly stop = new AbortController();
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(DatabaseConnection) private readonly db: DatabaseConnection,
    @Inject(ListingModerationRecords)
    private readonly listings: ListingModerationRecords,
    @Inject(MediaReadService) private readonly media: MediaReadService,
    @Inject(LocalVision) private readonly vision: LocalVision,
    @Inject(StructuredLogger) private readonly logger: StructuredLogger,
  ) {}
  onApplicationBootstrap() {
    if (this.config.aiModeration) this.schedule(3000);
  }
  private schedule(delay: number) {
    if (this.stop.signal.aborted) return;
    this.timer = setTimeout(() => {
      this.work = this.processNext()
        .then((processed) => this.schedule(processed ? 300 : 5000))
        .catch(() => {
          this.logger.event('warn', 'Local review worker unavailable', {
            operation: 'ai_review',
          });
          this.schedule(15000);
        });
    }, delay);
    this.timer.unref();
  }
  async beforeApplicationShutdown() {
    clearTimeout(this.timer);
    this.stop.abort();
    await this.work;
  }
  private view(row: AiReview | undefined, version: number) {
    if (row?.version !== version)
      return { state: 'QUEUED' as const, result: null, updatedAt: null };
    return {
      state: row.state,
      result: row.result,
      updatedAt: row.updatedAt.toISOString(),
    };
  }
  async current(id: string, version: number, manager: EntityManager) {
    if (!this.config.aiModeration) return null;
    return this.view(
      (await manager.findOneBy(AiReview, { listingId: id })) ?? undefined,
      version,
    );
  }
  async attach<T extends { id: string; version: number }>(items: T[]) {
    if (!this.config.aiModeration || !items.length) return items;
    const rows = await this.db.source.manager.findBy(AiReview, {
      listingId: In(items.map((i) => i.id)),
    });
    const reviews = new Map(rows.map((r) => [r.listingId, r]));
    return items.map((item) => {
      const { state, result } = this.view(reviews.get(item.id), item.version);
      return { ...item, aiReview: { state, risk: result?.risk ?? null } };
    });
  }
  async retry(principal: AuthenticatedPrincipal, id: string, version: number) {
    assertModerator(principal);
    if (!this.config.aiModeration)
      throw new ApiException(503, 'AI_DISABLED', 'Local analysis disabled');
    return this.listings.transaction(async (manager) => {
      const listing = await this.listings.lock(id, manager);
      assertIndependentReviewer(principal.userId, listing.sellerId);
      if (
        listing.version !== version ||
        listing.status !== 'PENDING_MODERATION'
      )
        throw new ApiException(
          409,
          'MODERATION_VERSION_CONFLICT',
          'Review is no longer current',
        );
      const existing = await manager.findOneBy(AiReview, {
        listingId: id,
        version,
      });
      if (existing?.state === 'RUNNING' || existing?.state === 'QUEUED')
        return { state: existing.state };
      await manager.upsert(
        AiReview,
        {
          listingId: id,
          version,
          state: 'QUEUED',
          lease: null,
          updatedAt: () => 'CURRENT_TIMESTAMP',
          result: null,
        },
        ['listingId'],
      );
      return { state: 'QUEUED' };
    });
  }
  // Pending listings are the durable work queue. Claim under a short row lock.
  private async claim() {
    return this.db.source.transaction(async (manager) => {
      const listing = await this.listings
        .pendingReviewCandidates(manager)
        .leftJoin(AiReview, 'review', 'review.listingId=listing.id')
        .andWhere(
          "(review.listingId IS NULL OR review.version <> listing.version OR review.state='QUEUED' OR (review.state='RUNNING' AND review.updatedAt < CURRENT_TIMESTAMP - interval '5 minutes'))",
        )
        .setLock('pessimistic_write', undefined, ['listing'])
        .setOnLocked('skip_locked')
        .limit(1)
        .getOne();
      if (!listing) return null;
      const claim = {
        listingId: listing.id,
        version: listing.version,
        lease: randomUUID(),
      };
      await manager.upsert(
        AiReview,
        {
          ...claim,
          updatedAt: () => 'CURRENT_TIMESTAMP',
          state: 'RUNNING',
          result: null,
        },
        ['listingId'],
      );
      return claim;
    });
  }
  async processNext() {
    const claim = await this.claim();
    if (!claim) return false;
    const { listingId, version } = claim;
    let result: ReviewResult | null = null;
    const signal = AbortSignal.any([
      this.stop.signal,
      AbortSignal.timeout(180000),
    ]);
    try {
      const input = await this.listings.reviewInput(listingId, version);
      if (!input) return true;
      const deposit = explicitDeposit(input.title + '\n' + input.description);
      const text = await this.vision.text(input, signal).catch(() => null);
      const gallery = await this.media.reviewPhotos(
        listingId,
        this.db.source.manager,
      );
      const photos: PhotoCheck[] = [];
      for (const photo of gallery.photos) {
        try {
          signal.throwIfAborted();
          const verdict = await this.vision.photo(
            input,
            await photo.read(),
            signal,
          );
          photos.push({ id: photo.id, verdict });
        } catch {
          photos.push({ id: photo.id, verdict: 'UNAVAILABLE' });
        }
      }
      if (deposit || text || photos.some((p) => p.verdict !== 'UNAVAILABLE'))
        result = assessment(
          text?.flags ?? null,
          text?.truncated ?? false,
          photos,
          gallery.more,
          deposit,
        );
    } catch {
      result = null;
    }
    if (!result)
      this.logger.event('warn', 'Local analysis unavailable', {
        operation: 'ai_review',
        listingId,
      });
    await this.listings.transaction(async (manager) => {
      const row = await this.listings.lock(listingId, manager);
      if (row.status !== 'PENDING_MODERATION' || row.version !== version)
        return;
      await manager.update(AiReview, claim, {
        state: result ? 'READY' : 'FAILED',
        result,
        lease: null,
        updatedAt: () => 'CURRENT_TIMESTAMP',
      });
    });
    return true;
  }
}
