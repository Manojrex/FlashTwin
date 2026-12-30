import os, tempfile, unittest
from pathlib import Path

tmp = tempfile.TemporaryDirectory()
os.environ["FLASH_DB"] = str(Path(tmp.name) / "test.db")
from backend.app import *
from fastapi.testclient import TestClient

client = TestClient(app)


class Tests(unittest.TestCase):
    def test_balance(self):
        for grid in (16, 32):
            for curve in ("Uniform", "Early", "Late"):
                r = run(city, Scenario(grid=grid, curve=curve, inflow=1, pump=0.5))
                self.assertAlmostEqual(r["balance"]["rain"], 70000, 4)
                self.assertLess(abs(r["balance"]["residual"]), 0.001)
                self.assertGreaterEqual(min(r["frames"][-1]["depth"]), 0)

    def test_flat(self):
        a = demo()
        a["z"] = [[1] * 32] * 32
        s = Scenario(capacity=0, infiltration=0, rain=100)
        r = run(a, s)
        self.assertEqual(set(r["frames"][-1]["depth"]), {0.1})
        self.assertEqual(run(a, s)["frames"], r["frames"])
        self.assertEqual(run(a, Scenario(rain=0))["balance"]["stored"], 0)

    def test_api(self):
        self.assertEqual(client.get("/health").status_code, 200)
        with client.websocket_connect("/simulate/Demo") as ws:
            ws.send_json({})
            while "progress" in (r := ws.receive_json()):
                pass
            self.assertEqual(client.get("/item/" + r["id"]).json()["s"]["rain"], 70)
            self.assertTrue(client.get("/records/Demo").json())
        with client.websocket_connect("/simulate/Demo") as ws:
            ws.send_json(dict(rain=301))
            self.assertIn("error", ws.receive_json())

    def test_gis(self):
        self.assertEqual(client.post("/layer/Demo", json={}).status_code, 422)
        data = dict(
            type="FeatureCollection",
            features=[
                dict(
                    properties=dict(kind="drain"),
                    geometry=dict(
                        type="LineString",
                        coordinates=[[77.675, 12.928], [77.676, 12.928]],
                    ),
                )
            ],
        )
        self.assertEqual(client.post("/layer/Demo", json=data).status_code, 200)
        c = client.get("/city/Demo").json()
        self.assertAlmostEqual(c["objects"][-1]["pts"][0][0], -86.8)
        self.assertLess(
            run(c, Scenario(line=150))["balance"]["stored"],
            run(c, Scenario())["balance"]["stored"],
        )

    def test_sensor(self):
        n = dict(kind="sensor", lat=12, lon=77, name="gauge")
        key = client.post("/notes/Demo", json=n).json()["id"]
        n.update(kind="reading", parent=key, value=8)
        self.assertEqual(client.post("/notes/Demo", json=n).status_code, 200)
        self.assertEqual(
            client.post(
                "/notes/Demo", json=n, headers={"origin": "https://example.org"}
            ).status_code,
            400,
        )

    def test_lake(self):
        r = run(demo(), Scenario(lake=True, lakeLevel=1.19, inflow=4))
        a = r["reservoir"]
        self.assertGreater(a["spill"], 0)
        self.assertAlmostEqual(
            a["input"] + 119000, a["storage"] + a["outlet"] + a["spill"], 4
        )

    def test_terrain(self):
        a = dict(z=[[700.0] * 32] * 32, source="synthetic", datum="local")
        self.assertEqual(client.post("/terrain/Demo", json=a).status_code, 200)
        self.assertEqual(area("Demo")["z"][0][0], 700)
        a["z"].pop()
        self.assertEqual(client.post("/terrain/Demo", json=a).status_code, 422)

    def test_route(self):
        c = demo()
        self.assertEqual(
            path(c, [0.0] * 1024, (-400, -400), (400, 400))["length"], 1600
        )
        self.assertIsNone(path(c, [0.3] * 1024, (-400, -400), (400, 400)))


if __name__ == "__main__":
    unittest.main()
