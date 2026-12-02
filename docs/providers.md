# Provider feasibility

Researched against primary documentation on 2026-10-09. Validate with actual developer accounts before treating an integration as proven.

Current scope: Apple Music playback and Apple Music playlists only. Other-provider research below is backlog context, not an MVP blocker.

## Apple Music

MusicKit on the Web supports browser playback. Apple Music API supports catalog and authorized user-library access. The proposed host player signs into the host’s subscribed account; guests interact with our queue, not that account's credentials.

Setup requires a MusicKit media identifier, signing key, and developer token; confirm Apple Developer Program access. A subscriber's personal library requests require user authorization. Keep the signing key on the server. Verify full-song playback, target browser support, autoplay/user-gesture behavior, and recovery on the actual amplifier computer before building the complete portal.

Sources: [MusicKit overview](https://developer.apple.com/musickit/), [Web getting started](https://js-cdn.music.apple.com/musickit/v3/docs/iframe.html?path=/story/get-started--page), [user authentication](https://developer.apple.com/documentation/applemusicapi/user-authentication-for-musickit).

## Deferred: Spotify

New development-mode applications are restricted to five authorized users, require the app owner's Premium subscription, and can retrieve playlist contents only for playlists the authorized user owns or collaborates on. Public visibility alone is insufficient. Use the current playlist-items endpoints. The two house administrators fit the user cap; arbitrary guest Spotify sign-ins do not scale under it.

For a future Spotify integration, authorize a host and import their accessible playlists. For an inaccessible guest playlist, explain the limitation and offer manual song search or a user-provided track-list import later. Do not assume a pasted link grants API access. Existing integrations may have different endpoint access; test the actual app.

Sources: [migration guide](https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide), [access update](https://developer.spotify.com/blog/2026-02-06-update-on-developer-access-and-platform-security), [February changelog](https://developer.spotify.com/documentation/web-api/references/changes/february-2026).

## Deferred: dual-provider playback

An earlier requirement called for switching between Apple Music and Spotify. The user has since selected an Apple Music-only MVP; the following is retained for future evaluation. Technically, Spotify offers a browser playback SDK and Premium playback controls. However, section III.5 of its developer policy restricts products integrated with another service's streams or content. This appears to constrain the proposed combined player. Two backends behind the same web application do not establish an exception: the wording concerns the product, not its deployment architecture.

Correction after reading the full policy: section III.9 explicitly permits transferring a user's personal data or their playlist metadata to another service. Therefore playlist transfer must not be treated as categorically prohibited. An authorized metadata-transfer workflow is materially different from a combined streaming player. This exception does not remove development-mode playlist access restrictions, nor does it by itself establish permission for every mixed-service queue design. A separate transfer workflow followed by Apple Music-only playback is a candidate MVP; cross-service transfers are deferred from the current MVP.

Sources: [Spotify developer policy](https://developer.spotify.com/policy), [browser playback SDK](https://developer.spotify.com/documentation/web-playback-sdk), [Premium playback controls](https://developer.spotify.com/documentation/web-api/reference/start-a-users-playback).

## Deferred: YouTube / YouTube Music

The official YouTube Data API provides playlist-item access. That is not proof of comprehensive YouTube Music library access. Validate public, unlisted, private, and generated-radio links separately. Video titles can contain covers, live versions, and non-music content, so metadata matching may need review.

Do not promise a YouTube Music playback adapter in the MVP. The proposed use is metadata ingestion followed by a match in the active playback catalog.

Sources: [playlist implementation](https://developers.google.com/youtube/v3/guides/implementation/playlists), [playlist items](https://developers.google.com/youtube/v3/docs/playlistItems/list).

## Integration gates

- Check the applicable provider terms for the exact import and playback flow before connecting production accounts.
- Test actual API access and token refresh; a successful metadata request does not prove full-song playback.
- Confirm destination storefront availability and recording version; never silently replace a studio recording with a cover, live recording, or karaoke track.
- Keep provider authorization separate from application administrator identity.
