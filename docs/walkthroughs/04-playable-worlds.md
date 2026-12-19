# From “a beautiful browser world” to the first playable street

You can start with one sentence.

> I want a beautiful harbor town to explore in a browser. I want to hear the boats before I see them.

You can also call `/ludic world` with a reference image or a place that already runs. Say whether you want ideas, a prompt, a review or a build. This walkthrough illustrates a design and its proposed tests. It makes no performance or playtest claims.

## What a creator should hear

For a new game, Ludic starts with the games you like and dislike, why, and where you want people to play. You can decline the taste questions. You need no graphics vocabulary.

A useful first suggestion might be “Walk through a shuttered fish market at dawn. A chain knocks behind the stalls, and when you round the ice cart the whole harbor opens up just as a ferry crosses the sun.”

A single choice changes the design. If the creator wants to feel **at home**, familiar voices drift through the shutters and the baker lifts a blind as the player returns. If they want to feel **stranded**, the last ferry is pulling away and the same blind comes down. The player can investigate either way. The light and sound now have a job.

## What the builder should deliver first

Make a local, controllable stretch of street with a quick restart. Explain the controls. The first turn should already show the visual ambition of the game. Keep distant streets cheap while testing it.

| Where to stand | What makes the place specific | What would send it back for another pass |
| --- | --- | --- |
| At the market entrance | Two polished wheel tracks bend around the cart. Light leaks under the shutters. A moving shadow crosses the gap. | The opening is a row of evenly spaced boxes, or the route vanishes with the sound muted. |
| At the turn | Dark awning overhead, sling and pulley at arm's length, a bright strip of water between hulls, a tiny pilot boat for scale. | The foreground hides the exit or the reflected boat slides when the player steps sideways. |
| Back at the cart | The wake hits the steps, wet boards catch a moving stripe of light and the shop has changed. | The return view is an empty backdrop or the animation only works from the starting camera. |

Show the strongest tested version with the actual view, what failed and what remains unverified. A useful steer is *“Keep the water close, but let me see the ferry a moment later.”* Change only the reveal. Replay from the same start. If hiding the boat also hides the exit, keep the earlier version or revise the sightline. Try backing up and taking the wrong turn. Compare cold and warm performance on the intended browser, including a narrow window.

## Try the prompt engine

These read-only commands work from the Ludic repository. The first one needs no flags. Add `--dir /path/to/game` to include the project's engine, stage, intent and existing slice.

```sh
node bin/ludic.mjs prompt "I want a beautiful harbor town to explore in a browser"
node bin/ludic.mjs prompt "My harbor town looks like boxes" --mode diagnose
node bin/ludic.mjs prompt "Review my harbor from the market turn" --scene world --mode audit --target harbor
node bin/ludic.mjs prompt "Let me hear the boats before I see them" --scene world --platform browser --target harbor,street --minutes 90
node bin/ludic.mjs prompt --scene list
```

- **Bring your own image.** Use `--target none` and describe what you want to keep. Give the image to the agent doing the review. The CLI works from text and never uploads images or downloads examples.
- **Pick a property.** Try `--target racing` for legibility through rain and glare, `--target swing` for a readable silhouette at speed, or `--target pool` for sunlight reaching a shaded wall. A second target is optional. Drop anything that competes with the player action.
- **Choose a task.** Use `--scene scout` to explore possible settings, `--scene world` for playable space, `--scene camera` to isolate framing or `--scene critique` for review. Try `--scene off` to return to ordinary vocabulary prompts. A time budget applies to work and review independently of a shot's length.
- **Use the same tools from an agent.** `ludic_prompt` and `ludic_vocab` with `as_prompt: true` accept `scene`, `target`, `platform` and `minutes`. With `--json` the CLI returns the same prompt, reference credits, proposed tests and any applicable project guardrails. `scene: "list"` returns the index.

The Director can refine the draft in conversation. The prompt command itself only prints text. When a build is authorized, an existing game keeps its renderer. For a new 3D web game, choose the [rendering tools](../../handbook/tools/rendering-effects.md) and connect the [web bridge](../../runtime/README.md) to the actual camera and controls. `ludic init --progressive --platform browser --engine web` initializes the design records. The bundled 2D browser toy templates serve other kinds of prototypes.

For the full process see [scene direction](../../handbook/methods/scene-direction.md), the [reference atlas](../../handbook/methods/scene-targets.md) and [how to compare two takes](03-motion-sketches-and-comparisons.md).
