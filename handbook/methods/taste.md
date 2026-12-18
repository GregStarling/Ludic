---
id: LUDIC-M11
title: Taste and Options
category: method
license: CC-BY-4.0
stages: [1, 2, 3, 4, 5, 6, 7, 8, 9]
summary: Record what the owner of a project likes in their own words, read it before making anything, test whether an agent can predict it, and filter several versions before showing one.
---

# Taste and Options (`LUDIC-M11`)

Many choices in a game have no right answer. How heavy a jump feels, how dark a cave is and how long a boss takes are matters of taste, and the taste that counts is that of the person who owns the game. An agent that does not know this taste offers the same rejected ideas again in every project.

This chapter covers three things: a file that remembers the person's taste, a test that shows whether an agent can predict it, and a way for the agent to reject its own weak work first.

Taste is not evidence that a game is good. One person liking it says nothing about other players (`LUDIC-P11`). In an audit, a critique or a playtest, use the taste file for what you suggest, and never for scores or findings.

## The Taste File

There is one file per person, for all their games: `~/.ludic/taste.json`, or the file that `LUDIC_TASTE` names. It is private. Ludic refuses to use a taste file inside a game project, and never copies the person's words into one. The options commands refuse text that repeats an entry, or six of its words in a row. Ludic cannot check what agents write elsewhere, such as decisions, the backlog or the handoff, so never quote an entry there either. The records of a project name an entry only by its ID.

`ludic taste` prints it. Strong dislikes come first, however old they are, then the strongest and newest entries. When not all entries fit, it says how many were left out and how many of those say no to something. Run it before you make or choose anything that is judged by feel or look.

| Kind | What it remembers |
| :--- | :--- |
| `vote` | A blind vote between two versions, with the values that differed |
| `liked`, `disliked` | An example and the reason |
| `rejected-build` | A build that the person turned down, and why |
| `overruled` | What the agent offered, what the person chose instead, and why |

Each entry has an ID, a date, what it is about (such as feel, look, sound, pacing or difficulty), the person's exact words, where it came from, and traits. A trait is a short name for a quality with a direction: `less floaty jumps`, `more silence`.

**How to use an entry:**

- An entry that says no to something rules it out. Do not offer it again under another name.
- An entry with "only when" counts only there.
- When no entry covers a choice, say so. A new idea is welcome, and a gap in the file is not a yes.
- The newest entry is not automatically the right one. Ludic keeps contradictions out of the file, as described below.

## Only the Person Adds to It

An agent may write down what the person said, with `ludic taste-add`. It then waits, and nobody may use it until the person confirms it in **Ludic Studio** (or in a terminal with `ludic taste-confirm`). There they see the words, the traits and the strength that will be saved in their name. Picking a winner in Studio's Blind Tasting Flight confirms and saves the taste entry in one step.

- Copy their words exactly. Never write a reason they did not give. If they gave none, ask.
- A guess about their taste is not an entry, however likely it is.
- Name traits with words that the file uses already, so that contradictions are found.

**Blind votes** come from play data: `ludic taste-votes`. The person says once which player ID is theirs. After that, their votes are added without another question, because they were already cast by hand. Votes by other players never count as their taste. A vote never replaces an entry that is newer than the vote: it is not saved, and Ludic says so. Of several votes about the same two versions, only the newest becomes an entry. When a newer vote contradicts an earlier entry, `--holds new` asks the person first and lists each vote with the entries it replaces. `--holds each --when TEXT --old-when TEXT` answers for one vote at a time.

**Every time the person overrules a choice**, record it with `--kind overruled`, with what was offered, what they chose and why. This is the most useful kind, because it shows where an agent was wrong.

**Contradictions.** When a new entry says the opposite of one that counts, nothing is saved. Ludic shows both. Ask the person: does the new one replace the old one, does the old one still hold, or does each apply in its own case? Never answer this yourself. Ludic compares traits word by word, so it can miss a contradiction in other words. When you see one, name it with `--against ID`.

**The question shows what the answer changes.** Before the person confirms an entry, an edit, a removal or votes, Ludic shows every entry that the answer replaces or limits. For a new entry it also shows entries that share a word with it, in any topic, and the five strongest about its topic. When the answer makes a passed prediction test old, the question says that agents will ask again.

**Changing and removing.** The person can edit or remove any entry, with `ludic taste-edit` and `ludic taste-remove`. A removed entry is deleted, and only its ID is kept. Anything that rested on it has to be judged again.

## Can the Agent Predict It?

Reading a taste file does not prove that an agent understands it. The prediction test does—either through **Continuous Blind Tasting Calibration** in Ludic Studio (where the agent silently commits a hashed prediction before each blind Tasting Flight pick and Ludic scores hit rate per topic with exact binomial significance) or through an explicit CLI test:

