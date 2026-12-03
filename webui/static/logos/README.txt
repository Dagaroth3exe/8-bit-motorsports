Team logos for 8-bit F1 World
=============================

These PNGs are generated from the raw images in LOGOS/ by:

    .venv/bin/python webui/process_logos.py

The script crops, removes solid backgrounds where needed, trims, and saves
<team-slug>.png here with the original colours and smoothly scaled edges.
To add a logo: drop the image in LOGOS/, add a line to the LOGOS dict in
webui/process_logos.py, and run it again. Reload the page afterwards.

Present: alpine, aston-martin, audi, cadillac, ferrari, haas, mclaren, mercedes,
         racing-bulls, red-bull, williams (+ f1.png, the app's brand mark)
All 11 2026 teams have a logo.
Classic teams (lotus, brabham, tyrrell, benetton, jordan, brawn, renault, ...) use badges.
