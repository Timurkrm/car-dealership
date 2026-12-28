import { Entity, PrimaryColumn, ForeignKey, Column, Check } from 'typeorm';
import type { ReviewResult } from '../../domain/ai-policy';
@Entity('moderation_ai_reviews')
@Check('ck_ai_state', "state IN ('RUNNING', 'READY', 'FAILED', 'QUEUED')")
export class AiReview {
  @PrimaryColumn({ name: 'listing_id', type: 'uuid' })
  @ForeignKey('Listing', { name: 'fk_ai_listing', onDelete: 'CASCADE' })
  listingId!: string;
  @Column({ type: 'integer' }) version!: number;
  @Column({ type: 'varchar', length: 12 }) state!:
    'RUNNING' | 'READY' | 'FAILED' | 'QUEUED';
  @Column({ type: 'uuid', nullable: true }) lease!: string | null;
  @Column({ type: 'timestamptz', name: 'updated_at' }) updatedAt!: Date;
  @Column({ type: 'jsonb', nullable: true }) result!: ReviewResult | null;
}
