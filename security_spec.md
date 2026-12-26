# Inbawk Firebase Security Specification

## 1. Data Invariants
1. **Strict PII Isolation**: `users/{userId}` holds `email` and is readable/writable strictly by `request.auth.uid == userId`. No user can ever list or read another user's profile document.
2. **Unique 6-Digit Room Identity**: Every `rooms/{roomCode}` document ID must match `^[0-9]{6}$` and match `data.roomCode`. Listing/scraping all rooms is forbidden (`allow list: if false`).
3. **Bounded Table Size**: Every room supports 3 to 8 players (`maxPlayers >= 3 && maxPlayers <= 8`, `playerIds.size() <= 8`, `players.size() <= 8`).
4. **Private Hands**: `rooms/{roomCode}/hands/{playerId}` is readable only by the owning player (`request.auth.uid == playerId`), or by the room host specifically for bot seats (`bot_*`) or during dealing/rematch/pickup/bot-replacement transitions. Human opponents can never read another human's hand during active play.
5. **Turn Authority & Concurrency**:
   - In `ACE_OF_SPADES_START` and `PLAYING`, only `resource.data.currentTurnPlayerId == request.auth.uid` (or `hostId` when `currentTurnPlayerId` starts with `bot_`) may advance the game.
   - Every turn mutation must increment `stateVersion` by exactly `+1` (`incoming().stateVersion == existing().stateVersion + 1`), preventing simultaneous conflicting moves.
6. **Immutable Identity & Temporal Integrity**:
   - `createdAt`, `roomCode`, and `uid` never change after creation.
   - `createdAt == request.time` on create; `updatedAt == request.time` on create/update.
7. **Default Deny & Schema Guarding**: Every write passes a standalone `isValid*` helper checking required keys, allowed keys (`hasOnly`), types, and strict string/array bounds. Catch-all `match /{document=**} { allow read, write: if false; }` sits first.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. **Cross-User PII Read**: Authenticated User B calls `get('/users/userA')` -> DENIED.
2. **Room Scraping**: Authenticated user calls `list('/rooms')` -> DENIED.
3. **Out-of-Turn Move**: Non-turn seated player updates `rooms/123456` changing `currentTrick` and `currentTurnPlayerId` -> DENIED.
4. **Double-Move / Stale Version**: Active player sends `stateVersion: existing.stateVersion` (instead of `+1`) -> DENIED.
5. **Shadow / Ghost Field Injection**: User creates or updates a room with `{ isAdmin: true }` -> DENIED.
6. **Opponent Hand Peek**: Non-host Player B calls `get('/rooms/123456/hands/playerA')` -> DENIED.
7. **Oversized Room Poisoning**: Creator sets `maxPlayers: 12` or `playerIds` with 9 entries -> DENIED.
8. **Invalid Room Code ID Poisoning**: User writes `/rooms/123456_evil_long_id_payload` -> DENIED.
9. **Spoofed Host Creation**: User A creates a room with `hostId: 'userB'` -> DENIED.
10. **Forged Timestamp**: Client writes `createdAt: Timestamp(2020-01-01)` instead of `serverTimestamp()` -> DENIED.
11. **Unverified Email Write**: Token with `email_verified: false` tries to create a room -> DENIED.
12. **Mid-Game Unauthorized Join**: Non-member tries to join a room whose `phase` is `PLAYING` -> DENIED.
