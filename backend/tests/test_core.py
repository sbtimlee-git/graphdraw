import numpy as np
import pytest
from fastapi.testclient import TestClient

import graphdraw_core as core
from api.main import app
from graphdraw_core.models import four_pl

rng = np.random.default_rng(0)


def test_linear_exact():
    x = np.arange(10.0)
    r = core.fit_model("linear", x, 2 * x + 1)
    assert r.params[0].value == pytest.approx(2)
    assert r.params[1].value == pytest.approx(1)
    assert r.r_squared == pytest.approx(1)


def test_4pl_recovers_ec50():
    x = np.repeat(np.linspace(-9, -4, 11), 3)
    y = four_pl(x, 5, 100, -6.5, 1.2) + rng.normal(0, 3, x.size)
    r = core.fit_model("4pl", x, y)
    p = {q.name: q for q in r.params}
    assert p["LogEC50"].value == pytest.approx(-6.5, abs=0.1)
    assert p["LogEC50"].ci_low < -6.5 < p["LogEC50"].ci_high
    assert r.derived["EC50"] == pytest.approx(10**p["LogEC50"].value)
    assert all(lo <= y <= hi for lo, y, hi in zip(r.conf_low, r.curve_y, r.conf_high))


def test_4pl_inhibition_curve():
    x = np.linspace(-9, -4, 12)
    r = core.fit_model("4pl", x, four_pl(x, 0, 100, -7, -1))
    assert {q.name: q.value for q in r.params}["HillSlope"] == pytest.approx(-1, abs=1e-3)


@pytest.mark.parametrize("mid,fn,true", [
    ("michaelis_menten", lambda x: 50 * x / (2 + x), 50),
    ("one_phase_decay", lambda x: 90 * np.exp(-0.5 * x) + 10, 100),
    ("exp_growth", lambda x: 3 * np.exp(0.3 * x), 3),
])
def test_other_models(mid, fn, true):
    x = np.linspace(0.1, 10, 15)
    r = core.fit_model(mid, x, fn(x))
    assert r.params[0].value == pytest.approx(true, rel=1e-3)


def test_too_few_points():
    with pytest.raises(core.FitError):
        core.fit_model("4pl", [1, 2, 3], [1, 2, 3])


def test_replicate_summary():
    s = core.summarize_replicates([[1, 2, 3], [4, np.nan, 6]])
    assert s["mean"].tolist() == [2, 5]
    assert s["n"].tolist() == [3, 2]
    assert s["sd"][0] == pytest.approx(1)


def test_api_roundtrip():
    c = TestClient(app)
    csv = b"Dose,A_1,A_2\n0.001,5,6\n0.01,20,22\n0.1,50,48\n1,80,83\n10,95,97\n"
    grid = c.post("/api/upload", files={"file": ("d.csv", csv)}).json()
    assert grid["columns"] == ["Dose", "A_1", "A_2"]
    body = {"x": [r[0] for r in grid["rows"]],
            "series": [{"name": "A", "Y": [r[1:] for r in grid["rows"]]}],
            "model": "4pl", "x_transform": "log10"}
    res = c.post("/api/analyze", json=body).json()
    assert res["series"][0]["fit"]["r_squared"] > 0.98
    for fmt in ("png", "svg", "pdf"):
        r = c.post("/api/export", json={**body, "format": fmt, "style": {"band": "confidence"}})
        assert r.status_code == 200 and len(r.content) > 1000


def test_bridge_matches_api():
    import base64
    import json

    from graphdraw_core import bridge

    body = {"x": [1, 2, 3, 4, 5], "series": [{"name": "A", "Y": [[2.1], [3.9], [6.2], [7.8], [10.1]]}],
            "model": "linear"}
    res = json.loads(bridge.analyze_json(json.dumps(body)))
    assert res["series"][0]["fit"]["params"][0]["value"] == pytest.approx(2, abs=0.1)
    png = base64.b64decode(bridge.export_b64(json.dumps({**body, "format": "png", "style": {"dpi": 72}})))
    assert png[:4] == b"\x89PNG"
    grid = json.loads(bridge.upload_json(b"X,Y\n1,2\n3,4\n", "a.csv"))
    assert grid["rows"] == [[1.0, 2.0], [3.0, 4.0]]
    with pytest.raises(ValueError):
        bridge.analyze_json(json.dumps({**body, "model": "nope"}))


def test_summary_mean_sd_n():
    x = [1, 2, 3, 4, 5]
    req = core.XYAnalysisRequest(
        x=x, series=[core.SeriesInput("S", mean=[2, 4, 6, 8, 10], sd=[1, 1, 2, 2, None], n=[4, 4, 4, 4, 4])],
        model="linear", error="sem")
    s = core.run_xy_analysis(req)["series"][0]
    assert s["err"][:4] == pytest.approx([0.5, 0.5, 1, 1])
    assert s["err"][4] is None
    assert s["fit"]["n"] == 5  # fits the 5 means
    assert s["fit"]["params"][0]["value"] == pytest.approx(2)


def test_summary_mean_sem_n_api():
    c = TestClient(app)
    body = {"x": [1, 2, 3], "series": [{"name": "S", "mean": [1, 2, 3], "sem": [1, 1, 1], "n": [4, 9, 16]}],
            "error": "sd"}
    s = c.post("/api/analyze", json=body).json()["series"][0]
    assert s["err"] == pytest.approx([2, 3, 4])
    bad = c.post("/api/analyze", json={"x": [1], "series": [{"name": "S"}]})
    assert bad.status_code == 422


def test_styled_export_and_residuals():
    c = TestClient(app)
    x = [1e-9, 1e-8, 1e-7, 1e-6, 1e-5]
    body = {"x": x, "series": [{"name": "A", "Y": [[5], [20], [50], [80], [95]]}], "model": "4pl",
            "x_transform": "log10"}
    res = c.post("/api/analyze", json=body).json()["series"][0]["fit"]
    assert len(res["resid_x"]) == 5 and len(res["resid_y"]) == 5
    # raw X on a log axis: curve sampled geometrically
    mm = {"x": [0.1, 1, 10, 100], "series": [{"name": "E", "Y": [[9], [50], [91], [99]]}],
          "model": "michaelis_menten", "x_scale": "log"}
    cx = c.post("/api/analyze", json=mm).json()["series"][0]["fit"]["curve_x"]
    assert cx[1] / cx[0] == pytest.approx(cx[2] / cx[1])
    style = {"x_scale": "log", "y_scale": "log", "points": "individual", "marker_size": 10, "line_width": 3,
             "legend": True, "series": [{"color": "#00aa00", "marker": "diamond"}], "x_min": 0.05}
    r = c.post("/api/export", json={**mm, "format": "svg", "style": style})
    assert r.status_code == 200 and b"#00aa00" in r.content


def test_4pl_raw_matches_log_form():
    d = np.repeat(np.logspace(-9, -4, 11), 3)
    y = four_pl(np.log10(d), 5, 100, -6.5, 1.2) + rng.normal(0, 3, d.size)
    raw = core.fit_model("4pl_raw", d, y, log_x_grid=True)
    log = core.fit_model("4pl", np.log10(d), y)
    assert raw.derived["LogEC50"] == pytest.approx({p.name: p.value for p in log.params}["LogEC50"], abs=1e-3)
    assert raw.r_squared == pytest.approx(log.r_squared, abs=1e-6)
