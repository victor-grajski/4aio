#!/bin/sh
# One short piece on the loom: a room, three code players, then sound and stills.
#   sh examples/loom/run.sh [port]
set -e
cd "$(dirname "$0")/../.."
PORT=${1:-7462}; OUT=out/loom
rm -rf "$OUT"; mkdir -p "$OUT"
printf '%s\n' '{ "name": "first cloth", "line": "bands first, then threads, then the treadle; busiest two thirds through; ends as it began", "phrases": 16 }' > "$OUT/direction.json"
LINGER_MS=300 node core/room.js instruments/loom "$OUT" "$PORT" > "$OUT/room.log" &
ROOM=$!
echo "room pid $ROOM on port $PORT"
sleep 1
node examples/loom/players.js "$PORT" || { kill $ROOM; exit 1; }
wait $ROOM
node core/render.js instruments/loom "$OUT/score.json" "$OUT/loom.wav"
node core/frames.js instruments/loom "$OUT/score.json" "$OUT/loom.png"
echo "Made $OUT/loom.wav, $OUT/loom.png and $OUT/score.json"
