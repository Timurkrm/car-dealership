import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const base = fileURLToPath(new URL('.', import.meta.url));
const dirs = process.argv.slice(2);
if (!dirs.length)
  dirs.push(
    ...['results', 'repeat-2', 'repeat-3'].map((d) => resolve(base, d)),
  );
const data = await readFile(resolve(base, 'cases.json'));
const tasks = JSON.parse(data);
const hash = (b) => createHash('sha256').update(b).digest('hex');
assert.equal(tasks.length, 130);
assert.equal(new Set(tasks.map((t) => t.id)).size, 130);
const images = {};
for (const t of tasks) {
  assert.equal(t.expected, !['correct', 'clean'].includes(t.label));
  if (t.photo) {
    assert.match(t.photo, /^[a-z0-9]+$/);
    images[t.photo] ??= hash(
      await readFile(resolve(base, '../demo/photos', t.photo + '.webp')),
    );
  }
}
const ratio = (n, d) => (d ? Number((n / d).toFixed(5)) : null);
function score(rows, signal) {
  let tp = 0,
    fp = 0,
    tn = 0,
    fn = 0;
  for (const x of rows) {
    if (signal(x)) {
      if (x.expected) tp++;
      else fp++;
    } else if (x.expected) fn++;
    else tn++;
  }
  return {
    n: rows.length,
    tp,
    fp,
    tn,
    fn,
    precision: ratio(tp, tp + fp),
    recall: ratio(tp, tp + fn),
    f1: ratio(2 * tp, 2 * tp + fp + fn),
    accuracy: ratio(tp + tn, rows.length),
  };
}
function timing(rows) {
  const a = rows.map((x) => x.ms).sort((a, b) => a - b);
  const n = a.length;
  return {
    n,
    medianMs: (a[Math.floor((n - 1) / 2)] + a[Math.floor(n / 2)]) / 2,
    p95Ms: a[Math.ceil(0.95 * n) - 1],
    maxMs: a[n - 1],
    sumMs: a.reduce((s, x) => s + x, 0),
  };
}
const model = (x) => x.flags.length > 0,
  rule = (x) => x.rule,
  alert = (x) => x.alert;
const runs = [];
let name;
const csv = ['run;id;kind;label;expected;model;rule;alert;ms'];
for (const dir of dirs) {
  const read = (f) => readFile(resolve(dir, f), 'utf8');
  const manifest = JSON.parse(await read('run.json'));
  assert.equal(manifest.dataset, hash(data));
  assert.deepEqual(images, manifest.images);
  name ??= manifest.model;
  assert.equal(manifest.model, name);
  const raw = (await read('predictions.jsonl'))
    .trim()
    .split(/\r?\n/)
    .map((x) => JSON.parse(x));
  assert.equal(raw.length, tasks.length);
  const rows = tasks.map(({ id, input, label, expected, photo }, i) => {
    const x = raw[i];
    assert.equal(x.id, id);
    assert(
      !x.error &&
        typeof x.alert === 'boolean' &&
        Number.isInteger(x.ms) &&
        x.ms >= 0,
      id,
    );
    if (photo) {
      assert(
        ['MATCH', 'MISMATCH', 'IRRELEVANT', 'UNCLEAR'].includes(x.verdict),
      );
      assert.equal(x.alert, x.verdict !== 'MATCH');
    } else {
      assert.equal(x.truncated, false);
      assert(
        Array.isArray(x.flags) &&
          x.flags.every((f) =>
            ['advance', 'paymentLink', 'spam', 'contradiction'].includes(f),
          ),
      );
      assert.equal(typeof x.rule, 'boolean');
      assert.equal(x.alert, model(x) || rule(x));
    }
    const kind = input.facts.kind;
    csv.push(
      [
        runs.length + 1,
        id,
        kind,
        label,
        +expected,
        x.verdict ?? (x.flags.join('|') || 'none'),
        photo ? '' : +x.rule,
        +x.alert,
        x.ms,
      ].join(';'),
    );
    return { ...x, label, kind, expected, photo };
  });
  const texts = rows.filter((x) => !x.photo),
    photos = rows.filter((x) => x.photo);
  assert.equal(texts.length, 100);
  const groups = Object.fromEntries(
    [...new Set(rows.map((x) => x.label))].sort().map((label) => {
      const g = rows.filter((x) => x.label === label);
      return [
        label,
        {
          n: g.length,
          alerts: g.filter(alert).length,
          ...(g[0].photo
            ? { mismatch: g.filter((x) => x.verdict === 'MISMATCH').length }
            : {
                model: g.filter(model).length,
                rule: g.filter(rule).length,
                exactFlag: g.filter((x) => x.flags.includes(label)).length,
              }),
          errors: g.filter((x) => x.expected !== x.alert).map((x) => x.id),
        },
      ];
    }),
  );
  const prediction = rows.map((x) =>
    JSON.stringify([x.flags?.slice().sort(), x.verdict, x.rule, x.alert]),
  );
  runs.push({
    prediction,
    start: manifest.start,
    groups,
    text: {
      model: score(texts, model),
      rule: score(texts, rule),
      combined: score(texts, alert),
      timing: timing(texts),
    },
    photo: {
      ...score(photos, alert),
      timing: timing(photos),
      sameByKind: Object.fromEntries(
        ['VEHICLE', 'PART'].map((k) => [
          k,
          score(
            photos.filter((x) => x.kind === k && x.label === 'same'),
            alert,
          ),
        ]),
      ),
    },
  });
}
const changes = tasks
  .filter((_, i) => runs.some((r) => r.prediction[i] !== runs[0].prediction[i]))
  .map((x) => x.id);
const summary = {
  model: name,
  changes,
  runs: runs.map(({ start, groups, text, photo }) => ({
    start,
    groups,
    text,
    photo,
  })),
};
await writeFile(
  resolve(dirs[0], 'metrics.json'),
  JSON.stringify(summary, null, 2) + '\n',
);
await writeFile(
  resolve(dirs[0], 'observations.csv'),
  '\uFEFF' + csv.join('\r\n') + '\r\n',
);
console.log(name, changes, summary.runs[0].text, summary.runs[0].photo);
