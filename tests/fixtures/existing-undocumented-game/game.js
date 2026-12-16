// Minimal fictional fixture representing an undocumented prototype for audit & adoption testing.
// Not a playable game.
export const CONFIG = {
  moveSpeed: 320,
  acceleration: Infinity, // Instant snap: intentional test fixture for game feel audit
  deceleration: Infinity,
  retryDelayMs: 3500,
};

export function stepPlayer(inputX) {
  return inputX * CONFIG.moveSpeed;
}
