# Pokémon Draft Arena — Privacy, Scalability & Capacity Architecture

## 1. Privacy & Data Minimization Audit

An audit of all SQL migrations (`001`–`012`) and frontend service modules (`src/services/*.js`) confirmed:

- **Zero behavioral/browsing tracking tables:** The database does **not** contain page-visit logs, clickstreams, Pokédex browsing history, session recordings, device fingerprinting, or third-party ad/analytics trackers.
- **Minimal retained data (strictly functional):**
  1. `player_profiles`: User account ID (from Supabase Auth), chosen `username`, `display_name`, and `avatar_key`.
  2. `rooms` & `room_members`: Room metadata, invite code, lifecycle state (`waiting`, `pre_auction`, `in_draft`, `in_auction`, `in_battle`, `completed`, `closed`, `cancelled`, `expired`, `archived`), active member ready flags, and optional CPU opponent metadata (`is_cpu_match`, `cpu_difficulty`).
  3. `matchmaking_queue`: Ephemeral matchmaking tickets auto-expiring after **5 minutes** (`expires_at`), viewable only by the owning `player_id` via RLS (`player_id = auth.uid()`).
  4. `match_selection_sessions` / `match_random_draws` / `draft_sessions` / `draft_private_turns` / `draft_team_slots` / `draft_passed_pokemon`: Draft rules, turn isolation, and anti-duplicate pool integrity. `draft_private_turns` is excluded from Realtime publication and restricted strictly to `active_player_id = auth.uid()`.
  5. `auction_sessions` / `player_wallets` / `wallet_transactions` / `auction_lots` / `auction_bids` / `player_pokemon_ownership`: Financial integrity and append-only ledger (`wallet_transactions` blocks `UPDATE`/`DELETE` via trigger; client sees only their own wallet transactions).
  6. `battle_matches` / `battle_slots` / `battle_turn_actions` / `battle_events`: 6v6 battle state, deterministic replay log, and final winner summary. Unresolved `battle_turn_actions` are hidden from opponents via RLS until both players commit.
- **CPU Opponent Integrity:** CPU opponents never create synthetic rows in `auth.users` or `player_profiles`. They use `is_cpu = TRUE` + `player_id IS NULL` with clear `[CPU Bot]` badges so real players are never misled by fake human profiles.
- **Retention & Cleanup Policy:**
  - `matchmaking_queue` searching rows expire automatically after 5 minutes (`expires_at`).
  - Waiting human lobbies where all members leave transition automatically to `cancelled`.
  - Completed and closed rooms are strictly excluded from active-room queries (`is_room_status_active(status)`) and preserved read-only for final results inspection or periodic archival.

---

## 2. Database & Realtime Scalability Architecture (500 → 1,000+ Concurrent Users)

### Targeted Indexing Added in Migration `012`

- `idx_rooms_active_status_mode_created` — Partial composite index covering only active room statuses (`waiting`, `pre_auction`, `in_draft`, `in_auction`, `in_battle`), keeping "Resume Your Active Rooms" scans fast even as historical completed rooms grow.
- `idx_room_members_player_active_lookup` & `idx_room_members_room_active` — Partial covering indexes for `status = 'active'`, avoiding full scans on historical left/removed memberships.
- `idx_mm_one_active_per_player` & `idx_mm_searching_mode_fifo` — Enables conflict-free `FOR UPDATE SKIP LOCKED` pairing in `join_human_matchmaking`.
- `idx_auction_bids_lot_amount_desc`, `idx_draft_slots_session_side`, `idx_battle_matches_room_active`, `idx_battle_events_battle_seq` — Single-lookup hot-path indexes during concurrent auctions, drafts, and 6v6 battles.

### Concurrency & Transaction Safety

- **Short row-level locks (`FOR UPDATE`):** `place_bid`, `_settle_lot_internal`, `place_draft_pokemon`, `pass_draft_pokemon`, and `submit_battle_action` lock only the target lot/session/match row, validate constraints on the server, and emit events atomically without holding cross-table locks across external HTTP calls.
- **Idempotency keys (`client_request_id`):** Prevent double-bids, duplicate room creation, double skips, and double battle actions on network retries.
- **Realtime Channel Scope & Cleanup:** Subscriptions filter strictly by `room_id=eq.${roomId}`, deduplicate payloads using bounded `Set` caches (max 250–400 keys), call `client.removeChannel(channel)` on React unmount, and fall back to polling only when `realtimeStatus !== 'SUBSCRIBED'`.
- **Single-RPC Battle & Draft State Fetches:** `get_private_draft_state` and `get_interactive_battle_state` return the complete filtered game state in 1 PostgreSQL RPC round-trip instead of N+1 per-slot or per-move queries.

---

## 3. Capacity Plan & Hosting Bottleneck Analysis

> **Important:** The figures below reflect documented Supabase platform baselines and architectural calculations — not fabricated live production load measurements against managed cloud instances.

| Bottleneck Layer | Free Tier Ceiling | Pro / Team Plan Baseline | Scaling Strategy at 500 → 1,000+ CCU |
|---|---|---|---|
| **PostgreSQL Direct Connections** | ~60 direct | ~60–200+ (Compute Add-on dependent) | Route client REST/RPC traffic through **Supavisor / PgBouncer Transaction Mode (port 6543)** so 1,000 concurrent browser tabs share a small pool of active server connections. |
| **Supabase Realtime WebSockets** | 200 concurrent connections | 500–10,000+ concurrent connections | 500+ CCU exceeds Supabase Free's 200-connection limit cleanly; **Pro plan (or higher Realtime quota)** is required once concurrent WebSocket tabs exceed 200 (1 channel/room = ~1 WebSocket connection/client). |
| **Realtime Messages / Sec** | 2M messages/mo | 5M–unlimited (usage-based) | Room-scoped filters (`room_id=eq.${roomId}`) + single-channel multiplex + deduplication keep traffic proportional to active rooms (~2–4 events/round in battle) rather than quadratic fan-out. |
| **Postgres CPU / Write Throughput** | Shared Micro | Dedicated Compute (Small / Medium+) | Auction lot bidding bursts (`place_bid`) and simultaneous 6v6 round resolutions benefit from **Medium+ compute** above ~500 CCU to maintain sub-50ms p95 RPC latency. |
| **Static Frontend / Vite Assets** | CDN cached | Global Edge CDN | Fully static React/Vite bundle (`dist/`) + asset images serve off Edge CDN with negligible origin load. |

---

## 4. Repeatable Load Testing Commands

Run the built-in multi-tier benchmark suite (`100`, `250`, `500`, `1,000` simulated concurrent users) locally without touching any live production database:

```powershell
# Run full 4-tier simulation benchmark (100, 250, 500, 1000 concurrent users)
npm run load-test

# Run a single concurrency profile
node scripts/load-test.js --users=1000

# Optional read-safe check against a dedicated NON-PRODUCTION staging project
node scripts/load-test.js --mode=staging --users=250 --staging-url="https://YOUR-STAGING.supabase.co" --staging-key="YOUR-STAGING-ANON-KEY"
```
