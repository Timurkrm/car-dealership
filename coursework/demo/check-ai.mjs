import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
const load = createRequire(import.meta.url);
const { LocalVision } = load(
  '../../apps/api/.test-build/src/modules/moderation/infrastructure/local-vision',
);
const model = new LocalVision();
const signal = AbortSignal.timeout(240000);
const input = {
  title: 'Toyota Corolla SE 2.0',
  description: 'Продам автомобиль без предоплаты. Осмотр в Ставрополе.',
  amountMinor: '224000000',
  currency: 'RUB',
  facts: {
    kind: 'VEHICLE',
    make: 'Toyota',
    model: 'Corolla',
    year: 2021,
    mileageKm: 42300,
  },
};
const part = {
  ...input,
  facts: { kind: 'PART', name: 'Ножевые предохранители' },
};
const carPhoto = await readFile(
  new URL('./photos/corolla.webp', import.meta.url),
);
const partPhoto = await readFile(
  new URL('./photos/fuses.webp', import.meta.url),
);
for (const [name, run, expected] of [
  ['no deposit', async () => (await model.text(input, signal)).flags, []],
  [
    'deposit',
    async () =>
      (
        await model.text(
          {
            ...input,
            description:
              'Для бронирования переведите предоплату 30 000 рублей до осмотра.',
          },
          signal,
        )
      ).flags,
    ['advance'],
  ],
  ['part', () => model.photo(part, partPhoto, signal), 'MATCH'],
  [
    'vehicle photo on part',
    () => model.photo(part, carPhoto, signal),
    'MISMATCH',
  ],
  [
    'part photo on vehicle',
    () => model.photo(input, partPhoto, signal),
    'MISMATCH',
  ],
  ['vehicle', () => model.photo(input, carPhoto, signal), 'MATCH'],
]) {
  const start = Date.now();
  const result = await run();
  console.log(name, result, Date.now() - start, 'ms');
  assert.deepEqual(result, expected);
}
