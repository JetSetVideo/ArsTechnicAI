// One-off: capture tests/lib/r152-model.golden.json from the CURRENT compile (run before changing compile.ts):
// R152_CAPTURE=1 NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run tests/lib/r152-model.test.ts
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { goldenNow } from './r152-golden-cases';

export const GOLDEN_PATH = resolve(__dirname, 'r152-model.golden.json');
export function captureGolden() {
  const g = goldenNow();
  writeFileSync(GOLDEN_PATH, `${JSON.stringify(g, null, 1)}\n`);
  return Object.keys(g).length;
}
