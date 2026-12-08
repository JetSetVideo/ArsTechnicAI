/**
 * ScriptTagEditor — direct inline script editor with interactive `@ParentScript` pills.
 *
 * - Write manually directly inside the node or Inspector (both stay synced via pipelineStore).
 * - Connected parent Write Script nodes appear as draggable `@Title` chips inside the text flow.
 * - Dragging a `@Title` chip moves it to any position in the writing window text.
 * - Deleting a `@Title` chip (clicking × or Backspace/Delete) disconnects that parent wire.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  extractReferencedScriptIds,
  makeScriptTagToken,
  parseScriptSegments,
  syncScriptTagsWithParents,
  type ParentScriptInfo,
} from '@/lib/pipeline/scriptComposition';
import styles from './ScriptTagEditor.module.css';

interface ScriptTagEditorProps {
  value: string;
  parents: ParentScriptInfo[];
  onChange: (nextValue: string) => void;
  onDisconnectParent: (parentNodeId: string) => void;
  onFocusNode?: () => void;
  placeholder?: string;
  variant?: 'node' | 'inspector';
  ariaLabel?: string;
}

const DRAG_MIME = 'text/x-ars-script-ref';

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

function buildTagSpan(parent: ParentScriptInfo): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = styles.scriptTag;
  span.setAttribute('contenteditable', 'false');
  span.setAttribute('draggable', 'true');
  span.setAttribute('data-script-ref', parent.nodeId);
  span.title = `@${parent.title} (${parent.wordCount} words) — drag to move, click × to disconnect\n${parent.preview}`;

  const label = document.createElement('span');
  label.textContent = `@${parent.title}`;
  span.appendChild(label);

  const count = document.createElement('span');
  count.className = styles.scriptTagWords;
  count.textContent = `${parent.wordCount}w`;
  span.appendChild(count);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = styles.scriptTagRemove;
  btn.setAttribute('data-script-ref-remove', parent.nodeId);
  btn.setAttribute('aria-label', `Disconnect ${parent.title}`);
  btn.title = `Remove @${parent.title} & disconnect wire`;
  btn.textContent = '×';
  span.appendChild(btn);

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

export const ScriptTagEditor: React.FC<ScriptTagEditorProps> = ({
  value,
  parents,
  onChange,
  onDisconnectParent,
  onFocusNode,
  placeholder = 'Write your screenplay or notes directly here…\nConnect other Write Script nodes to insert movable @tags.',
  variant = 'node',
  ariaLabel = 'Script writing area',
}) => {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const lastCanonicalRef = useRef<string | null>(null);
  const lastParentSigRef = useRef<string>('');
  const draggingIdRef = useRef<string | null>(null);
  const [dropActive, setDropActive] = useState(false);

  const parentIds = useMemo(() => parents.map((p) => p.nodeId), [parents]);
  const parentMap = useMemo(() => new Map(parents.map((p) => [p.nodeId, p])), [parents]);
  const parentSig = useMemo(
    () => parents.map((p) => `${p.nodeId}:${p.title}:${p.wordCount}`).join('|'),
    [parents],
  );
  const syncedValue = useMemo(
    () => syncScriptTagsWithParents(value, parentIds),
    [value, parentIds],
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
    const segments = parseScriptSegments(syncedValue);
    for (const seg of segments) {
      if (seg.kind === 'text') {
        if (seg.value) el.appendChild(document.createTextNode(seg.value));
      } else {
        const parent = parentMap.get(seg.nodeId);
        if (parent) {
          el.appendChild(buildTagSpan(parent));
        }
      }
    }
    lastCanonicalRef.current = syncedValue;
    lastParentSigRef.current = parentSig;
  }, [syncedValue, parentMap, parentSig]);

  const commitDomChange = useCallback(() => {
    const el = surfaceRef.current;
    if (!el) return;
    const next = serializeDom(el);
    const prevIds = extractReferencedScriptIds(lastCanonicalRef.current ?? syncedValue);
    const nextIds = new Set(extractReferencedScriptIds(next));
    const removedIds = prevIds.filter((id) => !nextIds.has(id));

    lastCanonicalRef.current = next;
    onChange(next);
    for (const removedId of removedIds) {
      onDisconnectParent(removedId);
    }
  }, [onChange, onDisconnectParent, syncedValue]);

  const handleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null;
      const removeBtn = target?.closest?.('[data-script-ref-remove]');
      if (removeBtn) {
        e.preventDefault();
        e.stopPropagation();
        const refId = removeBtn.getAttribute('data-script-ref-remove');
        if (refId) onDisconnectParent(refId);
      }
    },
    [onDisconnectParent],
  );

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

  const [overflowBottom, setOverflowBottom] = useState(false);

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
        data-placeholder={placeholder}
        onFocus={() => onFocusNode?.()}
        onInput={commitDomChange}
        onClick={handleClick}
        onPaste={handlePaste}
        onKeyDown={(e) => e.stopPropagation()}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      />
    </div>
  );
};
