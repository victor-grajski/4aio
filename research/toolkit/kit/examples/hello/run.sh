#!/bin/sh
# The whole loop in one go: a room, three code players and a scripted person, then sound, stills and lessons.
#   sh examples/hello/run.sh [port]
set -e
cd "$(dirname "$0")/../.."
PORT=${1:-7400}; OUT=out/hello
rm -rf "$OUT"; mkdir -p "$OUT"
LINGER_MS=300 node core/room.js instruments/starter "$OUT" "$PORT" > "$OUT/room.log" &
ROOM=$!
sleep 1
node examples/hello/players.js "$PORT"
wait $ROOM
node core/render.js instruments/starter "$OUT/score.json" "$OUT/hello.wav"
node core/frames.js instruments/starter "$OUT/score.json" "$OUT/hello.png"
echo
echo "What the person did, as notes for the players:"
node core/moments.js instruments/starter "$OUT/score.json" "$OUT/lessons.json"
echo
echo "Made $OUT/hello.wav, $OUT/hello.png, $OUT/score.json and $OUT/lessons.json"
