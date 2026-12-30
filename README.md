# FlashTwin • Bengaluru digital twin

Open the Bengaluru atlas at http://127.0.0.1:8741 after starting the application. Search Whitefield and choose Drone, or use Layers and Storm. Read [METRO.md](METRO.md) for the regional workflow, dataset coverage, assumptions and limitations. The 64 × 64 km study area is separate from the historical 2022 BBMP wards. Use the Bellandur lab link for the original workflow described below.

**Start here.** Extract the entire ZIP to a new writable folder. On Windows run Setup-FlashTwin.bat, then Start-FlashTwin.bat. Leave the console open. Use Python 3.12 and Node.js 24 LTS. For a quick start with Python alone, the release ZIP includes prebuilt web assets and a CesiumJS runtime under vendor. When building from source, run npm ci in frontend first. Do not replace an existing database. Back it up before copying it into a stopped installation.

## Inside the Bellandur lab
The default offline view shows a real 8 × 8 km Sentinel-2 satellite image over a 3D Copernicus elevation mesh. The image date is 6 February 2025. Resolution is 10 m for the image and roughly 30 m for elevation. Zoom cannot reveal smaller features. The white boundary marks the original 1 km² hydraulic domain. The wider area supplies visual context only. A 3D Tiles file format alone does not establish that a dataset is photogrammetry.

- **Region** returns to the regional view. **Orbit** centres the study square. **Plan** looks straight down. Click within the square for model elevation, intersecting footprint or nearest mapped road within 4 m, and simulation metrics. Footprint association uses local horizontal coordinates. It cannot identify a particular structure in the source mesh with certainty.
- **Flood lab** uses the original numerical engine. Run a storm, then play or step the timeline. Colour is a classified depth overlay on tiles. The overlay can colour rooftops. Do not read building inundation heights from the image. No velocity layer is fabricated.
- **Quality** changes screen resolution and streaming budgets. Start at Medium for a GTX 1650. Try High when there is headroom. Local browser tests used software WebGL, not a physical GTX 1650.
- **Auto** selects Google after explicit session consent, then enabled local 3D Tiles, imported aerial imagery, bundled satellite terrain, and finally estimated architecture. Use the selector to override it. Missing credentials, incompatible files or interrupted streams are reported. If aerial imagery is installed and the local 3D layer fails, Auto can use the aerial instead. A valid Google response can still contain terrain only. See https://developers.google.com/maps/documentation/javascript/3d/coverage before expecting buildings.
- **Architecture** is the previous estimated illustration. Subsurface, incidents, Demo and vector editing may switch to this analysis view. Restore Auto after layer editing. A synthetic feature does not become a verified building by being placed on a real image.
- **Photorealistic** requests Google Maps 3D Tiles after confirmation. This is optional, requires billing and shares viewed areas. Set FLASH_TILES_KEY in .env and restart. Restrict it to the API, server addresses where appropriate and spending quotas. Use FLASH_GOOGLE_ENABLED=0 to disable it. This route was not tested with a paid account. Do not share keys. Check terms before use.
- **Local tiles** opens trusted licensed ECEF 3D Tiles in scene/tileset.json. For a textured drone GLB follow SURVEY.md. Click a surface to target Drone or Street. Close-ups require good source data and a correct anchor.

See SURVEY.md for new source workflows, RECONSTRUCTION.md for the earlier analytical renderer, SOURCES.md for credits and the notes below for model assumptions. No local survey, high-resolution orthophoto, API credential or measured facade model is bundled.

Explore one square kilometre of Bellandur, Bengaluru, and a separate synthetic test basin. The application includes a built browser client, server, example imports, code and tests. No optional account is required. This is an experimental scenario lab. Never use outputs as warnings, flood forecasts, engineering designs or evacuation guidance.

## Windows quick start
1. Extract the entire ZIP to a writable local directory. Use 64-bit Python 3.12 with python on PATH and Node.js 24 LTS with npm. Enable hardware acceleration in a WebGL 2 browser.
2. Double-click Setup-FlashTwin.bat. Confirm project-local installation. The first setup downloads packages, creates .venv, builds the client, initializes SQLite and runs tests. Existing .env is preserved. npm ci recreates frontend/node_modules.
3. Double-click Start-FlashTwin.bat. Leave the console open. If necessary open http://127.0.0.1:8741. Both UI and API use this one port. Do not double-click index.html.
4. Wait for simulations to finish before closing. Use Stop-FlashTwin.bat or Ctrl+C in the service console. The stop helper removes the local marker watched by this launcher only. A port conflict requires closing the other instance or freeing port 8741.

