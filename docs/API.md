# REST contract | v1 proposal

HTTPS /v1, UTF-8 JSON, ISO 8601 UTC timestamps, UUID IDs, metres and seconds, explicit currency codes. G means guest session or signed-in user. U requires verified user. O requires ownership. M requires moderator role. Public reads of shared trips require the opaque link secret. Cookie clients obtain CSRF token from GET /session and send X-CSRF-Token on mutations. Android uses authorization bearer tokens. Apply scoped rate limits even to guests.

Success returns 200 with {data,meta} unless specified. Lists return data arrays and meta.nextCursor, optional cursor and limit 1–50. POST creation returns 201, asynchronous requests 202, deletes 204. Write retries use Idempotency-Key. Trip edits require If-Match revision. Validate unknown fields strictly. Optional fields use ?. Path parameters appear in braces. Query fields for GET, JSON bodies otherwise.

|Access|Method and path|Input|Data on success|
|---|---|---|---|
|G|GET /session|none|userId?, csrf, consentVersion?|
|G|POST /auth/signup or /auth/login|email, password|202 challengeId, expiresAt, resendAt|
|G|POST /auth/forgot|email|202 same challenge shape even for unknown accounts|
|G|POST /auth/resend|challengeId|202 replacement challenge|
|G|POST /auth/verify|challengeId, code string of six digits|userId, onboardingRequired and session cookies or native token pair. Reset purpose returns resetGrant only|
|G|POST /auth/reset|resetGrant, newPassword|204|
|Refresh credential|POST /auth/refresh|cookie or native refreshToken|rotated pair or cookies, expiresAt|
|U|POST /auth/logout|allDevices boolean|204|
|G|GET /search|q 2–160 chars, locale, bounds?|label, point and source per hit|
|G|GET /capabilities|point|modes, coverage, weatherAvailable|
|G|POST /routes|points 2–12, mode car/bike/walk/transit, departure?, alternatives boolean|array of routeId, GeoJSON line, distanceM, durationS, attribution, expiresAt|
|G|POST /discover|routeId XOR center, radiusM 50–20000, filters, cursor?, limit?|ranked Place array, meta contains sources, coverage and stale flag|
|G|GET /places/{id}|locale, routeId?|Place with hours, access, photos and evidence|
|G|GET /areas|point or placeId, locale|name, topics array of kind, text, sourceUrl, checkedAt and optional placeIds|
|G|POST /genie|message up to 2000 chars, locale, routeId?, center?, constraints?, priorTurnId?|turnId, clarification? or summary, placeIds, reasons and citations, mode model/template|
|G|GET /emergency|point, locale|verified contacts and facilities with source, checkedAt and coverage|
|U|GET or PATCH /me|on update displayName?, locale?, theme?, reminders?|account summary|
|U|GET or PATCH /me/taste|on update interests?, party?, diet?, budget?, access?, style?|explicit, inferred, explanation|
|U|DELETE /me/taste|retainExplicit boolean|204, remove learning evidence|
|U|PUT /me/consent|history boolean, version|effectiveAt, history|
|U|POST /me/events|up to 50 eventId, kind, placeId?, coarseFeatures, occurredAt records|202 acceptedCount, deduplicated|
|U|GET or DELETE /me/history|cursor? on GET|event list or 204|
|U|POST /me/export or DELETE /me|fresh verification grant|202 jobId|
|O|GET /jobs/{id}|none|status, expiringDownloadUrl?|
|U|GET /favourites|cursor?|Place array|
|U|PUT or DELETE /favourites/{placeId}|none|204|
|U|GET or POST /trips|cursor? or Trip input|summaries or created Trip|
|O|GET, PATCH or DELETE /trips/{id}|partial Trip on PATCH, replace ordered stops atomically|Trip with ETag or 204|
|O|POST /trips/{id}/shares|expiresAt, includedFields|shareId, url, expiry|
|O|DELETE /shares/{id}|none|204|
|Public|GET /shared/{secret}|none|redacted read-only Trip, no owner metadata|
|U|PUT or DELETE /devices/{id}|platform, pushSubscription on PUT|204|
|O|POST /trips/{id}/reminders|deviceId, localTime, timeZone|reminderId, dueAt|
|O|DELETE /reminders/{id}|none|204|
|G|GET /places/{id}/reviews|cursor?, source?|published reviews with source and helpfulCount|
|U|POST /photos|multipart image JPEG, PNG or WebP up to 8 MB|202 photoId, scanStatus|
|U|POST /places/{id}/reviews|stars integer 1–5, text up to 2000 chars, photoIds up to 5|202 reviewId, moderationState|
|O|PATCH or DELETE /reviews/{id}|review fields on PATCH|pending review or 204|
|U|PUT or DELETE /reviews/{id}/helpful|none|204|
|U|POST /reviews/{id}/reports|reason, detail?|202 reportId|
|O|POST /reviews/{id}/appeals|reason|202 caseId|
|M|GET /moderation|state, cursor?|cases with evidence|
|M|PATCH /moderation/{caseId}|decision, reason|new state, auditId|
|Public|GET /releases/android|none|version, bytes, sha256, sameOriginUrl, publishedAt|

Point = [longitude, latitude] with finite values in ±180 and ±90. Encode GET points as comma-separated pairs. Place includes id, name, point, types, offsetM?, detourS?, price?, dietaryTags, rating? {source, mean, count, checkedAt}, score?, reasons and attribution. Rating source labels are Google, Travel Genie community or Open data. Null means unavailable. Filters include types[], minStars?, priceBand?, currency?, cuisines[], diet[], openAt?, maxOffsetM?, access[] and strictFields[]. Trip input contains title, mode, ordered stops [{day, position, point, placeId?, notes?}] and timeZone. Output adds id, revision, updatedAt. Owner ID always comes from the session.

## Failure contract

~~~json
{"error":{"code":"OTP_EXPIRED","message":"Request a new code.","requestId":"opaque","retryAfterSeconds":30}}
~~~

400 malformed JSON, 401 missing or expired login, 403 wrong scope or consent required, 404 unknown or inaccessible private object, 409 stale revision or duplicate review, 410 expired route, code or share, 413 oversized file, 422 invalid fields, OTP_INVALID or MODE_UNAVAILABLE, 429 rate limit or exhausted attempts with Retry-After, 503 unavailable dependency, 504 timeout. Include fieldErrors for correctable inputs. Never expose account existence or provider secrets. Return an empty array for a successful search with no matches. Partial success must carry meta.warnings and evidence timestamps. Retry only safe or idempotent requests.
