"""KavachPay FastAPI Pre-PIN Risk Backend + BharatFlow Sandbox UPI Server."""

from __future__ import annotations

import os
from datetime import datetime
from typing import Literal
from urllib.parse import unquote

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator

import database as db
from risk_engine import DeviceFlags, PaymentType, evaluate_transaction_risk

ActionOutcome = Literal[
    "BLOCKED",
    "CANCELLED_SAFELY",
    "TRUSTED_CONTACT_HOLD",
    "APPROVED",
]

app = FastAPI(
    title="KavachPay & BharatFlow UPI Sandbox API",
    version="5.0.0",
    description="Real-time UPI Pre-PIN risk engine, SQLite ledger, live collect requests, family guardian approvals, and bank blocklist API.",
)

_RAW_ALLOWED_ORIGINS = os.getenv("ALLOWED_ORIGINS", "").strip()
if _RAW_ALLOWED_ORIGINS:
    _ALLOWED_ORIGINS = [
        origin.strip() for origin in _RAW_ALLOWED_ORIGINS.split(",") if origin.strip()
    ]
else:
    _ALLOWED_ORIGINS = ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class DeviceSignalsPayload(BaseModel):
    active_unknown_call: bool = False
    screen_sharing_active: bool = False
    first_time_payee: bool | None = None
    high_mule_velocity: bool = False


class EvaluateRequest(BaseModel):
    payee_name: str = Field(..., min_length=0, max_length=120)
    payee_upi_id: str = Field(..., min_length=1, max_length=120)
    amount: float = Field(..., ge=0, le=10_000_000)
    payment_type: Literal["transfer", "pay", "collect"] = "transfer"
    note: str = Field(default="", max_length=240)
    sender_id: str = Field(default=db.DEFAULT_SENDER_ID, min_length=1, max_length=64)
    sender_upi: str | None = Field(default=None, max_length=120)
    signals: DeviceSignalsPayload = Field(default_factory=DeviceSignalsPayload)

    @field_validator("payment_type")
    @classmethod
    def normalize_payment_type(cls, value: str) -> PaymentType:
        return "collect" if value == "collect" else "transfer"


class ActionRequest(BaseModel):
    action: ActionOutcome


class BlocklistRequest(BaseModel):
    upi_id: str = Field(..., min_length=3, max_length=120)
    reason: str = Field(
        default="Confirmed fraud reported to Bank Risk Operations Team",
        max_length=240,
    )


class CollectCreateRequest(BaseModel):
    requester_upi: str = Field(..., min_length=3, max_length=120)
    payer_upi: str = Field(..., min_length=3, max_length=120)
    amount: float = Field(..., gt=0, le=10_000_000)
    note: str = Field(default="", max_length=240)
    requester_name: str | None = Field(default=None, max_length=120)


class CollectDeclineRequest(BaseModel):
    status: Literal["DECLINED", "BLOCKED"] = "DECLINED"


class SettleRequest(BaseModel):
    transaction_id: str | None = None
    sender_upi: str = Field(..., min_length=3, max_length=120)
    payee_upi: str = Field(..., min_length=3, max_length=120)
    payee_name: str = Field(default="", max_length=120)
    amount: float = Field(..., gt=0, le=10_000_000)
    note: str = Field(default="", max_length=240)
    payment_type: Literal["transfer", "pay", "collect"] = "transfer"
    upi_pin: str = Field(..., min_length=1, max_length=12)
    collect_request_id: str | None = None

    @field_validator("payment_type")
    @classmethod
    def normalize_settle_type(cls, value: str) -> PaymentType:
        return "collect" if value == "collect" else "transfer"


class GuardianCreateRequest(BaseModel):
    transaction_id: str = Field(..., min_length=1, max_length=64)
    sender_upi: str = Field(default=db.DEFAULT_SENDER_UPI, min_length=3, max_length=120)
    sender_name: str = Field(default="Satya Reddy", max_length=120)
    guardian_name: str = Field(default="Priya (Trusted Family)", max_length=120)
    payee_name: str = Field(default="", max_length=120)
    payee_upi_id: str = Field(..., min_length=1, max_length=120)
    amount: float = Field(..., gt=0, le=10_000_000)
    risk_score: int = Field(default=0, ge=0, le=100)
    triggered_signals: list[dict] = Field(default_factory=list)


class GuardianDecisionRequest(BaseModel):
    decision: Literal["BLOCKED", "APPROVED"]


