"""Optional release checks. Requires numpy, trimesh and pyproj."""

from pathlib import Path
import json
import unittest
import numpy as np
import trimesh
from pyproj import Transformer


class TestRegion(unittest.TestCase):
    def test_orientation_coverage(self):
        data = json.loads(Path("region/tileset.json").read_text())
        matrix = np.array(data["root"]["transform"]).reshape(4, 4).T
        tr = Transformer.from_crs(4978, 4979, always_xy=True)

        def visit(node, x, y, w):
            path = Path("region") / node["content"]["uri"]
            scene = trimesh.load(path, force="scene")
            m = scene.to_geometry()
            p = m.vertices[: 65**2][:, [0, 2, 1]].copy()
            p[:, 1] *= -1
            self.assertLess(np.ptp(p[:, 2]), 120)
            points = p @ matrix[:3, :3].T + matrix[:3, 3]
            lon, lat, h = tr.transform(*points.T)
            xx = (lon - 77.6758) * 108500
            yy = (12.928 - lat) * 111320
            self.assertLess(abs(xx.mean() - x), 0.02)
            self.assertLess(abs(yy.mean() - y), 0.02)
            self.assertLess(abs(np.ptp(xx) - w), 0.02)
            self.assertLess(abs(np.ptp(yy) - w), 0.02)
            self.assertTrue((h > 750).all() and (h < 1050).all())
            self.assertTrue(np.isfinite(m.visual.uv).all())
            self.assertTrue(np.all(m.visual.uv[0] == [0, 1]))
            self.assertLessEqual(
                np.linalg.norm(
                    p - np.array(node["boundingVolume"]["sphere"][:3]), axis=1
                ).max(),
                node["boundingVolume"]["sphere"][3],
            )
            return 1 + sum(
                visit(child, x + i * w / 4, y + j * w / 4, w / 2)
                for child, (i, j) in zip(
                    node.get("children", []), [(-1, -1), (1, -1), (-1, 1), (1, 1)]
                )
            )

        self.assertEqual(visit(data["root"], 0, 0, 8000), 21)

    def test_survey(self):
        import tempfile
        from import_survey import convert

        with tempfile.TemporaryDirectory() as td:
            src = Path(td) / "survey.glb"
            dst = Path(td) / "scene"
            trimesh.creation.icosphere(radius=30).export(src)
            spec = (src, dst, 77.6758, 12.928, 871, 0, "model", "Synthetic fixture")
            convert(*spec)
            self.assertEqual(src.read_bytes(), (dst / "survey.glb").read_bytes())
            data = json.loads((dst / "tileset.json").read_text())
            M = np.array(data["root"]["transform"]).reshape(4, 4).T
            self.assertAlmostEqual(np.linalg.det(M[:3, :3]), 1.0)
            self.assertRaises(ValueError, convert, *spec)


if __name__ == "__main__":
    unittest.main()
