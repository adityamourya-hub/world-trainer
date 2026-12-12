#!/usr/bin/env python3
"""Plot a trench-run trace written by the Go engine (engine/go/cmd/trace-emitter).

    cd engine/go && go run ./cmd/trace-emitter --out=/tmp/trace
    python3 scripts/demo/plot_trench_trace.py /tmp/trace/trench-trace.json docs/demo/trench_trace.png
Every point is read from the trace; nothing is simulated here.
"""
import json
import sys

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

src, out = sys.argv[1], sys.argv[2]
t = json.load(open(src))
fr = t["trace"]
px = np.array([[f["xwing"]["position"]["x"], f["xwing"]["position"]["z"]] for f in fr])
ties = {}
for f in fr:
    for e in f["ties"]:
        ties.setdefault(e["id"], []).append((f["frame"], e["position"]["x"], e["position"]["z"], e["destroyed"]))
torps = [(f["frame"], p["position"]["x"], p["position"]["z"]) for f in fr for p in f.get("torpedoes", [])
         if "position" in p]
fig, ax = plt.subplots(1, 2, figsize=(15, 5.6), gridspec_kw={"width_ratios": [2.2, 1]})
for ob in fr[-1]["obstacles"]:
    ax[0].add_patch(plt.Circle((ob["position"]["z"], ob["position"]["x"]), ob["radius"], color="#cbd5e0", alpha=0.6, lw=0))
moving = False
for i, (tid, pts) in enumerate(sorted(ties.items())):
    a = np.array([(p[2], p[1]) for p in pts])
    if np.ptp(a, axis=0).max() < 1e-6:     # entity never moved in this trace: draw it as a marker
        ax[0].plot(a[0, 0], a[0, 1], "v", ms=9, color="#c53030", label="pursuers (did not move in this trace)" if i == 0 else None)
    else:
        moving = True
        ax[0].plot(a[:, 0], a[:, 1], lw=1.2, color="#c53030", alpha=0.75, label="pursuers (ties)" if i == 0 else None)
ax[0].plot(px[:, 1], px[:, 0], lw=2.2, color="#2b6cb0", label="player (xwing)")
allx = np.concatenate([px[:, 0]] + [np.array([p[1] for p in v]) for v in ties.values()])
ax[0].set_ylim(allx.min() - 40, allx.max() + 40)   # torpedoes that leave the trench are not drawn
ax[0].set_xlabel("z (along the trench)"); ax[0].set_ylabel("x (across)")
ax[0].set_title(f"{len(fr)} frames, seed {t['seed']}: every entity's path from the deterministic trace (top view)", loc="left", fontsize=10)
ax[0].legend(loc="upper left", fontsize=8); ax[0].grid(alpha=0.3)
frames = [f["frame"] for f in fr]
ax[1].plot(frames, [f["xwing"]["shields"] for f in fr], label="player shields", color="#319795")
ax[1].plot(frames, [f["xwing"]["hull"] for f in fr], label="player hull", color="#2b6cb0")
ax[1].set_xlabel("frame"); ax[1].set_ylabel("%"); ax[1].legend(fontsize=8); ax[1].grid(alpha=0.3)
ax[1].set_title("Damage over the run", loc="left", fontsize=10)
fig.tight_layout(); fig.savefig(out, dpi=110)
print("wrote", out)
