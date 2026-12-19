# Field notes: building "Empty Hands" with Ludic

A tiny real game built through Ludic's own workflow, to find out whether Ludic helps a creator with an idea and taste but no design training. Each entry records what was run, what helped, and where Ludic got in the way or was worked around.

- **Game folder:** `~/LudicGames/empty-hands` (its own git repository, outside this repo)
- **Creator:** Greg. **Builder:** Claude, through the `ludic` CLI and playbooks.
- **Idea:** you have no weapon; the only way to fight is to take a guard's weapon, use it until it breaks, and take the next one. Built on `VOC-082` Disarm.

## Log

### 2026-12-18 — Setup

| Step | Command | Result |
|---|---|---|
| Pick the idea | (conversation) | Creator chose "Empty Hands" from four pitches. Taste questions asked twice; not answered yet, so no taste is recorded. |
| Create the project | `ludic new --name "Empty Hands" --template web-top-down --genre action --scale lightweight` | Worked: `ludic/` files plus a playable dash-to-the-goal toy with A/B/C tuning variants. |
| Check it | `ludic check` | Clean. |
| Save a checkpoint | `ludic checkpoint --label "untouched scaffold"` | **Friction:** refused because the folder is not a git repository. `ludic new` does not run `git init`, yet the Director's rule 8 says to checkpoint before every change. Worked around with `git init` and a first commit. |

**Observations**

- The `web-top-down` starter is a dash-through-hazards-to-a-goal toy. For a fighting game almost all of `rules.mjs` is throwaway; only the movement and dash code carries over.
- `ludic/VISION.md` is entirely placeholders, and it says to set the Bar for Great "before Stage 4", while the concept playbook says to wait until the toy is ready to graduate to Stage 5. The two instructions disagree.
- Variants in `ludic.tuning.json` are sets of numbers, but the Disarm spell's "Versions to try" are three different mechanics (parry-disarm, snatch, knock-away). The toy carries them as one integer tuning parameter, `disarmStyle`, so the blind comparison still works.
- The blind comparison is pairwise (two variants at a time, order hidden by a random swap), not three at once.

### 2026-12-18 — First playable toy

| Step | Command | Result |
|---|---|---|
| Ask the spellbook | `ludic prompt "you have no weapon; the only way to fight is to take a guard's weapon, use it until it breaks, then take the next one" --dir .` | **Friction:** the word "breaks" switched the prompt into bug-fixing mode ("inspect … instead of guessing the cause") and linked symptom SYM-29, "breaks in a clean build". Its leads were Disarm (right) and Auto-Attack (wrong). No decision questions, because diagnose mode skips them. |
| Choose from the index | `ludic vocab --index`, then `--id VOC-082` | Worked: Disarm, Attack Telegraph (VOC-019) and Parry Windows (VOC-021) were the obvious picks. The three "Versions to try" became the three toy variants, and five of the six "Decisions to make" became plain defaults with tuning values. |
| Write the rules | edited `rules.mjs`, `game.js`, `sim.mjs`, `ludic.tuning.json`, `drive.json` | All five had to be kept in step by hand. Variants carry the mechanic as `disarmStyle` 1/2/3; everything else is identical. |
| Check | `ludic check` | Clean. |
| Play it | `ludic play --variant A/B/C` | **Helped a lot:** the pictures showed two problems no number did: the player walked through guards, and in knock-away the player caught the weapon mid-flight, which removed the race. Both fixed. |
| Bots | `ludic play-bots --variant A/B/C` | **Helped:** the search bot found a win in all three; random-bot wins (0, 5 and 2 of 30) gave a first read on how forgiving each version is. A greedy bot in `sim.mjs` won snatch 40/40, parry 25/40, knock-away 4/40, so snatch is probably too easy. Left as is: the creator's play decides. |
| Win and lose once | `ludic play --steps <way_to_win>` and a stand-still run | Both pictures looked right. |
| Record intent | edited `ludic/VISION.md` and `ludic/STATE.json` by hand | **Friction:** no command sets the hook or the riskiest assumption; `intent-set` covers experience, arc and anti-feelings only. |
| Park later ideas | `ludic backlog --title …` ×4 | Worked: throwing, weapon types, levels, art. |
| Save | `ludic checkpoint`, then a git commit | Worked once the folder was a repository. |
| Open Studio | `ludic studio --dir …` | Worked: Play room with a blind tasting flight #1/#2/#3. **Friction:** the starter's status line prints `Variant A` from `getActiveVariant()`, which unblinds the test in Studio. Removed from this game; the starter templates have the same line. |

