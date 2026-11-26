import type { SelfTestResult } from '../selftests';

/** Browser self-checks for this area (run on /dev/draw-selftest). Owned by the area's lane. */
export async function selftest(): Promise<SelfTestResult[]> {
  return [{ area: 'brush', name: 'stub', ok: false, detail: 'not implemented yet' }];
}
