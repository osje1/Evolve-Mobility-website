#!/bin/sh
# DEMO ONLY (remove before going live). The demo on your own phone, over a temporary https address.
#
# Needs: the demo API running (node scripts/dev-api.mjs --demo) and cloudflared
# (https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/, free, no
# account needed for a temporary address). Pass the path to cloudflared if it is not on your PATH:
#   sh scripts/demo/telefoon.sh /pad/naar/cloudflared
#
# What it does: builds the site (with the service worker, needed for the app on the home screen and for
# push), serves it on port 4173 and opens a temporary tunnel. The address ends in .trycloudflare.com and
# stops working as soon as you press Ctrl+C. Only the demo database is behind it; the demo login links do
# not work through the tunnel, log in with the demo password instead.
set -e
CLOUDFLARED="${1:-cloudflared}"
cd "$(dirname "$0")/../.."
npx vite build
npx vite preview --config scripts/demo/vite.telefoon.config.js &
PREVIEW=$!
trap 'kill $PREVIEW' EXIT INT TERM
sleep 2
"$CLOUDFLARED" tunnel --no-autoupdate --url http://localhost:4173
