/**
 * Browser self-test registry for the Drawing Studio (parent-owned).
 * Node tests (vitest, environment 'node') cannot rasterise; anything that needs a real canvas,
 * fonts or blend modes is checked here, in the browser, on /dev/draw-selftest.
 * Each area lane owns lib/draw/<area>/selftest.ts and returns measured results (numbers, not opinions).
 */
export interface SelfTestResult {
  area: 'brush' | 'doc' | 'text' | 'ai' | 'ui';
  name: string;
  ok: boolean;
  /** What was measured, e.g. "alpha at centre 0.98, at edge 0.04". */
  detail: string;
  ms?: number;
}

export async function runAllSelfTests(): Promise<SelfTestResult[]> {
  const areas = await Promise.all([
    import('./brush/selftest'),
    import('./doc/selftest'),
    import('./text/selftest'),
    import('./ai/selftest'),
  ]);
  const out: SelfTestResult[] = [];
  for (const mod of areas) {
    const t0 = performance.now();
    try {
      const results = await mod.selftest();
      const ms = Math.round(performance.now() - t0);
      out.push(...results.map((r) => ({ ms, ...r })));
    } catch (error) {
      out.push({ area: 'ui', name: 'selftest threw', ok: false, detail: String(error) });
    }
  }
  return out;
}
