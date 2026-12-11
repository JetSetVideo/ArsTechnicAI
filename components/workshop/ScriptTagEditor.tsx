/**
 * ScriptTagEditor — the Prompt text editor (card face + inspector) with interactive `@Title` chips.
 *
 * - Write directly inside the card or the inspector (both stay synced via pipelineStore).
 * - Cards wired into the Prompt input appear as `@Title` chips (source card colour) inside the text flow; drag a
 *   chip to move it, or focus it and press Alt+←/→ (A16). × / Delete / Backspace on a chip disconnects that wire.
 * - Tags to cards that no longer exist stay as red "missing card" chips (nothing is sent for them); × removes them.
 * - Typing `@` opens a picker of Prompt cards (wired ones first); Enter / click tags the card at the caret and wires
 *   it when needed (NB-05).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  atQueryBefore,
  extractReferencedScriptIds,
  makeScriptTagToken,
  moveScriptTag,
  parseScriptSegments,
  syncScriptTagsWithParents,
  type ParentScriptInfo,
} from '@/lib/pipeline/scriptComposition';
import type { TagCandidate } from '@/lib/pipeline/promptTags';
import styles from './ScriptTagEditor.module.css';

interface ScriptTagEditorProps {
  value: string;
  parents: ParentScriptInfo[];
  onChange: (nextValue: string) => void;
  onDisconnectParent: (parentNodeId: string) => void;
  /** Tagged ids whose card no longer exists (red chips). */
  missingIds?: readonly string[];
  /** Cards the `@` picker offers for a query. No picker without it. */
  findTagCandidates?: (query: string) => TagCandidate[];
  /** Tag a picked card: wire it if needed, then store `nextValue`. False = refused (text unchanged). */
  onPickTag?: (nodeId: string, nextValue: string) => boolean;
  onFocusNode?: () => void;
  placeholder?: string;
  variant?: 'node' | 'inspector';
  ariaLabel?: string;
}

interface AtQuery {
  textNode: Text;
  /** Offset of the `@` in the text node. */
  start: number;
  /** Caret offset (end of the query). */
  end: number;
  query: string;
}

const DRAG_MIME = 'text/x-ars-script-ref';
const PICK_MARK = '\u0000';
const MISSING_TITLE = 'This card no longer exists — nothing is sent for it. Click × to remove the tag.';

function serializeDom(root: HTMLElement): string {
  const walk = (node: Node, isRootChild: boolean): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.nodeValue ?? '';
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    const refId = el.getAttribute('data-script-ref');
    if (refId) return makeScriptTagToken(refId);
    if (el.tagName === 'BR') return '\n';

    const inner = Array.from(el.childNodes)
      .map((child) => walk(child, false))
      .join('');

    if (el.tagName === 'DIV' || el.tagName === 'P') {
      return isRootChild && node.previousSibling ? `\n${inner}` : inner;
    }
    return inner;
  };

  return Array.from(root.childNodes)
    .map((child) => walk(child, true))
    .join('')
    .replace(/\u00a0/g, ' ');
}

function removeButton(nodeId: string, label: string, title: string): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.tabIndex = -1;
  btn.className = styles.scriptTagRemove;
  btn.setAttribute('data-script-ref-remove', nodeId);
  btn.setAttribute('aria-label', label);
  btn.title = title;
  btn.textContent = '×';
  return btn;
}

function buildTagSpan(parent: ParentScriptInfo): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = styles.scriptTag;
  span.setAttribute('contenteditable', 'false');
  span.setAttribute('draggable', 'true');
  span.setAttribute('data-script-ref', parent.nodeId);
  span.setAttribute('role', 'group');
  span.setAttribute('aria-roledescription', 'tag');
  span.setAttribute('aria-label', `@${parent.title}, ${parent.wordCount} words. Alt+Left or Alt+Right moves it; Delete disconnects it.`);
  span.tabIndex = 0;
  if (parent.color) span.style.setProperty('--chip-color', parent.color);
  span.title = `@${parent.title} (${parent.wordCount} words) — drag or Alt+←/→ to move, × to disconnect\n${parent.preview}`;

  const label = document.createElement('span');
  label.className = styles.scriptTagLabel;
  label.textContent = `@${parent.title}`;
  span.appendChild(label);

  const count = document.createElement('span');
  count.className = styles.scriptTagWords;
  count.textContent = `${parent.wordCount}w`;
  span.appendChild(count);

  span.appendChild(removeButton(parent.nodeId, `Disconnect ${parent.title}`, `Remove @${parent.title} & disconnect wire`));
  return span;
}