### 2026-12-18 — The creator plays it

**Verdict: the creator doesn't like the game.** "Super simple games like this are kinda boring to me unless it's like a brain improvement game." The toy stage did its job: an idea that doesn't fit the creator died after one afternoon, not after weeks.

**The main lesson is a process failure, mine and Ludic's.** The creator asked for pitches before giving any taste, and I pitched four action games anyway, steering toward the one that exercised the Disarm spell. Ludic should not pitch until it knows at least one game the creator loves and one they dislike. Today nothing stops it.

What the creator hit while playing:

- **"Only #1 was playable."** I couldn't reproduce a fault: each version played outside Studio and through `ludic play`. The likely cause is difficulty: all four guards rush at once, standing still dies in under 3 seconds, and the two timing-based versions won only 25 and 4 of 40 even for a bot with perfect reactions. Not confirmed with the creator.
- **"It just keeps playing and I can't pause."** The game restarts itself 0.6 s after every death, and nothing inside the game pauses it. Studio's Pause button worked when I clicked it, but the creator couldn't make it work. Possible causes, none confirmed:
  - Studio redraws the Pause and Reset buttons every 3 seconds (`studio/index.html`, `refreshLiveGameControls`), so a click can land on a button that has just been replaced.
  - The button sends the pause to the first connected game (`games[0]`), which may not be the one on screen when another tab is also connected.
  - A player looks for pause inside the game (Esc or P), not in a toolbar above it.
- **Reloading Studio reshuffles the blind order**, so "#1" names a different version after a reload.

**Who the users are.** The creator's view: most people will come to Ludic wanting a racing game or a big quest adventure, not a one-screen toy. The toy-first method has to meet that: take a big dream and find the smallest playable piece of it that still feels like the dream.

**Follow-up: the keyboard focus bug, found while building Neon Mile.** Clicking a slot button in Studio leaves keyboard focus on Studio, so the game in the frame hears no keys until the player clicks into it. This very likely explains "only #1 was playable". Fixed in `studio/index.html`: `selectSlot` now focuses the game frame, again after it reloads. Checked by hand in Studio: after a slot click, Enter starts the race with no click into the game.

# Field notes: building "Neon Mile" with Ludic

- **Game folder:** `~/LudicGames/neon-mile` (its own git repository).
- **The creator's dream, in their words:** "a game like pole position but brought into the modern world with simple game play but killer graphics, wheel shots on the intro, racing at night along miami beach, racing through the streets of dubai", with "gear upgrades like top gear 2 for NES" and "street racing like the gone in 60 seconds movie and those type of cars".

### 2026-12-18 — Taste first, then the first drivable night road

| Step | Command | Result |
|---|---|---|
| Record taste | `ludic taste-add` ×5 | **Friction:** `--about` accepts only fixed topics (feel, look, story…), so "racing" and "progression" were refused. Each entry also needs a `--more` or `--less` quality, a rejected build needs a build id, and every entry waits for the person to run `ludic taste-confirm` in a real terminal. The last rule is right, since an agent must not invent taste, but nothing told the creator about it during the conversation. |
| Look up spells | `ludic vocab --index` | Found `VOC-015` vehicle handling, but it is still in the old format: no decisions to make, no versions to try. Racing is one of the most-requested genres, and its key spell is thin. |
| Create the project | `ludic new --template web-canvas --genre racing` | **Friction:** there is no racing or behind-the-car template. `web-canvas` is a platformer, and all of it was replaced. |
| Build | rules, game, sim, tuning, drive | A pseudo-3D night road with traffic, roadside crashes, checkpoints and a clock. All graphics are drawn in code. Three versions differ in camera and speed (classic chase / low and leaning / high and heavy), chosen so the creator can tell them apart within seconds. |
| Bots | `ludic play-bots --variant A/B/C` | **Friction:** the search bot found no win in 20 s on any version; a 50-second race is too long for its search. A lane-picking bot written in `sim.mjs` won 20/20 on A and B and 18/20 on C. |
| Play | `ludic play` with that bot's driving as steps | **Helped:** the pictures caught a lamp glow with hard square edges, a dark car lost against the road, the speedometer hidden under Ludic's own overlay, too little traffic, and a car that filled the screen on the low camera. All fixed. |
| Studio, real keys | clicking slots and pressing keys in the Browser pane | Found and fixed the focus bug above. The game also now says when it can't hear keys, pauses on P or Esc, and never restarts by itself. |
| Studio, number keys | pressing 3 with the game focused | **Bug, fixed:** the runtime's own 1/2/3 handler switched the game to variant C while Studio still showed #1 and the file said the other variant. A vote would have gone to the wrong version. Inside Studio's frame, the runtime now passes 1/2/3 up to Studio (`postMessage`), and Studio switches the slot. Checked: after pressing 3, Studio, the game and the tuning file all agree. |
| Fairness between versions | the `sim.mjs` bots, careful and careless | The versions differ in top speed, so a careful driver had 28, 32 and 19 seconds to spare. Each version now gets its own starting clock, and all three finish with about 28 seconds to spare. |
| Win, lose, restart | `ludic play` | Looked at the FINISH and TIME UP screens, and Enter starting a new countdown. |

