/**
 * ModelCatalogue — Settings › AI Models: every model the app knows a price for, grouped by family
 * (Google, OpenAI, Anthropic, …) in the family colour, with list prices and REAL use this month
 * (GET /api/usage?range=month). Replaces the old per-model rows that showed random numbers.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { MODEL_PRICES, formatUsd } from '@/lib/usage/pricing';
import type { SpendSummary } from '@/lib/usage/summary';
import { FAMILY_ORDER, MODEL_FAMILIES, familyOf, shadeFor, type ModelFamily } from '@/lib/usage/providers';
import styles from './ModelCatalogue.module.css';

interface Row { id: string; label: string; family: ModelFamily; price: string; calls: number; cost: number; canDefault: boolean }

const priceText = (id: string): string => {
  const p = MODEL_PRICES[id]; if (!p) return '—';
  if (p.perImage) return `${formatUsd(p.perImage)} / image`;
  const out = p.outputImage ? `${formatUsd(p.outputImage)} img out` : `${formatUsd(p.outputText)} out`;
  return `${formatUsd(p.input)} in · ${out} / 1M`;
};

export function ModelCatalogue({ defaultModel, defaultChoices, onSetDefault }: {
  defaultModel: string; defaultChoices: readonly string[]; onSetDefault(model: string): void;
}) {
  const [usage, setUsage] = useState<SpendSummary | null>(null);
  const [query, setQuery] = useState('');
  const [openUnused, setOpenUnused] = useState<Set<ModelFamily>>(new Set());
  useEffect(() => {
    let live = true;
    fetch('/api/usage?range=month', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (live) setUsage(j); }).catch(() => {});
    return () => { live = false; };
  }, []);

  const groups = useMemo(() => {
    const used = new Map((usage?.byModel ?? []).map((m) => [m.model, m]));
    const ids = new Set<string>([...Object.keys(MODEL_PRICES), ...defaultChoices, ...used.keys()]);
    const rows: Row[] = [...ids].map((id) => ({
      id, label: MODEL_PRICES[id]?.label ?? used.get(id)?.label ?? id, family: familyOf(id, MODEL_PRICES[id]?.provider ?? used.get(id)?.provider),
      price: priceText(id), calls: used.get(id)?.calls ?? 0, cost: used.get(id)?.cost ?? 0, canDefault: defaultChoices.includes(id),
    }));
    const q = query.trim().toLowerCase();
    const shown = q ? rows.filter((r) => `${r.id} ${r.label} ${MODEL_FAMILIES[r.family].label}`.toLowerCase().includes(q)) : rows;
    return FAMILY_ORDER.map((f) => ({ f, rows: shown.filter((r) => r.family === f).sort((a, b) => b.cost - a.cost || b.calls - a.calls || a.label.localeCompare(b.label)) }))
      .filter((g) => g.rows.length);
  }, [usage, defaultChoices, query]);

  return (
    <div className={styles.cat} data-model-catalogue>
      <div className={styles.head}>
        <span className={styles.label}>Models</span>
        <span className={styles.key} aria-label="Family colours">
          {FAMILY_ORDER.filter((f) => f !== 'other').map((f) => (
            <span key={f} className={styles.keyItem}><span className={styles.keyDot} style={{ background: MODEL_FAMILIES[f].color }} />{MODEL_FAMILIES[f].label}</span>
          ))}
        </span>
        <input className={styles.search} type="search" placeholder="Filter models…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Filter models" />
      </div>
      {groups.map(({ f, rows }) => {
        const fam = MODEL_FAMILIES[f];
        const spent = rows.reduce((s, r) => s + r.cost, 0);
        return (
          <section key={f} className={styles.family} style={{ '--fam': fam.color } as React.CSSProperties} data-family={f}>
            <header className={styles.famHead}>
              <span className={styles.famDot} />
              <b>{fam.label}</b>
              <span className={styles.famMeta}>{rows.length} model{rows.length === 1 ? '' : 's'}{spent > 0 ? ` · ${formatUsd(spent)} this month` : ''}</span>
            </header>
            <ul className={styles.rows}>
              {rows.filter((r, i) => query || r.calls > 0 || r.id === defaultModel || r.canDefault || openUnused.has(f) || i < 3).map((r, i) => {
                const isDefault = r.id === defaultModel;
                return (
                  <li key={r.id} className={styles.row} data-default={isDefault || undefined} data-model={r.id}>
                    <span className={styles.swatch} style={{ background: shadeFor(f, i) }} />
                    <span className={styles.name}><b>{r.label}</b><code>{r.id}</code></span>
                    <span className={styles.price}>{r.price}</span>
                    <span className={styles.use}>{r.calls ? `${r.calls} call${r.calls === 1 ? '' : 's'} · ${formatUsd(r.cost)}` : 'unused'}</span>
                    {r.canDefault ? (
                      <button type="button" className={styles.def} aria-pressed={isDefault} onClick={() => onSetDefault(r.id)} disabled={isDefault}>
                        {isDefault ? 'Default' : 'Set default'}
                      </button>
                    ) : <span className={styles.defGhost} />}
                  </li>
                );
              })}
            </ul>
            {(() => {
              const hiddenN = rows.filter((r, i) => !(query || r.calls > 0 || r.id === defaultModel || r.canDefault || i < 3)).length;
              if (!hiddenN) return null;
              const on = openUnused.has(f);
              return (
                <button type="button" className={styles.more} aria-expanded={on}
                  onClick={() => setOpenUnused((cur) => { const n = new Set(cur); if (n.has(f)) n.delete(f); else n.add(f); return n; })}>
                  {on ? 'Hide unused models' : `Show ${hiddenN} more unused model${hiddenN === 1 ? '' : 's'}`}
                </button>
              );
            })()}
          </section>
        );
      })}
      <p className={styles.note}>All models use the API key above. Prices are list prices per 1M tokens (Standard tier); use is this month’s real ledger.</p>
    </div>
  );
}

export default ModelCatalogue;
