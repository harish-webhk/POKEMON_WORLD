# Reference parity inventory

This inventory separates observable reference behavior from the Pokémon app implementation.

## Reference behaviors observed from the public site and supplied screenshots

| Area | Observed behavior | Pokémon implementation | Status |
|---|---|---|---|
| Home lobby | Full-screen illustrated backdrop, left-side game actions, online status, compact mode navigation | `GameHomePage`, `Navbar`, `ArenaHeroBackdrop` | Implemented |
| Online play | Quick match, private rooms, invite-code join, player/room waiting states | `ModeLauncherHubPage`, `CreateRoomPage`, `JoinRoomPage`, `RoomLobbyPage`, `roomService` RPCs | Implemented |
| Room creation | Narrow configuration panel with player count, rules, timers, filters, and create action | `CreateRoomPage`, `matchConfig`, `pokemonSelectionFilters`, `create_configured_room` | Implemented |
| Trainer matchup | Two-sided player presentation, readiness, host start action | `TrainerMatchupPage`, `useMatchSetup`, Supabase realtime | Implemented and restyled |
| Draft flow | Turn-based random selection, passes/rerolls, team slots, battle handoff | `RandomDraftStagePage`, `usePrivateDraft`, `draftService`, migrations 008–009 | Implemented |
| Auction flow | Verse/mode selection, bid timer, wallets, lots, CPU/human options | `AuctionArenaPage`, `useAuctionRoom`, `auctionService`, migration 004 | Implemented |
| Battle flow | Preparation, lead selection, moves, switching, damage, status, results | `BattlePreparationPage`, `PokemonBattleArena`, `BattleArenaPage`, `battleEngine`, migrations 010–011 | Implemented |
| Catalogue | Searchable Pokémon catalogue, detail views, types, stats, moves, abilities, comparison/analysis | `PokemonCataloguePage`, `PokemonDetailPage`, reusable Pokémon components | Implemented |
| Persistence | Reference uses browser storage for most game preferences/state | App uses Supabase for authenticated rooms and match state; local state is used for transient UI | Implemented with stronger server persistence |
| Responsive behavior | Mobile-friendly panels and stacked controls | Responsive Tailwind classes plus page-specific responsive CSS | Implemented |

## Existing functional systems audited

- Auth and onboarding: `useAuth`, `LoginPage`, `RegisterPage`, `OnboardingPage`, `ProtectedRoute`.
- Room lifecycle: creation, joining, leaving, readiness, removal, close/cancel, active-room recovery, and server validation.
- Matchmaking: human queue join/poll/cancel and CPU room creation.
- Draft: server-authoritative random pool, private reveal, pass/reroll rules, turn ownership, duplicate-action protection, and realtime updates.
- Auction: server-authoritative nominations, wallets, bids, late extensions, winners, and team state.
- Battle: type effectiveness, abilities, moves, status effects, weather, stat stages, switching, action log, and result persistence.
- Data: PokéAPI-derived catalogue data imported into Supabase; frontend uses catalogue services rather than hardcoded Pokémon cards.

## Remaining limitations

1. The live browser connector was unavailable during this audit, so reference interaction was verified from the public page content and supplied screenshots rather than a complete click-through session.
2. The reference has community/gallery/history surfaces; the current app has profile and completed-room history data, but not a full public community gallery or replay viewer.
3. The current room configuration intentionally disables unsupported 2v2/3v3/4v4 formats because the battle engine is currently two-sided. The UI labels this honestly instead of simulating support.
4. The reference’s role tiles are represented as Pokémon role presentation in the matchup screen; the authoritative draft still uses the app’s real Pokémon selection and battle rules.
5. Supabase credentials and migrations must be configured in the deployment environment for multiplayer and persistence to work.
