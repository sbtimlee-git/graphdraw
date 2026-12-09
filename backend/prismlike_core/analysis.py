"""XY analysis pipeline: replicates -> summary -> fit. UI-agnostic."""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from .data import flatten_points, summarize_replicates, transform_x
from .fitting import FitError, _clean, fit_model


@dataclass
class SeriesInput:
    name: str
    Y: list[list[float | None]]  # rows x replicates, None = empty/excluded


@dataclass
class XYAnalysisRequest:
    x: list[float | None]
    series: list[SeriesInput]
    model: str = "none"  # "none" = plot data only
    x_transform: str = "none"
    error: str = "sem"  # "sd" | "sem" | "none"
    conf_level: float = 0.95
    extra: dict = field(default_factory=dict)


def _arr(values) -> np.ndarray:
    return np.array([np.nan if v is None else v for v in values], dtype=float)


def run_xy_analysis(req: XYAnalysisRequest) -> dict:
    x = transform_x(_arr(req.x), req.x_transform)
    out_series = []
    for s in req.series:
        Y = np.array([[np.nan if v is None else v for v in row] for row in s.Y], dtype=float)
        if Y.ndim == 1:
            Y = Y[:, None]
        summ = summarize_replicates(Y)
        err = summ[req.error] if req.error in ("sd", "sem") else np.full(len(x), np.nan)
        xs, ys = flatten_points(x, Y)
        entry = {
            "name": s.name,
            "x": x.tolist(),
            "mean": summ["mean"].tolist(),
            "err": err.tolist(),
            "n": summ["n"].tolist(),
            "points": {"x": xs.tolist(), "y": ys.tolist()},
            "fit": None,
            "fit_error": None,
        }
        if req.model != "none":
            try:
                entry["fit"] = fit_model(req.model, xs, ys, conf_level=req.conf_level).to_dict()
            except FitError as exc:
                entry["fit_error"] = str(exc)
        out_series.append(entry)
    return _clean({"model": req.model, "x_transform": req.x_transform,
                   "error": req.error, "series": out_series})
