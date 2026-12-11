/**
 * One-shot headless evidence for Import Image picture-node UX (stack, fan, cluster, fit).
 * Usage: deno run -A tools/workshop_picture_probe.ts --base=http://127.0.0.1:3002
 */
import { decodeBase64 } from "jsr:@std/encoding/base64";

const CHROME_PATHS = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
];

async function findChrome(): Promise<string> {
  const fromEnv = Deno.env.get("CHROME_PATH");
  if (fromEnv) return fromEnv;
  for (const path of CHROME_PATHS) {
    try {
      if ((await Deno.stat(path)).isFile) return path;
    } catch { /* skip */ }
  }
  throw new Error("Chrome not found (set CHROME_PATH).");
}

class Cdp {
  #ws: WebSocket;
  #id = 1;
  #pending = new Map<number, (v: Record<string, unknown>) => void>();
  constructor(ws: WebSocket) {
    this.#ws = ws;
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data) as { id?: number; result?: Record<string, unknown> };
      if (m.id && this.#pending.has(m.id)) {
        this.#pending.get(m.id)!(m.result ?? {});
        this.#pending.delete(m.id);
      }
    };
  }
  static async connect(url: string) {
    const ws = new WebSocket(url);
    await new Promise<void>((ok, no) => {
      ws.onopen = () => ok();
      ws.onerror = () => no(new Error("CDP socket failed"));
    });
    return new Cdp(ws);
  }
  send(method: string, params: Record<string, unknown> = {}) {
    const id = this.#id++;
    return new Promise<Record<string, unknown>>((resolve) => {
      this.#pending.set(id, resolve);
      this.#ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval<T>(expr: string): Promise<T> {
    const r = await this.send("Runtime.evaluate", {
      expression: `(() => { try { return JSON.stringify((() => { ${expr} })()); } catch (e) { return JSON.stringify({ __error: String(e) }); } })()`,
      awaitPromise: true,
      returnByValue: true,
    }) as { result?: { value?: string } };
    return JSON.parse(r.result?.value ?? "null") as T;
  }
  close() {
    try {
      this.#ws.close();
    } catch { /* */ }
  }
}

async function waitPage(port: number): Promise<string> {
  for (let i = 0; i < 80; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json() as {
        type: string;
        webSocketDebuggerUrl: string;
      }[];
      const page = list.find((e) => e.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("No CDP page");
}

const PROJECT_ID = Deno.env.get("PROBE_PROJECT_ID") ??
  "cbb21708-9816-45ad-8f87-c641e57aaef9";
const NODE_A = "node-import-main";
const NODE_B = "node-import-sibling";
const IMG_WIDE = "/generated/gen_test-for-robot-blue-cinematic-_2026-06-30T16-18-08.png";
const IMG_TALL = "/generated/W7LIVE_pelletier_resize_1536x2048_v1.webp";
const IMG_THIRD = "/generated/gen_detailed-character-portrait-po_2026-07-01T12-45-12.png";

function zustandPack(state: unknown) {
  return JSON.stringify({ state, version: 1 });
}

function buildSeed() {
  const now = Date.now();
  const v1 = "var-wide";
  const v2 = "var-tall";
  const v3 = "var-third";
  const clusterId = "cluster-evidence";
  const nodes = [
    {
      id: NODE_A,
      type: "image-import",
      stage: "visual",
      title: "Import .png",
      x: 140,
      y: 180,
      width: 320,
      height: 220,
      slot: 0,
      inLane: false,
      params: { file: IMG_WIDE },
      status: "idle",
      variants: [
        {
          id: v1,
          label: "robot-blue.png",
          createdAt: now,
          version: 1,
          image: IMG_WIDE,
          meta: { imported: true, name: "robot-blue.png", width: 1920, height: 1080, sourceKind: "file" },
        },
        {
          id: v2,
          label: "pelletier.webp",
          createdAt: now + 1,
          version: 2,
          image: IMG_TALL,
          meta: { imported: true, name: "pelletier.webp", width: 1536, height: 2048, sourceKind: "file" },
        },
        {
          id: v3,
          label: "portrait.png",
          createdAt: now + 2,
          version: 3,
          image: IMG_THIRD,
          meta: { imported: true, name: "portrait.png", width: 1024, height: 1024, sourceKind: "file" },
        },
      ],
      activeVariantId: v1,
      deckOpen: false,
      clusterId,
      clusterTitle: "Picture evidence",
      clusterIcon: "Boxes",
      clusterCollapsed: false,
    },
    {
      id: NODE_B,
      type: "image-import",
      stage: "visual",
      title: "Import Image",
      x: 520,
      y: 200,
      slot: 1,
      inLane: false,
      params: {},
      status: "idle",
      variants: [],
      clusterId,
      clusterTitle: "Picture evidence",
      clusterIcon: "Boxes",
      clusterCollapsed: false,
    },
  ];
  const pipeline = {
    nodes,
    edges: [],
    viewport: { x: 40, y: 60, zoom: 1 },
    collapsedStages: [],
    openStages: ["visual"],
    scenes: [],
    paramTemplates: [],
  };
  const project = {
    id: PROJECT_ID,
    name: "W7 picture evidence",
    createdAt: now,
    modifiedAt: now,
    assetCount: 0,
    isFavorite: false,
    tags: [],
  };
  return {
    projects: zustandPack({
      projects: [project],
      currentProjectId: PROJECT_ID,
      recentProjectIds: [PROJECT_ID],
      sortBy: "modifiedAt",
      sortOrder: "desc",
      filterTags: [],
      showFavoritesOnly: false,
      dismissedProjectIds: [],
    }),
    user: zustandPack({
      currentProject: {
        id: PROJECT_ID,
        name: project.name,
        createdAt: now,
        modifiedAt: now,
        path: `/projects/${project.name}`,
      },
      recentProjects: [],
      session: {
        id: "evidence-session",
        startedAt: now,
        generationsCount: 0,
        importsCount: 0,
        exportsCount: 0,
      },
    }),
    pipeline: JSON.stringify(pipeline),
  };
}

async function pngWrite(path: string, b64: string) {
  await Deno.writeFile(path, decodeBase64(b64));
}

async function screenshot(cdp: Cdp, path: string) {
  const shot = await cdp.send("Page.captureScreenshot", { format: "png" }) as { data?: string };
  if (shot.data) await pngWrite(path, shot.data);
}

async function mouseClick(cdp: Cdp, x: number, y: number) {
  for (const t of ["mouseMoved", "mousePressed", "mouseReleased"] as const) {
    await cdp.send("Input.dispatchMouseEvent", {
      type: t,
      x,
      y,
      button: "left",
      clickCount: t === "mouseReleased" ? 1 : 0,
    });
  }
}

async function mouseDblClick(cdp: Cdp, x: number, y: number) {
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  for (let c = 1; c <= 2; c++) {
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x,
      y,
      button: "left",
      clickCount: c,
    });
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x,
      y,
      button: "left",
      clickCount: c,
    });
  }
}

