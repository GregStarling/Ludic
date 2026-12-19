# Helping someone create a game world

Use for `/ludic world`, a creator's request for a striking world, an image they want to turn into a playable place, or an existing level that feels generic. Use the requested medium. Beautiful can mean sparse, handmade, flat, dense or realistic.

**Read first:** run `ludic taste` and follow what it prints (`LUDIC-M11`).

## Find the part that matters

1. For a new game follow Discovery (`handbook/lifecycle/S01-discovery.md`, `LUDIC-S01`) on taste and platform before pitching or building. Honor a decline. For an existing game check its vision, direction, protected choices, current camera and target device. Never put private taste entries in a prompt.
2. Distinguish a request for a **prompt**, **advice**, **review** or **build**. Only a build or authorized improvement changes game files. Drafting stays read-only until the creator says to run it. Keep audits read-only, including in a game without Ludic.
3. Read the opening of scene direction (`handbook/methods/scene-direction.md`, `LUDIC-M21`). Use the creator's images if supplied. Identify what draws the eye, one scale cue and a physical detail worth carrying into play. Distinguish visible properties from guesses about how a frame was made.
4. Run `ludic prompt "<their brief>" --scene world --json` with known platform and project context. Use `--mode diagnose` for a complaint or `--mode audit` for a review. Check suggestions by meaning. `ludic prompt --scene list` gives a small index. Choose up to two `--target` keys or use `--target none` for their own material. Never require the creator to choose IDs or a rendering stack.
5. **Say what they will do and what they will see** in two sentences. Give a concrete, changeable suggestion for the biggest open decision. Ask only if their answer changes the direction. For example, “I’d let you hear the harbor through a shuttered market before the street opens onto the water. Should that first glimpse feel like arriving home or finding a way out?” Skip the question when the brief already tells you.
6. For a draft, write one ready-to-use prompt in the creator's language. Adapt the proposed event to their game. Drop irrelevant suggestions. Include the test and any stated work budget. Offer to run it. For advice or diagnosis give the cheapest telling experiment and the evidence needed to decide. Stop there.

## During authorized work

- For a new project where 3D space matters, use an appropriate renderer and the runtime bridge (`runtime/README.md`). Existing projects keep their stack. Start a baseline and checkpoint before changes. Use only authorized tooling, exposure of files and spending.
- Build a short playable route at the intended scale. Give the key stretch its defining silhouette, light, surfaces, motion and sound. Keep untested areas cheap. Follow the browser guidance in `LUDIC-M21` on detail and device checks. Give the creator an early local link and controls.
- If the creator gave you a journey, preserve the order and drop competing story suggestions. Follow “Can you tell what you found?” in `LUDIC-M21`. Reach the stops with controls. Compare neighboring places with labels covered, check which one responds and revisit the weakest stop. Keep posed studies separate from evidence of play.
- Follow taste and options (`handbook/methods/taste.md`, `LUDIC-M11`) for different directions. Inspect each actual view. Recommend one or none with `ludic options-recommend`. If an already chosen direction needs refinement, isolate a single change and compare matched takes using visual comparison (`handbook/methods/visual-comparison.md`, `LUDIC-M17`). Honor requested stops for feedback.
- Try the close view, reverse, fastest turn, bad angle and a miss with recovery. Inspect pictures and full-speed play. Improve the most distracting failure and repeat the same run. Under load protect the action and defining visual cue. State what ran, what you saw, what you measured and what you could not check.
- Keep the creator's choice, one rule to carry forward and the rejected approach in existing project records when authorized. Use the vertical slice (`handbook/methods/vertical-slice.md`, `LUDIC-M16`) before multiplying a district. Never infer a person's choice or enjoyment from a capture.
