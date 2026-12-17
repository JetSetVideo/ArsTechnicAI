# R15 blind round — scoring (before A vs after B)

Judges: **J1+J2 = BEFORE (A01–A12)**, **J3+J4 = AFTER (B01–B12)**, same 27 questions, A0n ↔ B0n.
Every free-text answer was graded by hand against `blind-truth.md` (no keyword matching). For set B, where the truth was written for the old build and is obsolete by design (no Run on Character/Sheet cards, toolbar "Run again · N cards", Sheet subtitle = model, ports collapse to "+N", Character face fills the card, inspector sections fold, Sheet has SAVE TO, Edit tiles add cards), the B answer was graded against what the B picture honestly shows. I checked B02, B03, B07, B08, B09, B10, B01 and B11 myself to confirm.

Grades: **C** correct (1) · **P** partly (0.5) · **W** wrong (0) · **?** cannot-tell (0) · **OBS** the question no longer fits set B (not scored).
**Confident-wrong** = confidence ≥ 4/5 and W. Q26–Q27 (overall list, readability rating) are opinions and are not scored (see confusions below).

## Headline

| | Before (J1+J2) | After (J3+J4) |
|---|---|---|
| Points (C=1, P=0.5) | 41 / 50 = **82 %** | 43 / 46 = **93 %** |
| Fully correct answers | 34 / 50 = **68 %** | 40 / 46 = **87 %** |
| Confident-wrong | **0** | **0** |
| Confident (≥ 4) but only partly right | 3 (J1 Q15, J1 Q19, J2 Q19) | 0 |
| Question obsolete | – | 4 answers (Q8 ×2, Q20 ×2) |
| Card readability (Q27) | 5/10, 5/10 | 5/10, 5/10 (**unchanged**) |

## Per group

### 1. Run button — Q3, Q8, Q15, Q16, Q17, Q18
| Q | J1 | J2 | J3 | J4 | Note |
|---|---|---|---|---|---|
| 3 Run everything / what now | P | P | C | C | Before, neither could tell whether the grey "Run pipeline" was disabled or what it would run. After, both read "Run again — 3 cards · ≈ $0.07". |
| 8 Card button bottom-left | W (c2) | W (c2) | OBS | OBS | Before, both thought "Run" runs the card (it only opens the inspector). After, there is no button, and both judges flagged that. |
| 15 Each strip: can run / what / cost | P | P | C | C | A04 was unreadable before; B04–B07 were all read correctly. |
| 16 Why A04/B04 looks like that | P | P | C | C | "Up to date → re-run" is now read from the pixels. |
| 17 What "1 blocked" means / next step | P | P | P | P | **Still fails**: nobody can tell *which* card is blocked or *why* (model not available to the key). J4 guessed "Hero not approved". |
| 18 Is the state obvious; hardest strip | C | C | C | C | Hardest strip: A07 before; **B07** (orange, 0 cards) after. J4 also names B04. |
| **Rate** | | **6/12 = 50 %** (2 C) | | **9/10 = 90 %** (8 C) | confident-wrong 0 / 0 |

### 2. Card reading — Q1, Q4, Q5, Q9, Q10, Q11, Q14, Q24, Q25
| Q | J1 | J2 | J3 | J4 | Note |
|---|---|---|---|---|---|
| 1 Purpose | C | C | C | C | |
| 4 Green frame | C | C | C | C | |
| 5 Character card | C | C | C | C | After, the judges read the name "Valentina" and J4 also noted "no run button". |
| 9 "1" badge | C | C | C | C | Before, the bare "1" was guessed (c3). After, it reads "1 version". The bare "1" badges on the Import and Style DNA cards are still unexplained (J4). |
| 10 "Not approved" | C | C | C | C | After: "Hero not approved — pick ★" is understood, but J4 sees nothing to click. |
| 11 Sheet makes what | C | C | C | C | |
| 14 Results count | C | C | C | C | |
| 24 What changed / what was pressed | P | P | P | P | Before: the change was read but not the press (⤢ expand). After: the widened card was read, but J3 put it down to hover/selection and J4 to "Run again". The premise only half fits B11, because the Sheet was also re-run. |
| 25 Harder to read after change | C | C | C | C | Before: clipped text and an overlap. After: "+2 inputs" collides with "+2", and "This" is hidden under "2 versions". |
| **Rate** | | **17/18 = 94 %** | | **17/18 = 94 %** | 0 / 0 |