def _build_seed_transactions() -> list[dict]:
    """Seed initial demo transactions matching src/data/presets.ts."""
    seeds = [
        {
            "transaction_id": "TXN-98412",
            "timestamp": "11:18:42",
            "sender_id": "user_satya",
            "sender_name": "Satya Reddy",
            "payee_name": "Customs Clearance Desk",
            "payee_upi_id": "customs.desk04@ybl",
            "amount": 38500,
            "note": "Urgent Parcel Verification Fee",
            "payment_type": "transfer",
            "signals": DeviceSignalsPayload(
                active_unknown_call=True,
                screen_sharing_active=True,
                first_time_payee=True,
                high_mule_velocity=True,
            ),
            "status": "BLOCKED",
        },
        {
            "transaction_id": "TXN-98409",
            "timestamp": "11:14:09",
            "sender_id": "user_rahul",
            "sender_name": "Rahul Verma",
            "payee_name": "OLX Army Buyer",
            "payee_upi_id": "army.pay91@okaxis",
            "amount": 12000,
            "note": "Receive Token Advance - Enter PIN",
            "payment_type": "collect",
            "signals": DeviceSignalsPayload(
                active_unknown_call=False,
                screen_sharing_active=False,
                first_time_payee=True,
                high_mule_velocity=False,
            ),
            "status": "BLOCKED",
        },
        {
            "transaction_id": "TXN-98405",
            "timestamp": "11:09:51",
            "sender_id": "user_priya",
            "sender_name": "Priya Nair",
            "payee_name": "RBI Compliance Support",
            "payee_upi_id": "rbi.verify72@ibl",
            "amount": 19900,
            "note": "Account Unblock Deposit",
            "payment_type": "transfer",
            "signals": DeviceSignalsPayload(
                active_unknown_call=True,
                screen_sharing_active=False,
                first_time_payee=True,
                high_mule_velocity=True,
            ),
            "status": "TRUSTED_CONTACT_HOLD",
        },
        {
            "transaction_id": "TXN-98401",
            "timestamp": "11:02:18",
            "sender_id": "user_satya",
            "sender_name": "Satya Reddy",
            "payee_name": "BigBasket Fresh",
            "payee_upi_id": "bigbasket@okhdfcbank",
            "amount": 1420,
            "note": "Weekly Groceries",
            "payment_type": "transfer",
            "signals": DeviceSignalsPayload(first_time_payee=False),
            "status": "APPROVED",
        },
        {
            "transaction_id": "TXN-98396",
            "timestamp": "10:54:33",
            "sender_id": "user_rahul",
            "sender_name": "Rahul Verma",
            "payee_name": "Apollo Pharmacy",
            "payee_upi_id": "apollomed@oksbi",
            "amount": 645,
            "note": "Prescription Refill",
            "payment_type": "transfer",
            "signals": DeviceSignalsPayload(first_time_payee=False),
            "status": "APPROVED",
        },
        {
            "transaction_id": "TXN-98391",
            "timestamp": "10:47:12",
            "sender_id": "user_priya",
            "sender_name": "Priya Nair",
            "payee_name": "Cashback Reward Claim",
            "payee_upi_id": "reward.claim21@paytm",
            "amount": 2999,
            "note": "Claim ₹2999 Diwali Cashback",
            "payment_type": "collect",
            "signals": DeviceSignalsPayload(
                active_unknown_call=False,
                screen_sharing_active=False,
                first_time_payee=True,
                high_mule_velocity=False,
            ),
            "status": "BLOCKED",
        },
    ]

    records: list[dict] = []
    for item in seeds:
        sig: DeviceSignalsPayload = item["signals"]
        first_time = bool(sig.first_time_payee)
        evaluation = evaluate_transaction_risk(
            payee_name=item["payee_name"],
            payee_upi_id=item["payee_upi_id"],
            amount=item["amount"],
            payment_type=item["payment_type"],
            note=item["note"],
            flags=DeviceFlags(
                active_unknown_call=sig.active_unknown_call,
                screen_sharing_active=sig.screen_sharing_active,
                first_time_payee=first_time,
                high_mule_velocity=sig.high_mule_velocity,
            ),
        )
        sig_dump = sig.model_dump()
        sig_dump["first_time_payee"] = first_time
        records.append(
            {
                "transaction_id": item["transaction_id"],
                "timestamp": item["timestamp"],
                "sender_id": item["sender_id"],
                "sender_name": item["sender_name"],
                "payee_name": item["payee_name"],
                "payee_upi_id": item["payee_upi_id"],
                "amount": item["amount"],
                "note": item["note"],
                "payment_type": item["payment_type"],
                "signals": sig_dump,
                "evaluation": evaluation,
                "status": item["status"],
            }
        )
    return records


# Initialize/auto-migrate SQLite database automatically on startup
db.init_db(_build_seed_transactions)


