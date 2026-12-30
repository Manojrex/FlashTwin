"""Loopback-only Google Maps relay. No persistent credentials, tile data or session URLs."""

import os, re
import httpx
from fastapi import Request, Response, HTTPException
from fastapi.responses import JSONResponse


def classify(status, body, secret=""):
    e = body.get("error", {}) if isinstance(body, dict) else {}
    if not isinstance(e, dict):
        e = {}
    details = e.get("details") or []
    reason = next(
        (v["reason"] for v in details if isinstance(v, dict) and v.get("reason")),
        e.get("status", ""),
    )
    msg = str(e.get("message", ""))
    s = (str(reason) + " " + msg).lower()
    if "billing" in s:
        kind = "Billing"
    elif status == 429 or any(
        k in s for k in ("resource_exhausted", "rate limit", "quota")
    ):
        kind = "Quota or rate limit"
    elif (
        "service_disabled" in s
        or "not been used" in s
        or "api has not been enabled" in s
    ):
        kind = "API disabled"
    elif "blocked" in s or "restriction" in s:
        kind = "Key restriction"
    elif status == 401 or "api_key_invalid" in s or "api key not valid" in s:
        kind = "Authentication"
    elif status == 403:
        kind = "Permission denied"
    elif status == 404:
        kind = "Missing resource"
    elif status >= 500:
        kind = "Provider failure"
    else:
        kind = "Request error"
    detail = f"{kind} · HTTP {status} · {reason} {msg}"
    if secret:
        detail = detail.replace(secret, "[redacted]")
    return re.sub(r"https?://\S+|AIza[\w-]+|(?:session|key)=\S+", "[redacted]", detail)[
        :300
    ].strip()


def install_google(app):
    transient = ""
    stats = {}

    def key():
        return transient or os.environ.get("FLASH_TILES_KEY", "").strip()

    def reset():
        stats.clear()
        stats.update(requests=0, root=None, content=0, errors=0, lastError=None)

    reset()

    def local(r):
        if r.headers.get("sec-fetch-site") != "same-origin" or r.url.hostname not in (
            "localhost",
            "127.0.0.1",
            "testserver",
        ):
            raise HTTPException(403, "Use the local FlashTwin window.")

    @app.post("/tiles/credential", include_in_schema=False)
    async def credential(request: Request):
        nonlocal transient
        local(request)
        try:
            val = (await request.json())["key"]
        except Exception:
            raise HTTPException(400, "Invalid input") from None
        if not isinstance(val, str) or (
            val and not re.fullmatch(r"[A-Za-z0-9_-]{20,160}", val)
        ):
            raise HTTPException(400, "Check the key format.")
        transient = val
        reset()
        return {"configured": bool(key())}

    @app.get("/tiles/status")
    def status(request: Request):
        local(request)
        return JSONResponse(
            dict(
                stats,
                configured=bool(key()),
                temporary=bool(transient),
                enabled=os.getenv("FLASH_GOOGLE_ENABLED", "1") == "1",
            ),
            headers={"Cache-Control": "no-store"},
        )

    @app.get("/v1/3dtiles/{path:path}", include_in_schema=False)
    async def tiles(path: str, request: Request):
        local(request)
        if os.getenv("FLASH_GOOGLE_ENABLED", "1") != "1":
            raise HTTPException(403, "Google provider disabled locally")
        if not re.fullmatch(r"[a-zA-Z0-9_./=+-]+", path) or ".." in path:
            raise HTTPException(400, "Invalid tile path")
        root = path == "root.json"
        secret = key()
        if not secret and not (
            root and request.query_params.get("key") == "anonymous-check"
        ):
            raise HTTPException(403, "No server key")
        if root:
            reset()
        params = {
            k: v
            for k, v in request.query_params.items()
            if k in ("session", "region", "language")
        }
        stats["requests"] += 1
        try:
            async with httpx.AsyncClient(timeout=18) as client:
                res = await client.get(
                    "https://tile.googleapis.com/v1/3dtiles/" + path,
                    params=params,
                    headers={"X-Goog-Api-Key": secret} if secret else {},
                )
            code = res.status_code
            if root:
                stats["root"] = code
            if code == 200:
                if not root and (
                    path.endswith((".glb", ".b3dm"))
                    or res.content[:4] in (b"glTF", b"b3dm")
                ):
                    stats["content"] += 1
                return Response(
                    res.content,
                    media_type=res.headers.get(
                        "content-type", "application/octet-stream"
                    ),
                    headers={"Cache-Control": "private, no-store"},
                )
            try:
                body = res.json()
            except ValueError:
                body = {}
            error = classify(code, body, secret)
        except (httpx.HTTPError, ImportError) as e:
            code = 502
            error = (
                "Network · "
                + type(e).__name__
                + " · Check connection, TLS and proxy configuration."
            )
        stats["errors"] += 1
        stats["lastError"] = error
        return JSONResponse(
            {"detail": error},
            status_code=code if 400 <= code < 600 else 502,
            headers={"Cache-Control": "no-store"},
        )

    return key
