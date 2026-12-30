from backend.google_tiles import install_google, classify
from fastapi import FastAPI
from fastapi.testclient import TestClient
from unittest.mock import patch
import httpx, os

app = FastAPI()
install_google(app)
client = TestClient(app)
header = {"sec-fetch-site": "same-origin"}
secret = "private-test-value-123456"
for code, reason, kind in [
    (403, "BILLING_DISABLED", "Billing"),
    (403, "SERVICE_DISABLED", "API disabled"),
    (400, "API_KEY_INVALID", "Authentication"),
    (429, "RESOURCE_EXHAUSTED", "Quota"),
    (403, "API_KEY_IP_ADDRESS_BLOCKED", "Key restriction"),
    (404, "NOT_FOUND", "Missing resource"),
]:
    msg = classify(
        code, {"error": {"message": secret, "details": [{"reason": reason}]}}, secret
    )
    assert msg.startswith(kind) and secret not in msg
with patch.dict(os.environ, FLASH_TILES_KEY="", FLASH_GOOGLE_ENABLED="1"):
    assert client.post("/tiles/credential", json={"key": secret}).status_code == 403
    assert client.post(
        "/tiles/credential", json={"key": secret}, headers=header
    ).json() == {"configured": True}
    assert secret not in client.get("/tiles/status", headers=header).text
    with patch.object(
        httpx.AsyncClient, "get", side_effect=httpx.ConnectTimeout("timeout")
    ) as mock:
        r = client.get("/v1/3dtiles/root.json?key=local-session", headers=header)
        assert r.status_code == 502 and "Network" in r.text
        assert mock.call_args.kwargs["headers"]["X-Goog-Api-Key"] == secret
    assert client.post(
        "/tiles/credential", json={"key": ""}, headers=header
    ).json() == {"configured": False}
    assert client.get("/v1/3dtiles/file.glb", headers=header).status_code == 403
print("Relay tests passed")
