# Bellandur data manifest
Prepared 30 December 2026 IST. Static extract. No independent field verification. Observation dates vary and are unknown at feature level. Approximate study centre 12.928 N, 77.6758 E. The square is a study window, not a ward boundary.

## Vectors
OpenFreeMap / © OpenMapTiles / © OpenStreetMap contributors. OSM data under ODbL 1.0. The adapted vector database is provided under the same licence in backend/city.json, objects array. Preserve attribution and applicable licence when redistributing maps or adapted data.
- https://www.openstreetmap.org/copyright
- https://opendatacommons.org/licenses/odbl/1-0/
- https://openmaptiles.org/ (schema design CC BY 4.0)
- https://openfreemap.org/
- https://tiles.openfreemap.org/planet/20261227_080001_pt/14/11726/7598.pbf
- https://tiles.openfreemap.org/planet/20261227_080001_pt/14/11727/7598.pbf

Tile coordinates transformed from Web Mercator to local metres using centre scale. Tile margins and study square clipped. Rendering tiles group features, omit details and generalize shapes. Tile source IDs can be repeated and need not refer to a single OSM way. Counts are clipped parts. Exterior polygons only. Invalid input, short fragments under 2 m and non-line transportation geometry excluded. Render heights often default to 5 m. Class widths, colours and heights are illustrative. Road class includes paths. Channels do not establish buried infrastructure.

## Elevation
produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.

- https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N12_00_E077_00_DEM/Copernicus_DSM_COG_10_N12_00_E077_00_DEM.tif
- https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM

GLO-30 surface elevation in metres, EGM2008. Bilinear sampling onto a north-up 32 by 32 grid, rounded to centimetres for storage only. Roofs and vegetation may appear in the surface and buildings are also extruded. The display does not imply centimetre accuracy. To regenerate on Linux install rasterio and mapbox-vector-tile in addition to requirements, save decompressed PBF inputs to /tmp/11726 and /tmp/11727 and the GeoTIFF to /tmp/dem. Run python prepare.py in a separate copy. Dated tiles may expire. The app ships the processed extract.

## Optional weather
https://open-meteo.com/ · model output via forecast API, IST. Check https://open-meteo.com/en/terms before commercial use. No automatic refresh. Keep attribution with screenshots. Capture exports raw canvas only so attach source and simulation labels separately.

## Regional satellite terrain
Contains modified Copernicus Sentinel data (2025). Sentinel-2B L2A true colour image, tile 43PGQ, 6 February 2025, 10 m pixels. The image was reprojected and resampled to a three-level hierarchy with embedded textures. Source and data terms are available at
- https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/43/P/GQ/2025/2/S2B_43PGQ_20250206_0_L2A/TCI.tif
- https://dataspace.copernicus.eu/terms-and-conditions

Elevation is the same Copernicus DEM source credited above, resampled over 8 km. This product is not a drone capture or a surveyed mesh. Original observation and appearance can differ from current road and building vectors. The horizontal placement uses the application's local affine conversion and EPSG:4978. No vertical geoid conversion was applied. To regenerate from the two source GeoTIFFs on a clean copy use python build_region.py TCI.tif DEM.tif region. Projection and mesh generation use optional packages in requirements-survey.txt. The runtime uses only the prebuilt region files.

# Bengaluru study area

Prepared 30 December 2026. Attribution for the Bellandur elevation and image sources above also applies to the atlas. Contains modified Copernicus Sentinel data (2025), true-colour Sentinel-2B L2A imagery, 6 Feb 2025, 43PGQ and 43PHQ. Copernicus DEM GLO-30 N12E077 and N13E077, EGM2008. Additional inputs
- https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/43/P/HQ/2025/2/S2B_43PHQ_20250206_0_L2A/TCI.tif
- https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N13_00_E077_00_DEM/Copernicus_DSM_COG_10_N13_00_E077_00_DEM.tif

© OpenStreetMap contributors, ODbL 1.0. OpenFreeMap / OpenMapTiles. The adapted OSM vector data are supplied under ODbL 1.0. Snapshot URL pattern https://tiles.openfreemap.org/planet/20261227_080001_pt/{z}/{x}/{y}.pbf . Zoom 12 overview, zoom 14 local detail. PBF filenames encode X-Y. Source feature dates and geometric accuracy vary. See https://openfreemap.org/quick_start/ and the vector credits above.

DataMeet Municipal Spatial Data / KSRSAC, Bangalore, 2022 delimitation, CC BY-SA 2.5 India https://creativecommons.org/licenses/by-sa/2.5/in/ . Source https://github.com/datameet/Municipal_Spatial_Data/tree/master/Bangalore . metro/wards.json is the source BBMP.geojson. Simplified ward outlines, union and representative points are supplied under that same licence. Ward rows in places.json and ward and bbmp paths in lines.json belong to this distinct dataset.