@app.get("/api/health")
def health_check() -> dict:
    return {
        "status": "ok",
        "engine": "KavachPay Pre-PIN Engine v1.0",
    }


@app.post("/api/evaluate")
def evaluate_endpoint(payload: EvaluateRequest) -> dict:
    sender_account = None
    if payload.sender_upi:
        sender_account = db.get_account_by_upi(payload.sender_upi)

    if sender_account is not None:
        sender_id = sender_account["sender_id"]
        sender_name = sender_account["name"]
        sender_avg_amount = float(sender_account["avg_txn_amount"])
        known_payees = [p.lower() for p in sender_account["known_payees"]]
    else:
        sender_id = payload.sender_id.strip() or db.DEFAULT_SENDER_ID
        sender_profile = db.get_user_profile(sender_id)
        sender_name = sender_profile["name"]
        sender_avg_amount = float(sender_profile.get("avg_txn_amount", 450.0))
        known_payees = [p.lower() for p in sender_profile.get("known_payees", [])]

    normalized_payee = payload.payee_upi_id.strip().lower()
    is_known_payee = normalized_payee in known_payees
    if payload.signals.first_time_payee is None:
        resolved_first_time = not is_known_payee
    else:
        resolved_first_time = bool(payload.signals.first_time_payee)

    # Check live SQLite mule velocity (distinct senders in last 30 mins, incl. current sender)
    mule_distinct_senders = db.count_distinct_senders_recent(
        payload.payee_upi_id,
        sender_id,
        window_seconds=1800,
    )

    # Check live SQLite bank blocklist (case-insensitive)
    blocklist_entry = db.get_blocklist_entry(payload.payee_upi_id)

    evaluation = evaluate_transaction_risk(
        payee_name=payload.payee_name,
        payee_upi_id=payload.payee_upi_id,
        amount=payload.amount,
        payment_type=payload.payment_type,
        note=payload.note,
        flags=DeviceFlags(
            active_unknown_call=payload.signals.active_unknown_call,
            screen_sharing_active=payload.signals.screen_sharing_active,
            first_time_payee=resolved_first_time,
            high_mule_velocity=payload.signals.high_mule_velocity,
        ),
        mule_distinct_senders=mule_distinct_senders,
        blocklist_entry=blocklist_entry,
        sender_avg_amount=sender_avg_amount,
        sender_name=sender_name,
        is_known_payee=not resolved_first_time,
    )

    txn_id = db.generate_next_transaction_id()
    timestamp = datetime.now().strftime("%H:%M:%S")

    sig_dict = payload.signals.model_dump()
    sig_dict["first_time_payee"] = resolved_first_time

    record = {
        "transaction_id": txn_id,
        "timestamp": timestamp,
        "sender_id": sender_id,
        "sender_name": sender_name,
        "payee_name": payload.payee_name or "Unnamed Payee",
        "payee_upi_id": payload.payee_upi_id.strip(),
        "amount": payload.amount,
        "note": payload.note,
        "payment_type": payload.payment_type,
        "signals": sig_dict,
        "evaluation": evaluation,
        "status": "PENDING",
    }
    db.insert_transaction(record)

    return {
        "transaction_id": txn_id,
        "timestamp": timestamp,
        "sender_id": sender_id,
        "sender_name": sender_name,
        "status": record["status"],
        **evaluation,
    }


@app.post("/api/transactions/{transaction_id}/action")
def record_transaction_action(transaction_id: str, payload: ActionRequest) -> dict:
    updated = db.update_transaction_status(transaction_id, payload.action)
    if updated is None:
        raise HTTPException(
            status_code=404,
            detail=f"Transaction '{transaction_id}' not found",
        )
    return {
        "transaction": updated,
        "summary": db.compute_summary(),
    }


@app.get("/api/transactions")
def list_transactions_endpoint() -> dict:
    records = db.list_transactions()
    return {
        "transactions": records,
        "summary": db.compute_summary(records),
    }


@app.get("/api/blocklist")
def get_blocklist_endpoint() -> dict:
    items = db.list_blocklist()
    return {
        "blocklist": items,
        "count": len(items),
    }


@app.post("/api/blocklist")
def add_blocklist_endpoint(payload: BlocklistRequest) -> dict:
    upi_id = payload.upi_id.strip().lower()
    if not upi_id:
        raise HTTPException(status_code=400, detail="upi_id is required")
    entry = db.upsert_blocklist(upi_id=upi_id, reason=payload.reason)
    return {
        **entry,
        "entry": entry,
    }


