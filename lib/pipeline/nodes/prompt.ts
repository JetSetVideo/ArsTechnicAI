// Prompt node ('prompt') — W10. OWNER: lane `authoring` (fills params/help); ports + execution are FINAL (lane core).
// Hand-written text. execution 'author': Run / Run all never create a version, never call a runner, never cost.
// Contract: artifacts/w10-generate/CONTRACT.md §Prompt.
//   • out `text` (text): the front version's `text` = main text; `meta.negative` = Avoid text;
//     `meta.lists` = { [name]: string[] } list variables (multiply runs downstream).
//   • `params.variables` (string[]) = names of `{variables}` that become optional text INPUT ports `var:<name>`
//     (def.paramPorts). Keep it in sync with the text through retypeNode(id, { variables }) so dropped
//     variables drop their wires (one undo step + toast).
import type { NodeDefBuilder } from './kit';

/** One-paragraph explanation shown at the top of the panel. */
export const PROMPT_HELP =
  'Your own words. {name} makes a variable: wire text into it, or give it a list — one run per value. '
  + 'Nothing is sent or spent unless you ask the AI to improve it.';

export const PROMPT_VAR_PORT_PREFIX = 'var:';

export const promptNodeDefs: NodeDefBuilder = () => ({
  prompt: {
    type: 'prompt', stage: 'visual',
    title: 'Prompt', subtitle: 'Write the words yourself · variables and lists', icon: 'pen-line',
    execution: 'author',
    tags: ['prompt', 'text', 'write', 'words', 'variables', 'list', 'avoid', 'negative', 'batch'],
    inputs: [{ id: 'context', label: 'Context', type: 'text', optional: true, multi: true }],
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
    ],
  },
});
