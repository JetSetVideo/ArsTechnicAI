import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';
import { DrawingStudio } from '@/components/draw/DrawingStudio';
import type { DrawDoc } from '@/lib/draw/types';

/**
 * Dev page: the Drawing Studio full-screen. Query: ?w=1600&h=1000&locale=fr&bg=<url>&doc=<id>
 * After "Add to results" the PNG is exposed as window.__drawApplied (length + doc summary) for agents.
 */
export default function DrawDevPage() {
  const router = useRouter();
  const [open, setOpen] = useState(true);
  const [applied, setApplied] = useState<{ png: string; doc: DrawDoc } | null>(null);
  useEffect(() => {
    if (!applied) return;
    (window as unknown as { __drawApplied?: unknown }).__drawApplied = { pngLength: applied.png.length, layers: applied.doc.layers.length, name: applied.doc.name };
  }, [applied]);
  if (!router.isReady) return null;
  const q = router.query;
  const num = (v: unknown) => (typeof v === 'string' && /^\d+$/.test(v) ? Math.min(8192, Math.max(16, Number(v))) : undefined);
  return (
    <main style={{ minHeight: '100vh', background: 'var(--gn-bg)', color: 'var(--gn-text-1)', fontFamily: 'var(--gn-font-ui)', padding: 24 }}>
      {!open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start' }}>
          <button type="button" onClick={() => setOpen(true)} style={{ padding: '8px 14px', borderRadius: 10 }}>Open Drawing Studio</button>
          {applied && <img src={applied.png} alt="Applied drawing" style={{ maxWidth: 480, border: '1px solid var(--gn-edge)' }} />}
        </div>
      )}
      <DrawingStudio
        open={open}
        initial={{ width: num(q.w) ?? 1600, height: num(q.h) ?? 1000, backgroundImage: typeof q.bg === 'string' ? q.bg : undefined, docId: typeof q.doc === 'string' ? q.doc : undefined, name: 'Dev drawing', source: { kind: 'new' } }}
        onClose={() => setOpen(false)}
        onApply={(out) => { setApplied(out); setOpen(false); }}
      />
    </main>
  );
}