### 2026-12-18 — The creator plays Neon Mile

**Verdict:** "#1 felt best", and "i didn't like the sea sick feeling of the screen rotating so much". The two versions that leaned the screen into turns put the creator off. The classic chase camera, with no lean, is now the default, and screen roll is gone from every version. The dislike is saved as taste, waiting for the creator's confirmation.

- **Friction:** Studio reshuffles the blind order on every reload, and the creator reloaded, so which version "#1" meant had to be inferred. Studio's play records showed a player-started run only on the version with no lean, which matches the complaint. Studio should keep the blind order for the length of a flight, or record the pick itself.
- **Taste worth keeping:** a camera effect that seemed exciting on paper (leaning into turns) is one this creator dislikes. That's the kind of thing only a person's play can find.

### 2026-12-18 — Round two: what a hit feels like

The creator likes the handling, but not "how the car reacts to hitting other cars and the side of the road". The first build teleported the car back behind traffic and stopped it dead at roadside objects. Round two keeps the handling and camera fixed and varies only the hit reaction, with `collisionStyle` 1/2/3: glance off and keep most of your speed, a solid shove that knocks both cars aside, or a spin-out. Nothing teleports and nothing stops dead in any of them.

- **Bots helped again:** a careless bot ground against the same car 66 times a lap in the glance version (it kept steering back behind it), and the spin-out first bled the car to 0 mph, which is the same "stops dead" feeling the creator disliked. The second was fixed; the first is a bot habit a person wouldn't repeat.
- **Pictures helped:** one picture of each version mid-hit confirmed they look different: scraping alongside with sparks, the other car knocked aside, and a spin.

**Creator verdict on round two:** #1 (glance) felt best, "but with some caveats". Then he wrote the rules himself: glancing when you don't hit square; a square hit leaves you at the speed of what you hit ("you hit a car going 80 while you're going 120, you slow to 80 with some slight wiggle"); a square hit on a light pole stops you dead; and the edge should drag "like you're hitting those rumble strips on a highway", worse the longer you're on it. He called the collision engine "critical".

- **The lesson for Ludic:** the blind flight did its job. It got him to say what he wanted in his own words, and those words were precise enough to become tests. The tests (`collision.test.mjs` in the game) are his sentences: 120 into 80 ends at 80; a square pole hit stops you, and you can steer off it; the edge loss at 2 s is bigger than at 0.2 s. Ludic has no place for creator-written rules like this to live and be checked. A "rules the creator stated" file that turns into tests would fit Ludic's own principles.
- **Gaps the new rules exposed in the first model:** riding a bumper re-fired a hit every 600 ms; you could steer sideways through a car alongside you; wandering traffic could change lanes into you; and roadside things were only checked in the current segment, which faster cars would tunnel through. All fixed and tested.
- **Round three** varies only what he left open: how hard the edge bites (A gentle, B medium, C harsh).

**The creator's bigger finding:** "There are a ton of open source models that do this." Ludic had its agent write collision code from scratch, and never asked where the game would be played, though "killer graphics" and wheel shots point to real 3D rather than the 2D road the toy fakes. His rules: favor proven prebuilt engines even if they need tweaking; be opinionated about which one, with an opt-out; and "we never want to do anything where a person can't profit from their game". This became `LUDIC-M20` (Proven Tools): a where-will-people-play-it question at the start, a profit rule for licenses, a free-first rule for paid tools, and a checked catalog for physics and vehicles. The concept playbook and the skill now point to it. He is unsure whether the arcade rule (you end at the other car's speed) or plain momentum (equal-mass 120 into 80, both end near 100) feels better, which is a good future blind round.

