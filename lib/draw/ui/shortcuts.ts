/**
 * Keyboard shortcut map for the Drawing Studio (lane `studio`).
 * Letters follow Photoshop / Procreate habits; ⌘ means ⌘ on macOS and Ctrl elsewhere.
 */
import type { ToolId } from './engine';

export interface ToolDef { id: ToolId; key: string; labelKey: string }

export const TOOLS: ToolDef[] = [
  { id: 'brush', key: 'B', labelKey: 'tool.brush' },
  { id: 'eraser', key: 'E', labelKey: 'tool.eraser' },
  { id: 'smudge', key: 'S', labelKey: 'tool.smudge' },
  { id: 'fill', key: 'G', labelKey: 'tool.fill' },
  { id: 'eyedropper', key: 'I', labelKey: 'tool.eyedropper' },
  { id: 'move', key: 'V', labelKey: 'tool.move' },
  { id: 'marquee', key: 'M', labelKey: 'tool.marquee' },
  { id: 'lasso', key: 'L', labelKey: 'tool.lasso' },
  { id: 'cut', key: 'C', labelKey: 'tool.cut' },
  { id: 'shape', key: 'U', labelKey: 'tool.shape' },
  { id: 'text', key: 'T', labelKey: 'tool.text' },
  { id: 'hand', key: 'H', labelKey: 'tool.hand' },
];

export type Command =
  | { kind: 'tool'; tool: ToolId }
  | { kind: 'undo' } | { kind: 'redo' }
  | { kind: 'zoomIn' } | { kind: 'zoomOut' } | { kind: 'fit' } | { kind: 'actual' }
  | { kind: 'deselect' } | { kind: 'invert' } | { kind: 'cutLayer' } | { kind: 'copyLayer' }
  | { kind: 'newLayer' } | { kind: 'group' } | { kind: 'sizeDown' } | { kind: 'sizeUp' };

export const SHORTCUT_HELP: { keys: string; what: string }[] = [
  ...TOOLS.map((t) => ({ keys: t.key, what: t.labelKey })),
  { keys: '⌘Z', what: 'studio.undo' }, { keys: '⇧⌘Z', what: 'studio.redo' },
  { keys: '⌘+ / ⌘−', what: 'view.zoomIn' }, { keys: '⌘0', what: 'view.fit' }, { keys: '⌘1', what: 'view.actual' },
  { keys: '⌘D', what: 'sel.deselect' }, { keys: '⇧⌘I', what: 'sel.invert' },
  { keys: '⌘J', what: 'sel.copy' }, { keys: '⇧⌘J', what: 'sel.cut' },
  { keys: '⇧⌘N', what: 'layers.add' }, { keys: '⌘G', what: 'layers.group' },
  { keys: '[ / ]', what: 'brush.group.tip' },
];

/** Map a keydown to a studio command (null = not ours). Ignores events typed into fields. */
export function commandFor(e: Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>): Command | null {
  const mod = e.metaKey || e.ctrlKey;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (mod) {
    if (k === 'z') return e.shiftKey ? { kind: 'redo' } : { kind: 'undo' };
    if (k === 'y') return { kind: 'redo' };
    if (k === '=' || k === '+' || e.code === 'Equal' || e.code === 'NumpadAdd') return { kind: 'zoomIn' };
    if (k === '-' || k === '_' || e.code === 'Minus' || e.code === 'NumpadSubtract') return { kind: 'zoomOut' };
    if (k === '0') return { kind: 'fit' };
    if (k === '1') return { kind: 'actual' };
    if (k === 'd') return { kind: 'deselect' };
    if (k === 'i' && e.shiftKey) return { kind: 'invert' };
    if (k === 'j') return e.shiftKey ? { kind: 'cutLayer' } : { kind: 'copyLayer' };
    if (k === 'n' && e.shiftKey) return { kind: 'newLayer' };
    if (k === 'g' && !e.shiftKey) return { kind: 'group' };
    return null;
  }
  if (e.altKey) return null;
  if (k === '[') return { kind: 'sizeDown' };
  if (k === ']') return { kind: 'sizeUp' };
  const tool = TOOLS.find((t) => t.key.toLowerCase() === k);
  return tool ? { kind: 'tool', tool: tool.id } : null;
}

export function isTypingTarget(el: EventTarget | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || el.isContentEditable) return true;
  if (tag === 'INPUT') {
    const type = (el as HTMLInputElement).type;
    return !['range', 'checkbox', 'radio', 'button', 'color'].includes(type);
  }
  return tag === 'SELECT';
}
