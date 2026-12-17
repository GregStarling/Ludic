/**
 * The way back from Studio to a running game. The game asks "anything new?", and the question stays open until there is.
 * A game can only be asked to do things that its own runtime knows, and what it answers is only shown.
 */

const HOLD_MS = 20_000;
const GONE_MS = 5_000;
const LOOK_MS = 200;
const MAX_GAMES = 100;
const MAX_ORDERS = 50;
const ORDERS = new Set(["set", "variant", "pause", "resume", "step", "reset", "snapshot"]);

export function createLiveLink({ readTuning }) {
  const games = new Map();
  let nextId = 1;
  let looking = null;

  /** Tells every game that waits about a changed tuning file. */
  function look() {
    const waiting = [...games.values()].filter((g) => g.waiting);
    if (!waiting.length) {
      clearInterval(looking);
      looking = null;
      return;
    }
    const file = readTuning();
    if (file) for (const game of waiting) if (game.version !== "own" && game.version !== file.version) answer(game, file);
  }

  function answer(game, file = null) {
    const { waiting, orders } = game;
    if (!waiting) return;
    game.waiting = null;
    clearTimeout(waiting.timer);
    waiting.send({ ok: true, orders: orders.splice(0), ...(file ? { tuning: file } : {}) });
  }

  const isHere = (game) => Boolean(game.waiting) || Date.now() - game.seen < GONE_MS;

  return {
    /** Holds one question of a game. send(reply) answers it; the returned function forgets it. */
    ask(body, send) {
      const id = String(body.session_id);
      // The game has something new to say about itself. Answering its open question makes it ask again, with the news.
      if (body.news === true) {
        if (games.has(id)) answer(games.get(id));
        send({ ok: true });
        return () => {};
      }
      if (!games.has(id)) {
        for (const [old, game] of games) if (!isHere(game)) games.delete(old);
        if (games.size >= MAX_GAMES) throw Object.assign(new Error("Too many games are connected to Studio."), { status: 429 });
        games.set(id, { id, orders: [], results: new Map(), waiting: null });
      }
      const game = games.get(id);
      answer(game); // an older question of the same game
      Object.assign(game, { source: body.source, status: body.status ?? null, version: body.tuning_version ?? null, seen: Date.now() });
      for (const { id: order, ok, result, error } of Array.isArray(body.answers) ? body.answers.slice(0, MAX_ORDERS) : []) {
        game.results.get(order)?.({ ok: ok === true, result: result ?? null, ...(error ? { error: String(error).slice(0, 300) } : {}) });
      }
      const waiting = { send, timer: setTimeout(() => answer(game), HOLD_MS) };
      waiting.timer.unref?.();
      game.waiting = waiting;
      if (game.orders.length) answer(game);
      else {
        look();
        if (!looking && game.waiting) (looking = setInterval(look, LOOK_MS)).unref?.();
      }
      return () => {
        if (game.waiting !== waiting) return;
        clearTimeout(waiting.timer);
        game.waiting = null;
        game.seen = Date.now();
      };
    },

    /** Gives a game an order and resolves to what it answered. */
    order(sessionId, order, timeoutMs = 5_000) {
      const game = games.get(String(sessionId));
      if (!game || !isHere(game)) return Promise.reject(Object.assign(new Error("That game is not connected any more."), { status: 404 }));
      if (!ORDERS.has(order?.do)) return Promise.reject(Object.assign(new Error(`Studio does not know the order "${order?.do}".`), { status: 400 }));
      if (game.orders.length >= MAX_ORDERS) return Promise.reject(Object.assign(new Error("That game has too many orders waiting."), { status: 429 }));
      const id = nextId++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          game.results.delete(id);
          reject(Object.assign(new Error("The game did not answer. Its tab may be closed or asleep."), { status: 504 }));
        }, timeoutMs);
        game.results.set(id, (result) => {
          clearTimeout(timer);
          game.results.delete(id);
          resolve(result);
        });
        game.orders.push({ ...order, id });
        answer(game);
      });
    },

    games: () => [...games.values()].filter(isHere).map(({ id, source, status, version }) => ({ session_id: id, source, status, follows_file: version !== "own" })),

    close() {
      clearInterval(looking);
      looking = null;
      for (const game of games.values()) answer(game);
    },
  };
}