function buildMissingSpan(nodeId: string): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = `${styles.scriptTag} ${styles.scriptTagMissing}`;
  span.setAttribute('contenteditable', 'false');
  span.setAttribute('data-script-ref', nodeId);
  span.setAttribute('data-tag-missing', '');
  span.setAttribute('role', 'group');
  span.setAttribute('aria-roledescription', 'tag');
  span.setAttribute('aria-label', 'Missing card tag: nothing is sent for it. Delete removes it.');
  span.tabIndex = 0;
  span.title = MISSING_TITLE;

  const label = document.createElement('span');
  label.className = styles.scriptTagLabel;
  label.textContent = '@missing card';
  span.appendChild(label);
  span.appendChild(removeButton(nodeId, 'Remove the missing card tag', 'Remove this tag'));
  return span;
}

function rangeFromClientPoint(clientX: number, clientY: number): Range | null {
  const doc = document as Document & {
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
  };
  if (typeof doc.caretRangeFromPoint === 'function') {
    return doc.caretRangeFromPoint(clientX, clientY);
  }
  if (typeof doc.caretPositionFromPoint === 'function') {
    const pos = doc.caretPositionFromPoint(clientX, clientY);
    if (!pos) return null;
    const range = document.createRange();
    range.setStart(pos.offsetNode, pos.offset);
    range.collapse(true);
    return range;
  }
  return null;
}

/** The `@query` right before the caret inside `root`, if any. */
function atQueryAtCaret(root: HTMLElement): AtQuery | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return null;
  const { startContainer, startOffset } = sel.getRangeAt(0);
  if (startContainer.nodeType !== Node.TEXT_NODE || !root.contains(startContainer)) return null;
  const textNode = startContainer as Text;
  const before = (textNode.nodeValue ?? '').slice(0, startOffset);
  const query = atQueryBefore(before);
  if (query === null) return null;
  return { textNode, start: startOffset - query.length - 1, end: startOffset, query };
}

/** Put the caret right after the chip of `nodeId` (after a pick re-rendered the surface). */
function caretAfterChip(root: HTMLElement, nodeId: string): void {
  const chip = root.querySelector(`[data-script-ref="${CSS.escape(nodeId)}"]`);
  const sel = window.getSelection();
  if (!chip || !sel) return;
  const range = document.createRange();
  range.setStartAfter(chip);
  range.collapse(true);
  root.focus({ preventScroll: true });
  sel.removeAllRanges();
  sel.addRange(range);
}

