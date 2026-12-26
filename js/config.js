/* Booty Chess online config.
 * Dedicated Booty Chess LootLocker game (Game ID 109801, guest login enabled).
 * Client "dev_" game key only. Boards: bc_scores (40586, All-Time), bc_whitelist (40587).
 * Separate from Booty Invader's boards (bi_scores / bi_whitelist).
 */
window.BC_CONFIG = {
  lootlockerDomain: "https://dovfkiw8.api.lootlocker.io/",
  gameKey: "dev_3f296733ea2048438784a0747f8b117e",
  gameVersion: "1.0.0",
  timeoutMs: 8000,
  boards: {
    scores: "bc_scores",
    whitelist: "bc_whitelist"
  },
  whitelistScore: 10000,
  // PeerJS public cloud broker is used for online friend matches (loaded on demand).
  peerPrefix: "bootychess-v1-"
};
