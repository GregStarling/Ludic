---
id: LUDIC-M12
title: Play Data and Testers' Privacy
category: method
license: CC-BY-4.0
stages: [4, 5, 6, 7, 8, 9]
summary: What the numbers of a playtest mean, what they leave out, and how testers stay unnamed and can have their data deleted.
---

# Play Data and Testers' Privacy (`LUDIC-M12`)

## Reading Play Data

*Epistemic status: Ludic's own counting rules, chosen so that a number measures the player and not the game.*

Each `attempt_start` says why it started: `first`, `player` (the player chose to start again), `auto` (the game restarted by itself), `program`, or `switch` (Studio switched to another version of a blind flight, [`LUDIC-M06`](ludic-workbench.md)). A `switch` is never a retry or a choice to play again, and the attempt it cut short does not count as one that ended. Play data from older games does not say.

- **An attempt counts when it was played:** the player acted in it at least once. An attempt that the game started and nobody touched, such as the automatic restart after the last death, is left out of every number.
- **Voluntary replay** is the share of sessions in which the player started a played attempt themselves. An automatic restart never counts. When a session's restarts do not say why they started, its answer is "unknown", and unknown is never read as a yes.
- **Retry time** is measured only after a failure, from the moment the player could act again: after a death when they restart themselves, after the game's restart when it restarts for them. The game's own restart delay and the time after a win are not part of it. Both kinds are also reported apart.
- **Completion rate** is wins divided by played attempts that ended. A session's last attempt has no end when the player stopped during it or is still playing, so it is left out of the completion rate. It still counts as playing again.

### Blind A/B votes

A tester plays two variants without knowing which is which and says which they preferred. Ludic counts the votes like this:

- The votes of all recorded human playtests of the project are added up, so each tester can send their own file.
- Each tester has one vote per pair of variants: the latest.
- Votes count together only when both variants had the same values. Ludic compares the values that each session recorded for the two variants at the vote. Only the votes made with the values of the latest vote count, and the result says how many were left out. Votes from games that did not record their values count together with each other, not with votes whose values are known.
- Only votes of play that a person confirmed can name a winner. A confirmation is the time that the game recorded when the tester answered its question.
- A winner is named only when the votes show one (`winnerOf` in `src/odds.mjs`, both directions, 5%). Until then the result says "no winner", with the plausible range of the leading variant's share and the fewest further votes that could show a winner if all of them agreed.
- Each result says how often each variant was shown first. A test whose order was not random is shown but names no winner.
- `ludic tuning-promote` cites all votes about the latest pair with the variant in its decision, and says so when they showed no winner or a different one. Playtest records in `ludic/STATE.json` keep each vote with the tester's generated ID, so this works without the archived play data. Records made before that need their archived play data; without it, their votes are left out, and the decision names them.

## Testers' Privacy

*Epistemic status: Ludic's own rules for the play data it handles. They are not legal advice.*

- **No names.** A tester is a generated ID such as `P-7K3QX9`, kept on the tester's device. When older play data holds names, `ludic playtest-ingest` replaces each name with an ID that stays the same within the project, and says so. The key that makes these IDs stays in `ludic/playtests/`.
- **Asked first.** On any computer but the maker's own, the game asks before it sends or saves anything. In the web bridge that means every address except `localhost`; in an engine it means every build that runs outside the editor. On the maker's own computer, play is recorded at once as `unverified`, because the maker usually plays there. When a tester sits down at that computer, press "Who is playing?" before they begin.
- **A refusal counts.** "Do not record my play" stops the recording and deletes what this run recorded, in the game and in Studio. If Studio is not running, the web bridge keeps asking, also the next time the game is opened there. No questions follow.
- **Typed answers stay as written.** Testers may type names or other personal details into them, so read them before sharing.
- **Play data stays on the maker's computer.** Ludic writes a `.gitignore` into `ludic/playtests/` and `ludic/moments/`, so Git leaves them out. The project's own `.gitignore` is not changed. Playtest records in `ludic/STATE.json` keep the numbers, so cite a record such as `PT-001` rather than an archived file. `ludic check` warns when a criterion cites a file that Git leaves out.
- **Deleting.** To delete a tester's data, first close the tester's game and stop Studio, because Studio keeps live play in memory and writes it again. Then search `ludic/playtests/` and `ludic/moments/` for their ID. Delete the files found in the first, and in the second the whole folder of each session found, because the pictures beside a file do not hold the ID. Then search `ludic/STATE.json` and `ludic/PLAYTESTS.md` for it and take out the lines that hold it. Tests of the bar for great keep it in `ludic/BAR.json`, which may not be edited by hand: `ludic bar-forget CODE` takes it out there. Files that were committed before these rules came stay in Git's history until it is rewritten.

### The consent note

Games show this note with the question. Fill in the code:

> This test version records how you play: when you start, act, fail and win, where you pause, what you answer, how smoothly the game runs, and pictures of the game at some of those moments. It does not ask for your name. You are known by a code, **[code]**, which stays on this device. The people who asked you to test get this data, to improve the game. To have it deleted, give them your code. You can stop at any time by closing the game.

### Releases

A release that can send or save player data needs a **privacy declaration**. `ludic release-check` asks for it when it finds Ludic's play data or a known analytics or crash-report service, and notes other ways the game sends data, which it cannot judge ([how](build-and-release.md#checking-a-finished-build)). A person makes it with `ludic privacy-declare --collects TEXT --sent-to TEXT --delete TEXT`, which saves `ludic/PRIVACY.json` with their name and the date: what the game collects, where it goes, and how a player has it deleted. Stores and laws may ask for more, such as a privacy policy page. The declaration is the place to start it from, not a replacement.
