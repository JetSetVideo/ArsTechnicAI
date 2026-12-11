// Prompt node ('prompt') — W10, R12 (lane PROMPT). The single text-authoring card.
// Hand-written text. execution 'author': a hand-written Prompt never runs (no version, no runner, no cost). R12 L3:
// a Prompt in an AI writing mode is the exception — a paid text card run by lib/pipeline/runners/prompt.ts.
// Contract: artifacts/w10-generate/CONTRACT.md §Prompt.
//   • out `text` (text): the front version's `text` = main text; `meta.negative` = Avoid text;
//     `meta.lists` = { [name]: string[] } list variables (multiply runs downstream).
//   • `params.variables` (string[]) = names of `{variables}` that become optional text INPUT ports `var:<name>`
//     (def.paramPorts). Keep it in sync with the text through retypeNode(id, { variables }) so dropped
//     variables drop their wires (one undo step + toast).
//   • in `context` (label "Prompt", multi): every card wired here is an @tag in the text (`@{script:<id>}`),
//     expanded recursively when the prompt is sent (lib/pipeline/promptTags.ts).
//   • R12 P1 — AI writing (the former Write Script card): `generationMode` ≠ 'hand' shows the writing section;
//     the panel's Write button makes ONE text call on request and the answer is accepted as a new version, and
//     Run (card, toolbar, pipeline) writes an output version from the brief (R12 L3).
import type { NodeDefBuilder } from './kit';
import { SCRIPT_LANGUAGE_NAMES } from '@/lib/pipeline/scriptComposition';

/** One-paragraph explanation shown at the top of the panel. */
export const PROMPT_HELP =
  'Your own words. {name} makes a variable: wire text into it, or give it a list — one run per value. '
  + 'Type @ (or wire another Prompt into “Prompt”) to place it as an @tag. Hand-written, it costs nothing; in an AI '
  + 'writing mode, Run writes the text from your brief (one small paid text call).';

export const PROMPT_VAR_PORT_PREFIX = 'var:';

/** AI writing modes (`params.generationMode`); 'hand' = no AI writing. */
export const PROMPT_WRITING_MODES = [
  { id: 'hand', label: 'Hand-written', desc: 'Only your words — nothing is sent to an AI' },
  { id: 'generate', label: 'New draft', desc: 'Write a fresh text from your brief and the settings below' },
  { id: 'merge', label: 'Weave @tags', desc: 'Combine the tagged Prompts and your words into one text' },
  { id: 'continue', label: 'Continue', desc: 'Extend from where your text ends' },
  { id: 'refine', label: 'Refine', desc: 'Polish pacing, wording and format, keeping your beats' },
] as const;

export type PromptWritingMode = typeof PROMPT_WRITING_MODES[number]['id'];

/**
 * R12 fix NB-15/SF-5/L8 — the writing brief (the former Write Script settings). Every field is sent by AI writing
 * (buildScriptGenerationPrompt) and is shown + editable in the panel's AI writing section; empty = the default.
 */
export const PROMPT_BRIEF_FIELDS: readonly { id: string; label: string; placeholder: string; long?: boolean }[] = [
  { id: 'logline', label: 'Logline', placeholder: 'One sentence: who wants what, and what stands in the way', long: true },
  { id: 'setting', label: 'Setting', placeholder: 'Where and when' },
  { id: 'genre', label: 'Genre', placeholder: 'drama' },
  { id: 'tone', label: 'Tone', placeholder: 'grounded' },
  { id: 'actStructure', label: 'Structure', placeholder: 'three-act' },
  { id: 'dialogueStyle', label: 'Dialogue', placeholder: 'naturalistic' },
  { id: 'audience', label: 'Audience', placeholder: 'general' },
  { id: 'notes', label: 'Director notes', placeholder: 'Anything the writer must keep in mind', long: true },
];

export const promptNodeDefs: NodeDefBuilder = (kit) => ({
  prompt: {
    type: 'prompt', stage: 'visual',
    title: 'Prompt', subtitle: 'Your words · @tags · variables · AI writing', icon: 'pen-line',
    execution: 'author',
    tags: ['prompt', 'text', 'write', 'words', 'variables', 'list', 'avoid', 'negative', 'batch',
      'script', 'screenplay', 'write script', 'story', 'dialogue', 'treatment', '@tag'],
    inputs: [{ id: 'context', label: 'Prompt', type: 'text', optional: true, multi: true }],
    paramPorts: { param: 'variables', idPrefix: PROMPT_VAR_PORT_PREFIX, type: 'text' },
    outputs: [{ id: 'text', label: 'Prompt', type: 'text' }],
    params: [
      { id: 'text', label: 'Prompt', widget: 'textarea', section: 'Prompt',
        placeholder: 'A {subject} on a {bg} background, soft daylight' },
      { id: 'negative', label: 'Avoid', widget: 'textarea', section: 'Prompt', placeholder: 'text, watermark, extra fingers' },
      // Derived from `text` by the panel ({name}); each name is an input port `var:<name>`.
      { id: 'variables', label: 'Variables', widget: 'tags', section: 'Variables', default: [] },
      // List variables: { bg: ['white', 'marble', 'oak'] } — written as `bg = white | marble | oak`.
      { id: 'lists', label: 'Lists', widget: 'text', section: 'Variables', default: {} },
      // R12 P1 — AI writing (former Write Script).
      { id: 'generationMode', label: 'AI writing', widget: 'select', section: 'AI writing', default: 'hand',
        options: PROMPT_WRITING_MODES.map((m) => ({ value: m.id, label: m.label })) },
      { id: 'model', label: 'Model', widget: 'select', section: 'AI writing', default: 'gemini-3.8-flash',
        options: kit.opts(['gemini-3.8-flash', 'Gemini 3.8 Flash'], ['gemini-3.7-flash', 'Gemini 3.7 Flash'],
          ['gemini-3.6-flash', 'Gemini 3.6 Flash'], ['gemini-3.5-flash', 'Gemini 3.5 Flash']) },
      { id: 'format', label: 'Format', widget: 'select', section: 'AI writing', default: 'fountain',
        options: kit.opts(['fountain', 'Screenplay (Fountain)'], ['treatment', 'Treatment'], ['beat-sheet', 'Beat sheet'],
          ['voiceover', 'Voice-over'], ['dialogue-only', 'Dialogue']) },
      { id: 'length', label: 'Length (min)', widget: 'slider', section: 'AI writing', default: 2, min: 1, max: 30, step: 1 },
      { id: 'language', label: 'Language', widget: 'select', section: 'AI writing', default: 'en',
        options: Object.entries(SCRIPT_LANGUAGE_NAMES).map(([value, label]) => ({ value, label })) },
    ],
  },
});
