import { useEffect, useState } from 'react';
import type { SelfTestResult } from '@/lib/draw/selftests';

/**
 * Dev-only page: runs every Drawing Studio browser self-test and exposes the result to agents
 * as window.__drawSelfTest (JSON string) once finished.
 */
export default function DrawSelfTestPage() {
  const [results, setResults] = useState<SelfTestResult[] | null>(null);
  useEffect(() => {
    let alive = true;
    import('@/lib/draw/selftests').then(({ runAllSelfTests }) => runAllSelfTests()).then((r) => {
      if (!alive) return;
      setResults(r);
      (window as unknown as { __drawSelfTest?: string }).__drawSelfTest = JSON.stringify(r);
    });
    return () => { alive = false; };
  }, []);
  const passed = results?.filter((r) => r.ok).length ?? 0;
  return (
    <main style={{ padding: 24, color: '#f7f7fb', background: '#07070c', minHeight: '100vh', fontFamily: 'var(--gn-font-mono)' }}>
      <h1 style={{ fontSize: 18 }}>Drawing Studio self-tests {results ? `${passed}/${results.length}` : '…running'}</h1>
      <table style={{ fontSize: 12, borderCollapse: 'collapse' }}>
        <tbody>
          {(results ?? []).map((r, i) => (
            <tr key={i} data-ok={r.ok}>
              <td style={{ color: r.ok ? '#5affa0' : '#ff5a6e', paddingRight: 12 }}>{r.ok ? 'PASS' : 'FAIL'}</td>
              <td style={{ paddingRight: 12 }}>{r.area}</td>
              <td style={{ paddingRight: 12 }}>{r.name}</td>
              <td style={{ color: '#c4c4cc' }}>{r.detail}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