### 3. Model / price — Q12, Q13
| Q | J1 | J2 | J3 | J4 | Note |
|---|---|---|---|---|---|
| 12 Model + cost per run | C | C | C | C | After: the **price is no longer on the card**, so both judges took ≈ $0.07 from the toolbar (J4 c3). |
| 13 Second line, consistent? | C | C | C | C | Before, both caught the banana2 vs NB3 vs NB2 contradiction. After, the subtitle is the model name, and the "asks for NB2" note in the inspector is understood. |
| **Rate** | | **4/4 = 100 %** | | **4/4 = 100 %** | 0 / 0 |

### 4. Adding pictures — Q7
| Q | J1 | J2 | J3 | J4 | Note |
|---|---|---|---|---|---|
| 7 Add more pictures | P (c2) | P (c2) | P (c2) | P (c2) | **No change**. All four found "wire into Pictures / References chip". None found drop-on-face or the inspector "Add pictures…" button. |
| **Rate** | | **1/2 = 50 %** | | **1/2 = 50 %** | 0 / 0 |

### 5. Saving — Q23
| Q | J1 | J2 | J3 | J4 | Note |
|---|---|---|---|---|---|
| 23 Save under a name/folder | C | C | C | C | Before, the correct answer was "not possible" (both said that). After, both found SAVE TO → File name `{name}_sheet_{v}`. The folder field is below the fold, so neither could see it (c3). |
| **Rate** | | **2/2 = 100 %** | | **2/2 = 100 %** | Same score, but the capability now exists and was found blind |

### 6. Inputs / ports — Q2, Q6
| Q | J1 | J2 | J3 | J4 | Note |
|---|---|---|---|---|---|
| 2 Cards and wiring | C | C | C | C | Answered from the footer "4 nodes · 3 links" plus the wire colours. |
| 6 Inputs on Character | C | C | C | C | Named only by using another picture (A08 / B08, B11). J4: "B02 alone: confidence 1". The "+2" says how many, not what. |
| **Rate** | | **4/4 = 100 %** | | **4/4 = 100 %** | 0 / 0. Every answer needs a second picture to work out what a port is. |

### 7. Inspector — Q19, Q20, Q21, Q22
| Q | J1 | J2 | J3 | J4 | Note |
|---|---|---|---|---|---|
| 19 Which card, sections, collapsible? | P (c4) | P (c4) | C | C | Before: no chevrons visible, so neither could tell. After: chevrons, "Fold all", "click a part to fold it". But **both** after-judges flagged the "What Character Sheet sends" title. |
| 20 Grey text = placeholder? | C | C | OBS | OBS | B08 shows the prompt view and no identity fields. Both judges said "cannot tell for B08", and both found a placeholder in B09 (Pose). |
| 21 What is sent; where is layout | C | C | C | C | After: SHEET → Layout chips are visible with no extra click (J3 c5). |
| 22 Edit tile: run or add card | C | C | C | C | Each set answered correctly for its own build: before "runs once", after "adds a card · nothing runs" (c5). |
| **Rate** | | **7/8 = 88 %** | | **6/6 = 100 %** | 0 / 0 |

## Remaining confusions in the AFTER set (J3 + J4 merged)

