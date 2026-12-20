"""Lightweight Behavioral Anomaly Engine (built-in math only, <5ms)."""

from __future__ import annotations

import math


def _format_inr_simple(amount: float) -> str:
    safe = max(0, int(round(amount))) if amount == amount else 0
    s = str(safe)
    if len(s) <= 3:
        return f"₹{s}"
    last3 = s[-3:]
    rest = s[:-3]
    groups = []
    while len(rest) > 2:
        groups.append(rest[-2:])
        rest = rest[:-2]
    if rest:
        groups.append(rest)
    groups.reverse()
    return f"₹{','.join(groups)},{last3}"


def compute_behavioral_anomaly(
    *,
    amount: float,
    avg_txn_amount: float,
    is_known_payee: bool,
    sender_name: str = "user",
) -> dict:
    """Compute spend deviation probability & anomaly points (0–20).

    Uses a smooth logistic curve over log-ratio spend multiple plus a payee novelty term.
    """
    safe_amount = max(0.0, float(amount)) if amount == amount else 0.0
    safe_avg = max(float(avg_txn_amount), 1.0)
    spend_multiple = round(safe_amount / safe_avg, 1)

    first_name = (sender_name or "User").strip().split()[0]

    # Log-ratio deviation centered around ~6x avg spend for unknown payees
    log_ratio = math.log(max(spend_multiple, 0.1))
    novelty_bonus = 0.0 if is_known_payee else 0.65
    z = 1.15 * (log_ratio - math.log(5.5)) + novelty_bonus
    probability = 1.0 / (1.0 + math.exp(-z))
    anomaly_probability = round(max(0.0, min(1.0, probability)), 3)

    # Known payees with normal spend produce 0 anomaly points
    if is_known_payee and spend_multiple < 3.0:
        anomaly_points = 0
        anomaly_probability = round(min(anomaly_probability, 0.08), 3)
        anomaly_summary = "Within normal spend pattern"
    elif spend_multiple >= 3.0:
        # Smooth 0–20 score proportional to probability & extremity
        raw_pts = round(anomaly_probability * 20)
        if spend_multiple >= 25.0 and not is_known_payee:
            raw_pts = max(raw_pts, 18)
        elif spend_multiple >= 10.0 and not is_known_payee:
            raw_pts = max(raw_pts, 12)
        anomaly_points = max(4, min(20, raw_pts))
        anomaly_summary = (
            f"{spend_multiple}× higher than {first_name}'s "
            f"{_format_inr_simple(safe_avg)} avg spend"
        )
    elif not is_known_payee and safe_amount >= 1000:
        anomaly_points = max(2, min(8, round(anomaly_probability * 10)))
        anomaly_summary = (
            f"New payee · {spend_multiple}× {first_name}'s "
            f"{_format_inr_simple(safe_avg)} avg spend"
        )
    else:
        anomaly_points = 0
        anomaly_summary = "Within normal spend pattern"

    return {
        "spend_multiple": spend_multiple,
        "avg_txn_amount": round(safe_avg, 2),
        "is_known_payee": is_known_payee,
        "anomaly_probability": anomaly_probability,
        "anomaly_points": anomaly_points,
        "max_points": 20,
        "percent": round((anomaly_points / 20) * 100),
        "anomaly_summary": anomaly_summary,
    }
