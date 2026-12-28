import type { MigrationInterface, QueryRunner } from 'typeorm';
export class LocalModerationReview1790600000000 implements MigrationInterface {
  name = 'LocalModerationReview1790600000000';
  async up(runner: QueryRunner) {
    await runner.query(`CREATE TABLE moderation_ai_reviews (
   listing_id uuid PRIMARY KEY CONSTRAINT fk_ai_listing REFERENCES listings(id) ON DELETE CASCADE,
   version integer NOT NULL,
   state varchar(12) NOT NULL CONSTRAINT ck_ai_state CHECK (state IN ('RUNNING','READY','FAILED','QUEUED')),
   lease uuid,
   updated_at timestamptz NOT NULL,
   result jsonb
  )`);
  }
  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE moderation_ai_reviews');
  }
}
