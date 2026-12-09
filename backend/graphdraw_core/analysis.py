"""XY analysis pipeline: replicates or summary data -> summary -> fit. UI-agnostic."""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from .data import flatten_points, summarize_replicates, transform_x
from .fitting import FitError, _clean, fit_model


@dataclass
class SeriesInput:
    """One data set. Provide EITHER raw replicates ``Y`` OR summary data.

    * Replicates: ``Y`` = rows x replicates (None = empty/excluded).
    * Summary:    ``mean`` + (``sd`` or ``sem``) + ``n`` per row
      (Prism's "Enter mean, SD/SEM and N" table formats).
    """

    name: str
    Y: list[list[float | None]] | None = None
    mean: list[float | None] | None = None
    sd: list[float | None] | None = None
    sem: list[float | None] | None = None
    n: list[float | None] | None = None


@dataclass
class XYAnalysisRequest:
    x: list[float | None]
    series: list[SeriesInput]
    model: str = "none"  # "none" = plot data only
    x_transform: str = "none"
    error: str = "sem"  # "sd" | "sem" | "none"
    x_scale: str = "linear"  # "linear" | "log" (affects curve sampling only)
    conf_level: float = 0.95
    extra: dict = field(default_factory=dict)


def _arr(values, length: int | None = None) -> np.ndarray:
    if values is None:
        return np.full(length or 0, np.nan)
    return np.array([np.nan if v is None else v for v in values], dtype=float)


def _summary_from_stats(s: SeriesInput, rows: int) -> dict[str, np.ndarray]:
    mean = _arr(s.mean, rows)
    n = _arr(s.n, rows)
    if s.sd is not None:
        sd = _arr(s.sd, rows)
    elif s.sem is not None:
        sd = _arr(s.sem, rows) * np.sqrt(n)
    else:
        sd = np.full(rows, np.nan)
    with np.errstate(invalid="ignore", divide="ignore"):
        sem = sd / np.sqrt(n)
    return {"mean": mean, "sd": sd, "sem": sem, "n": n}


def run_xy_analysis(req: XYAnalysisRequest) -> dict:
    x = transform_x(_arr(req.x), req.x_transform)
    rows = len(x)
    out_series = []
    for s in req.series:
        if s.mean is not None:
            summ = _summary_from_stats(s, rows)
            ok = np.isfinite(x) & np.isfinite(summ["mean"])
            xs, ys = x[ok], summ["mean"][ok]  # summary data: fit the means
        else:
            Y = np.array([[np.nan if v is None else v for v in row] for row in (s.Y or [])], dtype=float)
            if Y.ndim == 1:
                Y = Y.reshape(rows, -1) if Y.size else np.full((rows, 1), np.nan)
            summ = summarize_replicates(Y)
            xs, ys = flatten_points(x, Y)  # replicates: fit every point (Prism default)
        err = summ[req.error] if req.error in ("sd", "sem") else np.full(rows, np.nan)
        entry = {
            "name": s.name,
            "x": x.tolist(),
            "mean": summ["mean"].tolist(),
            "err": err.tolist(),
            "n": np.asarray(summ["n"], dtype=float).tolist(),
            "points": {"x": xs.tolist(), "y": ys.tolist()},
            "fit": None,
            "fit_error": None,
        }
        if req.model != "none":
            try:
                entry["fit"] = fit_model(req.model, xs, ys, conf_level=req.conf_level,
                                         log_x_grid=req.x_scale == "log").to_dict()
            except FitError as exc:
                entry["fit_error"] = str(exc)
        out_series.append(entry)
    return _clean({"model": req.model, "x_transform": req.x_transform,
                   "error": req.error, "series": out_series})