@app.delete("/api/blocklist/{upi_id:path}")
def delete_blocklist_endpoint(upi_id: str) -> dict:
    decoded = unquote(upi_id).strip().lower()
    removed = db.delete_blocklist(decoded)
    if not removed:
        raise HTTPException(
            status_code=404,
            detail=f"UPI ID '{decoded}' not found in blocklist",
        )
    return {
        "deleted": True,
        "upi_id": decoded,
    }


# ---------------------------------------------------------------------------
# Sprint 3: Real Sandbox UPI Accounts, Live Collect Requests & Atomic Settle
# ---------------------------------------------------------------------------


@app.get("/api/upi/accounts")
def get_upi_accounts_endpoint() -> dict:
    accounts = db.list_accounts()
    return {
        "accounts": accounts,
        "count": len(accounts),
    }


@app.get("/api/upi/account/{upi_id:path}")
def get_upi_account_detail_endpoint(upi_id: str) -> dict:
    decoded = unquote(upi_id).strip().lower()
    bundle = db.get_account_details_bundle(decoded)
    if bundle is None:
        raise HTTPException(
            status_code=404,
            detail=f"Sandbox UPI account '{decoded}' not found",
        )
    return bundle


@app.post("/api/upi/collect")
def create_collect_request_endpoint(payload: CollectCreateRequest) -> dict:
    try:
        item = db.create_collect_request(
            requester_upi=payload.requester_upi,
            payer_upi=payload.payer_upi,
            amount=payload.amount,
            note=payload.note,
            requester_name=payload.requester_name,
        )
        return {
            **item,
            "collect_request": item,
        }
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/upi/collect/{collect_id}/decline")
def decline_collect_request_endpoint(
    collect_id: str,
    payload: CollectDeclineRequest | None = None,
) -> dict:
    target_status = payload.status if payload else "DECLINED"
    updated = db.update_collect_request_status(collect_id, target_status)
    if updated is None:
        raise HTTPException(
            status_code=404,
            detail=f"Collect request '{collect_id}' not found",
        )
    return {
        **updated,
        "collect_request": updated,
    }


@app.post("/api/upi/settle")
def settle_upi_endpoint(payload: SettleRequest) -> dict:
    try:
        result = db.settle_upi_payment(
            transaction_id=payload.transaction_id,
            sender_upi=payload.sender_upi,
            payee_upi=payload.payee_upi,
            payee_name=payload.payee_name,
            amount=payload.amount,
            note=payload.note,
            payment_type=payload.payment_type,
            upi_pin=payload.upi_pin,
            collect_request_id=payload.collect_request_id,
        )
        return result
    except db.SettlementError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@app.post("/api/upi/reset-demo")
def reset_demo_endpoint() -> dict:
    result = db.reset_demo_state(_build_seed_transactions)
    return {
        "status": "reset",
        **result,
    }


# ---------------------------------------------------------------------------
# Sprint 4: Live Trusted Family Guardian Approval Loop
# ---------------------------------------------------------------------------


@app.post("/api/guardian/request")
def create_guardian_request_endpoint(payload: GuardianCreateRequest) -> dict:
    req_obj = db.create_guardian_request(
        transaction_id=payload.transaction_id,
        sender_upi=payload.sender_upi,
        sender_name=payload.sender_name,
        guardian_name=payload.guardian_name,
        payee_name=payload.payee_name or payload.payee_upi_id,
        payee_upi_id=payload.payee_upi_id,
        amount=payload.amount,
        risk_score=payload.risk_score,
        triggered_signals=payload.triggered_signals,
    )
    return {
        **req_obj,
        "request": req_obj,
    }


@app.get("/api/guardian/requests")
def list_guardian_requests_endpoint() -> dict:
    items, pending_count = db.list_guardian_requests()
    return {
        "requests": items,
        "pending_count": pending_count,
        "total": len(items),
    }


@app.get("/api/guardian/request/{request_id}")
def get_guardian_request_endpoint(request_id: str) -> dict:
    item = db.get_guardian_request(request_id)
    if item is None:
        raise HTTPException(
            status_code=404,
            detail=f"Guardian request '{request_id}' not found",
        )
    return {
        **item,
        "request": item,
    }


@app.post("/api/guardian/request/{request_id}/decision")
def decide_guardian_request_endpoint(
    request_id: str,
    payload: GuardianDecisionRequest,
) -> dict:
    try:
        updated = db.resolve_guardian_request(request_id, payload.decision)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if updated is None:
        raise HTTPException(
            status_code=404,
            detail=f"Guardian request '{request_id}' not found",
        )
    return {
        **updated,
        "request": updated,
    }


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("main:app", host="0.0.0.0", port=port)