**Two more Studio fixes the creator asked for:**
- **Pop out had no way back.** In a browser that opens links in the same tab, Pop out replaced Studio with the game, and only a reload got Studio back. Studio now opens the game with `?studio=<its address>`, and the runtime's Ludic Lab panel shows a "← Studio" button, but only for a local address. Checked: Pop out, then "← Studio", lands back in Studio with the same slot selected.
- **A reload reshuffled the blind order.** Studio now keeps the order, which slots were played, and the flight id in `localStorage`, keyed by the game and its variants. New variants start a new flight, and a vote clears the old one. Checked: slot #2 was the same variant before and after two reloads.

### 2026-12-18 — Neon Mile 3D: a proven engine under the creator's rules

The creator chose the browser, and approved a staged damage plan from his own diagram: a solid (rigid-body) car with damage zones, not soft-body physics. The engine front loses power, the suspension pulls the steering, the wheels lose grip, and the side panels and rear only dent. The new toy (`~/LudicGames/neon-mile-3d`) uses three.js (MIT) to draw and Rapier's deterministic build (Apache-2.0) for every contact, copied into `vendor/` with their licences. Ludic's rules on top decide what a contact means. The decision is recorded in the game (`DEC-001`).

- **The engine did the creator's rule for free.** Traffic moved by the rules (kinematic), no bounce and low friction: a square hit leaves you at the other car's speed (155 into 53 mph, the car's speed), and a square pole hit stops you dead. No hand-written collision code.
- **A plain box broke "glancing when not square".** Rapier's boxes meet face to face even with 25 cm of overlap, so a corner clip stopped you like a square hit. Cutting the corners back at a shallow angle made clips glance off (about 95% of speed kept, knocked aside), and a real overlap still hits square. The catalog should say this: a stock collider shape is part of the feel.
- **Hit strength without force units:** the hit is how much the solver changed the car's velocity in that step. A "crash" is one that took forward speed away, so a fast glance is a hit, not a crash.
- **The same physics in Node and the browser.** Bots, tests and pictures run the real Rapier world. Once the defaults in the rules matched the tuning file, the browser and Node hit the same car on the same frame (514).
- **Pictures caught three things the tests could not.** The road's triangles faced down, so it was invisible. The camera only caught up when drawn, so in bot pictures the car disappeared. And front damage can't be seen from a chase camera, so the hood now buckles up and pieces fly off.
- **Studio friction:** the game's 960×540 page was taller than Studio's frame, which cut off the clock and the speed. The page now scales to fit. Ludic's web starters should do the same. Studio swaps a new version into the running race without a reload, so the clock carried over between slots; the game now goes back to its start screen when the version changes. An Enter pressed the instant after the first switch was lost while the game reloaded; one pressed 3 seconds later always worked, and the page now says "Starting the engine…" while it loads.
- **A second review caught two damage bugs the first tests missed.** The hit point was read from one contact point, a corner of the contact patch, so a dead-centre rear-end bent one side's suspension ("Pulls left"); it now averages every point. And sliding along one car fired three hits that together cost more than a head-on crash; one pass along an object is now one hit, and a knock sideways counts for 0.6 of lost speed, so a clip costs about a third of a square hit ($14k against $45k). Both are tests now.
- **Checked in Studio by hand:** each of the three slots starts and runs; held gas reaches 103 mph in 3 seconds, matching the bots, so the live loop is at full speed.
- **The blind round:** only what damage does varies. A: it changes how the car drives, capped at 75% power and grip. B: it only costs the payout (the buyer pays less for a damaged car). C: both, with half the handling cost. The collision rule stays the creator's; the momentum rule is a later round.
- **Bots:** a careful driver wins all three every time with about 16 s spare. A clumsy driver wins A 5 of 12, B 12 of 12 and C 12 of 12. That is the real difference he is judging, not a fairness bug.
- **First real gap:** the spellbook had nothing for vehicle damage zones. It is logged with the new gap command as `GAP-B5144A`, waiting for the creator to send it.
