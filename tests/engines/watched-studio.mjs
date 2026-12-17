/**
 * Stands between a game and a real Studio and writes down what the game sent, for the checks.
 * With holdFirstPicture, the game first hears that its picture was not saved, so it has to send it again.
 * beforeForget runs while Studio still has the session that a player does not want to be kept.
 */

import http from "node:http";

const jsonOf = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

export async function watchStudio(target, { holdFirstPicture = false, beforeForget = async () => {} } = {}) {
  const seen = { forget: [], pictures: [], posts: 0 };
  let holds = holdFirstPicture;
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString("utf8");
    const sent = req.method === "POST" ? jsonOf(raw) : null;
    if (req.method === "POST") seen.posts++;
    try {
      if (sent?.forget === true) await beforeForget();
      const reply = await fetch(target, { method: req.method, headers: { "Content-Type": "application/json" }, body: req.method === "POST" ? raw : undefined });
      const answer = jsonOf(await reply.text());
      if (answer?.forgotten) seen.forget.push(sent.session_id);
      if (answer?.snapshot_saved) {
        if (holds) answer.snapshot_saved = false;
        seen.pictures.push({ t_ms: sent.snapshot.t_ms, label: sent.snapshot.label, saved: !holds });
        holds = false;
      }
      res.writeHead(reply.status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(answer));
    } catch {
      // The real Studio is restarting: the game hears what it hears when Studio is away.
      res.destroy();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}/api/telemetry`,
    seen,
    stop: () => new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    }),
  };
}
