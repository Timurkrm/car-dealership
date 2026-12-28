import { createRequire } from 'node:module';
import { readFile, writeFile, appendFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
const load = createRequire(import.meta.url);
const { LocalVision } = load(
  '../../apps/api/.test-build/src/modules/moderation/infrastructure/local-vision',
);
const { explicitDeposit, assessment, MODEL } = load(
  '../../apps/api/.test-build/src/modules/moderation/domain/ai-policy',
);
const target = resolve(process.argv[2] ?? 'ai-experiment-output');
await mkdir(target, { recursive: true });
const bytes = await readFile(new URL('cases.json', import.meta.url));
const tasks = JSON.parse(bytes);
const model = new LocalVision();
const hash = (x) => createHash('sha256').update(x).digest('hex');
const images = {};
for (const name of new Set(tasks.filter((t) => t.photo).map((t) => t.photo))) {
  if (!/^[a-z0-9]+$/.test(name)) throw new Error('Bad photo name');
  images[name] = await readFile(
    new URL('../demo/photos/' + name + '.webp', import.meta.url),
  );
}
const manifest = {
  start: new Date(),
  model: MODEL,
  node: process.version,
  platform: process.platform,
  dataset: hash(bytes),
  images: Object.fromEntries(
    Object.entries(images).map(([k, v]) => [k, hash(v)]),
  ),
};
await writeFile(
  resolve(target, 'run.json'),
  JSON.stringify(manifest, null, 2) + '\n',
  { flag: 'wx' },
);
for (const task of tasks) {
  const { id, input, photo } = task;
  const signal = AbortSignal.timeout(180000);
  const start = performance.now();
  const result = { id };
  try {
    if (photo) {
      result.verdict = await model.photo(input, images[photo], signal);
      result.alert = result.verdict !== 'MATCH';
    } else {
      const { flags, truncated } = await model.text(input, signal);
      result.flags = flags;
      result.truncated = truncated;
      result.rule = explicitDeposit(input.title + '\n' + input.description);
      result.alert = ['HIGH', 'MEDIUM'].includes(
        assessment(flags, truncated, [], false, result.rule).risk,
      );
    }
  } catch (e) {
    result.error = e.name;
    result.alert = null;
  }
  result.ms = Math.round(performance.now() - start);
  await appendFile(
    resolve(target, 'predictions.jsonl'),
    JSON.stringify(result) + '\n',
  );
  console.log(id, result.ms, result.error ?? 'ok');
}
