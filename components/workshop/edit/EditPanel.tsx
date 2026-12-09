/**
 * W9 — the inspector's ONE "Edit" tab (replaces Retouch + Banana 3). A grouped grid of the 12 picture-edit tools;
 * picking one shows its mode switch and form for a quick in-place run on the active picture (retouch modes through
 * RetouchPanel → banana2, NB3 modes through Nb3Panel incl. mask painting) and a "Make a node" button that adds the
 * tool's node wired after this one with the form values (+ painted mask) carried.
 *
 * Keyboard: the grid is one tab stop with 2-D roving arrows (Home/End); Enter/Space opens a tool; in a tool the mode
 * switch is a radiogroup (arrows), Escape (outside text fields) or "All edit tools" returns focus to the tool.
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  Wand2, Scissors, UserRound, CloudSun, Lamp, Camera, Focus, Droplet, Brush, Maximize, Layers, PenTool, ChevronLeft,
  type LucideIcon,
} from 'lucide-react';
import type { PipelineNode } from '@/types/pipeline';
import { RetouchPanel } from '../RetouchPanel';
import { Nb3Panel } from '../Nb3Panel';
import { activeVariantOf } from '../LayerSystem';
import {
  EDIT_GROUPS, EDIT_TOOL_BY_ID, EDIT_TOOL_ORDER, makeNodeParams, nextToolIndex, retouchNodeParams, toolsInGroup,
  type EditMode, type EditTool,
} from './editTools';
import { spawnEditNode } from './makeNode';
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
  apiKey: string;
  /** Open on this tool (tests / deep links). */
  initialTool?: string;
  initialMode?: string;
}> = ({ node, apiKey, initialTool, initialMode }) => {
  const [toolId, setToolId] = useState<string | null>(initialTool && EDIT_TOOL_BY_ID[initialTool] ? initialTool : null);
  const [modeOf, setModeOf] = useState<Record<string, string>>(initialTool && initialMode ? { [initialTool]: initialMode } : {});
  const [focusIdx, setFocusIdx] = useState(() => Math.max(0, EDIT_TOOL_ORDER.findIndex((t) => t.id === initialTool)));
  const toolRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const backRef = useRef<HTMLButtonElement | null>(null);
  const modeRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  /** Where focus goes after the view switches ('tool' = the grid button, 'form' = the back button). */
  const pendingFocus = useRef<'tool' | 'form' | null>(null);
  const variant = activeVariantOf(node);
  const base = `edit-${domSafe(node.id)}`;

  useEffect(() => {
    if (pendingFocus.current === 'form') backRef.current?.focus();
    if (pendingFocus.current === 'tool') toolRefs.current[focusIdx]?.focus();
    pendingFocus.current = null;
  }, [toolId, focusIdx]);

  const open = (t: EditTool, i: number) => { setFocusIdx(i); pendingFocus.current = 'form'; setToolId(t.id); };
  const back = () => { pendingFocus.current = 'tool'; setToolId(null); };

  const tool = toolId ? EDIT_TOOL_BY_ID[toolId] : null;

  if (!tool) {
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
        {!variant?.image && (
          <p className={css.empty}>
            These tools edit a picture already on this node. Run Generate (or import a picture) first — or add any of them as a node.
          </p>
        )}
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
                    title={t.hint}
                    aria-describedby={`${base}-h-${domSafe(t.id)}`}
                    data-edit-tool={t.id}
                    onClick={() => open(t, i)}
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
        <p className={css.note}>
          Pick a tool to run it once on this picture (each result stacks as a new version), or <b>Make a node</b> to keep it in the flow.
        </p>
      </div>
    );
  }

  const mode: EditMode = tool.modes.find((m) => m.id === modeOf[tool.id]) ?? tool.modes[0];
  const setMode = (m: EditMode) => setModeOf((s) => ({ ...s, [tool.id]: m.id }));
  const Icon = EDIT_TOOL_ICONS[tool.id] ?? Wand2;
  const onModeKey = (e: React.KeyboardEvent, i: number) => {
    const n = tool.modes.length;
    const next = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i + 1) % n
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (i - 1 + n) % n
        : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null;
    if (next === null) return;
    e.preventDefault();
    const m = tool.modes[next];
    setMode(m);
    modeRefs.current[m.id]?.focus();
  };
  const onFormKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    const t = e.target as HTMLElement;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    e.stopPropagation();
    back();
  };

  const makeRetouchNode = async (_op: unknown, values: Record<string, string | number>): Promise<string | null> => {
    const { type, params } = retouchNodeParams(mode, values);
    const made = await spawnEditNode(node, type, makeNodeParams(tool, mode, params));
    return 'error' in made ? made.error : null;
  };

  const formKey = `${node.id}:${tool.id}:${mode.id}`;
  return (
    <div className={css.edit} data-edit-form={tool.id} data-edit-mode={mode.id} onKeyDown={onFormKey}>
      <button ref={backRef} type="button" className={css.back} onClick={back} data-edit-back>
        <ChevronLeft size={12} aria-hidden /> All edit tools
      </button>
      <div className={css.header}>
        <Icon size={15} aria-hidden />
        <h3 id={`${base}-title`} className={css.title}>{tool.label}</h3>
      </div>
      <p className={css.hint}>{tool.modes.length > 1 ? mode.hint : tool.hint}</p>
      {tool.modes.length > 1 && (
        <div className={css.modes} role="radiogroup" aria-label={`${tool.label} mode`}>
          {tool.modes.map((m, i) => {
            const on = m.id === mode.id;
            return (
              <button
                key={m.id}
                ref={(el) => { modeRefs.current[m.id] = el; }}
                type="button"
                role="radio"
                aria-checked={on}
                tabIndex={on ? 0 : -1}
                className={css.mode}
                title={m.hint}
                data-edit-mode-btn={m.id}
                onClick={() => setMode(m)}
                onKeyDown={(e) => onModeKey(e, i)}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      )}
      {tool.id === 'light-room' && (
        <p className={css.note}>To place individual lights on the picture, <b>Make a node</b> and use its light rig.</p>
      )}
      <div className={css.form}>
        {mode.engine.kind === 'retouch' ? (
          <RetouchPanel key={formKey} node={node} apiKey={apiKey} fixedOp={mode.engine.op} onMakeNode={makeRetouchNode} />
        ) : (
          <Nb3Panel
            key={formKey}
            node={node}
            apiKey={apiKey}
            fixedTool={mode.engine.tool}
            preset={{ prompt: mode.engine.prompt, background: mode.engine.background, label: tool.modes.length > 1 ? mode.label : tool.label }}
            makeNodeAs={{ type: tool.id, params: makeNodeParams(tool, mode, {}) }}
          />
        )}
      </div>
    </div>
  );
};