1. **Fix the test first.** `ludic taste-test --pairs 12` saves the number of pairs and the hits that are needed. Both stay as they are. The bar is the number of hits that pure guessing reaches less than once in 20 tests: 10 of 12, or 15 of 20. Fewer than 5 pairs can show nothing, so Ludic refuses them.
2. **Add all pairs that nobody has chosen between yet,** with `ludic taste-pair`. Use real choices from the game. Make some of them hard, since an obvious choice tests nothing. Ludic decides by lot which one is called 1. The person cannot pick until the test has all its pairs, so no pair can be made to fit earlier picks.
3. **Guess before the person picks.** `ludic taste-guess` locks the guess. It cannot be changed, and a guess after the pick is refused. The guess with the taste file is made by the agent that takes the test; Ludic refuses one that names another agent. Do not tell the person what you guessed.
4. **The person picks,** in Studio's Blind Tasting Flight, a blind vote in the game, or `ludic taste-pick` in a terminal.

**Pairs whose answer was known.** If an entry that the person confirmed answers a pair before the guess, take the pair out with `ludic taste-pair --drop ID` and add another. An entry that only waits is not enough: the person confirms it first with `ludic taste-confirm`. If a blind vote shows that the person chose before the guess was locked, Ludic takes the pair out itself and refuses later picks for it. A vote cast before the test had all its pairs takes its pair out too. A pair added later in place of another does not change that time, so votes cast since still count. Pairs that were taken out stay on record with the reason, and the result says how many.

`ludic taste` then says in one line what follows:

| Result of the newest test | What the agent does with taste questions |
| :--- | :--- |
| Passed, and not old | It may decide small ones itself, about each topic that had at least 3 pairs and at least the test's share of right guesses (the hits needed divided by the pairs). About other topics it asks |
| Failed, unfinished, given up, old, or no test | It asks |

A question is **small** when the answer can be undone in minutes, changes no direction that the person has set, and contradicts no entry. Everything else goes to the person, also after a passed test. Tell them afterwards what you decided.

**A result gets old** after 90 days, or as soon as an entry from before the test is edited, replaced or removed. People's taste moves with what they play, and agents are replaced by newer ones. A changed entry means that the file which passed the test no longer exists. New entries alone do not make a result old. A result counts only for the agent that took the test, so another model has to take its own.

All results are kept. Repeating a test until it passes by luck proves nothing, so each failed or given-up test of the last 90 days halves the chance of luck that the next one allows. Its bar is higher, or it needs more pairs.

**Does the file help?** Start the test with `--compare`. A second agent that has not read the taste file then guesses the same pairs, with `--run without`. Its guesses are kept apart. If it does as well as the first agent or better, the choices were obvious or the file says too little, and the test does not pass: choices that need no taste file prove nothing about taste. The line from `ludic taste` says so.

## Several Versions Before One Recommendation

The first idea is rarely the best one, and a person who has to look at every weak version stops looking closely. For work that is judged by feel or look, make several versions, look at each, and show only the best. `ludic/options/` keeps the record.

1. **Start a set:** `ludic options-new` with the question. It needs at least 3 different versions, or the number given with `--at-least`.
2. **Add versions that differ in idea,** not only in strength. Versions with the same values or the same files count as one. Ask whether a player could tell them apart.
3. **Look at or play each one.** Write what you saw, and name what shows it. For look and interface, that is a picture, a video or a capture of the version, a play result or a build. Feel cannot be judged from source code, so for feel, controls, camera, pacing and difficulty it has to come from playing: a capture or moment in `ludic/`, a play result or a build.
4. **Reject the weak ones** with a reason, and with what the reason rests on: an entry in the taste file, a handbook ID, a picture, recording or play result in the project, or a reference that the project names. A picture of the version itself, or one of its own files, is no such ground: it shows what was made, not what it falls short of. A planning note or a data file is not a ground.
5. **Recommend one, or none,** and say why in one sentence. "None of them is good enough" is a normal result. It is better than the least bad version. Say what was missing, and make new ones.

Ludic refuses a recommendation when a version was never looked at, when the chosen one was rejected or has changed since, or when there are too few different versions. Rejected versions and their reasons stay in the record, so nobody builds them again.

Pass on what `ludic options-recommend` (or `ludic options ID`) prints, as it is: the recommended version, its picture, why, what was not checked, how to choose it and how to see the rest. Do not describe the other versions.

When the person chooses another one, that is an overruled choice, and `ludic options-choose` saves it as one. If the chosen version was rejected because of a taste entry, the question names that entry, and the person says which one holds. When the entry still holds and the agent only applied it wrongly, they answer `--holds both`: the entry stays as it is, and the version records that it was applied wrongly. When what they say also contradicts other entries, `--holds both,new` or `--holds both,each` answers for those. If they choose again later, the earlier choice stays in the record. The question shows the taste entry from the earlier choice; it keeps counting until they remove it.
