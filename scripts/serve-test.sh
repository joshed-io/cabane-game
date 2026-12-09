#!/bin/sh
# Start the server on loopback for a local check, remembering its pid.
# Usage: scripts/serve-test.sh [port]   (stop it with: kill "$(cat /tmp/wc-test.pid)")
PORT="${1:-8791}"
[ -f /tmp/wc-test.pid ] && kill "$(cat /tmp/wc-test.pid)" 2>/dev/null
HOST=127.0.0.1 PORT="$PORT" nohup node "$(dirname "$0")/../server/index.mjs" > /tmp/wc-test.log 2>&1 &
echo $! > /tmp/wc-test.pid
