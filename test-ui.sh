export FLASH_DB=$(mktemp)
python -m uvicorn backend.app:app --port 8741 >/tmp/server 2>&1 &
pid=$!
trap 'kill $pid; rm -f "$FLASH_DB"' EXIT
sleep 1
python browser.py || exit 1
