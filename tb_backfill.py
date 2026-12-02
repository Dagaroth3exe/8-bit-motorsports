"""Write TensorBoard logs for an already-finished run from its trainer_state.json.

Usage:
    .venv/bin/python tb_backfill.py outputs/f1_small_v1
    .venv/bin/tensorboard --logdir outputs/f1_small_v1/runs
"""
import glob
import json
import os
import sys

from torch.utils.tensorboard import SummaryWriter

run = sys.argv[1]
ckpts = sorted(glob.glob(os.path.join(run, "checkpoint-*")), key=lambda p: int(p.rsplit("-", 1)[1]))
if not ckpts:
    sys.exit(f"No checkpoints in {run}")
state = json.load(open(os.path.join(ckpts[-1], "trainer_state.json")))

writer = SummaryWriter(os.path.join(run, "runs", "backfill"))
n = 0
for entry in state["log_history"]:
    step = entry.get("step")
    for key in ("loss", "learning_rate", "grad_norm", "epoch"):
        if key in entry and step is not None:
            writer.add_scalar(f"train/{key}", entry[key], step)
            n += 1
writer.close()
print(f"Wrote {n} points for {state['global_step']} steps to {run}/runs/backfill")
