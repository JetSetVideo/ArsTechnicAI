/**
 * Asset family tree for the home library (round 10, lane ASSETS): which grid asset was made from which.
 *
 * Pure. Links are derived ONLY from evidence the app writes — never from look-alike pictures:
 *   wire        a Workshop wire from one picture node to another (same project)
 *   made-from   a version's `meta.from` naming another node (Generate, Edit, Expand… record it)
 *   source-file Expand / Resize `meta.source` naming the file they read
 *   import-copy `imp-<sha16>-<name>` = the import copy of <name>
 *   file-name   app suffixes: `<name>_expanded_WxH`, `<name>_resize_…`, `<name>-flattened`, `<name> · flattened`
 *   generations `generations.json` parentIds / childIds (old one-shot generator)
 * One hop per link; trees are walked with a visited set, so cycles are cut and marked.
 */
import { baseName, fileNamesOf, nodeKeyOf, type AssetFacts, type FactAsset } from './assetFacts';

export type LinkVia = 'wire' | 'made-from' | 'source-file' | 'import-copy' | 'file-name' | 'generations';

export const LINK_VIA_LABEL: Record<LinkVia, string> = {
  wire: 'canvas wire',
  'made-from': 'version made from',
  'source-file': 'Expand/Resize source file',
  'import-copy': 'import copy',
  'file-name': 'file name',
  generations: 'generations.json',
};

export interface AssetLink {
  parent: string;
  child: string;
  via: LinkVia[];
}

/** Lower-case name without extension. */
export function stemOf(name: string): string {
  return name.replace(/\.[a-z0-9]{2,5}$/i, '').trim().toLowerCase();
}

/** Parent stems an app-written file name points at (see the header). */
export function parentStemsFromName(name: string): { stem: string; via: LinkVia }[] {
  const out: { stem: string; via: LinkVia }[] = [];
  const dotted = name.split(' · ');
  if (dotted.length > 1 && dotted[0].trim()) out.push({ stem: stemOf(dotted[0]), via: 'file-name' });
  const base = stemOf(dotted[0]);
  // Suffixes first: `imp-<sha>-Portrait_resize_v1_2048x1152` is a Resize OUTPUT of `imp-<sha>-Portrait`.
  const expanded = base.match(/^(.+)_expanded_\d+x\d+(?:_\d+)?$/);
  if (expanded) { out.push({ stem: expanded[1], via: 'file-name' }); return out; }
  const resized = base.match(/^(.+?)_resize(?:_v\d+)?(?:_\d+x\d+)?(?:_\d+)?$/);
  if (resized) { out.push({ stem: resized[1], via: 'file-name' }); return out; }
  const imp = base.match(/^imp-[0-9a-f]{16}-(.+)$/);
  if (imp) {
    // Import copies keep the picked file's name; a flattened export is slugged `<name>-png-flattened`.
    const rest = imp[1].replace(/-flattened$/, '').replace(/-(png|jpe?g|webp|gif|avif|bmp|tiff?)$/, '');
    out.push({ stem: rest, via: 'import-copy' });
    return out;
  }
  const flattened = base.match(/^(.+?)[-_ ]flattened$/);
  if (flattened) out.push({ stem: flattened[1], via: 'file-name' });
  return out;
}

function projectOf(asset: FactAsset): string | undefined {
  return nodeKeyOf(asset)?.split(':')[0];
}

