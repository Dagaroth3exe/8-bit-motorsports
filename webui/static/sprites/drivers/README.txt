Hand-made driver sprites
========================

Cut pixel-for-pixel from the trading-card artwork the user supplied (artist signature
"DDS."). For local use; ask the artist before publishing them anywhere.

  Williams      carlos-sainz-jr, alexander-albon
  Aston Martin  fernando-alonso, lance-stroll
  Mercedes      george-russell, kimi-antonelli
  McLaren       lando-norris, oscar-piastri
  Ferrari       charles-leclerc, lewis-hamilton
  Red Bull      max-verstappen, isack-hadjar

Drivers without a PNG here use the drawn sprites in sprites.js.

To add more from a card image (748x741, same card layout):
    .venv/bin/python webui/cut_cards.py webui/static/sprites/drivers path/to/card.png:<driver-id> ...
    .venv/bin/python webui/make_rig.py webui/static/sprites/drivers
rig.json says where each sprite's torso, arms and legs are, so the app can swing the arms
at the shoulder for win celebrations (sprites.js: drawRigged).
