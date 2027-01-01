#!/usr/bin/env bash
# Gives the running hub a public https address through a free Cloudflare quick tunnel.
# The address changes every time this starts. Ctrl+C takes it offline.
set -euo pipefail
target="http://127.0.0.1:${HUB_PORT:-8700}"
curl -fs -o /dev/null "$target/" || { echo "Start the hub first: python3 hub.py install"; exit 1; }
if command -v cloudflared >/dev/null; then
  exec cloudflared tunnel --url "$target"
elif command -v docker >/dev/null; then
  exec docker run --rm -it --network host cloudflare/cloudflared:latest tunnel --url "$target"
fi
echo "Install cloudflared first: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/"
exit 1
