# Product brief

## Purpose

Let friends contribute to the music playing at home without passing around a phone or taking over the amplifier. The application must be OS-agnostic and browser-based; macOS is the first deployment target. The computer stays connected to the amplifier and the local network. Phones are remote controls; audio comes from the amplifier computer only.

## People

- Room owners. Manage the Apple Music connection, start the player, pause, skip, reorder, remove requests, and manage the room.
- Guests: scan a QR code, enter a display name, choose a preset avatar, search or paste a supported link, and see who requested each song.

Use an opaque server-issued session cookie, not IP-based identity. Display names are labels, never credentials. Entering “Host” does not grant room-owner privileges. Everyone receives playback and queue admin access by default; only authenticated room owners can revoke or restore it. Revocations persist for the browser session. An avatar stays attached to the session; a small set of creatures or Pokémon-inspired placeholders can precede a final asset decision.

## MVP scope

1. A mobile-friendly room page with QR entry and a short fallback URL.
2. Name-based onboarding and attribution on every request and imported playlist.
3. A shared, persistent queue and current-track view that updates across phones.
4. Search the Apple Music catalog and request a selected song.
5. Import shared Apple Music playlist links and browse playlists available to the authorized host account; show unsupported or inaccessible links clearly. Guest private libraries require separate authorization and are outside this MVP.
6. Resolve playlist tracks incrementally. Make the first playable song available before the whole playlist is processed; resolve upcoming songs concurrently with bounded work.
7. Admin controls for everyone by default, with exactly two authenticated room owners who manage individual permissions. Show connected participants live and allow avatar changes.
8. A dedicated browser player page on the amplifier computer, with connection and authorization status.

“Any song” means a playable recording available in the host account's Apple Music catalog and storefront. Importing a playlist adds its playable tracks to the room queue; it does not copy audio or modify the source playlist. Guest subscriptions are irrelevant to requesting songs.

## Personal profiles and shortcuts

Remember profiles in the browser and suggest them on entry. Switching requires the saved opaque profile credential; matching a name never restores identity or owner access. Each profile has its own persistent Apple Music link and saved-search shortcuts, displayed above search. Links open Music on the host Mac with admin access; station playback may require Play in Music. Saved searches rerun the song catalog search. Favorites are never included in room broadcasts. Cross-device account recovery and radio catalog search are outside this addition.

## Small additions worth including

- Duplicate warning and a configurable per-guest pending-request limit.
- Import progress: ready, unavailable, or failed.
- Persistent queue after restart, and a clear “Player disconnected” state.
- Guests can remove their own pending requests; admins can remove any request.

## Queue behavior

New requests use FIFO by default. Admins can swipe a search result from right to left (or tap Play next) to insert a new song immediately after the current song through Apple Music’s Play Next action. Add appends to the end. Existing songs cannot be reordered from the web; Skip advances playback and stays within thumb reach on mobile. Reserve an import's ordered positions, show placeholders, and fill them as tracks become ready. Only a contiguous resolved prefix becomes playable. An unavailable or timed-out track lookup becomes a terminal skipped item so it cannot block the room forever. Admin removal/cancellation must prevent a late resolver from re-inserting an item.

Large imports count toward request limits; report the accepted count before starting. Fair rotation between contributors, voting, and party modes are later features, not silently enabled behavior.

## Outside the first release

Spotify and YouTube Music integration, cross-service playlist imports, provider switching, multiroom audio, guest provider OAuth, downloading music, voting, crossfades, recommendation engines, native apps, cloud hosting, and automatic two-way library synchronization.

YouTube/YouTube Music links are a follow-up provider spike. Support only playlists accessible through the official YouTube Data API; test real YouTube Music links before claiming compatibility.

## Acceptance scenarios

- Two phones on the home network can join independently and see each other's attributed requests without signing into Apple Music or Spotify.
- The designated computer plays through the amplifier; guest phones remain silent.
- A supported playlist begins yielding playable tracks while later tracks are still resolving, without reordering tracks when requests finish out of order.
- An unavailable track, expired token, or rate limit produces a useful state rather than freezing the queue.
- Refreshing a guest's browser retains their identity. A server restart retains requests. Both retain any revoked admin access.
- Everyone can access admin controls unless a room owner revokes access. Only room owners can change permissions, including through direct API requests.

## Open decisions

Confirmed: OS-agnostic web app, macOS first, Apple Music-only playback and Apple Music playlists. This supersedes the earlier request for provider switching. Developer account readiness, target browser, final name, avatar artwork, and request/import limits remain open.
