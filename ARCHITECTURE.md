# FlashTwin implementation plan
Inspection found no application or project dependencies. Build a single-user loopback workstation. Vite builds React and TypeScript into static assets served by FastAPI. Use Three.js in a local metric frame to avoid globe precision and duplicate rendering engines. SQLite stores immutable JSON snapshots by ID with project keys. A worker thread performs NumPy integration and streams progress over WebSocket. No hosted account.
1. Verify health, storage and local serving.
2. Convert vector polygons and lines to east/south metres. Extrude and pick with Three.js.
3. Validate WGS84 imports and sample a local elevation grid.
4. Route cell volumes across shared edges and audit residuals.
5. Intersect occupied cells and compare saved runs.
6. Apply hypothetical drainage interventions before integration.
7. Separate external weather requests from local sensor records.
8. Dispatch supported commands to the same UI operations with explicit tool results.
9. Record incidents and revisit saved runs.
10. Build distribution and exercise the browser.
Acceptance depends on tests in README. Unverified targets remain open.

## Implemented interfaces
From the root, launcher.py loads .env and starts a single Uvicorn service. Production assets live in frontend/dist. React components use local state, typed fetch helpers and Three.js merged layer geometry. The map redraws on changes. The Python sqlite3 driver uses one connection per operation. Stored JSON records have an ID, project, kind and creation time. Separate project and timeline indices support history. Spatial tests are in-memory Shapely operations. Large jobs and multi-user workloads would require a proper queue, normalized spatial storage and permission checks.

GET /docs provides interactive REST schemas. Local writes require application/json and a same-origin browser or local HTTP client. Use Bellandur or Demo as project.
- GET /health, /city/{project}, /records/{project}, /item/{id} return service health, projected scene, history and individual JSON.
- POST /terrain/{project} or /layer/{project} with an example JSON. Preserve imported IDs with the base extract.
- POST /notes/{project} registers sensors and records readings or incidents. Example sensor body {"kind":"sensor","name":"Gauge","lat":12.928,"lon":77.6758,"value":20,"unit":"mm"}. For a reading set kind to reading, parent to returned id and value to the measured quantity. Imported HTTP clients should set source to Imported. Refresh the page to see external updates.
- WebSocket ws://127.0.0.1:8741/simulate/Bellandur accepts one JSON object such as {"rain":50,"minutes":120,"duration":120}. See Scenario in backend/model.py for full defaults. Receive progress percentages followed by id or error. Fetch /item/{id}. A single worker lock prevents overlapping simulations. Disconnecting does not cancel work. Run snapshots include inputs, dataset hash, layer IDs, start timestamp, elapsed time, water budget, peak arrays, sampled frames and counts. No random seed is used.
- POST /route/{project}/{run_id} with {"start":[-400,-400],"finish":[400,400]} in local metres. Dijkstra on noded 2D lines with peak-depth exclusion. Endpoints snap within 100 m. Grade crossings, one-way rules, closures and eligible vehicles are unknown. Path length excludes snapping.
- POST /weather with {} and /interpret with {"text":"Explain impact"} access external services when configured. The model has no direct execution privileges. The client accepts a short list of classification labels. Commands call the same run, comparison and report handlers as buttons.

The reconstruction edition adds a lazy CesiumJS viewer and an exclusive Three.js local viewer. GET /visual reports provider availability without keys. GET /cesium serves the installed Cesium distribution, /local-scene serves optional licensed data and /v1/3dtiles routes Google tile requests using a server-only key. See RECONSTRUCTION.md.

The geographic edition serves /region/tileset.json and embedded GLB tiles. The Auto source resolver in frontend/src/providers.ts gates Google on consent and falls back through local survey, imported raster, satellite and illustration. The backend serves the installed Cesium runtime or the packaged vendor fallback. See SURVEY.md. The flood grid, city vector data, simulator and persistence schema are unchanged.
