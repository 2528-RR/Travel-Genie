# Source notes

## Bengaluru to Mysuru

The default car trip uses [this OSRM request](https://router.project-osrm.org/route/v1/driving/77.5946,12.9716;76.6394,12.2958?overview=full&geometries=geojson&steps=false). The raw response is in db/route.json. The 143,453.5 metre route and 7,133 second duration are routing estimates without live traffic. They do not guarantee access from the expressway.

db/places.json contains an Overpass snapshot of 1,405 named objects from OpenStreetMap at 2026-12-19 04:55:48 UTC. © OpenStreetMap contributors. This extract is available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). Keep this attribution with the data and follow [OSM copyright requirements](https://www.openstreetmap.org/copyright). The project includes the raw extract so the initial experience works without sending a new bulk query. The db/seed.mjs helper records the query used to generate it. Do not repeatedly refresh the extract against public infrastructure. Update a staging copy first.

An exact ST_DWithin filter at 1,200 metres returned 868 of these objects. The main list showed 649 after separating healthcare, pharmacies and police for SOS. Local edits and new data may change those counts. Names, tags, cuisine and opening information can be missing or outdated. The refresh date of a cache row is not a verified date of inspection. Imagery consists of interactive OSM tiles, app illustrations, icons and screenshots. No public map tiles are packaged for offline use.

The app does not manufacture reviews or use OSM popularity as a star rating. Only published user submissions contribute to community scores. Optional Google reviews appear separately from the OSM map. Before enabling this service review [Google Maps attribution and display rules](https://developers.google.com/maps/documentation/places/web-service/policies). External scores are not persisted or blended into the community ranking.

## Local guide and help

The Mysuru notes refer to [Incredible India](https://www.incredibleindia.gov.in/en/karnataka/mysuru), [Mysuru Palace](https://mysore.nic.in/en/tourist-place/mysuru-palace/) and [Chamundi Hill](https://mysore.nic.in/en/tourist-place/chamunid-hill/). Other highlights depend on live Wikipedia excerpts and Wikidata descriptions. Wikipedia articles link to author history and are subject to [CC BY-SA](https://creativecommons.org/licenses/by-sa/4.0/). Wikidata structured data is CC0. Emergency dialing uses [India’s ERSS](https://112.gov.in/). No emergency call was placed during testing.

Lucide glyphs are covered by Lucide-LICENSE.txt. The signed package contains a local Android build. Keep third-party notices and review distribution obligations before release.
