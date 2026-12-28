import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  assessment,
  parsePhoto,
  parseText,
  explicitDeposit,
} from '../../src/modules/moderation/domain/ai-policy';
test('full text rule distinguishes requests from negations', () => {
  assert.ok(
    explicitDeposit('x'.repeat(2200) + ' переведите предоплату за бронь.'),
  );
  assert.ok(explicitDeposit('Пришлите мне на карту задаток'));
  assert.equal(explicitDeposit('Без предоплаты. Не отправьте аванс.'), false);
  assert.equal(assessment([], false, [], false, true).risk, 'HIGH');
});
const clean = [{ id: 'one', verdict: 'MATCH' }] as const;
test('only strict model fields can influence moderation advice', () => {
  const flags = {
    advance: true,
    spam: false,
    paymentLink: false,
    contradiction: false,
  };
  assert.deepEqual(parseText(flags), ['advance']);
  assert.throws(() => parseText({ ...flags, advance: 'false' }));
  assert.throws(() => parseText({ ...flags, approve: true }));
  assert.throws(() => parseText({}));
  assert.throws(() => parsePhoto({ verdict: 'APPROVE' }));
  assert.throws(() =>
    parsePhoto({ verdict: 'MATCH', url: 'https://example.test' }),
  );
  assert.equal(parsePhoto({ verdict: 'MISMATCH' }), 'MISMATCH');
});
test('incomplete coverage cannot produce a low risk assessment', () => {
  assert.equal(assessment([], false, [...clean], false).risk, 'LOW');
  assert.equal(assessment(['advance'], false, [...clean], false).risk, 'HIGH');
  assert.equal(assessment(['paymentLink'], false, [], false).risk, 'HIGH');
  assert.equal(
    assessment([], false, [{ id: 'a', verdict: 'MISMATCH' }], false).risk,
    'MEDIUM',
  );
  assert.equal(
    assessment(['contradiction'], false, [...clean], false).risk,
    'MEDIUM',
  );
  assert.equal(assessment([], true, [...clean], false).risk, 'UNKNOWN');
  assert.equal(assessment(null, false, [...clean], false).risk, 'UNKNOWN');
  assert.equal(assessment([], false, [], false).risk, 'UNKNOWN');
  assert.equal(assessment([], false, [...clean], true).risk, 'UNKNOWN');
  assert.equal(
    assessment([], false, [{ id: 'a', verdict: 'UNAVAILABLE' }], false).risk,
    'UNKNOWN',
  );
});
