import sys, os, time, webbrowser, threading, json, urllib.request
from pathlib import Path
from dotenv import load_dotenv

os.chdir(Path(__file__).resolve().parent)
load_dotenv()
import uvicorn
from backend.app import app, health

base = "http://127.0.0.1:8741"
marker = Path(".flash-running")
if "check" in sys.argv:
    print("Database ready", health())
    sys.exit()
if "stop" in sys.argv:
    if not marker.exists():
        sys.exit("No active FlashTwin marker.")
    marker.unlink()
    print("Stop requested for this installation.")
    sys.exit()
server = uvicorn.Server(
    uvicorn.Config(app, host="127.0.0.1", port=8741, access_log=False, ws_max_size=8192)
)


def watch():
    while not server.started:
        time.sleep(0.1)
    marker.write_text(str(os.getpid()))
    try:
        with urllib.request.urlopen(base + "/health", timeout=5) as r:
            if "database" in json.load(r):
                webbrowser.open(base)
    except Exception:
        print("Could not open browser. Check", base)
    while marker.exists() and not server.should_exit:
        time.sleep(0.4)
    server.should_exit = True


threading.Thread(target=watch, daemon=True).start()
try:
    server.run()
finally:
    if marker.exists() and marker.read_text() == str(os.getpid()):
        marker.unlink()