export const ScriptTagEditor: React.FC<ScriptTagEditorProps> = ({
  value,
  parents,
  onChange,
  onDisconnectParent,
  missingIds,
  findTagCandidates,
  onPickTag,
  onFocusNode,
  placeholder = 'Write your prompt here…\nType @ to tag another Prompt, or wire one into “Prompt”.',
  variant = 'node',
  ariaLabel = 'Script writing area',
}) => {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const lastCanonicalRef = useRef<string | null>(null);
  const lastParentSigRef = useRef<string>('');
  const draggingIdRef = useRef<string | null>(null);
  const atRef = useRef<AtQuery | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const [picker, setPicker] = useState<{ items: TagCandidate[]; index: number; query: string } | null>(null);
  const [overflowBottom, setOverflowBottom] = useState(false);
  const pickerId = useMemo(() => `tag-picker-${Math.random().toString(36).slice(2, 9)}`, []);

  const parentIds = useMemo(() => parents.map((p) => p.nodeId), [parents]);
  const parentMap = useMemo(() => new Map(parents.map((p) => [p.nodeId, p])), [parents]);
  const missingSet = useMemo(() => new Set(missingIds ?? []), [missingIds]);
  const parentSig = useMemo(
    () => `${parents.map((p) => `${p.nodeId}:${p.title}:${p.wordCount}`).join('|')}#${[...missingSet].join('|')}`,
    [parents, missingSet],
  );
  const syncedValue = useMemo(
    () => syncScriptTagsWithParents(value, parentIds, { keep: (id) => missingSet.has(id) }),
    [value, parentIds, missingSet],
  );

  // Render canonical segments into the contentEditable surface when external state changes
  // (AI generation, Inspector↔Node sync, parent renamed, wire connected/disconnected).
  useEffect(() => {
    const el = surfaceRef.current;
    if (!el) return;
    const currentDomCanonical = serializeDom(el);
    if (currentDomCanonical === syncedValue && lastParentSigRef.current === parentSig) {
      lastCanonicalRef.current = syncedValue;
      return;
    }

    el.innerHTML = '';
    for (const seg of parseScriptSegments(syncedValue)) {
      if (seg.kind === 'text') {
        if (seg.value) el.appendChild(document.createTextNode(seg.value));
        continue;
      }
      const parent = parentMap.get(seg.nodeId);
      if (parent) el.appendChild(buildTagSpan(parent));
      else if (missingSet.has(seg.nodeId)) el.appendChild(buildMissingSpan(seg.nodeId));
    }
    lastCanonicalRef.current = syncedValue;
    lastParentSigRef.current = parentSig;
  }, [syncedValue, parentMap, parentSig, missingSet]);

  const refreshPicker = useCallback(() => {
    const el = surfaceRef.current;
    const at = el && findTagCandidates ? atQueryAtCaret(el) : null;
    atRef.current = at;
    if (!at || !findTagCandidates) { setPicker(null); return; }
    setPicker({ items: findTagCandidates(at.query).slice(0, 8), index: 0, query: at.query });
  }, [findTagCandidates]);

  const commitDomChange = useCallback(() => {
    const el = surfaceRef.current;
    if (!el) return;
    const next = serializeDom(el);
    const prevIds = extractReferencedScriptIds(lastCanonicalRef.current ?? syncedValue);
    const nextIds = new Set(extractReferencedScriptIds(next));
    const removedIds = prevIds.filter((id) => !nextIds.has(id) && !missingSet.has(id));

    lastCanonicalRef.current = next;
    onChange(next);
    for (const removedId of removedIds) {
      onDisconnectParent(removedId);
    }
    refreshPicker();
  }, [onChange, onDisconnectParent, syncedValue, missingSet, refreshPicker]);

  const pickTag = useCallback((cand: TagCandidate) => {
    const el = surfaceRef.current;
    const at = atRef.current;
    setPicker(null);
    atRef.current = null;
    if (!el || !at || !onPickTag || !el.contains(at.textNode)) return;
    const original = at.textNode.nodeValue ?? '';
    const after = original.slice(at.end);
    at.textNode.nodeValue = `${original.slice(0, at.start)}${PICK_MARK}${after}`;
    const token = makeScriptTagToken(cand.nodeId) + (/^\s/.test(after) ? '' : ' ');
    const next = serializeDom(el).replace(PICK_MARK, token);
    at.textNode.nodeValue = original;
    if (!onPickTag(cand.nodeId, next)) return;
    setTimeout(() => { if (surfaceRef.current) caretAfterChip(surfaceRef.current, cand.nodeId); }, 0);
  }, [onPickTag]);

  const handleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null;
      const removeBtn = target?.closest?.('[data-script-ref-remove]');
      if (removeBtn) {
        e.preventDefault();
        e.stopPropagation();
        const refId = removeBtn.getAttribute('data-script-ref-remove');
        if (refId) onDisconnectParent(refId);
        return;
      }
      refreshPicker();
    },
    [onDisconnectParent, refreshPicker],
  );

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (picker) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = picker.items.length;
        if (n) setPicker({ ...picker, index: (picker.index + (e.key === 'ArrowDown' ? 1 : n - 1)) % n });
        return;
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && picker.items[picker.index]) {
        e.preventDefault();
        pickTag(picker.items[picker.index]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setPicker(null);
        return;
      }
    }
    // A16: a focused chip moves with Alt+←/→ and goes with Delete / Backspace.
    const chip = e.target as HTMLElement;
    const refId = chip.getAttribute?.('data-script-ref');
    if (!refId) return;
    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      const moved = moveScriptTag(syncedValue, refId, e.key === 'ArrowLeft' ? -1 : 1);
      if (moved === syncedValue) return;
      onChange(moved);
      setTimeout(() => {
        const again = surfaceRef.current?.querySelector<HTMLElement>(`[data-script-ref="${CSS.escape(refId)}"]`);
        again?.focus({ preventScroll: true });
      }, 0);
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      onDisconnectParent(refId);
    }
  }, [picker, pickTag, syncedValue, onChange, onDisconnectParent]);

  const handlePaste = useCallback(
    (e: React.ClipboardEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      const plain = e.clipboardData.getData('text/plain');
      if (!plain) return;
      if (typeof document.execCommand === 'function') {
        document.execCommand('insertText', false, plain);
      } else {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const range = sel.getRangeAt(0);
          range.deleteContents();
          range.insertNode(document.createTextNode(plain));
          range.collapse(false);
        }
      }
      commitDomChange();
    },
    [commitDomChange],
  );

  const handleDragStart = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    const chip = target?.closest?.('[data-script-ref]') as HTMLElement | null;
    if (!chip) return;
    const refId = chip.getAttribute('data-script-ref');
    if (!refId) return;
    e.stopPropagation();
    draggingIdRef.current = refId;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData(DRAG_MIME, refId);
    e.dataTransfer.setData('text/plain', `@${parentMap.get(refId)?.title ?? refId}`);
  }, [parentMap]);

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    if (!draggingIdRef.current && !e.dataTransfer.types.includes(DRAG_MIME)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    if (!dropActive) setDropActive(true);
  }, [dropActive]);

  const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setDropActive(false);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      const refId = e.dataTransfer.getData(DRAG_MIME) || draggingIdRef.current;
      draggingIdRef.current = null;
      setDropActive(false);
      if (!refId) return;
      e.preventDefault();
      e.stopPropagation();

      const el = surfaceRef.current;
      if (!el) return;
      const existing = el.querySelector(`[data-script-ref="${CSS.escape(refId)}"]`);
      const parent = parentMap.get(refId);
      if (!parent) return;

      const range = rangeFromClientPoint(e.clientX, e.clientY);
      const pill = existing ?? buildTagSpan(parent);

      if (range && el.contains(range.startContainer)) {
        // Avoid inserting inside another non-editable pill
        const ancestorPill =
          range.startContainer.nodeType === Node.ELEMENT_NODE
            ? (range.startContainer as HTMLElement).closest('[data-script-ref]')
            : range.startContainer.parentElement?.closest('[data-script-ref]');

        if (ancestorPill && ancestorPill !== pill && ancestorPill.parentNode) {
          const rect = ancestorPill.getBoundingClientRect();
          const insertBefore = e.clientX < rect.left + rect.width / 2;
          if (pill.parentNode) pill.parentNode.removeChild(pill);
          ancestorPill.parentNode.insertBefore(pill, insertBefore ? ancestorPill : ancestorPill.nextSibling);
        } else if (ancestorPill !== pill) {
          if (pill.parentNode) pill.parentNode.removeChild(pill);
          range.collapse(true);
          range.insertNode(pill);
        }
      } else {
        if (pill.parentNode) pill.parentNode.removeChild(pill);
        el.appendChild(pill);
      }

      commitDomChange();
    },
    [parentMap, commitDomChange],
  );

  const checkOverflow = useCallback(() => {
    const el = surfaceRef.current;
    if (!el) return;
    setOverflowBottom(el.scrollHeight - el.scrollTop - el.clientHeight > 3);
  }, []);

  useEffect(() => {
    checkOverflow();
    const el = surfaceRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => checkOverflow());
    ro.observe(el);
    return () => ro.disconnect();
  }, [checkOverflow, value, parents.length]);

  const handleWheel = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
    const el = surfaceRef.current;
    if (el && el.scrollHeight > el.clientHeight) {
      e.stopPropagation();
    }
  }, []);

  const activeOption = picker?.items[picker.index] ? `${pickerId}-${picker.index}` : undefined;

  return (
    <div
      className={styles.editorWrap}
      data-script-editor="true"
      data-variant={variant}
      data-drop-active={dropActive ? 'true' : undefined}
      data-overflow-bottom={overflowBottom ? 'true' : undefined}
      onPointerDown={(e) => {
        e.stopPropagation();
        onFocusNode?.();
      }}
      onClick={(e) => {
        e.stopPropagation();
        onFocusNode?.();
      }}
      onWheel={handleWheel}
    >
      <div
        ref={surfaceRef}
        className={`${styles.surface} ${variant === 'inspector' ? styles.surfaceExpanded : ''}`}
        contentEditable
        suppressContentEditableWarning
        onScroll={checkOverflow}
        spellCheck={false}
        role="textbox"
        aria-multiline="true"
        aria-label={ariaLabel}
        aria-autocomplete={findTagCandidates ? 'list' : undefined}
        aria-controls={picker ? pickerId : undefined}
        aria-activedescendant={activeOption}
        data-placeholder={placeholder}
        onFocus={() => onFocusNode?.()}
        onBlur={() => setPicker(null)}
        onInput={commitDomChange}
        onClick={handleClick}
        onPaste={handlePaste}
        onKeyDown={handleKeyDown}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      />
      {picker && (
        <div className={styles.tagPicker} id={pickerId} role="listbox" aria-label="Tag a Prompt card" data-tag-picker>
          {picker.items.length === 0 ? (
            <div className={styles.tagPickerEmpty} role="presentation">
              No Prompt card matches “{picker.query}”.
            </div>
          ) : picker.items.map((c, i) => (
            <div key={c.nodeId} id={`${pickerId}-${i}`} role="option" aria-selected={i === picker.index}
              className={styles.tagPickerOption} data-tag-option={c.nodeId}
              onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); pickTag(c); }}>
              <span className={styles.tagPickerTitle}>@{c.title}</span>
              <span className={styles.tagPickerHint}>{c.wired ? 'wired' : 'wires it'}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
