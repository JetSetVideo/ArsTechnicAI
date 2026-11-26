# Swarm H1 — harmonisation wave (queued; starts after D1 is gated and integrated)

User's ask (2026-11-26), decoded:

| # | Item | Acceptance (measured, not claimed) |
|---|------|------------------------------------|
| H1 | Harmonise the variables of elements at the same level (siblings in one parent) | A sibling audit script lists every parent whose children of the same role differ in any token-able property (font-size, weight, family, colour, padding, gap, radius, height, shadow, opacity, border). Target: 0 unexplained differences; each kept difference has a written reason. |
| H2 | States that morph gracefully into one another | Every interactive component has a full state table (rest, hover, focus-visible, active/pressed, selected/on, disabled, loading, error) and transitions between ANY two states interpolate (no snap): `@property`-registered custom props, shared `--gn-dur`/`--gn-ease`, layout changes via FLIP; reduced-motion respected. Proof: animation sampling in the browser (computed style at 0/50/100 % of the transition). |
| H3 | Use every available parameter even when its default is unchanged | Each state declares the whole token set explicitly (no implicit inheritance for state-bearing properties), generated from one table per component so nothing is forgotten. |
| H4 | Check the trees of functions and components with all the possibilities | A component tree + call graph per surface (home, create modal, workshop, drawing studio): depth, props passed through without use (drilling), components > 400 lines, duplicated sub-trees, store selectors that re-render the whole tree. Ranked refactor proposals; the accepted ones are done. |
| H5 | Similar elements aligned in a parent are spread equally through the space | Rows/columns of same-role children: gaps measured from getBoundingClientRect equal within 1 px; distribution rule declared per parent (equal gap, equal track `1fr`, or space-evenly). |
| H6 | Respect the screen-size organisations | Breakpoints 390×844, 768×1024, 1280×800, 1440×900, 1920×1080, 2560×1440: no horizontal overflow, no clipped control, same hierarchy order, targets ≥ 24 px (44 px coarse pointer). |
| H7 | Review every element visually and compare with the analysis of the parts containing it | Part→whole review: each element judged alone (crop), then within its parent, then within the surface; a finding is kept only when the element-level and container-level readings agree or the disagreement is explained. Blind jurors on crops + full frames. |
| H8 | Agents ask questions and impose their needs on the programmer agents | Reviewer lanes write REQUIREMENTS (R-<lane>-n: need, acceptance number, owner lane) on boards; builder lanes must answer each with DONE (file:line + measurement) or REFUSED (reason) before the wave closes; the parent tallies open requirements at the gate. |

Planned lanes: `tokensmith` (token tables + state machines + @property registry), `auditor` (sibling/alignment/breakpoint
scripts, numbers per parent), `architect` (component & function trees, refactor proposals), builders per surface
(home, create modal, workshop, drawing studio), blind part→whole jury (3), technical jury (3), `optimiser` re-run (transition
cost, layout thrash). Order: audit + trees first (read-only, produce requirements) → builders → juries + vote.