For a quick launch with the bundled client on Linux/macOS, run from the extracted directory.

    python3 -m venv .venv
    . .venv/bin/activate
    python -m pip install -r requirements.txt
    python launcher.py

To rebuild use npm ci then npm run build inside frontend. Restart from project root. For a GPU issue try System → Low or another browser. Report errors from the console. A blank database is created automatically if flash.db is absent. After stopping, back up flash.db together with the code and city.json. To restore, stop, preserve a separate copy of the current database, and put the saved files back. No automatic retention limit. SQLite and .env are plaintext. Restrict folder access. Never publish this folder with local credentials, personal information or logs. Run on a trusted computer only. No remote authentication or public hosting support.

## Bellandur lab walkthrough
- Start on Bellandur. Drag to orbit, right-drag to pan, scroll to zoom. Click a structure. Inspect shows the tile metadata and estimated surface. Plan and Orbit reset the camera. Layers are in City overview.
- Open Flood lab. Keep heavy rain at 70 mm/h for 60 minutes with a 90-minute simulation. Run. The result opens at the final sample. Press Play to restart. Bars show relative stored volume. Depth colours start at 5 mm. Exposure uses 100 mm, an illustrative threshold only. Each result automatically persists. Adjust a parameter and rerun to duplicate with changes.
- Open Flash Assistant. Click “Compare normal and 50% blockage”, then Execute locally. This runs two jobs. Comparison lists newest first, using the first checked entry as baseline. Use checkboxes to compare up to four. Ask “Generate report”, then print or download JSON. The print map reflects the current camera and time. Full-run metrics include all solver steps unless marked sampled.
- Switch to Demo → Subsurface. The orange line is synthetic. In Flood lab expand Infrastructure planning, compare zero versus 150 mm/h drain bonus. Pick a point → Target this cell to position a pump, terrain raise or external inflow. The Overflow proxy preset enables a hypothetical reservoir upstream. A pump failure sets removal to zero. Compare against a run with a nonzero pump.
- In Demo, run a zero-rain scenario. In Incidents click one street intersection, set route start, select another intersection and compute a connection. The yellow path is a synthetic accessibility experiment. Log an incident or register a sensor in Sensors, select its label and store a manual reading. High readings compare against the registration threshold. Reselect the registration option for a new sensor.
- In Environment, Bellandur weather is fetched only on demand. It transmits the fixed centre to Open-Meteo. Check timestamp before use. Weather never automatically changes rainfall. For optional classification copy .env.example to .env if absent, set a trusted chat completions endpoint and model, and restart. Prefer loopback or HTTPS. Only the explicit model button sends entered text after confirmation. It can classify six intents. Local commands and the simulator work independently.
- GIS studio accepts a WGS84 FeatureCollection with two-dimensional longitude/latitude coordinates, simple hole-free Polygon (building, water) or LineString (road, drain, channel), properties.kind, optional numeric height in metres. Include source and licence properties. Limit 2.9 MB and 2,000 features per upload. Append only. Use examples/drain.geojson for a hypothetical line. Source JSON stays in SQLite. Geometry editing and reprojection are external.
- Terrain JSON uses source, datum and z, a 32×32 north-to-south matrix in metres, west to east within each row. Centres lie 15.625 m from the edges. Local x = (longitude − 77.6758) × 108500, y = (12.928 − latitude) × 111320. Bounds ±500 m. Prepare externally and check datum and registration. examples/bowl.json is synthetic. Back up first. Earlier terrain runs remain downloadable but require matching database restoration for map replay. Appended vectors remain visible over older runs. Newly added objects have no old impact record.

## Model FT-1
Depth h and surface elevation z are in metres. Fixed 5 s steps, square cells of width d, no flux through perimeter. Coarse mode averages 2×2 source cells. Rain depth = intensity × dt / 3,600,000. Early and late triangular curves scale mean intensity by 2(1−t/T) and 2t/T respectively, so instantaneous peaks can reach twice the entered mean. Add inlet discharge × dt / d². Optional constant-area reservoir receives that inlet plus direct rainfall, removes available outlet flow scaled by unblocked fraction, then sends volume above crest to the selected cell. The lake's external area is additional to the square. No measured lake calibration or upstream catchment routing.
 
Remove available infiltration at f × (1−saturated fraction) × (1−impervious fraction), then drainage at (capacity + drain-line bonus in intersecting cells) × (1−blockage fraction), then available pumping at the target. These are local sinks. Raising a cell changes model elevation only. Buildings and roads are passive receptors. Mapped water polygons are context only.

