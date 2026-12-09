"""Curve models used for trendline fitting.

Every model is a pure function ``f(x, *params)`` plus an automatic initial
guess. Good initial guesses matter far more than the optimizer itself for
nonlinear models such as the 4PL sigmoid.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Callable

import numpy as np

LN2 = float(np.log(2.0))


@dataclass(frozen=True)
class Model:
    id: str
    name: str
    equation: str
    params: tuple[str, ...]
    func: Callable[..., np.ndarray]
    guess: Callable[[np.ndarray, np.ndarray], list[float]]
    derived: Callable[[dict[str, float]], dict[str, float]] | None = None
    note: str = ""
    # For models linear in their parameters: design matrix (n x k). Solved
    # exactly by linear least squares instead of iterative curve_fit.
    basis: Callable[[np.ndarray], np.ndarray] | None = None


# ---------------------------------------------------------------- helpers
def _x_at_half(x: np.ndarray, y: np.ndarray, level: float) -> float:
    """X whose (sorted) Y is closest to ``level``."""
    order = np.argsort(x)
    xs, ys = x[order], y[order]
    return float(xs[int(np.argmin(np.abs(ys - level)))])


def _slope_sign(x: np.ndarray, y: np.ndarray) -> float:
    if len(x) < 2 or np.ptp(x) == 0:
        return 1.0
    return 1.0 if np.polyfit(x, y, 1)[0] >= 0 else -1.0


def _poly_guess(deg: int):
    def g(x: np.ndarray, y: np.ndarray) -> list[float]:
        # polyfit returns highest power first; our params are lowest first
        return list(np.polyfit(x, y, deg)[::-1])

    return g


# ---------------------------------------------------------------- functions
def linear(x, slope, intercept):
    return slope * x + intercept


def poly2(x, b0, b1, b2):
    return b0 + b1 * x + b2 * x**2


def poly3(x, b0, b1, b2, b3):
    return b0 + b1 * x + b2 * x**2 + b3 * x**3


def four_pl(x, bottom, top, log_ec50, hill):
    return bottom + (top - bottom) / (1.0 + 10.0 ** ((log_ec50 - x) * hill))


def _four_pl_guess(x, y):
    bottom, top = float(np.min(y)), float(np.max(y))
    return [bottom, top, _x_at_half(x, y, (bottom + top) / 2), _slope_sign(x, y)]


def four_pl_raw(x, bottom, top, ec50, hill):
    with np.errstate(divide="ignore", invalid="ignore", over="ignore"):
        return bottom + (top - bottom) / (1.0 + (np.abs(ec50) / x) ** hill)


def _four_pl_raw_guess(x, y):
    bottom, top = float(np.min(y)), float(np.max(y))
    pos = x > 0
    ec50 = _x_at_half(x[pos], y[pos], (bottom + top) / 2) if pos.any() else 1.0
    return [bottom, top, ec50 or 1.0, _slope_sign(np.log10(x[pos]), y[pos]) if pos.sum() > 1 else 1.0]


def exp_growth(x, y0, k):
    return y0 * np.exp(k * x)


def _exp_growth_guess(x, y):
    pos = y > 0
    if pos.sum() >= 2 and np.ptp(x[pos]) > 0:
        k, ln_y0 = np.polyfit(x[pos], np.log(y[pos]), 1)
        return [float(np.exp(ln_y0)), float(k)]
    return [float(y[np.argmin(x)]) or 1.0, 0.1]


def one_phase_decay(x, y0, plateau, k):
    return (y0 - plateau) * np.exp(-k * x) + plateau


def _decay_guess(x, y):
    order = np.argsort(x)
    y0, plateau = float(y[order][0]), float(y[order][-1])
    span = float(np.ptp(x)) or 1.0
    return [y0, plateau, 3.0 / span]


def michaelis_menten(x, vmax, km):
    return vmax * x / (km + x)


def _mm_guess(x, y):
    vmax = float(np.max(y))
    km = _x_at_half(x, y, vmax / 2) or float(np.median(x)) or 1.0
    return [vmax, abs(km)]


# ---------------------------------------------------------------- registry
MODELS: dict[str, Model] = {
    m.id: m
    for m in [
        Model("linear", "Linear", "Y = Slope·X + Intercept",
              ("Slope", "Intercept"), linear, _poly_guess(1),
              basis=lambda x: np.column_stack([x, np.ones_like(x)])),
        Model("poly2", "Polynomial (2nd order)", "Y = B0 + B1·X + B2·X²",
              ("B0", "B1", "B2"), poly2, _poly_guess(2),
              basis=lambda x: np.vander(x, 3, increasing=True)),
        Model("poly3", "Polynomial (3rd order)", "Y = B0 + B1·X + B2·X² + B3·X³",
              ("B0", "B1", "B2", "B3"), poly3, _poly_guess(3),
              basis=lambda x: np.vander(x, 4, increasing=True)),
        Model("4pl", "Sigmoidal 4PL (log[X] vs response, variable slope)",
              "Y = Bottom + (Top−Bottom)/(1+10^((LogEC50−X)·HillSlope))",
              ("Bottom", "Top", "LogEC50", "HillSlope"), four_pl, _four_pl_guess,
              derived=lambda p: {"EC50": 10.0 ** p["LogEC50"]},
              note="X must be log10(concentration). Use the log10 X transform for raw doses."),
        Model("4pl_raw", "Sigmoidal 4PL ([X] vs response, variable slope)",
              "Y = Bottom + (Top−Bottom)/(1+(EC50/X)^HillSlope)",
              ("Bottom", "Top", "EC50", "HillSlope"), four_pl_raw, _four_pl_raw_guess,
              derived=lambda p: {"LogEC50": float(np.log10(p["EC50"]))} if p["EC50"] > 0 else {},
              note="X = raw concentration (> 0). Combine with a Log10 X axis in Graph style."),
        Model("exp_growth", "Exponential growth", "Y = Y0·exp(K·X)",
              ("Y0", "K"), exp_growth, _exp_growth_guess,
              derived=lambda p: {"DoublingTime": LN2 / p["K"]} if p["K"] else {}),
        Model("one_phase_decay", "One-phase decay", "Y = (Y0−Plateau)·exp(−K·X) + Plateau",
              ("Y0", "Plateau", "K"), one_phase_decay, _decay_guess,
              derived=lambda p: {"HalfLife": LN2 / p["K"]} if p["K"] else {}),
        Model("michaelis_menten", "Michaelis–Menten", "Y = Vmax·X/(Km + X)",
              ("Vmax", "Km"), michaelis_menten, _mm_guess),
    ]
}


def get_model(model_id: str) -> Model:
    try:
        return MODELS[model_id]
    except KeyError as exc:
        raise ValueError(f"Unknown model '{model_id}'. Available: {', '.join(MODELS)}") from exc


def list_models() -> list[dict]:
    return [
        {"id": m.id, "name": m.name, "equation": m.equation,
         "params": list(m.params), "note": m.note}
        for m in MODELS.values()
    ]
