/**
 * W9 — the inspector's ONE "Edit" tab: a grouped grid of the 12 picture-edit tools.
 *
 * R15 SH-2 (D5): every tool button MAKES the tool's node, wired from this card (picture out → picture in), selects it
 * and opens its inspector — its own form and Run live there. The tab itself never runs a model (no inline forms, no
 * spend). Same on every picture card (all picture nodes share this panel). One click = one undo step.
 *
 * Keyboard: the grid is one tab stop with 2-D roving arrows (Home/End); Enter/Space makes the node.
 */
import React, { useRef, useState } from 'react';
import {
  Wand2, Scissors, UserRound, CloudSun, Lamp, Camera, Focus, Droplet, Brush, Maximize, Layers, PenTool,
  type LucideIcon,
} from 'lucide-react';
import type { PipelineNode } from '@/types/pipeline';
import { EDIT_GROUPS, EDIT_TOOL_ORDER, nextToolIndex, toolsInGroup, type EditTool } from './editTools';
import { spawnToolNode } from './makeNode';
import { swallowFollowUpClicks } from './clickGuard';
import css from './EditPanel.module.css';

export const EDIT_TOOL_ICONS: Record<string, LucideIcon> = {
  'nb3-edit': Wand2, 'nb3-cutout': Scissors, 'edit-character': UserRound, 'edit-time-weather': CloudSun,
  'light-room': Lamp, 'camera-angle': Camera, 'nb3-depth': Focus,
  'color-grade': Droplet, 'edit-restyle': Brush, upscale: Maximize,
  'nb3-layers': Layers, 'nb3-svg': PenTool,
};

const domSafe = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, '_');

export const EditPanel: React.FC<{
  node: PipelineNode;
  /** Kept for the inspector's call signature; the tab never calls a model, so the key is not used. */
  apiKey?: string;
}> = ({ node }) => {
  const [focusIdx, setFocusIdx] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const toolRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const base = `edit-${domSafe(node.id)}`;

  const make = async (t: EditTool) => {
    // A double-click must not make two nodes: the second click lands while the first is still being made.
    if (busy.current) return;
    busy.current = true;
    setError(null);
    try {
      const made = await spawnToolNode(node, t.id);
      if ('error' in made) setError(made.error);
    } finally {
      busy.current = false;
    }
  };

  const onGridKey = (e: React.KeyboardEvent, i: number) => {
    const boxes = toolRefs.current.map((b) => {
      const r = b?.getBoundingClientRect();
      return r ? { x: r.left, y: r.top, w: r.width, h: r.height } : { x: 0, y: 0, w: 0, h: 0 };
    });
    const next = nextToolIndex(e.key, i, boxes);
    if (next === null) return;
    e.preventDefault();
    setFocusIdx(next);
    toolRefs.current[next]?.focus();
  };

  return (
    <div className={css.edit} data-edit-grid>
      <p className={css.note}>
        Each tool adds its own card, wired from <b>{node.title}</b>, and opens it — set it up and run it there. Nothing runs from this tab.
      </p>
      {EDIT_GROUPS.map((g) => (
        <section key={g.id} className={css.group} role="group" aria-labelledby={`${base}-g-${g.id}`} data-edit-group={g.id}>
          <h3 id={`${base}-g-${g.id}`} className={css.groupTitle}>{g.label}</h3>
          <div className={css.grid}>
            {toolsInGroup(g.id).map((t) => {
              const i = EDIT_TOOL_ORDER.indexOf(t);
              const Icon = EDIT_TOOL_ICONS[t.id] ?? Wand2;
              return (
                <button
                  key={t.id}
                  ref={(el) => { toolRefs.current[i] = el; }}
                  type="button"
                  className={css.tool}
                  tabIndex={i === focusIdx ? 0 : -1}
                  title={`${t.hint} — adds a ${t.label} card wired from this one`}
                  aria-label={`Add ${t.label} card`}
                  aria-describedby={`${base}-h-${domSafe(t.id)}`}
                  data-edit-tool={t.id}
                  onClick={(e) => {
                    setFocusIdx(i);
                    // R15 FIX BRK-04: the 2nd click of a double-click never makes or edits anything — swallow it
                    // (it would land on the new card's Params, swapped in under the pointer).
                    if (e.detail >= 2) return;
                    swallowFollowUpClicks(e.clientX, e.clientY);
                    void make(t);
                  }}
                  onKeyDown={(e) => onGridKey(e, i)}
                  onFocus={() => setFocusIdx(i)}
                >
                  <Icon size={15} aria-hidden />
                  <span className={css.toolName}>{t.label}</span>
                  <span id={`${base}-h-${domSafe(t.id)}`} className={css.srOnly}>{t.hint}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
      {error && <p className={css.error} role="alert" data-edit-error>{error}</p>}
    </div>
  );
};
