import { overrideBar, writeBar } from "../src/bar.mjs";
import { addPlaytest, confirmPlaytest } from "../src/state.mjs";

/** What askPerson() returns after somebody answered in a terminal. Tests that need a person's decision use this. */
export const maya = () => ({ name: "Maya", at: new Date().toISOString(), via: "terminal" });

export const BAR = {
  audience: "People who play one short puzzle in the evening",
  peak: "Two waves meet and lift the sleeping koi over the barrier",
  words: ["koi", "waves", "lift", "barrier"],
  against: "Quiet Pond",
  rewards: "none",
  comparison: "8 players, 15 minutes, pass 5, stop 2",
  returns: "8 players, 7 days, pass 3, stop 1",
  moment: "8 players, pass 4, stop 1",
};
export const writeTestBar = (dir, change = {}) => writeBar(dir, { ...BAR, ...change });

/** Maya decides to go on against the bar, for tests that are about what comes after the gate. */
export const goAgainstBar = (dir) => overrideBar(dir, { reason: "This test is about something else", confirmation: maya() });

/** A playtest that somebody watched, wrote down and confirmed. Returns its ID. */
export const watched = (dir) => confirmPlaytest(dir, addPlaytest(dir, { observer: "Maya", findings: "Played on after the end" }).record.id, maya()).record.id;
