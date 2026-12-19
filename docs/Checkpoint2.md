# Travel Genie | Checkpoint 2 review

## Local demonstration

Start at [Explore](http://localhost:4317) or [Get app](http://localhost:4317/#download). The local server must be running. The India route is a real snapshot, not live traffic. Test with a disposable address and the local inbox. No payment, external email, system emergency call or deployment is involved.

|Screen|Desktop|Phone browser|Android 11 emulator|
|---|---|---|---|
|Explore|[1440 × 930](checkpoint/Route1440.png)|[390 × 844](checkpoint/Route390.png) · [360 × 800](checkpoint/Route360.png)|[1080 × 2280](checkpoint/Android.png)|
|Place|[Details](checkpoint/Detail1440.png)|[Details](checkpoint/Detail390.png)|[Saved trip](checkpoint/AndroidTrips.png)|
|Genie|[Results](checkpoint/Genie1440.png)|[Results](checkpoint/Genie390.png)|[Results](checkpoint/AndroidGenie.png)|
|Install|[Download panel](checkpoint/Download.png)|[Instructions](../README.md)|[APK](../mobile/TravelGenie.apk)|

## Evidence

- Node/TypeScript type checking and ESLint passed. Five automated test cases passed. These cover scoring, OTP generation, expiry boundary, five-attempt lockout, single use, guest restrictions, refresh replay, sharing, revocation, real PostGIS distances and candidate grounding. See [test log](checkpoint/tests.txt).
- Chrome automation passed the main journey at 1440 × 930 and 390 × 844. It exercised planner confirmation, Food filtering, place detail, adding a stop, sign-up with local OTP, preferences, saving, reopening, Genie and offline reload. A third viewport was checked at 360 × 800. The desktop Explore axe scan found no violations in its WCAG 2 A/AA and 2.1 A/AA rulesets. This does not establish accessibility of every screen.
- Final local [Lighthouse JSON](checkpoint/lighthouse.json) measured performance 92, accessibility 100 and best practices 96. First contentful paint was 0.8 seconds. Largest contentful paint was 3.4 seconds, above the three-second target. Earlier optimized runs scored 89–90. Tile timing varies. Lighthouse 13 did not produce a PWA category score. Offline reopening was tested separately. Installation on a physical phone remains unverified.
- Built a Capacitor release variant, signed using a local test key, verified v1, v2 and v3 signatures and installed on an Android 11 API 30 x86_64 Pixel 4 emulator. Emulator checks included launch, a route with retrieved markers, a Genie query, local email-code flow, retained session and saving. During iteration an older WebView failed to switch between open dialogs after verification. The session survived restart. A guard was added and the save-to-trips transition was verified. The final rebuild was installed and launched. Full native regression, physical hardware, real GPS, microphone, haptics, notification delivery and OS share integrations remain to test.
- Automated Chrome download matched the signed APK byte-for-byte by SHA-256. Version 1.0, 4,302,342 bytes. SHA-256 c95889b8b2ed1b6bce7006d2f8d87d66b97756a2982bea601dcd8677731398f3. This release targets a local API and is unsuitable for public distribution.

## Scope and limitations

The application uses the approved technology stack. Vite builds the web UI shared with Capacitor. React Query handles API data, Zustand holds the active trip and panel, Tailwind supplies utilities, Framer Motion handles press feedback and Leaflet renders OSM. Express uses PostgreSQL SQL and PostGIS geographies. The default local database is embedded PGlite. A separate PostgreSQL server has not been verified.

|Area|Implemented|Remaining work|
|---|---|---|
|Map|India search, manual pins, one-point discovery, drive, bike, walk, routing alternatives when returned, via stops and radius search|Transit requires a configured feed adapter. Road distances to individual stops, accurate detour times and traffic are unavailable. Corridor retrieval is sampled and bounded. Pin display is decluttered.|
|Local guide|Sourced Mysuru highlights, Wikipedia and Wikidata adapters, SOS and mapped emergency services|No comprehensive seasonal, festival, shopping, safety or hidden-gem coverage across India. Provider outages may leave areas sparse.|
|Genie|Text, browser speech where supported, local intent matching, optional bounded LLM reranking, evidence-based reasons|Local matching covers a subset of natural language. No autonomous live weather, contextual multi-turn reasoning or reliable handling of every party, budget and accessibility combination. Some questions return clarification rather than recommendations.|
|Personalisation|Opt-in history, weighted event decay, editable preferences, reset, ranked results with reasons|Taste matching is simplified. Halfway uses geometry, community priors use the current corridor, and inferred taste is reflected through matches and history. There is no separate inference editor.|
|Accounts|bcrypt, emailed codes with SMTP or local inbox, signed access and rotating refresh JWTs, recovery and sign-out|No real SMTP test. Account export, self-service deletion, shared production throttling, full audit logging and independent security review are outstanding. Local inbox is for loopback testing only.|
|Trips|Create, name, edit, reorder and assign days, favourites, version checks, expiring links, saved offline details, reminders|Offline cache uses localStorage, not encrypted IndexedDB. No offline map packs, offline edits, conflict merge or remote reminder worker. Firebase registration is optional and unverified.|
|Reviews|Community posting, photos, moderation, votes, reports and separate optional Google review lookup|Google and LLM keys were absent. Moderation is a single configured account with no appeal workflow or malware scanner. Full review lifecycle was not included in E2E tests.|
|UX|Responsive map, bottom sheet, desktop sidebar, appearance switching, Hindi navigation, skeletons, stop undo, keyboard move controls|Partial translation, limited gesture support and no complete multilingual catalogue or assistive technology audit.|

The Phase 1 proposal is preserved in Design.md, Engineering.md and API.md. The actual API uses /v1/auth/begin and /verify, /routes, /discover, /genie, /area, /taste, /events, /history, /trips, /share, /shared, /favorites, /reviews, /feedback, /moderation, /devices and /release. Some names and response shapes differ from the proposal. Inspect server/index.ts, auth.ts and geo.ts for the implemented contract. See Data.md for sources and README.md for setup.

## Decision

Review this as a local development checkpoint. Do not expose the test inbox or local CORS configuration publicly. Resolve remaining product priorities, physical testing, secrets, provider terms, hosting and release-key ownership before a production release. Phase 3 has not started.
