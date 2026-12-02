# Proposed architecture

## Deployment

OS-agnostic by requirement: use portable Node and browser APIs, with no AppleScript, macOS-only media control, or platform-specific service dependency. Test macOS first and verify Windows/Linux separately.

One application server and SQLite database on the amplifier computer, a browser player on that same computer, and phone browsers on the home LAN. Proposed implementation: TypeScript throughout, React/Vite frontend, a small Node HTTP service, SQLite for persistence, and server-sent events for room updates. This stack is a proposal; only the provider-independent import primitive is implemented.

The QR code targets the computer's stable LAN address or local hostname. Reserve its address on the router and verify phone reachability: some guest Wi-Fi networks isolate clients. Streaming and provider APIs still require internet. Verify callback URLs, HTTPS/origin requirements, firewall access, and browser audio support during the playback spike; do not assume a raw LAN HTTP origin works for provider authorization.

## Responsibilities

- **Guest UI:** joins the room, searches, requests, imports, and observes state.
- **Admin UI:** authenticates a room owner, manages requests, and sends player commands.
- **Server:** owns identities, authorization, canonical queue order, job state, Apple Music integration, and rate limits.
- **Host player:** authenticates separately as the designated device, receives commands, plays through the MusicKit Web player, and reports actual playback events. A single active player lease prevents duplicate audio.
- **Import worker:** retrieves Apple Music playlists page by page and prepares playable catalog tracks. No audio is downloaded or relayed by the server.

Provider tokens never appear in guest room snapshots. Use HttpOnly session cookies, server-side authorization on every mutation, same-origin checks/CSRF protection, and explicit host-device enrollment. Admin identities are provisioned, never inferred from a submitted name or IP.

## Data model

Room; GuestSession; Admin; ProviderConnection; ImportJob; ImportItem; QueueEntry; PlayerLease; PlaybackEvent.

Queue entries carry their own immutable ID, requester session ID, source provider and source ID, destination provider and track ID, status, ordering key, and optional import job/index. Persist changes transactionally. Use idempotency keys for repeated submissions and compare-and-set state transitions for competing admin/player events.

## Progressive import

1. Validate an Apple Music playlist URL locally. Never fetch arbitrary user URLs.
2. Retrieve authorized metadata page by page and reserve ordered import entries.
3. Resolve a small lookahead window (initial proposal: four requests), prioritizing the next playable item.
4. Use Apple Music catalog IDs directly. Resolve library items to catalog tracks where available and check the host storefront; mark unsupported or unavailable items explicitly. No cross-service matcher is needed for this MVP.
5. Write individual results immediately, but release only the ordered terminal prefix to playback. A ready track never waits for the entire playlist.
6. Apply per-request timeouts, bounded retries, and provider-wide rate limiting. Honor Retry-After; use a persistent delayed retry instead of a busy loop.
7. Persist progress and cancellation. On restart, resume unresolved entries without duplicating committed queue items.

The current `resolveInOrder` primitive implements bounded lookahead and ordered incremental outcomes for an in-memory batch only. Its resolver must honor cancellation and enforce request timeouts. Pagination, durable jobs, rate limits, matching, queue insertion, and playback are future layers; the primitive alone does not implement them.

## Playback

Use MusicKit Web for authorization, preparation, playback, pause, seek, and playback events. Keep the player interface small and separate from queue logic. There is one Apple Music connection and no provider-switching implementation in the MVP.

The application queue is authoritative. Feed only a small ready window to the provider player, reconcile actual track-end events, and record command acknowledgements. “Requested play” and “actually playing” are different states. Reject stale events using a player lease and playback generation. Never silently advance a song on a disconnected device.

An admin may need to click Start on the host after launch or reauthorization. Persist queue contents after a crash; do not promise unattended audio recovery until tested on the target OS/browser.
