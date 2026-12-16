# R13 analysis unit — common rules (read FIRST)

Repo: /Users/macmax/Desktop/ArsTechnicAI (Next.js 14 + Deno). Ask + inventory: docs/r13-film/DRAFT.md (read it).
Load the repo skill: skill_view(name="arstechnicai") — it holds the run/browse/walk recipes and pitfalls.

## This unit is READ-ONLY on source code
- Do NOT edit any file outside your own output file(s) listed in your goal. No git commands that write
  (commit/stash/checkout/add/reset). No `npm install`, no `next build`.
- Write your output file EARLY (within ~12 tool calls) and keep appending; if you run out of time, what is on disk counts.

## Dev server (shared, already running — do not start another)
- http://localhost:3010 (NEXT_DIST_DIR=.next-r13). NEVER use :3002 (the user's server). Log: ~/.hermes/cache/scratch/r13/dev3010.log
- Browser: use the Playwright MCP (`mcp__playwright__browser_run_code_unsafe` via tool_describe/tool_call) with your OWN
  context: `const ctx = await page.context().browser().newContext({viewport:{width:1440,height:900}}); const p = await ctx.newPage();`
  then `await p.bringToFront()`; close the context in `finally`. Never drive the MCP's default page (shared with others).
  If the MCP browser fails, fall back to browser_exec with a session name = your role.
- Reach the workshop: /home → create a project named `R13 <your-role> sandbox` → open it. Work ONLY in that project.
- NO paid actions: never press Run/Generate/Apply on AI nodes for real. Wrap `window.fetch` for
  `/api/pipeline/generate`, `/api/nb3/run`, `/api/expand/run`, `/api/video/create` and answer with fakes, or use
  `ctx.route` to fulfil them. Import pictures from local files (fixtures: make PNGs with
  `/Users/macmax/.hermes/tools/ffmpeg-9.0.1-darwin-arm64/ffmpeg -f lavfi -i testsrc=size=640x360 -frames:v 1 x.png`
  and short mp4s with `-t 2`) into ~/.hermes/cache/scratch/r13/<role>/.
- Store handle for reading state: `window.__arsPipeline.getState()` (nodes, edges, scenes, …).
- Screenshots go to /Users/macmax/Desktop/ArsTechnicAI/artifacts/r13-film/shots/<role>/ — cite them by path.
- macOS: no `timeout` command; zsh does not word-split variables.

## Evidence rule
Every claim about the current app cites file:line or a measured browser result (screenshot path, DOM count, store dump).
No guesses presented as facts. Mark opinions as such.

## Final answer (to the parent)
≤ 25 lines: path of your output file, top 5 findings with IDs, anything that blocked you.
