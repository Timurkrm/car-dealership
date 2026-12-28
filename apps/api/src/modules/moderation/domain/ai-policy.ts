export const MODEL = 'Qwen3-VL-2B-Instruct-Q4_K_M';
export const TEXT_FLAGS = [
  'advance',
  'paymentLink',
  'contradiction',
  'spam',
] as const;
export type TextFlag = (typeof TEXT_FLAGS)[number];
export const PHOTO_CLASSES = [
  'MATCH',
  'MISMATCH',
  'IRRELEVANT',
  'UNCLEAR',
] as const;
export type PhotoClass = (typeof PHOTO_CLASSES)[number];
export type PhotoCheck = { id: string; verdict: PhotoClass | 'UNAVAILABLE' };
export interface ReviewResult {
  model: string;
  explicitDeposit: boolean;
  risk: 'LOW' | 'MEDIUM' | 'HIGH' | 'UNKNOWN';
  flags: TextFlag[] | null;
  truncated: boolean;
  photos: PhotoCheck[];
  more: boolean;
}
export function parseText(value: unknown): TextFlag[] {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid text analysis');
  const data = value as Record<string, unknown>;
  if (
    Object.keys(data).length !== TEXT_FLAGS.length ||
    TEXT_FLAGS.some((key) => typeof data[key] !== 'boolean')
  )
    throw new Error('Invalid text flags');
  return TEXT_FLAGS.filter((key) => data[key] === true);
}
export function parsePhoto(value: unknown): PhotoClass {
  if (
    value &&
    typeof value === 'object' &&
    'verdict' in value &&
    Object.keys(value).length === 1
  ) {
    const verdict = PHOTO_CLASSES.find((code) => value.verdict === code);
    if (verdict) return verdict;
  }
  throw new Error('Invalid photo analysis');
}
// Separate from the model. Scan the entire text, including beyond the prompt limit.
export function explicitDeposit(value: string) {
  return /(?:^|[^\p{L}])(?<!не )(?<!не нужно )(?<!не надо )(?:переведите|внесите|отправьте|пришлите|перечислите)\s+(?:мне\s+)?(?:на карту\s+)?(?:предоплату|задаток|аванс)(?!\p{L})/iu.test(
    value.replace(/\s+/g, ' '),
  );
}
export function assessment(
  flags: TextFlag[] | null,
  truncated: boolean,
  photos: PhotoCheck[],
  more: boolean,
  deposit = false,
): ReviewResult {
  const risk =
    deposit || flags?.some((f) => f === 'advance' || f === 'paymentLink')
      ? 'HIGH'
      : flags?.length ||
          photos.some((p) =>
            ['IRRELEVANT', 'MISMATCH', 'UNCLEAR'].includes(p.verdict),
          )
        ? 'MEDIUM'
        : flags === null ||
            truncated ||
            !photos.length ||
            photos.some((p) => p.verdict === 'UNAVAILABLE') ||
            more
          ? 'UNKNOWN'
          : 'LOW';
  return {
    risk,
    model: MODEL,
    explicitDeposit: deposit,
    flags,
    truncated,
    photos,
    more,
  };
}
