# Implementation milestones

## 0 — Foundation (this repository)

- [x] Capture the English product brief and operating assumptions.
- [x] Research provider access constraints using primary documentation.
- [x] Implement and test bounded, ordered progressive resolution.

## 1 — Prove playback and access

- [x] Confirm OS-agnostic web app, macOS first, and Apple Music-only playback with Apple Music playlist support.
- [ ] Select and validate the first target browser.
- [ ] Configure developer credentials outside version control.
- [ ] Prove Apple Music full-song playback in the target browser.
- [ ] Retrieve a shared Apple Music playlist and an authorized host-library playlist.
- [ ] Verify unavailable tracks and storefront handling.
- [ ] Validate provider terms, callback/origin configuration, and refresh behavior.

Exit: real audio and authorized metadata access are demonstrated. If a provider is blocked, revise the supported-source list explicitly.

## 2 — Shared room

- [ ] Persist sessions, exactly two admins, queue entries, and player state.
- [ ] Build English mobile onboarding, search, attributed queue, admin controls, and host player.
- [ ] Add realtime updates, QR entry, duplicate warnings, and request limits.
- [ ] Test two concurrent phones and a single host player over the home LAN.

## 3 — Playlist imports

- [ ] Add paginated Apple Music playlist loading and track playability checks.
- [ ] Persist import jobs; implement bounded retries, cancellation, and restart recovery.
- [ ] Show progress and playable tracks before the whole import finishes.
- [ ] Test out-of-order completions, rate limits, unavailable tracks, repeated requests, and admin removals during resolution.

## 4 — Household readiness

- [ ] Stable LAN address, firewall access, startup procedure, and database backup.
- [ ] Confirm that a guest cannot call admin/player endpoints or read tokens.
- [ ] Test a long playlist, server restart, network interruption, and account reauthorization.

Later: Spotify/YouTube Music playlist transfers, provider switching feasibility, saving room queues as Apple Music playlists, contributor rotation, voting, and richer avatars.
