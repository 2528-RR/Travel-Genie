# Engineering design | Proposed, pending approval

## Runtime and trust boundaries

~~~mermaid
flowchart LR
 web[React TypeScript Vite PWA] --> ui[Tailwind, Framer Motion, Leaflet]
 apk[Signed Capacitor Android] --> ui
 ui --> state[Zustand UI and React Query server cache]
 state <--> local[IndexedDB saved trips and outbox]
 state --> api[HTTPS Express TypeScript and Zod]
 api --> db[(PostgreSQL and PostGIS)]
 api --> auth[Auth and email OTP]
 api --> search[Provider adapters and cache]
 search --> geo[Nominatim, OSRM, Overpass]
 search --> facts[Wikipedia, Wikidata, optional Places]
 api --> genie[Retrieve and rank]
 genie --> search
 genie --> model[LLM adapter]
 model --> guard[Validate references and claims]
 guard --> api
 db --> jobs[Reminder and cleanup jobs]
 jobs --> push[Web Push and Android push]
 api --> media[Private photo quarantine]
~~~

One repository with /web, /mobile, /server, /db and /docs. Serve the shell, manifest, service worker and signed versioned APK via HTTPS. Proxy /v1 to Express on a Node container with managed PostGIS. Sites can serve a design preview. Its Worker runtime does not directly host this Express and PostgreSQL stack. Keep production hosting separate unless an external API integration is approved. Android bundles the same web build with native location, back, share, notification and haptics adapters. Cache the shell and explicitly saved itineraries only. No bulk offline public tiles. Keep sensitive API responses out of shared caches.

Search sends a submitted query to a throttled adapter. Route uses ordered coordinates and mode, stores a short-lived opaque handle scoped to the session, then queries a buffered bounding region for missing permitted data. Normalize and deduplicate by source identity, then compare names and proximity with manual review for ambiguous matches. Filter locally in PostGIS, project onto ordered segments, and route shortlisted detours only. On loops use segment and cumulative travel time, not just nearest straight-line midpoint. Area requests use a point radius instead.

## Data model

