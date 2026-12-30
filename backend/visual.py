"""Optional rendering inputs. None are part of the hydraulic dataset."""

import os, json
from pathlib import Path
from .google_tiles import install_google

from fastapi.staticfiles import StaticFiles


def install(app):
    key = install_google(app)
    engine = Path("frontend/node_modules/cesium/Build/Cesium")
    if not (engine / "Cesium.js").is_file():
        engine = Path("vendor/Cesium")
    for prefix, path in [
        ("region", "region"),
        ("cesium", engine),
        ("local-scene", "scene"),
    ]:
        if Path(path).is_dir():
            app.mount("/" + prefix, StaticFiles(directory=path))

    @app.get("/visual")
    def config():
        try:
            metadata = json.loads(Path("scene/source.json").read_text(encoding="utf8"))
            if not isinstance(metadata, dict):
                metadata = {}
        except (OSError, ValueError):
            metadata = {}
        return dict(
            google=bool(key()) and os.getenv("FLASH_GOOGLE_ENABLED", "1") == "1",
            region=Path("region/tileset.json").is_file()
            and os.getenv("FLASH_REGION_ENABLED", "1") == "1",
            local=Path("scene/tileset.json").is_file()
            and os.getenv("FLASH_LOCAL_ENABLED", "1") == "1",
            survey=os.getenv("FLASH_LOCAL_KIND", metadata.get("kind"))
            == "photogrammetry",
            localCredit=str(
                os.getenv(
                    "FLASH_LOCAL_CREDIT", metadata.get("credit", "Source not specified")
                )
            )[:160],
            aerial=Path("scene/aerial.webp").is_file(),
            surface=Path("scene/surface.json").is_file(),
            anchor=(
                [metadata.get(k) for k in ("lon", "lat", "height")]
                if all(
                    type(metadata.get(k)) in (int, float)
                    for k in ("lon", "lat", "height")
                )
                else None
            ),
            engine=(engine / "Cesium.js").is_file(),
        )
