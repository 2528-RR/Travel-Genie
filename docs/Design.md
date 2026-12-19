# Travel Genie | Design review

Open [the prototype](../Travel-Genie.html) in Chrome. Everything stays in memory. Click Tate Modern, add it, save, create the sample account, enter 123456, answer or skip three questions and confirm the name. Reopen the trip. Ask Genie for art, then open the result and preview a review. Try changing the endpoints and selecting Food. Reload to reset.

The preview demonstrates these interactions with a schematic London walk. It uses no live responses, routes, star averages or credentials. Ratings entered by the tester are private examples. The download controls are intentionally disabled. The remaining behavior below specifies the production design.

## People and acceptance scenarios

|Traveller and job|What counts as success|
|---|---|
|Mira, family driver with a child and an older parent, wants vegetarian lunch halfway|Apply diet, accessible entrance, midpoint and maximum detour together. Exclude unknowns for strict requirements. Offer a separate unverified list only by request.|
|Leo, solo cyclist on a budget, needs a bed in rain after dark|Compare lodging by total known cost and opening status at arrival. Flag missing hours or weather. Never infer safety from popularity.|
|Sana and Priya, couple planning a luxury weekend|Compare scenic walks and local purchases by season. Share a read-only itinerary without revealing the taste profile.|
|Ari, vegan transit rider organising a group|Check timetable coverage and wheelchair access. Change mode explicitly if unsupported. Reorder stops by keyboard, preserve day boundaries and reopen offline.|
|A visitor without an account needs help|Reach SOS from the map without login. Show verified local contacts only where available. Offer manual location, timestamped nearby services and a dial confirmation. Never claim dispatch.|

## Journey specifications

1. Landing → explore immediately or open Get app. Show platform, release version, bytes, SHA-256 and same-origin APK button. QR resolves to the same HTTPS release page. Explain the browser-specific install permission, verification and revocation. If release metadata fails, hide QR and disable download. Offer PWA install on supported prompt or platform-specific home-screen help. Installed users open Explore.
2. Guest → explore, route, area and contextual suggestions. Save, heart, post or share → preserve pending action → create account or sign in → email and password → six-digit code → verify → resume. Invalid code retains destination. Expiry or lockout offers a new challenge after cooldown. Forgot password → email → separate reset code → new password → revoke sessions → fresh sign-in with OTP.
3. First verification → choose interests, party and budget → optional dietary and access settings → ask separately for history permission. Skip uses neutral defaults. Profile → language, appearance, reminders, history consent, export or delete. Taste → inspect explicit and inferred values with event sources → edit, reset or erase history independently.
4. Explore → search on submit, long press or locate with permission → assign origin, destination or area → add/reorder intermediate pins → select driving, cycling, walking or transit → compare duration, length, attribution and alternatives → choose route. Reject duplicates, handle ambiguous names with locality, preserve inputs on failure. Area-only bypasses routing.
5. Along route → adjust radius and type (hotel, restaurant, café, fuel, viewpoint, attraction), price, rating, cuisine, diet and open status → matching pins and list → inspect reason, source, freshness and detour → add → recalculate. Distinguish corridor distance from actual extra travel time. Empty results offer widening, never silently drop constraints.
6. Area → local dishes, crafts, sights, festivals, seasonal notes, hidden gems and safety sources → cited summary → place → add or favourite. Omit unsupported facts. Genie → type or grant microphone once → edit transcript → clarify uncertainty → inspect cited suggestions → add a stop. Denial leaves typing available.
7. Save → name → day list → drag or move with buttons → undo → sync revision → pin offline → reopen. Conflicts show both versions with duplicate or reload actions. Share → preview public fields → expiring read-only link → native share or copy → revoke. Warn before exposing a home address. Offline edits queue locally and sharing waits for sync.
8. Place → select stars → text and optional photos → preview → submit → pending moderation → published or reason and appeal. Readers mark helpful once or report abuse. Moderator reviews flagged content with audit trail. Trip reminder → permission on demand → choose local time and zone → deep link to saved day or cancel.

## Interface

Orbit mark, river-green route (#006654 on white), ink (#172F30), violet Genie (#30265E), amber selection (#FFBB53 with dark ink). Use a white surface and mint selected background, invert surfaces to ink with pale mint text at night. Pair every state with a label or symbol. Segoe UI with system sans fallback, 28/34 heading, 22/28 section, 16/23 body, 14/20 controls. Lucide line icons, 2px strokes, geometric landscape illustrations, 4px spacing unit, 14px controls and 24px sheets. Reuse RouteEditor, FilterChip, PlaceCard, SourceBadge, WhyPanel, TripDay, CodeField, GenieSheet and StatusToast.

~~~text
Phone                         Tablet / desktop
┌ area           zoom ┐       ┌ rail ┬ route editor ┬ area           zoom ┐
│ pins and route      │       │ map  │ modes, ETA   │                     │
│           Ask Genie │       │ trips│ filters      │ route and pins      │
├ drag / expand       ┤       │ saved│ ranked list  │                     │
│ endpoints and save  │       │ user │ detail sheet │           Ask Genie │
│ filters and cards   │       │ app  │              │ attribution         │
└ bottom navigation   ┘       └──────┴──────────────┴─────────────────────┘
~~~

|Screen|Phone|Desktop|
|---|---|---|
|Explore|[390](Walk390.png)|[1440](Walk1440.png)|
|Place|[390](Place390.png)|[1440](Place1440.png)|
|Genie|[390](Genie390.png)|[1440](Genie1440.png)|

Below 761px use bottom navigation and sheet snaps at 20/43/76% with tap alternatives. Through 950px use a compact rail and 330px panel, then 392px. Pin selection highlights corresponding card and scrolls into view. Card swipe focuses pin without moving keyboard focus. Sheet drag starts on handle, pull at list top refreshes. Route draws in 650ms, selection in 160ms, sheet in 240ms, light native haptic on confirmed add. Show skeletons after 300ms, retry inline, undo for 6s with pause on focus. Reduced motion skips transitions. Android Back closes overlay first, then sheet, then route.

Verify WCAG AA including focus return, text zoom 200%, 44px targets, labelled list equivalent to map, live announcements, RTL and keyboard-only planning. Reserve image dimensions, lazy-load Leaflet after shell and defer nonvisible images. Budget first usable view under 3s on throttled 4G. Gate performance and accessibility at 90+, check manifest, installability and offline reload separately if no PWA score is available. These are targets, not measured results.

Landmark references for the illustration and descriptions include [London Eye](https://southbank.london/see-and-do/lastminute-com-london-eye), [National Theatre](https://southbank.london/see-and-do/national-theatre), [Globe and Tate](https://www.shakespearesglobe.com/visit/getting-here/) and [Borough Market](https://boroughmarket.org.uk/visit-us/).