~~~mermaid
erDiagram
 ACCOUNT ||--o{ SESSION : owns
 ACCOUNT o|--o{ CHALLENGE : verifies
 ACCOUNT ||--o| PROFILE : sets
 ACCOUNT ||--o{ EVENT : permits
 ACCOUNT ||--o{ TRIP : owns
 TRIP ||--o{ STOP : orders
 TRIP ||--o{ SHARE : exposes
 TRIP ||--o{ REMINDER : schedules
 PLACE o|--o{ STOP : identifies
 PLACE ||--o{ SOURCE : documents
 ACCOUNT ||--o{ FAVOURITE : saves
 PLACE ||--o{ FAVOURITE : selected
 ACCOUNT ||--o{ REVIEW : writes
 PLACE ||--o{ REVIEW : receives
 REVIEW ||--o{ PHOTO : contains
 REVIEW ||--o{ VOTE : receives
 REVIEW ||--o{ REPORT : triggers
 ACCOUNT ||--o{ VOTE : casts
 ACCOUNT ||--o{ REPORT : files
~~~

UUID primary keys unless composite, timestamps in UTC, coordinates WGS84 longitude first. Foreign keys follow diagram. Proposed columns and constraints follow.

|Relation|Fields and invariants|
|---|---|
|account, session|unique normalized email, password_hash, verified_at, status. Session has account_id, family, refresh_digest unique, device, expires_at, revoked_at|
|challenge|email_digest, optional account_id, purpose, pending password hash for signup, encrypted delivery address, code_mac, expires_at, consumed_at, attempts 0–5, next_send_at|
|profile, event|account_id unique, explicit and inferred JSONB, consent_version, consent_at, locale. Event has account_id, place_id nullable, kind, coarse features, occurred_at|
|place, source|canonical name, categories, geog geography(Point,4326), attributes JSONB. Source stores place_id, provider, external_id, URL, fetched_at, expires_at, license, permitted facts. Unique provider and external_id|
|route_cache, area_fact|scope digest, mode, line geography(LineString,4326), duration, distance, expiry. Area facts keyed by area, locale, topic and source with valid dates|
|trip, stop|owner_id, title, mode, revision, updated_at. Stop has trip_id, day, position, optional place_id, coordinate, notes. Deferrable unique trip/day/position|
|share, reminder, device|trip_id, token_digest unique, expiry, revoked_at, redacted snapshot. Reminder has trip_id, device_id, zone, due_at, status. Device has owner_id and encrypted push subscription|
|favourite, vote|unique account/place and account/review pairs respectively|
|review, photo, report|unique account/place, stars 1–5, text, moderation state. Photo has review_id, object_key, scan state. Report has review_id, reporter_id, reason, outcome, moderator_id|
|audit, job|actor, action, target, time and redacted outcome. Jobs have unique dedupe_key, due_at, attempts and lock_until|

~~~sql
CREATE INDEX places_gix ON place USING gist (geog);
CREATE INDEX routes_gix ON route_cache USING gist (line);
CREATE INDEX events_recent ON event(account_id, occurred_at DESC);
CREATE INDEX source_expiry ON source(expires_at);
SELECT p.id, ST_Distance(p.geog,r.line) AS offset_m
FROM route_cache r JOIN place p ON ST_DWithin(p.geog,r.line,$2)
WHERE r.id=$1 AND r.scope_digest=$3 AND r.expires_at>now()
ORDER BY offset_m,p.id;
~~~

Migrate in order. 001 enable PostGIS and identity, 002 places, provenance and spatial indexes, 003 routes and trips, 004 reviews and moderation, 005 consent, events and jobs. Record checksums, test clean install and upgrade on staging, seed only attributed fixtures separate from production. Expand schema first, backfill in bounded batches, validate constraints and query plans, switch reads, then remove old columns after rollback window. Use concurrent indexes outside transactions on populated tables. Snapshot and rehearse restore before destructive changes.

## Genie and ranking

1. Extract intent, constraints, time zone and group. Ask one short question when conflicting or missing information changes feasibility. Send only consented context. Treat retrieved text as untrusted data.
2. Retrieve route or area candidates with source IDs. Apply strict exclusions before scoring. Never substitute unknown opening hours, dietary compliance, weather, access or safety for confirmed facts. For a midpoint request filter by cumulative time band first.
3. For each permitted rating source separately, use Q = ((n × mean + 10 × prior)/(n + 10) − 1)/4 where prior is that category and source mean on the 1–5 scale. Use 0.5 for missing evidence and label unrated. Prefer community when available, otherwise permitted external data. Show original source, average and count separately. Do not combine restricted data or reinterpret popularity as a star rating.
4. D = max(0, 1 − offset_m/radius_m). T is the weighted mean of matching cuisine, budget, ambience and style attributes using weights 3,3,2,2 and values 1 match, 0 mismatch, 0.5 unknown. F = 2^(-days_since_evidence/90), unknown 0.5. Score = 100 × (0.40Q + 0.25D + 0.25T + 0.10F). Guest T uses current request only. Tie-break by smaller offset then stable ID. Test vector Q=.8, D=.6, T=1, F=.5 gives 77.
5. For opted-in accounts sum feature evidence with weights search +1, tap +1, save +3, completed visit +2, rating (stars − 3), explicit skip −1. Cap repeated signals per place/day, halve after 60 days. Infer preference after three distinct places with net evidence ≥3, dislike ≤−3. Explicit choices always win. Never infer disability or dietary restrictions. Reset deletes evidence and derived values, with an option to retain explicit choices.
6. Give the model only bounded candidate IDs, allowed evidence fields and computed contributions. Require structured IDs and evidence pointers. Reject unsupported IDs or facts, render names, distances and rating labels from records, and use deterministic cards on validation failure. Explain the largest verified positive factors in plain language. No matches → explain missing evidence or offer a wider radius. No automatic writes from chat.

## Security, consent and operations

- Argon2id with unique salts and benchmarked cost. Generic credential errors and similar timing. Generate six random digits with a cryptographic RNG, store only keyed HMAC bound to challenge, address and purpose. Keep key separate from DB. Atomic verification and consumption, five minutes, five guesses, resend invalidates previous code after 60s. Initial limits 5 sends per address and 20 per IP per hour, additional verification throttling across challenges. Use shared counters. Single-use reset grant expires in five minutes. Email outage never bypasses authentication.
- Require OTP for every new login. Signed access JWT 10 minutes and rotating refresh JWT 30 days with issuer, audience, expiration, session and token IDs validated. Reject replay and revoke family. Web Secure HttpOnly SameSite cookies, origin checks and CSRF tokens on writes. Android Keystore-backed storage and bearer access. Never store tokens in browser localStorage. Logout and password reset revoke sessions. Check ownership server-side on every object.
- Helmet CSP, explicit CORS origins, TLS, Zod bounds and parameterized SQL. Limit media bytes and pixels, inspect signatures, strip EXIF, re-encode, scan and moderate before publishing. Restrict moderator roles. Encrypt database and backup storage, redact logs, exclude coordinates, prompts, OTPs and tokens from analytics. Apply per-account and IP quotas with Retry-After.
- Proposed defaults pending jurisdiction review. Guest routes expire in 30 minutes. Separate opt-in for history, location, voice and notifications. Retain coarse events 90 days, no raw audio or persistent chat by default. Revoking consent stops collection and clears inferred data. Export and delete on request, purge local user data at sign-out, expire backups after 30 days and reapply deletions after restore. Share links use 128 random bits, expire after seven days and are revocable. Explain that copied data cannot be recalled.
- Review against [OWASP authentication guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html) and [Nominatim policy](https://operations.osmfoundation.org/policies/nominatim/). Review provider licensing, attribution, retention, privacy jurisdiction and production quotas before enabling adapters.

## Dependencies and failure behavior

|Dependency or risk|Decision|
|---|---|
|OSM, Nominatim, OSRM, Overpass, Wikimedia|No default key. Attribute originals, identify service, cache only permitted fields, throttle public Nominatim globally to at most one request/second with no autocomplete. Back off on 429. Use cached dated data or manual pins. Move to dedicated providers or self-host before load exceeds policy.|
|Transit, cycling, walking, weather|Require matching routing profiles, local transit feeds and a weather source respectively. Disable unsupported modes and ask for current conditions if unavailable.|
|Google Places|Optional GOOGLE_PLACES_API_KEY. Keep disabled on Leaflet unless terms expressly allow intended display and storage. Use community and licensed open ratings otherwise.|
|Generative chat|LLM_API_KEY for hosted inference or configured self-hosted endpoint. Without either, use ranked cards and templates.|
|Verification email|EMAIL_API_KEY and verified EMAIL_FROM or SMTP credentials required for real delivery. Local test inbox for development only. Guest exploration remains available.|
|Push, release and media|FCM project credentials for Android push, generated VAPID pair for web push, Android signing keystore and passwords for release, storage credentials if using private object storage. Fall back to in-app reminders and text reviews. Never publish unsigned binaries.|
|Service secrets|Generate OTP HMAC, JWT signing and encryption keys during setup. DATABASE_URL from provisioned PostGIS. Document variable names in .env.example. Keep actual secrets in server or CI secret stores.|
|Weak connectivity and emergencies|Retry with capped backoff. Label stale results, suppress stale safety claims. Do not route from a sketch or substitute an unverified emergency number.|

No keys are required to review this design. Production decisions still needed include first geography, provider budget, retention jurisdiction and release ownership.