| # | Confusion | Picture | Raised by | Concrete UI fix |
|---|---|---|---|---|
| 1 | **The Sheet result looks like a TV test pattern** ("broken/failed"), and the amber "(fallback)" line next to it makes it read as an error. | B01, B03, B09, B11 | J3 top-1, J4 | The colour bars are the sandbox's faked PNG. Re-shoot the blind set with a real-looking sheet. On the card, render "(fallback)" as a neutral info chip with a tooltip: "Made with Nano Banana 3 — Nano Banana 2 was not available; the card still asks for Nano Banana 2". Keep amber for real failures only. |
| 2 | **Orange "Run pipeline · 0 cards · 1 blocked"** is the loudest, most clickable-looking state, yet it runs nothing and doesn't say which card is blocked or why. J4 guessed "Hero not approved". | B07 | J3 top-2, J4 top-1, Q17 0/4 | When 0 cards can run, relabel the button "Fix 1 blocked card" and add a second line naming the card and reason ("Character Sheet — model not on your key"). Use an outlined warning style, not the primary gradient. Click → open the blocked card's model picker. Show a ⚠ ring on the blocked card on the canvas. |
| 3 | **"cicatrice" text floats over the portrait face** and looks like a glitch. | B01, B02, B08, B11 | J3 top-3, J4 | Never overlay tag text on the face image. Move look/mark tags into a pill row under the name (e.g. "Marks: cicatrice"), or drop them from the card. |
| 4 | **The Character inspector says "What Character Sheet sends"**, so users can't tell which card they are editing. | B08 | J3 top-4, J4 top-3 | Title the block "Prompt built for Character Sheet (downstream)" and add an "Open Character Sheet →" link. Rename the chip "Prompt" to "Sheet prompt". If it is meant to be the Character's own data, show the Character's identity sections first. |
| 5 | **Unlabeled port dots and "+N" badges.** At rest you only see a dot plus "+2"/"+1", and Style DNA's two inputs are bare dots. On hover the labels collide ("+2 inputs +2"). | B01, B02, B03, B12; collision in B11 | J4 top-2, J3 Q25/Q26 | Keep the label of the connected port visible at rest ("Pictures"). Write the badge as words ("+2 inputs") with a tooltip listing them (Script, Voice samples). Hide the "+2" badge while the expanded labels are showing. Label Style DNA's inputs. Minimum 9–10 px at 93 %. |
| 6 | **Cost reads as inconsistent**: "Run again 3 cards · ≈ $0.07", "1 card · free" (Character selected) and "1 card · ≈ $0.07" (Sheet selected). The price is gone from the Sheet card, and Style DNA's "Run" shows no price. | B01/B04, B08, B09, B03 | J3 top-5, J4 top-5 | The figures are honest, but the scope is hidden. Write "3 cards (1 paid) · ≈ $0.07". When a selection narrows the scope, prefix the label with it ("Selected: Character · free"). Put "≈ $0.07" back next to the model line on the Sheet card. Show "free" on Style DNA's Run. |
| 7 | **"Hero not approved — pick ★"** shows no star to click. | B02 | J4 top-4 | Make the pill itself a button that opens the hero picker, or draw a ☆ on the portrait corner on hover. |
| 8 | **Adding pictures is still undiscoverable** (Q7 scored 0/4 full answers, in both sets). | B02, B08 | Q7 all | On hover/drag over the face, show "Drop pictures here · + Add". Turn the inspector "References" chip into a "+ Add pictures" button that sits above the fold. |
| 9 | **B04 "Run again" looks half-disabled** (outlined) next to the gradient B05. | B04 | J4 Q18 | Acceptable as a secondary style. Give the second line a stronger tint, or add a tooltip: "Everything is up to date — runs 3 cards again". |
| 10 | **Sheet footer is crowded**: the "This" pill sits under "2 versions", the filename is truncated, and the progress bar covers the image. | B11 | J3, J4 Q25 | Put the version strip on its own row under the image, show one pill at a time, and use a middle ellipsis for the filename. |
| 11 | **The floating "Character Sheet" thumbnail overlaps the group title at 79 %.** The pinned preview strip is unexplained. | B12 (also B01) | J3, J4 | Keep pinned previews clear of frame titles (collision offset) and give them a "Pinned" label or tooltip. |
| 12 | **Readability is unchanged at 5/10.** Port labels are about 7 px; the "+N" badges, subtitles, 0 voices/looks/ages and "original kept" are all too small. | B01, B11, B12 | J3, J4 Q27 | Minimum 10 px for card text at Fit zoom, and drop secondary counts that are 0. |

## Notes
- The truth file describes the BEFORE build. All after grades follow the B pixels. Q24 is half-obsolete for B11 (the card widened *and* the Sheet was re-run), so both after-judges were graded partly.
- Nobody in either set was confidently wrong. Before, the errors were low-confidence guesses (Q8 Run, Q17 reason). After, the only weak spots are Q7 (adding pictures), Q17 (which card is blocked) and Q24.
- Wins from the change: the run-button group went from 50 % to 90 %; inspector folding and Sheet layout/save were found without a guess; the model contradiction is gone. No gain on adding pictures, port meaning or text size.