/** Every parent → child link between the given assets. */
export function deriveLinks(assets: FactAsset[], facts: AssetFacts): AssetLink[] {
  const links = new Map<string, AssetLink>();
  const add = (parent: string, child: string, via: LinkVia) => {
    if (parent === child) return;
    const key = `${parent}\u0000${child}`;
    const hit = links.get(key);
    if (hit) { if (!hit.via.includes(via)) hit.via.push(via); return; }
    links.set(key, { parent, child, via: [via] });
  };

  const byNode = new Map<string, string>();
  const byStem = new Map<string, FactAsset[]>();
  const byBase = new Map<string, FactAsset[]>();
  for (const a of assets) {
    const key = nodeKeyOf(a);
    if (key) byNode.set(key, a.id);
    const names = new Set([...fileNamesOf(a), a.name.split(' · ')[0]]);
    for (const n of names) {
      const s = stemOf(n);
      if (s) byStem.set(s, [...(byStem.get(s) ?? []), a]);
      const b = n.toLowerCase();
      byBase.set(b, [...(byBase.get(b) ?? []), a]);
    }
  }
  /** Same-named assets: prefer the child's own project when one of them is there. */
  const pick = (list: FactAsset[] | undefined, child: FactAsset): FactAsset[] => {
    const others = (list ?? []).filter((a) => a.id !== child.id);
    const proj = projectOf(child);
    const same = proj ? others.filter((a) => projectOf(a) === proj) : [];
    return same.length ? same : others;
  };

  for (const child of assets) {
    const key = nodeKeyOf(child);
    // Node evidence: meta.from on any version, wires into the node.
    if (key) {
      const [projectId, nodeId] = [key.slice(0, key.lastIndexOf(':')), key.slice(key.lastIndexOf(':') + 1)];
      for (const fact of facts.nodes.get(key) ?? []) {
        for (const ref of fact.from) {
          const parent = byNode.get(`${projectId}:${ref.nodeId}`);
          if (parent) add(parent, child.id, 'made-from');
        }
        for (const src of fact.sourceNames) {
          const exact = pick(byBase.get(src.toLowerCase()), child);
          for (const p of exact.length ? exact : pick(byStem.get(stemOf(src)), child)) add(p.id, child.id, 'source-file');
        }
      }
      for (const e of facts.edges.get(projectId) ?? []) {
        if (e.to !== nodeId) continue;
        const parent = byNode.get(`${projectId}:${e.from}`);
        if (parent) add(parent, child.id, 'wire');
      }
    } else {
      for (const name of fileNamesOf(child)) {
        const fact = facts.files.get(name);
        for (const src of fact?.sourceNames ?? []) {
          for (const p of pick(byStem.get(stemOf(src)), child)) add(p.id, child.id, 'source-file');
        }
      }
    }
    // Name evidence. A bare suffix (`_expanded_`, `_resize_`…) names only a stem, not the file: it is used only when
    // nothing stronger (wire, made-from, source file) already names this child's parent.
    const strong = [...links.values()].some((l) => l.child === child.id);
    const names = new Set([child.name, ...fileNamesOf(child)]);
    for (const name of names) {
      for (const { stem, via } of parentStemsFromName(name)) {
        if (via === 'file-name' && strong) continue;
        for (const p of pick(byStem.get(stem), child)) add(p.id, child.id, via);
      }
      const gen = facts.generationLinks.get(baseName(`/${name}`));
      for (const parentName of gen?.parents ?? []) {
        for (const p of pick(byBase.get(parentName.toLowerCase()), child)) add(p.id, child.id, 'generations');
      }
    }
  }
  return [...links.values()];
}

export interface FamilyNode {
  assetId: string;
  via: LinkVia[];
  /** Already shown higher in this branch (a cycle): not expanded again. */
  repeat?: boolean;
  /** Depth limit reached with more links behind it. */
  truncated?: boolean;
  next: FamilyNode[];
}

export interface FamilyTree {
  /** Parents of the root (each node's `next` = ITS parents). */
  ancestors: FamilyNode[];
  /** Children of the root (each node's `next` = its children). */
  descendants: FamilyNode[];
  /** Number of distinct assets in the tree, root excluded. */
  size: number;
}

/** Parents and children of `rootId`, walked up / down to `maxDepth` hops. */
export function familyTree(rootId: string, links: AssetLink[], maxDepth = 6): FamilyTree {
  const parents = new Map<string, AssetLink[]>();
  const children = new Map<string, AssetLink[]>();
  for (const l of links) {
    parents.set(l.child, [...(parents.get(l.child) ?? []), l]);
    children.set(l.parent, [...(children.get(l.parent) ?? []), l]);
  }
  const seen = new Set<string>();
  const walk = (id: string, up: boolean, depth: number, path: Set<string>): FamilyNode[] => {
    const list = (up ? parents.get(id) : children.get(id)) ?? [];
    return list.map((l) => {
      const other = up ? l.parent : l.child;
      seen.add(other);
      if (path.has(other)) return { assetId: other, via: l.via, repeat: true, next: [] };
      const more = ((up ? parents.get(other) : children.get(other)) ?? []).length > 0;
      if (depth >= maxDepth) return { assetId: other, via: l.via, truncated: more || undefined, next: [] };
      return { assetId: other, via: l.via, next: walk(other, up, depth + 1, new Set([...path, other])) };
    });
  };
  const root = new Set([rootId]);
  const ancestors = walk(rootId, true, 1, root);
  const descendants = walk(rootId, false, 1, root);
  seen.delete(rootId);
  return { ancestors, descendants, size: seen.size };
}

/** Asset ids that have at least one parent or child. */
export function linkedIds(links: AssetLink[]): Set<string> {
  const ids = new Set<string>();
  for (const l of links) { ids.add(l.parent); ids.add(l.child); }
  return ids;
}
