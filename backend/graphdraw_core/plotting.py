"""Publication-quality export with a GraphPad-Prism-like look (matplotlib)."""
from __future__ import annotations

import io
import logging

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

logging.getLogger("matplotlib.font_manager").setLevel(logging.ERROR)

# Prism's default series styling: black circles, red squares, blue triangles…
PALETTE = ["#000000", "#E41A1C", "#1F4FE0", "#1A9850", "#984EA3", "#FF7F00", "#A65628"]
MARKERS = ["o", "s", "^", "v", "D", "P", "X"]
# Shared marker ids (same names as Plotly) -> matplotlib codes
MARKER_MAP = {"circle": "o", "square": "s", "triangle-up": "^", "triangle-down": "v",
              "diamond": "D", "cross": "P", "x": "X"}

PRISM_RC = {
    "font.family": "sans-serif",
    "font.sans-serif": ["Arial", "Helvetica", "Liberation Sans", "DejaVu Sans"],
    "font.weight": "bold",
    "font.size": 12,
    "axes.labelweight": "bold",
    "axes.titleweight": "bold",
    "axes.linewidth": 2.0,
    "axes.spines.top": False,
    "axes.spines.right": False,
    "xtick.direction": "out",
    "ytick.direction": "out",
    "xtick.major.width": 2.0,
    "ytick.major.width": 2.0,
    "xtick.major.size": 6,
    "ytick.major.size": 6,
    "legend.frameon": False,
    "svg.fonttype": "none",  # keep text editable in Illustrator/Inkscape
    "pdf.fonttype": 42,
}


def render_xy(result: dict, style: dict | None = None, fmt: str = "png") -> bytes:
    """Render the output of ``run_xy_analysis`` to PNG / SVG / PDF bytes."""
    style = style or {}
    band = style.get("band", "none")  # none | confidence | prediction
    with plt.rc_context(PRISM_RC):
        fig, ax = plt.subplots(figsize=(style.get("width", 4.5), style.get("height", 3.6)))
        ms = float(style.get("marker_size") or 7)
        lw = float(style.get("line_width") or 2)
        per_series = style.get("series") or []
        for i, s in enumerate(result["series"]):
            custom = per_series[i] if i < len(per_series) and per_series[i] else {}
            color = custom.get("color") or PALETTE[i % len(PALETTE)]
            marker = MARKER_MAP.get(custom.get("marker") or "", MARKERS[i % len(MARKERS)])
            if style.get("points") == "individual":
                ax.plot(s["points"]["x"], s["points"]["y"], marker, color=color, ms=ms * 0.8,
                        mfc=color, mec=color, ls="none", label=s["name"], zorder=3)
            else:
                x = np.array(s["x"], dtype=float)
                mean = np.array(s["mean"], dtype=float)
                err = np.array([np.nan if e is None else e for e in s["err"]], dtype=float)
                has_err = np.isfinite(err).any()
                ax.errorbar(
                    x, mean, yerr=np.nan_to_num(err) if has_err else None,
                    fmt=marker, color=color, ms=ms, mfc=color, mec=color,
                    ecolor=color, elinewidth=lw * 0.75, capsize=4, capthick=lw * 0.75,
                    label=s["name"], zorder=3,
                )
            fit = s.get("fit")
            if fit:
                cx = np.array(fit["curve_x"], dtype=float)
                ax.plot(cx, fit["curve_y"], color=color, lw=lw, zorder=2)
                if band in ("confidence", "prediction"):
                    lo = np.array(fit[f"{band[:4]}_low"], dtype=float)
                    hi = np.array(fit[f"{band[:4]}_high"], dtype=float)
                    ax.fill_between(cx, lo, hi, color=color, alpha=0.12, lw=0, zorder=1)
                    ax.plot(cx, lo, color=color, lw=lw / 2, ls="--", zorder=1)
                    ax.plot(cx, hi, color=color, lw=lw / 2, ls="--", zorder=1)

        if style.get("x_scale") == "log":
            ax.set_xscale("log")
        if style.get("y_scale") == "log":
            ax.set_yscale("log")
        ax.set_xlabel(style.get("x_label") or ("log[X]" if result.get("x_transform") == "log10" else "X"))
        ax.set_ylabel(style.get("y_label") or "Y")
        if style.get("title"):
            ax.set_title(style["title"])
        for key, setter in (("x_min", "set_xlim"), ("y_min", "set_ylim")):
            lim_hi = key.replace("min", "max")
            if style.get(key) is not None or style.get(lim_hi) is not None:
                getattr(ax, setter)(style.get(key), style.get(lim_hi))
        show_legend = style.get("legend")
        if show_legend is None:
            show_legend = len(result["series"]) > 1
        if show_legend:
            ax.legend(loc="best", fontsize=10)
        fig.tight_layout()
        buf = io.BytesIO()
        fig.savefig(buf, format=fmt, dpi=style.get("dpi", 300), bbox_inches="tight")
        plt.close(fig)
    return buf.getvalue()
