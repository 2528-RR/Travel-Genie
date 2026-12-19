# Travel Genie · India

Plan Indian routes in chat, clarify endpoints, find places along the way and explore nearby attractions. The [free public preview](https://travel-genie-2528.onrender.com) runs Express with an in-memory place index. Local development supports PostgreSQL/PostGIS. [Download the signed Android app](https://travel-genie-2528.onrender.com/TravelGenie.apk). The release signing key stays outside this repository. It is guest-only. Optional hosted inference requires LLM_API_KEY. The local desktop language model stays on the developer machine. Use ./Start-Genie.ps1 -Setup instead of npm start after npm ci and npm run build to download and start the optional local Qwen model on Windows. It uses about 2.53 GB of downloads. Use -Cpu for CPU inference. The mobile client connects to the same service as the web app.

The India search index is derived from [GeoNames cities500](https://download.geonames.org/export/dump/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The index is filtered to populated places in India and includes alternate names and coordinates. Additional OpenStreetMap snapshots for Jaipur and the Mumbai–Pune corridor are distributed under [ODbL](https://www.openstreetmap.org/copyright). See docs/Data.md for attribution.

## Local Checkpoint 2 development instructions

The local release opens a Bengaluru–Mysuru drive. It uses an OSRM route and attributed OpenStreetMap data. Community ratings start empty. This is a local test build. No domain, public release, production email or external database was provisioned.

## Run a clean checkout

Use Node 24 and npm. Open a terminal in the folder containing package.json. Windows PowerShell examples follow.

~~~powershell
npm ci
npm run build
npm start
~~~

Visit http://localhost:4317 and http://localhost:4317/#download. First startup can take a minute while PostgreSQL and PostGIS initialize. Leave the terminal running. Only one instance should open the same embedded database. The existing demonstration process uses a separate private data directory. Stop it before reusing this port, or change PORT and PUBLIC_URL together for a web-only test.

For development, leave the API running and start npx vite in another terminal. Visit http://localhost:5173. A service worker is registered on production builds only. The APK needs port 4317 for this local configuration.

An optional .env at repository root follows .env.example. With no DATABASE_URL, local storage is an embedded single-process PostgreSQL engine using PGlite’s experimental PostGIS extension. To test standalone PostgreSQL, point DATABASE_URL at a disposable PostgreSQL database with PostGIS installed and privileges to enable it. The server applies db/001.sql and imports db/places.json when places is empty. This is the initial schema only. Future migrations need versioning and rollback testing.

## Try the product

1. Open the route. Select a pin, inspect Why this, add a stop and open Itinerary. Reorder with drag or buttons. Route through stops recalculates the drive. Edit changes endpoints and modes, and removing all but one point opens area search. Tap blank map space to explore an area. The radius is the maximum perpendicular distance to the path, not the added driving distance.
2. Choose Food and ask Genie for “food halfway”. The local matcher returns only retrieved records. Halfway is projected along the route geometry, not travel time. A stricter request may have no confirmed matches. Unknown eligibility never counts as proof. Toggle Hindi for navigation under Profile.
3. Save trip, create a test account with a unique @example.invalid address and a disposable password of at least ten characters. Select Use local code then Verify. Set preferences and optionally opt into history. Save and reopen. There is no fixed demo password or code. The test inbox is enabled only without SMTP outside production. It does not confirm email ownership. Never expose this mode through a tunnel or public network.
4. Open Trips, preview sharing and create a link. It includes coordinates, title and stops. Anyone with the link and access to the same server can read it until revoked, edited or expired. Localhost links are device-local. Allow the service worker to install, save, disconnect, then reload to view offline itinerary details. Offline maps, writes and background sync are not included. Sign out to clear the local trip list.
5. Open a place to submit a review. Use only authorized test data. Pending submissions are visible to their author. Set MODERATOR_EMAIL to the exact lowercase test account and restart for moderator controls. Reviewers can mark helpful or report published content. Photos are re-encoded with metadata stripped. There is no external malware scanner.
6. Choose Get app for the APK, checksum and local QR code. Browser app installation depends on installability and platform support.

## Rebuild Android on Windows

Use JDK 21, Android SDK platform 35, Build Tools 35.0.0 and 34.0.0, platform-tools and the checked-in Gradle wrapper. Review and accept the applicable Android SDK terms yourself. Set JAVA_HOME and ANDROID_HOME. Keep the same local signing key for updates. Do not distribute the local build.

~~~powershell
npm ci
./mobile/build.ps1 -Local
~~~

The script builds Vite, synchronizes Capacitor, assembles a release variant, zipaligns, signs and verifies mobile/TravelGenie.apk. It generates a local test keystore and a matching password file under DATA_DIR or .local on first run. Restrict access to that directory. Neither file belongs in source control. The supplied APK was signed separately with a local checkpoint key. A different signing key requires uninstalling the previous test app first, which removes its private data.

With the test API running on the computer and an Android emulator open, run the following commands with platform-tools on PATH.

~~~powershell
adb devices
adb install -r mobile/TravelGenie.apk
adb shell am start -n in.travelgenie.app/.MainActivity
~~~

Android Studio emulators use 10.0.2.2 to reach the host. On a physical phone enable USB debugging only on a trusted computer, authorize the connection, then run adb reverse tcp:4317 tcp:4317 and visit http://localhost:4317/#download on that phone. Physical USB forwarding was not verified here. Installation through the browser may require allowing installs from that browser. Revoke the permission after installation. The QR code points to localhost for this checkpoint. It cannot reach the server over an ordinary mobile connection.

For a later HTTPS build, set VITE_API_URL to the API origin without /v1, TG_STORE to a private keystore file using alias genie and TG_PASSWORD to the keystore and key password through a secret manager. Run ./mobile/build.ps1 without -Local. This disables local cleartext. Never use the checkpoint key for production. For optional Firebase registration provide your own mobile/android/app/google-services.json and VITE_PUSH=1 before building. Remote delivery requires a trusted push sender. Native local reminders use the device scheduler. Browser reminders require an open page, granted notification permission and a date within the browser timer limit.

## Configuration and providers

- PORT, PUBLIC_URL and DATA_DIR select the local binding, link origin and private state. The server listens on loopback. Use a real managed PostgreSQL URL and a strong random JWT_SECRET for production. The local secret is generated automatically. HTTP-only cookies are used on web. Android uses encrypted native storage. Rate limits are process-local.
- SMTP_URL and EMAIL_FROM enable transactional delivery. Without both, keep the service local. Production mode refuses to send without SMTP. With SMTP enabled, OTP is required for sign-up, login and password reset. Codes last five minutes, allow five attempts and require 60 seconds between sends to the same address. Reset sets the new password only after verification and revokes sessions.
- LLM_API_KEY enables optional shortlist selection with an OpenAI-compatible endpoint. Override LLM_URL and LLM_MODEL as needed. It receives a question and candidate metadata. Invalid IDs and failures fall back to deterministic ranking. No arbitrary model-generated place text is displayed. GOOGLE_PLACES_API_KEY enables separate uncached Google Maps reviews for an exact name and nearby coordinate match. Neither key is required for the core flow.
- USER_AGENT should contain your own service identity and contact before provider use. CAR_URL, BIKE_URL, WALK_URL and TRANSIT_URL expect OSRM-compatible route bases. Transit requires a compatible adapter and schedule data. Nominatim is used on submit for Indian searches. Overpass, Wikipedia and Wikidata availability varies. Do not use community endpoints for production load. Cached results can be incomplete or stale. Replace them with dedicated services and complete the compliance review first.
- See [OSM licensing](https://www.openstreetmap.org/copyright), [tile usage](https://operations.osmfoundation.org/policies/tiles/), [geocoder policy](https://operations.osmfoundation.org/policies/nominatim/), [FOSSGIS routing](https://routing.openstreetmap.de/about.html), [Google attribution](https://developers.google.com/maps/documentation/places/web-service/policies), [emergency services](https://112.gov.in/) and [OWASP reset guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html). See docs/Data.md for snapshot provenance.

## Verification

Run with the local service running and Chrome installed. The tests create disposable accounts in the configured local database. Never run against a live service. Repeated tests can hit the per-IP OTP quota. Allow the window to expire or restart the isolated local test process.

~~~powershell
npm run check
npm run lint
npm test
npx tsx tests/e2e.ts
npx tsx tests/download.ts
npx lighthouse http://localhost:4317 --only-categories=performance,accessibility,best-practices --chrome-flags="--headless"
~~~

The E2E test takes desktop and phone screenshots in docs/checkpoint. It deliberately simulates disconnection, so network failures during that stage are expected. The browser download test requires the signed file in mobile. The source archive includes that file. View docs/Checkpoint2.md for tested scope, limitations and differences from the proposed design. The original Phase 1 documents describe intended behavior, not a claim that all production requirements are implemented.