async function hover(cdp: Cdp, x: number, y: number) {
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  await new Promise((r) => setTimeout(r, 120));
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

async function boxOf(cdp: Cdp, selector: string): Promise<Box | null> {
  return await cdp.eval<Box | null>(`
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width/2, y: r.y + r.height/2, w: r.width, h: r.height, left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  `);
}

const base = (Deno.args.find((a) => a.startsWith("--base="))?.split("=")[1]) ??
  "http://127.0.0.1:3002";
const takenAt = new Date().toISOString().replace(/[:.]/g, "-");
const outDir = `shots/${takenAt}_workshop-picture-node`;
await Deno.mkdir(outDir, { recursive: true });

const seed = buildSeed();
const chrome = await findChrome();
const profile = await Deno.makeTempDir({ prefix: "ars-w7probe-" });
const port = 9400 + Math.floor(Math.random() * 200);
const browser = new Deno.Command(chrome, {
  args: [
    "--headless=new",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--disable-gpu",
    "--window-size=1440,900",
    "about:blank",
  ],
  stdout: "null",
  stderr: "null",
}).spawn();

const report: Record<string, unknown> = { base, outDir, checks: {} as Record<string, unknown> };

try {
  const cdp = await Cdp.connect(await waitPage(port));
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });

  const seedMode = Deno.args.includes("--seed");
  if (seedMode) {
    await cdp.send("Page.navigate", { url: `${base}/home` });
    await new Promise((r) => setTimeout(r, 1200));
    await cdp.eval(`
      localStorage.setItem('ars-technicai-projects', ${JSON.stringify(seed.projects)});
      localStorage.setItem('ars-technicai-user', ${JSON.stringify(seed.user)});
      localStorage.setItem('ars:pipeline-workshop:${PROJECT_ID}', ${JSON.stringify(seed.pipeline)});
      return true;
    `);
  }

  await cdp.send("Page.navigate", { url: `${base}/project/${PROJECT_ID}?workshop=1` });
  let ready = false;
  let importNodeId = NODE_A;
  for (let i = 0; i < 50; i++) {
    const found = await cdp.eval<{ count: number; importId: string | null; path: string }>(`
      const store = window.__arsPipeline;
      const state = store?.getState?.();
      const nodes = state?.nodes ?? [];
      const domCount = document.querySelectorAll('[data-node][data-node-id]').length;
      let importId = null;
      let bestVariants = 0;
      for (const n of nodes) {
        const isImport = n.type === 'image-import' || n.type === 'moodboard-import';
        const pics = (n.variants ?? []).filter((v) => v.image).length;
        if (isImport && pics > bestVariants) { bestVariants = pics; importId = n.id; }
      }
      return { count: domCount, importId, path: location.pathname, pipelineNodes: nodes.length, bestVariants };
    `);
    if (found.count > 0 && found.importId && (found as { bestVariants?: number }).bestVariants! >= 2) {
      importNodeId = found.importId;
      await cdp.eval(`
        const store = window.__arsPipeline;
        const node = store.getState().nodes.find((n) => n.id === ${JSON.stringify(importNodeId)});
        if (!node || node.x === undefined) return false;
        const vw = 1440, vh = 900;
        const w = node.width ?? 292, h = node.height ?? 200;
        store.getState().setViewport({
          x: vw / 2 - (node.x + w / 2),
          y: vh / 2 - (node.y + h / 2),
          zoom: 1,
        });
        return true;
      `);
      await new Promise((r) => setTimeout(r, 1200));
      ready = true;
      report.importNodeId = importNodeId;
      report.nodeCount = found.count;
      report.pathname = found.path;
      report.pipelineNodes = (found as { pipelineNodes?: number }).pipelineNodes;
      break;
    }
    if (found.count > 0) report.partialReady = found;
    await new Promise((r) => setTimeout(r, 500));
  }
  report.workshopReady = ready;
  await new Promise((r) => setTimeout(r, 1500));
  await screenshot(cdp, `${outDir}/01-loaded.png`);

  const checks = report.checks as Record<string, unknown>;
  const nid = importNodeId;
  const nodeSel = `[data-node-id="${nid}"]`;

  if (ready) {
    const cardBox = await boxOf(cdp, nodeSel);
    if (cardBox) await mouseClick(cdp, cardBox.x, cardBox.y);
    await new Promise((r) => setTimeout(r, 300));
  }

  // 4) Title Import .ext
  checks.titleImportExt = await cdp.eval(`
    const card = document.querySelector(${JSON.stringify(nodeSel)});
    const title = card?.querySelector('[class*="nodeTitle"]')?.textContent?.trim() ?? '';
    return { title, pass: /^Import \\.[a-z0-9]+$/i.test(title) };
  `);

  const deckCards = await cdp.eval<{ count: number; ids: string[] }>(`
    const root = document.querySelector(${JSON.stringify(nodeSel)});
    const cards = [...(root?.querySelectorAll('[data-deck-card]') ?? [])];
    return { count: cards.length, ids: cards.map((c) => c.getAttribute('title')) };
  `);
  checks.deckCardCount = deckCards;

  const firstDeck = await boxOf(cdp, `${nodeSel} [data-deck-card]`);
  if (firstDeck) {
    await hover(cdp, firstDeck.x, firstDeck.y);
    checks.hoverPeek = await cdp.eval(`
      const peek = document.querySelector(${JSON.stringify(`${nodeSel} [data-deck-card][data-peek="true"]`)});
      return { pass: !!peek };
    `);
    await screenshot(cdp, `${outDir}/02-deck-hover.png`);
  } else {
    checks.hoverPeek = { pass: false, reason: "no deck card in DOM" };
  }

  const imgBefore = await cdp.eval<string | null>(`
    const img = document.querySelector(${JSON.stringify(`${nodeSel} [class*="nodePreview"] img`)});
    return img?.getAttribute('src') ?? null;
  `);
  if (firstDeck) {
    await mouseClick(cdp, firstDeck.x, firstDeck.y);
    await new Promise((r) => setTimeout(r, 400));
    const imgAfter = await cdp.eval<string | null>(`
      const img = document.querySelector(${JSON.stringify(`${nodeSel} [class*="nodePreview"] img`)});
      return img?.getAttribute('src') ?? null;
    `);
    checks.clickBringToFront = {
      imgBefore: imgBefore ? String(imgBefore).slice(-48) : null,
      imgAfter: imgAfter ? String(imgAfter).slice(-48) : null,
      pass: !!imgBefore && !!imgAfter && imgBefore !== imgAfter,
    };
    await screenshot(cdp, `${outDir}/03-after-deck-click.png`);
  }

  const fanBtn = await boxOf(cdp, `${nodeSel} button[aria-label="Expand version stack"]`);
  if (fanBtn) {
    await mouseClick(cdp, fanBtn.x, fanBtn.y);
    await new Promise((r) => setTimeout(r, 350));
    const fanState = await cdp.eval<{ stackOpen: boolean; hasMinimize: boolean }>(`
      const root = document.querySelector(${JSON.stringify(nodeSel)});
      return {
        stackOpen: root?.getAttribute('data-stack-open') === 'true',
        hasMinimize: !!root?.querySelector('button[aria-label="Collapse version stack"]'),
      };
    `);
    checks.fanOpen = { ...fanState, pass: fanState.stackOpen && fanState.hasMinimize };
    await screenshot(cdp, `${outDir}/04-stack-fanned.png`);
    const minBtn = await boxOf(cdp, `${nodeSel} button[aria-label="Collapse version stack"]`);
    if (minBtn) {
      await mouseClick(cdp, minBtn.x, minBtn.y);
      await new Promise((r) => setTimeout(r, 300));
      checks.fanCollapse = await cdp.eval(`
        const root = document.querySelector(${JSON.stringify(nodeSel)});
        return { stackOpen: root?.getAttribute('data-stack-open'), pass: root?.getAttribute('data-stack-open') !== 'true' };
      `);
      await screenshot(cdp, `${outDir}/05-stack-collapsed.png`);
    }
  } else {
    checks.fanOpen = { pass: false, reason: "Expand version stack button missing" };
  }

  checks.clusterContainsChildren = await cdp.eval(`
    const clusters = [...document.querySelectorAll('[data-cluster-id]')];
  if (!clusters.length) return { pass: null, skipped: true, reason: 'no user group/cluster on this project' };
    const results = [];
    for (const cluster of clusters) {
      const cr = cluster.getBoundingClientRect();
      const id = cluster.getAttribute('data-cluster-id');
      const issues = [];
      for (const kid of document.querySelectorAll('[data-node][data-node-id]')) {
        const cid = kid.getAttribute('data-cluster-id') ?? kid.closest('[data-cluster-id]')?.getAttribute('data-cluster-id');
        if (cid !== id) continue;
        const kr = kid.getBoundingClientRect();
        if (kr.width < 8 || kr.height < 8) continue;
        if (kr.left < cr.left - 4 || kr.top < cr.top - 4 || kr.right > cr.right + 4 || kr.bottom > cr.bottom + 4) {
          issues.push({ id: kid.getAttribute('data-node-id') });
        }
      }
      results.push({ id, pass: issues.length === 0, issueCount: issues.length, cluster: { w: cr.width, h: cr.height } });
    }
    return { pass: results.every((r) => r.pass), results };
  `);
  await screenshot(cdp, `${outDir}/06-cluster-frame.png`);

  const seHandle = await boxOf(cdp, `${nodeSel} [data-resize-handle="se"]`);
  if (seHandle) {
    await mouseDblClick(cdp, seHandle.x, seHandle.y);
    await new Promise((r) => setTimeout(r, 900));
    checks.doubleClickAspectFit = await cdp.eval(`
      const card = document.querySelector(${JSON.stringify(nodeSel)});
      const img = card?.querySelector('[class*="nodePreview"] img');
      const w = card?.offsetWidth ?? 0;
      const h = card?.offsetHeight ?? 0;
      const nw = img?.naturalWidth ?? 0;
      const nh = img?.naturalHeight ?? 0;
      const target = nh > 0 ? nw / nh : 0;
      const ratio = h > 0 ? w / h : 0;
      const pass = w > 0 && target > 0 && Math.abs(ratio - target) < 0.15;
      return { w, h, ratio, natural: { w: nw, h: nh }, targetRatio: target, pass };
    `);
    await screenshot(cdp, `${outDir}/07-after-dblclick-fit.png`);
  } else {
    checks.doubleClickAspectFit = { pass: false, reason: ready ? "se resize handle not found (node not selected?)" : "workshop not ready" };
  }

  const pageProblems = await cdp.eval(`
    return {
      consoleErrors: (window.__shotErrors ?? []),
      title: document.title,
      nodeCount: document.querySelectorAll('[data-node]').length,
    };
  `);
  report.page = pageProblems;
  cdp.close();
} finally {
  try {
    browser.kill();
  } catch { /* */ }
  await browser.status;
}

await Deno.writeTextFile(`${outDir}/probe.json`, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));