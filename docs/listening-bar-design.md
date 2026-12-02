# Listening bar and lyrics

## Overview

This scoped record describes the implemented listening surface in `public/index.html`, `public/style.css`, and `public/app.js`. It extends Housequeue’s white, cobalt, and deep blue ink interface. The product remains a browser remote for music on the house Mac; this surface does not play audio on guests’ phones.

## Colors

- Deep ink `#173541`: persistent listening bar and primary text on white.
- Cobalt `#174bc6`: incumbent links and primary actions.
- White `#fff`: lyrics panel, bar title, and bar controls’ text.
- Paper `#f5f8fa`, muted `#506670`, divider `#d7e1e6`: surrounding app and panel supporting content.
- Bar supporting text `#c1d5df`; icon and lyrics cue `#d9e8ef`.
- Cover/Skip surface `#315260`; track hover `#244653`; Skip hover `#456774`.
- Progress fill `#bdd4ff` over `#49616b`.

## Typography

Inherit `"Avenir Next", Avenir, "Segoe UI", sans-serif`. The bar title is 16px/650, with 12px status and artist; all truncate to one line. At 650px and below these become 14px and 11px. The panel title is 23px with −.025em tracking; artist is 14px. Lyrics use 18px, line-height 1.85, preserved line breaks, and wrapping for long words; mobile lyrics use 17px. Desktop timing uses 12px tabular numerals.

## Layout

The bar is fixed across the viewport bottom on desktop and mobile. Desktop spacing is 24px between groups, 14px vertical padding, and horizontal padding of `max(24px, (100vw - 1312px)/2)`. The track button expands; desktop progress occupies 240px. At 850px and below progress narrows to 160px and gaps to 16px. At 650px and below progress disappears, bar padding becomes 12px 16px, and gaps become 12px. Add `env(safe-area-inset-bottom)` to bottom padding. The page reserves 140px plus the safe area while the bar is visible.

Cover size is 56px desktop and 48px mobile; the text gap is 14px desktop and 10px mobile. Title and artist must shrink without pushing Skip offscreen.

The nonmodal white lyrics panel sits 24px from the right, 104px plus the safe area above the bottom, at most 440px wide. Its viewport-limited height leaves room for the bar; only its lyrics content scrolls. On mobile, right inset becomes 12px, width becomes viewport minus 24px, bottom offset becomes 98px plus the safe area, and padding reduces from 26px to 22px. Heading and footer remain separate from the scrollable words. No backdrop or focus trap blocks the queue.

## Elevation & Depth

The bar uses `0 -8px 32px #17354118`; the panel uses `0 12px 48px #17354130`. Layer order: bar 4, panel 5, raised feedback 6. Feedback moves above the bar when it is visible.

## Shapes

Bar track button and clipped artwork use 8px corners. The panel uses 14px corners and thin incumbent dividers. Keep native button/link focus treatment: 3px `#3874f2` outline with 4px offset. Controls inherit a 44px minimum touch height.

## Components

**Listening bar.** Visible to every joined profile only when the Music bridge is healthy and reports a real title. Bridge title, subtitle, duration, position, and playing state are authoritative, including songs started outside the room queue. Queue artwork and artist are reused only when the queue’s current title matches the bridge title case-insensitively. Without artwork, show the inline SVG music icon. Status reads “Playing in the room” or “Paused in the room”; pausing keeps the bar visible. Losing the current track hides the bar and closes lyrics.

The cover/title/artist area is one Lyrics toggle button, with a visible “Lyrics ↗” cue, a track-specific accessible label, and `aria-expanded`. Desktop progress reflects bridge position clamped to duration; it is display-only. Skip is available only to owners/admins and is disabled during a pending or busy playback action.

**Lyrics panel.** Opening sets the current title/artist, an always-present Genius search link, and “Finding the words…”. Fetch plain lyrics through `/api/lyrics`; render them as text with preserved line breaks. Success explicitly labels “Lyrics from LRCLIB · Not synced to playback”. There is no karaoke highlighting or automatic playback scrolling. Instrumental results say “Just the music. This track is instrumental.” Missing results and request failures direct people to Genius. The fallback opens a new tab. A track change refreshes an open panel; request identifiers discard stale responses.

Close, Escape, and the bar toggle dismiss the panel. Close and Escape return focus to the Lyrics toggle. The panel is a labelled section with politely announced content, not a modal dialog.

## Do's and Don'ts

- Do preserve a readable title, clear playback state, and thumb-accessible Skip on narrow screens.
- Do retain the Genius fallback in loading, success, instrumental, missing, and failure states.
- Do keep source and unsynced status visible alongside retrieved lyrics.
- Don’t infer playback from a queued request or invent a title while the bridge has none.
- Don’t imply lyrics are synchronized or introduce phone audio playback.

Known implementation limit: an artwork URL that fails removes its image; the SVG fallback currently appears only when no artwork URL was supplied.
