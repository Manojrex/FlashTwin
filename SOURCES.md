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
