// R19 lane CUT-UI — the engine's card sentence (lib/cut/plan.ts cutSentence) → FACE's SentenceFace words. Pure.
import type { SentenceWord as CutWord } from '@/lib/cut/types';
import type { SentenceWord } from '@/lib/nb3/editModes';

const FIELD_WORD: Record<string, string> = {
  source: 'Picture', cuts: 'Cuts', pieces: 'Pieces', fit: 'Size', background: 'Background', format: 'Format',
};

/** Engine words → the sentence face's words (no field = plain words; questions dim). Exported for tests. */
export function faceWords(words: CutWord[]): SentenceWord[] {
  const out: SentenceWord[] = [];
  words.forEach((w, i) => {
    let text = w.text;
    // ": keep" after a chip: the colon belongs to the chip ("Portrait: keep"), never a floating " : ".
    const prev = out[out.length - 1];
    if (!w.field && /^[:,]/.test(text) && prev) { prev.text += text[0]; text = text.slice(1).trim(); if (!text) return; }
    out.push(w.field
      ? { field: w.field, text, dim: !!(w.dim || w.ask), verb: false, label: `${FIELD_WORD[w.field] ?? w.field}: ${text} — open it in the inspector` }
      : { field: `plain-${i}`, text, label: text, plain: true });
  });
  return out;
}


/**
 * R19 FIX ADV-10: a plan warning in its SHORT form for the card subtitle (the full sentence stays in the tooltip and the
 * panel's facts line). Unknown warnings keep their first clause, at most 28 characters.
 */
export function shortWarning(w: string): string {
  const t = w.trim();
  let m: RegExpMatchArray | null;
  if (/^pieces differ by 1 px/i.test(t)) return 'pieces ±1 px';
  if (/^JPG has no transparency/i.test(t)) return 'JPG: no transparency';
  if ((m = t.match(/^(\d+) pieces? (?:is|are) empty/i))) return `${m[1]} empty skipped`;
  if (/^lines are not used/i.test(t)) return 'lines unused';
  if ((m = t.match(/shows the latest (\d+)/i))) return `card shows ${m[1]}`; // P-CUT-1: every piece goes on
  if ((m = t.match(/gets the latest (\d+)/i))) return `next card gets ${m[1]}`;
  if ((m = t.match(/^too many pieces: (\d+)/i))) return `${m[1]} pieces — too many`;
  const head = t.split(/ \(| — | · |; /)[0];
  return head.length <= 28 ? head : `${head.slice(0, 27).trimEnd()}…`;
}

/** The short warning text of a subtitle: the first warning's short form (+ "+n" when there are more). */
export function shortWarnings(ws: readonly string[]): string | null {
  if (!ws.length) return null;
  return ws.length > 1 ? `${shortWarning(ws[0])} +${ws.length - 1}` : shortWarning(ws[0]);
}
