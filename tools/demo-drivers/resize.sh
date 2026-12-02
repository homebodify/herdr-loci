. "$(dirname "$0")/common.sh"
w 0.6
for px in 960 900 840 780 720 660 600 540 480; do herdr-app do layout.resize "{\"id\":\"letta-memory-panel\",\"px\":$px}" >/dev/null; w 0.35; done
w 1.4; d select-node; w 2.2; d clear; w 0.8
for px in 600 760 920 1000; do herdr-app do layout.resize "{\"id\":\"letta-memory-panel\",\"px\":$px}" >/dev/null; w 0.3; done
w 1.2
