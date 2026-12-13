#!/bin/bash
# Compile defs.scd -> defs/*.scsyndef with headless sclang (no display, running as root)
cd "$(dirname "$0")"; mkdir -p defs out
QT_QPA_PLATFORM=offscreen QTWEBENGINE_DISABLE_SANDBOX=1 timeout 90 sclang defs.scd > out/sclang.log 2>&1
echo "sclang exit $?"; grep -E "DEFS_WRITTEN|ERROR" out/sclang.log; ls defs
