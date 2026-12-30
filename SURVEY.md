# Adding a real survey

Use only authorized, trusted material. Never copy restricted imagery, a key or private survey files into a public repository. The app serves the full scene folder to local clients. The directory is ignored by Git. Restart after changing files.

## Existing 3D Tiles
Copy the tileset root to scene/tileset.json with its original relative resources. Georeference correctly to ECEF and embed required credits. Add FLASH_LOCAL_CREDIT in .env. Set FLASH_LOCAL_KIND=photogrammetry only if survey provenance establishes it. This declaration is displayed as user supplied. Set FLASH_LOCAL_ENABLED=0 to disable the model. Use FLASH_REGION_ENABLED=0 to disable the regional atlas. Google consent lasts for the browser tab session. No Cesium ion token is required.

## One textured GLB
Install optional tools in the project environment.

    .venv\Scripts\python.exe -m pip install -r requirements-survey.txt
    .venv\Scripts\python.exe import_survey.py --help

Supply a metric GLB 2.0 with embedded images, Y up, X right and minus Z forward. The anchor is the world location of the model's local origin, not necessarily its centre. Height must be WGS84 ellipsoidal metres. Heading is the clockwise angle from true north to local minus Z. Replace all capitalized placeholders below with the measured values and source information.

    .venv\Scripts\python.exe import_survey.py survey.glb --lon LONGITUDE --lat LATITUDE --height HEIGHT --heading HEADING --kind photogrammetry --credit "OWNER / CAPTURE DATE / LICENCE"

Use --kind model for non-photogrammetric assets. The importer writes a new scene folder, refuses an existing folder, preserves the original embedded mesh and materials, and creates a georeferenced single-content tileset. This is not an image-to-mesh solver. No source audit can be inferred from a GLB. For models above 128 MiB or projects needing progressive detail use an externally tiled survey with multiple levels. Compare several known control points on the ground. Local model fits and orientation were tested with a synthetic fixture, not a real survey.

## Raster imagery and terrain
Use prepare_surface.py for a local one-square-kilometre RGB orthophoto as described in RECONSTRUCTION.md. Select Satellite for just that raster. For a larger licensed terrain atlas use build_region.py with a matched RGB uint8 GeoTIFF and elevation GeoTIFF spanning your study area.

    python build_region.py rgb.tif dem.tif scene --width 1000 --levels 2 --size 1024

Use a new empty output directory. Keep FLASH_LOCAL_KIND=model and set FLASH_LOCAL_CREDIT. Check the vertical datum. The builder treats numeric heights as ellipsoidal. Transform heights first if required. The supplied atlas uses uncorrected orthometric heights and is for standalone display only. It is never drawn together with another provider. Editing a raster does not change the flood grid.

## Rendering and acceptance
The Cesium renderer owns the whole viewport for 3D Tiles. Camera motion increases screen-space error and reduces resolution temporarily. Foveated loading, frustum culling, browser revalidation for local files, and tile eviction are used. The target cache budgets for Low, Medium, High and Ultra are 96, 160, 288 and 448 MiB plus 64 MiB overflow. These limits do not cover all GPU allocations. Materials and embedded texture detail depend on the source. There is no universal VRAM measurement, automatic material recovery, full architectural reconstruction, ray-traced lighting or street imagery from a satellite scene. Shadows on streamed models are enabled at High and Ultra. The satellite texture already records lighting, so it has no extra cast shadows. The solar direction is illustrative.

Run python test_engine.py and python test_region.py after installing optional dependencies. In frontend run node providers.test.mjs, node geometry.mjs and npm run build. On Linux use bash test-ui.sh with Playwright and Chromium. test_region.py verifies coverage, coordinate transforms, orientation and survey import. It does not measure absolute field accuracy. The test renders used software graphics. The default view, offline simulation playback, history, comparison, export, model switching, missing-key handling and failed local stream fallback were exercised. Live Google access, actual photogrammetric coverage, Windows launch and performance on a GTX 1650 require separate verification.
