/**
 * W7 D9 (P-critic-4b): a refused wire explains itself. Pure: the card calls it when `completeEdge` says no (or a
 * wire lands on a card body with no matching port) and shows the result as a toast.
 */

export interface PortLike {
  id: string;
  label: string;
  type: string;
}

export interface NodeDefLike {
  inputs: PortLike[];
  outputs: PortLike[];
}

const PORT_WORDS: Record<string, string> = {
  image: 'picture',
  'image-set': 'pictures',
  text: 'text',
  script: 'script',
  video: 'video',
  audio: 'audio',
  shotlist: 'shot list',
  character: 'character',
  location: 'location',
  style: 'style',
  palette: 'palette',
  data: 'data',
  any: 'any',
  // R13: the Film's input takes pictures, picture sets and videos.
  media: 'picture or video',
};

/** A port type in words ("image" → "picture"). */
export function portWord(type: string): string {
  return PORT_WORDS[type] ?? type.replace(/[-_]+/g, ' ');
}

function article(word: string): string {
  return /^[aeiou]/i.test(word) ? `an ${word}` : `a ${word}`;
}

function listOf(ports: PortLike[]): string {
  const seen = new Set<string>();
  const words: string[] = [];
  for (const port of ports) {
    const word = port.label || portWord(port.type);
    const key = word.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    words.push(word.toLowerCase());
  }
  return words.join(', ');
}

export interface WireRefusalInput {
  /** The side the wire STARTED on: 'out' = it carries an output and needs an input. */
  wireSide: 'in' | 'out';
  /** The wire's data type. */
  wireType: string;
  sameNode: boolean;
  targetTitle: string;
  target: NodeDefLike;
  /** Where it landed: a port on this side, or the card body (null). */
  hitSide: 'in' | 'out' | null;
  hitPortId?: string;
  compatible: (from: string, to: string) => boolean;
  /** Some node type in the catalog could take this wire (so "drop on empty canvas" helps). */
  othersAccept: boolean;
}

export interface WireRefusal {
  title: string;
  message: string;
}

export function wireRefusal(input: WireRefusalInput): WireRefusal | null {
  const { wireSide, wireType, sameNode, targetTitle, target, hitSide, hitPortId, compatible, othersAccept } = input;
  const word = portWord(wireType);
  if (sameNode) {
    return { title: `${targetTitle} can't feed itself`, message: 'Drop the wire on another node, or on empty canvas to add one.' };
  }
  const needsInput = wireSide === 'out';
  const ports = needsInput ? target.inputs : target.outputs;
  const fits = (port: PortLike) => (needsInput ? compatible(wireType, port.type) : compatible(port.type, wireType));
  const matching = ports.filter(fits);
  const want = needsInput ? 'input' : 'output';
  const hitPort = hitSide ? (hitSide === 'in' ? target.inputs : target.outputs).find((port) => port.id === hitPortId) : undefined;

  if (matching.length === 0) {
    const accepts = ports.length === 0
      ? `It has no ${want}s at all.`
      : `It ${needsInput ? 'accepts' : 'gives'} ${listOf(ports)}.`;
    const add = othersAccept
      ? ` Drop the wire on empty canvas to add a node that ${needsInput ? 'takes' : 'makes'} ${article(word)}.`
      : '';
    return { title: `${targetTitle} has no ${word} ${want}`, message: `${accepts}${add}` };
  }

  const right = matching[0].label || portWord(matching[0].type);
  if (hitSide && hitSide !== (needsInput ? 'in' : 'out')) {
    return {
      title: `That is ${article(hitSide === 'out' ? 'output' : 'input')}`,
      message: `Drop the ${word} wire on ${targetTitle}'s ${right} ${want} (${needsInput ? 'left' : 'right'} side).`,
    };
  }
  if (hitPort && !fits(hitPort)) {
    return {
      title: `${targetTitle} · ${hitPort.label} takes ${portWord(hitPort.type)}`,
      message: `Not ${article(word)} — drop the wire on its ${right} ${want}.`,
    };
  }
  return null;
}
