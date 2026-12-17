/** Words that usually mean a large feature, which nobody should add without deciding on it. */

import fs from "node:fs";

/** `code` finds the feature in file names and code. `title` is how people name it on the content list. */
export const FEATURES = [
  { name: "login", category: "auth", code: /\b(auth|login|signup|oauth|jwt|sessionToken)\b/i, title: /\b(auth\w*|log[- ]?ins?|sign[- ]?(in|up)s?|accounts?|oauth|jwt)\b/i },
  {
    name: "payments", category: "monetization", code: /\b(stripe|billing|checkout|iap|inAppPurchase|monetiz|microtransaction)s?\b/i,
    title: /\b(stripe|billing|check-?outs?|pay(ing|ments?)?|(in-app )?purchas(es?|ing)|iaps?|moneti[sz]\w*|micro-?transactions?|subscriptions?|(cash|item|cosmetic) shops?)\b/i,
  },
  { name: "leaderboard", category: "meta_progression", code: /\bleaderboards?\b/i, title: /\b(leader-?boards?|high[- ]?scores?|rankings?)\b/i },
  { name: "achievements", category: "meta_progression", code: /\b(achievements?|trophy|trophies)\b/i, title: /\b(achievements?|trophy|trophies)\b/i },
  { name: "battle pass", category: "meta_progression", code: /\bbattlePass(es)?\b/i, title: /\b(battle|season)[- ]?pass(es)?\b/i },
  { name: "daily streak", category: "meta_progression", code: /\bdailyStreaks?\b/i, title: /\b(streaks?|daily (login|reward)s?)\b/i },
  { name: "loot boxes", category: "meta_progression", code: /\bloot ?box(es)?\b/i, title: /\bloot[- ]?box(es)?\b/i },
  { name: "shop", category: "storefront", code: /\b(storefront|cosmeticShop|cashShop)s?\b/i, title: /\b(store-?fronts?|(in-game|cosmetics?|cash|item) (shop|store)s?)\b/i },
  { name: "online saves or matchmaking", category: "cloud_infra", code: /\b(cloudSave|cloudSync|matchmakingServer)s?\b/i, title: /\b(cloud|match-?making|online|multiplayer)\b/i },
];

const CODE = /\.(js|mjs|cjs|ts|tsx|jsx|gd|cs|lua|cpp|h|html)$/i;

/** The large features that a file's name or code points to, with the word that gave each away. */
export function featuresIn(rel, full) {
  if (!CODE.test(rel)) return [];
  const text = fs.readFileSync(full, "utf8");
  return FEATURES.flatMap(({ name, category, code }) => {
    const match = rel.match(code) || text.match(code);
    return match ? [{ name, category, match: match[0] }] : [];
  });
}