For each orthogonal pair, H = z + h. Let m = min(upstream h, absolute head difference). Transfer a depth min(0.12m, dt / (0.06d) × m^(5/3) × sqrt(|ΔH| / d)) from higher to lower H simultaneously. This Manning-inspired diffusive approximation limits total outgoing depth to 48% per step. It omits inertia, pipe hydraulics and subgrid topography. Fixed roughness and limiter can strongly affect travel times. Reject nonfinite or negative states and absolute final water budget errors above 0.001 m³. Water display is a terrain-draped colour overlay with a small rendering offset. Use numerical readouts for depths.

Arrival and duration are seconds at ≥0.10 m (-1 arrival means never). Exposure is maximum over any touched cell, even edge contact. It can greatly overcount. No entrance elevations, vulnerability or damage factors. Reported extent samples stored frames every 1–4 minutes. Peak and feature counts use every step. To assess sensitivity compare 16 and 32 cells across, vary infiltration and capacity independently, and compare peak, storage and counts. Differences indicate sensitivity, not statistical confidence. Historical observations are required for predictive validation.

## Verification and outstanding work
Run python test_engine.py for the eight backend and numerical tests. For browser automation on Linux install playwright, run python -m playwright install chromium, then bash test-ui.sh. Set CHROMIUM to an alternate executable if needed. The browser test creates a temporary database on port 8741. Tests cover picking, run creation, playback stepping, command comparison, report export, history and Demo. Build checks TypeScript. Linux Chromium was exercised using software graphics. Native Windows launch, hardware performance, external model and current weather availability remain unverified.

| Phase | Working scope | Open acceptance items |
|---|---|---|
| 1 | Local service, UI, SQLite, launcher helpers | Windows acceptance, migrations, roles |
| 2 | Imported vector scene and surface, estimated geometry | Verified photogrammetric coverage, street surveys and measured materials |
| 3 | Bounded GeoJSON and elevation grids | General CRS, raster GUI, editing, quality dashboard |
| 4 | Conservative screening and reservoir proxy | Catchment, observed lake levels, velocity solver, calibration |
| 5 | Impact and saved run comparisons | Synchronized viewports, vulnerability, uncertainty ensembles |
| 6 | Drain lines, pump, barrier and permeability settings | Surveyed networks, hydraulics, infrastructure costing |
| 7 | HTTP readings, manual threshold log, weather request | MQTT, automatic health alerts, weather archive |
| 8 | Deterministic commands, optional classifier | Autonomous agents, unrestricted language, voice and vision |
| 9 | Local incidents, experimental connectivity, replay | Dispatch, verified routes, historical imagery, citizen evidence |
| 10 | Capture, print, JSON, system status, two workspaces | Arbitrary cities, cinematic tours, traffic, full performance and security validation |

Read SOURCES.md before sharing map output. See ARCHITECTURE.md for API details.

## Google Maps test at Bellandur

1. Open https://console.cloud.google.com/apis/library/tile.googleapis.com in your billing-enabled project. Enable Map Tiles API. Restrict a dedicated key to Map Tiles API and the relay's public IP where practical. Set quotas. This local application cannot administer Google Cloud.
2. Open FlashTwin on 127.0.0.1:8741. Select Google Maps and enter the key locally in the password field. Test Bellandur starts a potentially billable stream after confirmation. Clear session key or stop the server to forget it. A separately configured FLASH_TILES_KEY remains active if set. Keep this single-user server on loopback. Avoid sharing browser network traces.
3. Check root HTTP status, geometry responses, loaded and visible tiles, frames and attribution. Inspect Orbit and Drone near 12.928 N, 77.6758 E after refinement. Check https://developers.google.com/maps/documentation/javascript/3d/coverage separately. Terrain, coarse geometry or a 200 response alone cannot confirm detailed building coverage. A 403 without credentials reveals nothing about coverage. Missing individual resources may also mean an expired session. Start a new test.
4. Use Show GIS for vector outlines, City overview for layer visibility and Flood lab for calculated depth. No duplicate procedural mesh is drawn in the stream. Classification is a projected analysis overlay, not surveyed water height. Subsurface and incident workspaces use separate analysis views. Source names in older instructions Architecture and Regional satellite now appear as Procedural fallback and Satellite imagery.
5. Run python test_google.py for isolated checks. With Playwright and Chromium installed and FlashTwin running, python verify_bellandur.py tests a real anonymous rejection and satellite recovery. For authorized paid testing configure a key first and explicitly run python verify_bellandur.py --live. Inspect the browser during the test. This checks streaming and render events, not local detail or attribution compliance. Counters are server-wide for one user and reset on a new root request. No Google imagery is included in the ZIP.

Test status for this release: anonymous root HTTP 403 ACCESS_DENIED. Authenticated streaming, local building detail, on-screen Google credits and flood overlay on Google geometry remain unverified.
