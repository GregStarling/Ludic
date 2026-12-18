---
id: LUDIC-M10
title: The Bar for Great
category: method
license: CC-BY-4.0
stages: [2, 3, 4, 7, 8, 9]
summary: Write down before building what players must do for the game to count as great, test it with players, and let the result decide about full production and release.
---

# The Bar for Great (`LUDIC-M10`)

After months of work, every maker finds reasons why a weak result is good enough. So write down what "great" means before you build, and let players decide later.

`ludic bar` shows the bar, the tests and the next step at any time. If you remember one command, remember that one. The record is `ludic/BAR.json`.

## Contents

- [What to write](#what-to-write)
- [When it is needed](#when-it-is-needed)
- [Player comparison](#player-comparison)
- [Return visits](#return-visits)
- [Remembered moment](#remembered-moment)
- [Results, and going on against the bar](#results-and-going-on-against-the-bar)
- [Changing the bar](#changing-the-bar)
- [What few players can and cannot show](#what-few-players-can-and-cannot-show)
- [What Ludic cannot see](#what-ludic-cannot-see)

## What to write

Write the bar before leaving Stage 4 (Toy → Loop graduation). Entering Stage 5 is refused without it—giving Stage 4 toys room for happy accidents ([`LUDIC-P10`](../principles/P10-happy-accidents.md)) before committing to a full game loop.

```
ludic bar-set --audience "People who play one short puzzle in the evening" \
  --peak "Two waves meet and lift the sleeping koi over the barrier" \
  --words "koi, waves, lift, barrier" \
  --against "the published game your players would play instead" \
  --rewards none \
  --comparison "12 players, 15 minutes, pass 7, stop 3" \
  --returns "12 players, 7 days, pass 4, stop 1" \
  --moment "12 players, pass 6, stop 2"
```

- **Audience:** who the game is for. The test players come from this group.
- **Peak moment:** the moment that players should still talk about the next day ([`LUDIC-P01`](../principles/P01-peak-experience.md)).
- **Words:** at least four words that a player who remembers the moment would use. Choose the words of players, not of designers.
- **Against:** one published game that your players could play instead. Choose a good one that is close to yours. An easy opponent tells you nothing.
- **Rewards:** what the game gives for coming back, such as streaks, login gifts or daily limits. Write `none` if it gives nothing.
- **Numbers:** how many players are tested, and how many must do it for a pass. `stop` is the number at which you would give up on the game as it is. Everything in between means: change the game and test again.

The numbers above are starting points, not research. Decide your own. `ludic bar-set` tells you how much they can show.

`ludic bar` prints an example to change. Ludic refuses it while the audience, the peak moment, the words or the published game still hold its text.

A `lightweight` project needs the comparison and the moment with at least 5 players each. Return visits are optional there. Other projects need all three parts with at least 8 players each.

## When it is needed

| Step | What is needed |
| :--- | :--- |
| Entering Stage 5 (Toy → Loop) | A written bar |
| Entering Stage 8 | A recorded pass for every part of the bar |
| Completing the release review (`S09-C4`), or leaving it out | The same, from after the last time the project went back to Stage 7 or earlier |

A project that was already past Stage 4 when it met this rule keeps its stage and can go on working there. `ludic status` and `ludic check` say that the bar is missing, and the next step in the table asks for it. Write it before you test. The record keeps the stage in which it was first written, because a bar that is written late is easier to fit to the game.

Start the tests with `ludic bar-test`, or one at a time with `ludic bar-test comparison`. That fixes the version of the bar and the number of players. Play from before that moment does not count.

## Player comparison

Each player plays both games, yours and the published one. Then they say which of the two they would keep playing.

1. `ludic bar-test comparison` plans the players. It gives each one an ID and says which game comes first. Half of them start with your game, because the order changes what people prefer. Keep to the order.
2. Choose people from your audience who do not know you or anyone else who made the game. People who know you are kind to you.
3. Give both games the same time, at least the planned minutes. Do not say which one is yours. Do not help in one game more than in the other.
4. Ask: "Which of the two would you keep playing? Why?" and "Had you played the other game before?"
5. Save the answer with `ludic bar-player <ID> --keeps ours|theirs|neither --why "their words" --knew yes|no --knows-maker no --minutes 15`. `--minutes` is the time with each game. An answer is refused when the two times differed or were shorter than planned. Write no names.

Before a person records the result, Ludic lists each player with the order, the time, the choice, the reason and whether they knew the published game. A replaced answer is shown with the old choice and the reason for the change.

The result is also shown separately for players who had played the published game before and for those who had not. Somebody who already loves it is hard to win over, and somebody who is tired of it is easy to win over. When the two groups differ a lot, say so whenever you report the result.

## Return visits

Coming back without being asked is the clearest sign that a game pulls.

- Give new players a build for testers and do not remind them. The bridge files in `runtime/` send a `visit` event with the number of the visit, the days since the last one, and the player's answer to whether they came by themselves.
- Read in the play data with `ludic playtest-ingest <file>`.
- Only a return on a later day that the player answered with "own" counts. A return after a reminder does not count. A return without an answer does not count either, because nobody knows.
- A player who came back after a reminder counts as reminded, also when they came back on their own later.
- Each player has the planned number of days to come back. Until then the result stays open.
- A game that rewards coming back cannot be tested this way, because players may return for the reward. Make a test build without the rewards, and say so with `ludic bar-set --rewards none --reason "The test build has the streak switched off"`.

Ludic does not know the player's time zone, so it counts hours and not dates. The game counts the days on the player's own calendar and sends them as the days since the last visit. These rules work in every time zone:

- **Time limit:** a return counts when it starts less than (days + 1) × 24 hours after the player's first session. With 7 days, a player who first played on a Monday morning has until the Tuesday morning eight days later, so a return on the evening of the next Monday, seven days later, counts.
- **Fit:** the time since the player's session before must fit the days that the game counted. It must be at least 6 hours, and at least (N − 1) × 24 hours minus one hour when the game says N days. A return that does not fit is left out, and `ludic bar` says how many. Check the clock of the device, or whether the play data is real.

## Remembered moment

At the end of a session the game asks what stood out. Do not mention the moment before that.

Ludic compares each answer with the words of the bar:

- **match:** two or more different words of the bar. "When the waves lifted the fish" matches.
- **miss:** none of them.
- **unclear:** one word, an empty answer, or a word that may turn the meaning around: a negation such as "not", "never" or "didn't" (also written "didnt"), a complaint such as "boring", or the question word "why". Unclear does not count as a match. Words that only end in "nt", such as "moment", "went" or "want", are not negations.

This is only word matching. A player can describe the moment in other words, or use the words and mean something else. So a person reads every answer before recording the result, and can correct one with `ludic bar-player <ID> --class match|miss|unclear`. The record keeps both the first class and the correction.

## Results, and going on against the bar

`ludic bar-result comparison` (or `returns`, or `moment`) ends a test. Ludic shows what it counted, and a person confirms it in Ludic Studio (or in a terminal window). A recorded result is not changed afterwards. The newest test of each part decides, so a new test replaces an older pass as soon as it starts.

- **pass:** the planned number of players did it.
- **change:** improve the game, then test again with new players.
- **stop:** too few players chose the game, came back or remembered its moment. Going on as before is not recommended.
- **inconclusive:** fewer players than planned. This never counts as a pass, whatever the players said.

A score never passes a part of the bar, however high it is and whoever gave it.

After a change or a stop, the game should change before the next test of that part. Ludic compares the game files and the tuning with those of the test that missed. When they are the same, or Ludic cannot compare them, a new test of that part needs `ludic bar-test <part> --reason "..."`, and a person confirms it in a terminal window. An inconclusive test in between does not reset this. An inconclusive test that could no longer have passed, even if every missing player had chosen your game, counts as a miss. Notes (`.txt`, `.md`, `.rtf`, `.doc`, `.docx`, `.pdf`) that no game file names are not part of the game. Such files count as game data when they sit in a folder that games load data from (`Assets`, `Resources`, `StreamingAssets`, `Content`, `level`, `levels`, `data`, `dialogue`, `localization`, `locale`) or have a Unity `.meta` file. When the game did change, Ludic names the changed files when the next test starts and when its result is confirmed.

The status, the handoff, the progress page and the release files show, for the newest test of each part, the earlier results of that part, whether the bar for that part was changed after a miss, and who decided to test the same game again and why.

Only a person can go on without a pass, with `ludic bar-override --reason "..."`. That can be right, for example for a gift, a school project or a game that is finished for its own sake. The override covers exactly the problems that the bar shows at that moment, and the next step in the table asks again. The reason stays visible in the status, the handoff, the release files and the decisions. `ludic advance --override` does not cover the bar.

## Changing the bar

Goals may change. Give what is new and why: `ludic bar-set --comparison "pass 8" --reason "..."`. Ludic adds a new dated version and keeps the old ones. After the first test has started, a person has to confirm the change.

Each result is judged by the version that was in force when its test started. Making the bar easier never turns an old result into a pass, and a pass stays a pass. A pass is open again when the new version names another published game, another moment or other words, or stricter numbers: more players, a higher pass or a higher share of the players, more minutes or fewer days. The status, the handoff, the progress page and the release files then say that the part was not tested against the new version, and name the version and opponent of the old result. A new test closes it, or a person decides with `ludic bar-override`.

If `ludic/BAR.json` is lost, the decisions still name its versions. `ludic status` and `ludic check` say that it is missing. Restore it from Git or a backup. Writing a new bar instead needs a `--reason`, and a person confirms it.

## What few players can and cannot show

Small tests find big differences. They cannot measure small ones.

Suppose players could not tell the two games apart and chose by luck. This is how often a game would reach these numbers anyway:

| Result | Reached by luck alone | What the share of all such players could be |
| :--- | :--- | :--- |
| 3 of 5 | 50 of 100 tries | 15% to 95% |
| 5 of 5 | 3 of 100 | 48% to 100% |
| 6 of 8 | 14 of 100 | 35% to 97% |
| 7 of 8 | 4 of 100 | 47% to 100% |
| 7 of 12 | 39 of 100 | 28% to 85% |
| 10 of 12 | 2 of 100 | 52% to 98% |
| 15 of 20 | 2 of 100 | 51% to 91% |

The last column is a 95% range.

**They can show:**
- that something is clearly wrong. When 1 of 12 would keep playing your game, you do not need more players to know that.
- that a very strong result is unlikely to be luck.
- why people choose as they do. The reasons are often worth more than the count.

**They cannot show:**
- that your game is better than the published one, when the result is close to half. A pass with 7 of 12 means "it held up in this test", not "players prefer it".
- how many people will buy it, or what it will be rated.
- what groups think that you did not ask. Twelve friends of one friend are not your audience.
- differences between the small groups inside the result, such as 2 of 4 against 3 of 4.

Repeating a test until it passes also passes by luck. All tests stay listed in `ludic bar`, and the status shows the earlier results next to the newest one. Test again after the game has changed, not because you did not like the answer.

## What Ludic cannot see

- It cannot know whether the players were real, came from your audience or were reminded. The person who confirms a result vouches for that.
- The play data stays on your computer and is not shared with Git. A recorded result keeps its numbers without it, but a test that is still running needs it.
- Ludic notices when somebody edits a version of the bar, a test or a result by hand. Then `ludic/BAR.json` cannot be used until it is restored, and `ludic check` names the problem. A result counts only with a person's confirmation. Tests that an older Ludic recorded, without this check, still count, and the next save adds it.
- An override of the bar counts only with a person's confirmation and when nobody edited it. `ludic check` names the others.
- These checks protect against mistakes. They do not stop somebody who wants to cheat.
