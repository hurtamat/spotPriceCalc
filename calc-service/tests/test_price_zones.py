import random
from datetime import UTC, datetime, timedelta

import numpy as np
import pytest
from fastapi.testclient import TestClient

from main import app

client = TestClient(app)

START = datetime(2026, 11, 1, tzinfo=UTC)


def series(prices: list[float], step: timedelta = timedelta(hours=1)) -> list[dict]:
    """Wire-format price points (camelCase, as the .NET API sends them), one per step."""
    return [
        {
            "fromUtc": (START + i * step).isoformat(),
            "toUtc": (START + (i + 1) * step).isoformat(),
            "eurPerMwh": p,
        }
        for i, p in enumerate(prices)
    ]


def zones(points: list[dict]) -> tuple[float, float]:
    response = client.post("/price-zones", json=points)
    assert response.status_code == 200, response.text
    body = response.json()
    return body["lowerQuantile"], body["upperQuantile"]


def test_health():
    assert client.get("/healthz").json() == {"status": "ok"}


def test_empty_input_is_rejected():
    assert client.post("/price-zones", json=[]).status_code == 422


def test_constant_price_collapses_both_thresholds_onto_it():
    assert zones(series([42.0] * 48)) == (42.0, 42.0)


def test_hand_computed_two_point_case():
    # Plain quantiles of [0, 100] with linear interpolation: 30th percentile 30, 70th 70.
    assert zones(series([0.0, 100.0])) == (30.0, 70.0)


def test_thresholds_are_the_30th_and_70th_percentiles_of_the_window():
    # Two days of hourly prices, as SpotPriceService sends them (the delivery day + the day before).
    rng = random.Random(5)
    prices = [rng.uniform(-20, 300) for _ in range(2 * 24)]
    lower, upper = zones(series(prices))
    assert lower == pytest.approx(np.quantile(prices, 0.3), abs=0.006)
    assert upper == pytest.approx(np.quantile(prices, 0.7), abs=0.006)


def test_quarter_hour_slots_each_count_once():
    # 15-minute zones send 4 slots per hour (2 days = 192 slots); each slot is one sample.
    rng = random.Random(9)
    prices = [rng.uniform(0, 200) for _ in range(2 * 96)]
    lower, upper = zones(series(prices, timedelta(minutes=15)))
    assert lower == pytest.approx(np.quantile(prices, 0.3), abs=0.006)
    assert upper == pytest.approx(np.quantile(prices, 0.7), abs=0.006)


def test_after_a_jump_in_the_price_level_the_upper_cut_off_moves_into_today_at_once():
    # Yesterday cheap (around 20), today expensive (around 120). With only these two days in the
    # window the upper cut-off lands inside today's prices the same day, so today's cheaper hours
    # are average rather than expensive; a week-long baseline would still label all of today red.
    rng = random.Random(1)
    yesterday = [20 + rng.uniform(-5, 5) for _ in range(24)]
    today = [120 + rng.uniform(-30, 30) for _ in range(24)]
    lower, upper = zones(series(yesterday + today))
    assert min(yesterday) <= lower <= max(yesterday)
    assert min(today) < upper < max(today)
    expensive_today = sum(p > upper for p in today)
    assert 10 < expensive_today < 24


def test_thresholds_are_ordered_for_varying_prices():
    rng = random.Random(7)
    lower, upper = zones(series([rng.uniform(-20, 300) for _ in range(2 * 24)]))
    assert lower < upper


def test_input_order_does_not_matter():
    rng = random.Random(11)
    points = series([rng.uniform(0, 200) for _ in range(96)])
    shuffled = points[:]
    rng.shuffle(shuffled)
    assert zones(shuffled) == zones(points)


def test_shifting_every_price_shifts_both_thresholds_by_the_same_amount():
    rng = random.Random(3)
    prices = [rng.uniform(0, 200) for _ in range(48)]
    lower, upper = zones(series(prices))
    shifted_lower, shifted_upper = zones(series([p + 25 for p in prices]))
    assert shifted_lower == pytest.approx(lower + 25, abs=0.011)
    assert shifted_upper == pytest.approx(upper + 25, abs=0.011)
