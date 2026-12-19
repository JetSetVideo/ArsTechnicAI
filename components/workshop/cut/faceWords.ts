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

