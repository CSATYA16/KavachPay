"""Persistent SQLite storage for KavachPay + BharatFlow UPI Sandbox Ledger."""

from __future__ import annotations

import json
import os
import random
import sqlite3
import time
import uuid
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from typing import Callable, Iterator

_ENV_DB_PATH = os.getenv("DB_PATH", "").strip()
DB_PATH = (
    Path(_ENV_DB_PATH).expanduser().resolve()
    if _ENV_DB_PATH
    else Path(__file__).resolve().parent / "kavachpay.db"
)

DEFAULT_SENDER_ID = "user_satya"
DEFAULT_SENDER_UPI = "satya@bharatflow"

SEED_USER_PROFILES = [
    {
        "sender_id": "user_satya",
        "name": "Satya Reddy",
        "avg_txn_amount": 450.0,
        "max_normal_amount": 5000.0,
        "known_payees": ["sharmatea@okicici", "rahul@bharatflow", "priya@bharatflow"],
    },
    {
        "sender_id": "user_rahul",
        "name": "Rahul Verma",
        "avg_txn_amount": 600.0,
        "max_normal_amount": 6000.0,
        "known_payees": ["sharmatea@okicici", "satya@bharatflow"],
    },
    {
        "sender_id": "user_priya",
        "name": "Priya Nair",
        "avg_txn_amount": 500.0,
        "max_normal_amount": 5500.0,
        "known_payees": ["sharmatea@okicici", "satya@bharatflow"],
    },
]

SEED_ACCOUNTS = [
    {
        "upi_id": "satya@bharatflow",
        "sender_id": "user_satya",
        "name": "Satya Reddy",
        "bank_name": "HDFC Bank",
        "account_last4": "4821",
        "balance": 50000.0,
        "upi_pin": "1234",
        "is_verified_merchant": 0,
        "avg_txn_amount": 450.0,
        "known_payees": ["sharmatea@okicici", "rahul@bharatflow", "priya@bharatflow"],
    },
    {
        "upi_id": "sharmatea@okicici",
        "sender_id": "merchant_sharma",
        "name": "Sharma Tea Stall",
        "bank_name": "ICICI Bank",
        "account_last4": "9012",
        "balance": 4200.0,
        "upi_pin": "1234",
        "is_verified_merchant": 1,
        "avg_txn_amount": 300.0,
        "known_payees": [],
    },
    {
        "upi_id": "rahul@bharatflow",
        "sender_id": "user_rahul",
        "name": "Rahul Verma",
        "bank_name": "SBI",
        "account_last4": "1190",
        "balance": 25000.0,
        "upi_pin": "1234",
        "is_verified_merchant": 0,
        "avg_txn_amount": 600.0,
        "known_payees": ["sharmatea@okicici", "satya@bharatflow"],
    },
    {
        "upi_id": "priya@bharatflow",
        "sender_id": "user_priya",
        "name": "Priya Nair",
        "bank_name": "Axis Bank",
        "account_last4": "7742",
        "balance": 32000.0,
        "upi_pin": "1234",
        "is_verified_merchant": 0,
        "avg_txn_amount": 500.0,
        "known_payees": ["sharmatea@okicici", "satya@bharatflow"],
    },
    {
        "upi_id": "refund.desk99@okaxis",
        "sender_id": "scam_refund",
        "name": "Refund Desk Official",
        "bank_name": "Axis Bank",
        "account_last4": "3301",
        "balance": 0.0,
        "upi_pin": "1234",
        "is_verified_merchant": 0,
        "avg_txn_amount": 500.0,
        "known_payees": [],
    },
    {
        "upi_id": "kyc.verify88@ybl",
        "sender_id": "scam_kyc",
        "name": "KYC Verify Support",
        "bank_name": "Yes Bank",
        "account_last4": "6640",
        "balance": 0.0,
        "upi_pin": "1234",
        "is_verified_merchant": 0,
        "avg_txn_amount": 500.0,
        "known_payees": [],
    },
]


def _normalize_upi(upi_id: str) -> str:
    return upi_id.strip().lower()


def _now_str() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def _generate_utr() -> str:
    return f"UTR{random.randint(100000000000, 999999999999)}"


@contextmanager
def get_conn() -> Iterator[sqlite3.Connection]:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), timeout=10.0)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _seed_accounts_if_empty(conn: sqlite3.Connection) -> None:
    acc_count = conn.execute("SELECT COUNT(*) FROM accounts").fetchone()[0]
    if acc_count == 0:
        for acc in SEED_ACCOUNTS:
            conn.execute(
                """
                INSERT OR IGNORE INTO accounts (
                    upi_id, sender_id, name, bank_name, account_last4,
                    balance, upi_pin, is_verified_merchant, avg_txn_amount,
                    known_payees_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    acc["upi_id"],
                    acc["sender_id"],
                    acc["name"],
                    acc["bank_name"],
                    acc["account_last4"],
                    float(acc["balance"]),
                    acc["upi_pin"],
                    int(acc["is_verified_merchant"]),
                    float(acc["avg_txn_amount"]),
                    json.dumps(acc["known_payees"]),
                ),
            )


def _seed_transactions_if_empty(
    conn: sqlite3.Connection,
    seed_transactions_builder: Callable[[], list[dict]],
) -> None:
    tx_count = conn.execute("SELECT COUNT(*) FROM transactions").fetchone()[0]
    if tx_count == 0:
        base_epoch = time.time() - 3600.0  # 60 minutes ago so live 30m window starts clean
        seeds = seed_transactions_builder()
        total = len(seeds)
        for idx, item in enumerate(seeds):
            created_epoch = base_epoch + (total - idx) * 60.0
            ev = item["evaluation"]
            conn.execute(
                """
                INSERT INTO transactions (
                    id, timestamp, sender_id, sender_name,
                    payee_name, payee_upi_id, amount, payment_type, note,
                    risk_score, risk_tier, status, latency_ms,
                    factor_breakdown_json, triggered_signals_json, explanations_json,
                    signals_json, mule_distinct_senders, is_blocklisted,
                    created_at_epoch
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    item["transaction_id"],
                    item["timestamp"],
                    item["sender_id"],
                    item["sender_name"],
                    item["payee_name"],
                    item["payee_upi_id"],
                    float(item["amount"]),
                    item["payment_type"],
                    item["note"],
                    int(ev["risk_score"]),
                    ev["risk_tier"],
                    item["status"],
                    float(ev["latency_ms"]),
                    json.dumps(ev["factor_breakdown"]),
                    json.dumps(ev["triggered_signals"]),
                    json.dumps(ev["explanations"]),
                    json.dumps(item["signals"]),
                    int(ev.get("mule_distinct_senders", 0)),
                    1 if ev.get("is_blocklisted", False) else 0,
                    created_epoch,
                ),
            )


def init_db(seed_transactions_builder: Callable[[], list[dict]]) -> None:
    """Create/auto-migrate tables and seed demo accounts, profiles, and transactions."""
    with get_conn() as conn:
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS transactions (
                id TEXT PRIMARY KEY,
                timestamp TEXT NOT NULL,
                sender_id TEXT NOT NULL,
                sender_name TEXT NOT NULL,
                payee_name TEXT NOT NULL,
                payee_upi_id TEXT NOT NULL,
                amount REAL NOT NULL,
                payment_type TEXT NOT NULL,
                note TEXT NOT NULL,
                risk_score INTEGER NOT NULL,
                risk_tier TEXT NOT NULL,
                status TEXT NOT NULL,
                latency_ms REAL NOT NULL,
                factor_breakdown_json TEXT NOT NULL,
                triggered_signals_json TEXT NOT NULL,
                explanations_json TEXT NOT NULL,
                signals_json TEXT NOT NULL DEFAULT '{}',
                mule_distinct_senders INTEGER NOT NULL DEFAULT 0,
                is_blocklisted INTEGER NOT NULL DEFAULT 0,
                created_at_epoch REAL NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_tx_payee_epoch
            ON transactions (LOWER(payee_upi_id), created_at_epoch)
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS blocklist (
                upi_id TEXT PRIMARY KEY,
                reason TEXT NOT NULL,
                blocked_by TEXT NOT NULL,
                blocked_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS user_profiles (
                sender_id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                avg_txn_amount REAL NOT NULL,
                max_normal_amount REAL NOT NULL,
                known_payees_json TEXT NOT NULL
            )
            """
        )
        # Sprint 3 tables
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS accounts (
                upi_id TEXT PRIMARY KEY,
                sender_id TEXT UNIQUE NOT NULL,
                name TEXT NOT NULL,
                bank_name TEXT NOT NULL,
                account_last4 TEXT NOT NULL,
                balance REAL NOT NULL,
                upi_pin TEXT NOT NULL DEFAULT '1234',
                is_verified_merchant INTEGER NOT NULL DEFAULT 0,
                avg_txn_amount REAL NOT NULL DEFAULT 500.0,
                known_payees_json TEXT NOT NULL DEFAULT '[]'
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS collect_requests (
                id TEXT PRIMARY KEY,
                requester_upi TEXT NOT NULL,
                requester_name TEXT NOT NULL,
                payer_upi TEXT NOT NULL,
                amount REAL NOT NULL,
                note TEXT NOT NULL,
                status TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_collect_payer_status
            ON collect_requests (LOWER(payer_upi), status)
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS ledger_entries (
                id TEXT PRIMARY KEY,
                utr TEXT NOT NULL,
                txn_id TEXT NOT NULL,
                from_upi TEXT NOT NULL,
                to_upi TEXT NOT NULL,
                from_name TEXT NOT NULL,
                to_name TEXT NOT NULL,
                amount REAL NOT NULL,
                note TEXT NOT NULL,
                payment_type TEXT NOT NULL,
                status TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_ledger_from_to
            ON ledger_entries (LOWER(from_upi), LOWER(to_upi))
            """
        )

        # Sprint 4 auto-migration: add explanation_source and behavioral_anomaly_json if missing
        existing_cols = {
            r["name"]
            for r in conn.execute("PRAGMA table_info(transactions)").fetchall()
        }
        if "explanation_source" not in existing_cols:
            conn.execute(
                "ALTER TABLE transactions ADD COLUMN explanation_source TEXT NOT NULL DEFAULT 'edge_rules'"
            )
        if "behavioral_anomaly_json" not in existing_cols:
            conn.execute(
                "ALTER TABLE transactions ADD COLUMN behavioral_anomaly_json TEXT NOT NULL DEFAULT '{}'"
            )

        # Sprint 4: Live Trusted Family Guardian Approvals table
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS guardian_approvals (
                id TEXT PRIMARY KEY,
                transaction_id TEXT NOT NULL,
                sender_upi TEXT NOT NULL,
                sender_name TEXT NOT NULL,
                guardian_name TEXT NOT NULL DEFAULT 'Priya (Trusted Family)',
                payee_name TEXT NOT NULL,
                payee_upi_id TEXT NOT NULL,
                amount REAL NOT NULL,
                risk_score INTEGER NOT NULL,
                triggered_signals_json TEXT NOT NULL,
                status TEXT NOT NULL,
                created_at TEXT NOT NULL,
                resolved_at TEXT
            )
            """
        )

        # Seed user_profiles idempotently
        profile_count = conn.execute("SELECT COUNT(*) FROM user_profiles").fetchone()[0]
        if profile_count == 0:
            for profile in SEED_USER_PROFILES:
                conn.execute(
                    """
                    INSERT OR IGNORE INTO user_profiles
                        (sender_id, name, avg_txn_amount, max_normal_amount, known_payees_json)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (
                        profile["sender_id"],
                        profile["name"],
                        profile["avg_txn_amount"],
                        profile["max_normal_amount"],
                        json.dumps(profile["known_payees"]),
                    ),
                )

        _seed_accounts_if_empty(conn)
        _seed_transactions_if_empty(conn, seed_transactions_builder)


def _row_to_public_account(row: sqlite3.Row) -> dict:
    return {
        "upi_id": row["upi_id"],
        "sender_id": row["sender_id"],
        "name": row["name"],
        "bank_name": row["bank_name"],
        "account_last4": row["account_last4"],
        "balance": round(float(row["balance"]), 2),
        "is_verified_merchant": bool(row["is_verified_merchant"]),
        "avg_txn_amount": float(row["avg_txn_amount"]),
        "known_payees": json.loads(row["known_payees_json"] or "[]"),
    }


def list_accounts() -> list[dict]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM accounts ORDER BY rowid ASC").fetchall()
    return [_row_to_public_account(row) for row in rows]


def get_account_by_upi(upi_id: str) -> dict | None:
    normalized = _normalize_upi(upi_id)
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM accounts WHERE LOWER(upi_id) = ?",
            (normalized,),
        ).fetchone()
    return _row_to_public_account(row) if row else None


def get_account_by_sender_id(sender_id: str) -> dict | None:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM accounts WHERE sender_id = ?",
            (sender_id,),
        ).fetchone()
    return _row_to_public_account(row) if row else None


def get_account_details_bundle(upi_id: str) -> dict | None:
    normalized = _normalize_upi(upi_id)
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM accounts WHERE LOWER(upi_id) = ?",
            (normalized,),
        ).fetchone()
        if row is None:
            return None
        collect_rows = conn.execute(
            """
            SELECT * FROM collect_requests
            WHERE LOWER(payer_upi) = ? AND status = 'PENDING'
            ORDER BY created_at DESC, rowid DESC
            """,
            (normalized,),
        ).fetchall()
        outgoing_collect_rows = conn.execute(
            """
            SELECT * FROM collect_requests
            WHERE LOWER(requester_upi) = ?
            ORDER BY created_at DESC, rowid DESC
            LIMIT 20
            """,
            (normalized,),
        ).fetchall()
        ledger_rows = conn.execute(
            """
            SELECT * FROM ledger_entries
            WHERE LOWER(from_upi) = ? OR LOWER(to_upi) = ?
            ORDER BY created_at DESC, rowid DESC
            LIMIT 50
            """,
            (normalized, normalized),
        ).fetchall()

    account = _row_to_public_account(row)
    return {
        "account": account,
        "balance": account["balance"],
        "pending_collect_requests": [dict(r) for r in collect_rows],
        "sent_collect_requests": [dict(r) for r in outgoing_collect_rows],
        "ledger_entries": [dict(r) for r in ledger_rows],
    }


def create_collect_request(
    *,
    requester_upi: str,
    payer_upi: str,
    amount: float,
    note: str = "",
    requester_name: str | None = None,
) -> dict:
    req_upi = _normalize_upi(requester_upi)
    pay_upi = _normalize_upi(payer_upi)
    if req_upi == pay_upi:
        raise ValueError("Requester and payer UPI ID cannot be the same")
    if amount <= 0:
        raise ValueError("Collect request amount must be greater than zero")

    with get_conn() as conn:
        req_acc = conn.execute(
            "SELECT * FROM accounts WHERE LOWER(upi_id) = ?", (req_upi,)
        ).fetchone()
        resolved_name = (
            requester_name.strip()
            if requester_name and requester_name.strip()
            else (req_acc["name"] if req_acc else req_upi)
        )
        collect_id = f"COL-{uuid.uuid4().hex[:8].upper()}"
        created_at = _now_str()
        conn.execute(
            """
            INSERT INTO collect_requests
                (id, requester_upi, requester_name, payer_upi, amount, note, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?)
            """,
            (
                collect_id,
                req_upi,
                resolved_name,
                pay_upi,
                round(float(amount), 2),
                note.strip(),
                created_at,
            ),
        )
    return {
        "id": collect_id,
        "requester_upi": req_upi,
        "requester_name": resolved_name,
        "payer_upi": pay_upi,
        "amount": round(float(amount), 2),
        "note": note.strip(),
        "status": "PENDING",
        "created_at": created_at,
    }


def update_collect_request_status(collect_id: str, status: str) -> dict | None:
    if status not in ("PENDING", "PAID", "DECLINED", "BLOCKED"):
        raise ValueError(f"Invalid collect request status: {status}")
    with get_conn() as conn:
        cur = conn.execute(
            "UPDATE collect_requests SET status = ? WHERE id = ?",
            (status, collect_id),
        )
        if cur.rowcount == 0:
            return None
        row = conn.execute(
            "SELECT * FROM collect_requests WHERE id = ?", (collect_id,)
        ).fetchone()
    return dict(row) if row else None


class SettlementError(Exception):
    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.message = message


def settle_upi_payment(
    *,
    transaction_id: str | None,
    sender_upi: str,
    payee_upi: str,
    payee_name: str,
    amount: float,
    note: str,
    payment_type: str,
    upi_pin: str,
    collect_request_id: str | None = None,
) -> dict:
    """Validate UPI PIN & balance and atomically settle transfer in SQLite."""
    from_upi = _normalize_upi(sender_upi)
    to_upi = _normalize_upi(payee_upi)
    safe_amount = round(float(amount), 2)

    if safe_amount <= 0:
        raise SettlementError(400, "Amount must be greater than zero")

    conn = sqlite3.connect(str(DB_PATH), timeout=10.0, isolation_level=None)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("BEGIN IMMEDIATE")

        sender_row = conn.execute(
            "SELECT * FROM accounts WHERE LOWER(upi_id) = ?",
            (from_upi,),
        ).fetchone()
        if sender_row is None:
            raise SettlementError(404, f"Sender account '{from_upi}' not found")

        if str(sender_row["upi_pin"]) != str(upi_pin).strip():
            raise SettlementError(400, "Incorrect UPI PIN")

        current_balance = float(sender_row["balance"])
        if current_balance < safe_amount:
            raise SettlementError(400, "Insufficient balance")

        payee_row = conn.execute(
            "SELECT * FROM accounts WHERE LOWER(upi_id) = ?",
            (to_upi,),
        ).fetchone()
        if payee_row is None:
            # Auto-create external sandbox recipient account
            ext_sender_id = f"ext_{uuid.uuid4().hex[:10]}"
            ext_name = payee_name.strip() or to_upi.split("@")[0].title()
            conn.execute(
                """
                INSERT INTO accounts (
                    upi_id, sender_id, name, bank_name, account_last4,
                    balance, upi_pin, is_verified_merchant, avg_txn_amount,
                    known_payees_json
                ) VALUES (?, ?, ?, ?, ?, ?, '1234', 0, 500.0, '[]')
                """,
                (
                    to_upi,
                    ext_sender_id,
                    ext_name,
                    "External Sandbox Bank",
                    str(random.randint(1000, 9999)),
                    0.0,
                ),
            )
            payee_row = conn.execute(
                "SELECT * FROM accounts WHERE LOWER(upi_id) = ?",
                (to_upi,),
            ).fetchone()

        new_sender_balance = round(current_balance - safe_amount, 2)
        new_payee_balance = round(float(payee_row["balance"]) + safe_amount, 2)

        conn.execute(
            "UPDATE accounts SET balance = ? WHERE LOWER(upi_id) = ?",
            (new_sender_balance, from_upi),
        )
        conn.execute(
            "UPDATE accounts SET balance = ? WHERE LOWER(upi_id) = ?",
            (new_payee_balance, to_upi),
        )

        utr = _generate_utr()
        ledger_id = f"LDG-{uuid.uuid4().hex[:8].upper()}"
        created_at = _now_str()
        resolved_txn_id = transaction_id or generate_next_transaction_id()
        resolved_to_name = payee_name.strip() or payee_row["name"]

        conn.execute(
            """
            INSERT INTO ledger_entries (
                id, utr, txn_id, from_upi, to_upi, from_name, to_name,
                amount, note, payment_type, status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'COMPLETED', ?)
            """,
            (
                ledger_id,
                utr,
                resolved_txn_id,
                from_upi,
                to_upi,
                sender_row["name"],
                resolved_to_name,
                safe_amount,
                note.strip(),
                payment_type,
                created_at,
            ),
        )

        if transaction_id:
            conn.execute(
                "UPDATE transactions SET status = 'APPROVED' WHERE id = ?",
                (transaction_id,),
            )

        if collect_request_id:
            conn.execute(
                "UPDATE collect_requests SET status = 'PAID' WHERE id = ?",
                (collect_request_id,),
            )

        conn.execute("COMMIT")
        ledger_entry = {
            "id": ledger_id,
            "utr": utr,
            "txn_id": resolved_txn_id,
            "from_upi": from_upi,
            "to_upi": to_upi,
            "from_name": sender_row["name"],
            "to_name": resolved_to_name,
            "amount": safe_amount,
            "note": note.strip(),
            "payment_type": payment_type,
            "status": "COMPLETED",
            "created_at": created_at,
        }
        return {
            "utr": utr,
            "new_balance": new_sender_balance,
            "payee_new_balance": new_payee_balance,
            "ledger_entry": ledger_entry,
        }
    except SettlementError:
        conn.execute("ROLLBACK")
        raise
    except Exception:
        conn.execute("ROLLBACK")
        raise
    finally:
        conn.close()


def record_blocked_ledger_entry(transaction_id: str) -> None:
    """Create a ₹0-debited BLOCKED entry in the sender's Passbook for audit visibility."""
    with get_conn() as conn:
        tx_row = conn.execute(
            "SELECT * FROM transactions WHERE id = ?", (transaction_id,)
        ).fetchone()
        if tx_row is None:
            return
        existing = conn.execute(
            "SELECT id FROM ledger_entries WHERE txn_id = ? AND status = 'BLOCKED'",
            (transaction_id,),
        ).fetchone()
        if existing is not None:
            return
        acc_row = conn.execute(
            "SELECT upi_id, name FROM accounts WHERE sender_id = ?",
            (tx_row["sender_id"],),
        ).fetchone()
        from_upi = acc_row["upi_id"] if acc_row else DEFAULT_SENDER_UPI
        from_name = acc_row["name"] if acc_row else tx_row["sender_name"]

        conn.execute(
            """
            INSERT INTO ledger_entries (
                id, utr, txn_id, from_upi, to_upi, from_name, to_name,
                amount, note, payment_type, status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BLOCKED', ?)
            """,
            (
                f"LDG-{uuid.uuid4().hex[:8].upper()}",
                "PRE-PIN-SHIELD",
                transaction_id,
                from_upi,
                _normalize_upi(tx_row["payee_upi_id"]),
                from_name,
                tx_row["payee_name"],
                float(tx_row["amount"]),
                tx_row["note"],
                tx_row["payment_type"],
                _now_str(),
            ),
        )


def reset_demo_state(seed_transactions_builder: Callable[[], list[dict]]) -> dict:
    """Reset balances, collect_requests, ledger_entries, guardian_approvals, blocklist, and transactions."""
    with get_conn() as conn:
        conn.execute("DELETE FROM collect_requests")
        conn.execute("DELETE FROM ledger_entries")
        conn.execute("DELETE FROM guardian_approvals")
        conn.execute("DELETE FROM blocklist")
        conn.execute("DELETE FROM transactions")
        conn.execute("DELETE FROM accounts")
        _seed_accounts_if_empty(conn)
        _seed_transactions_if_empty(conn, seed_transactions_builder)
    return {
        "accounts": list_accounts(),
        "transactions_count": len(list_transactions()),
        "blocklist_count": len(list_blocklist()),
        "guardian_pending_count": 0,
    }


def create_guardian_request(
    *,
    transaction_id: str,
    sender_upi: str,
    sender_name: str,
    payee_name: str,
    payee_upi_id: str,
    amount: float,
    risk_score: int,
    triggered_signals: list[dict],
    guardian_name: str = "Priya (Trusted Family)",
) -> dict:
    request_id = f"GRD-{uuid.uuid4().hex[:8].upper()}"
    created_at = _now_str()
    signals_json = json.dumps(triggered_signals)
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO guardian_approvals (
                id, transaction_id, sender_upi, sender_name, guardian_name,
                payee_name, payee_upi_id, amount, risk_score,
                triggered_signals_json, status, created_at, resolved_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, NULL)
            """,
            (
                request_id,
                transaction_id,
                _normalize_upi(sender_upi),
                sender_name,
                guardian_name,
                payee_name,
                payee_upi_id,
                round(float(amount), 2),
                int(risk_score),
                signals_json,
                created_at,
            ),
        )
        conn.execute(
            "UPDATE transactions SET status = 'TRUSTED_CONTACT_HOLD' WHERE id = ?",
            (transaction_id,),
        )
    return {
        "id": request_id,
        "transaction_id": transaction_id,
        "sender_upi": _normalize_upi(sender_upi),
        "sender_name": sender_name,
        "guardian_name": guardian_name,
        "payee_name": payee_name,
        "payee_upi_id": payee_upi_id,
        "amount": round(float(amount), 2),
        "risk_score": int(risk_score),
        "triggered_signals": triggered_signals,
        "status": "PENDING",
        "created_at": created_at,
        "resolved_at": None,
    }


def _row_to_guardian(row: sqlite3.Row) -> dict:
    return {
        "id": row["id"],
        "transaction_id": row["transaction_id"],
        "sender_upi": row["sender_upi"],
        "sender_name": row["sender_name"],
        "guardian_name": row["guardian_name"],
        "payee_name": row["payee_name"],
        "payee_upi_id": row["payee_upi_id"],
        "amount": round(float(row["amount"]), 2),
        "risk_score": int(row["risk_score"]),
        "triggered_signals": json.loads(row["triggered_signals_json"] or "[]"),
        "status": row["status"],
        "created_at": row["created_at"],
        "resolved_at": row["resolved_at"],
    }


def list_guardian_requests() -> tuple[list[dict], int]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM guardian_approvals ORDER BY created_at DESC, rowid DESC"
        ).fetchall()
    items = [_row_to_guardian(r) for r in rows]
    pending_count = sum(1 for item in items if item["status"] == "PENDING")
    return items, pending_count


def get_guardian_request(request_id: str) -> dict | None:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM guardian_approvals WHERE id = ?",
            (request_id,),
        ).fetchone()
    return _row_to_guardian(row) if row else None


def resolve_guardian_request(request_id: str, decision: str) -> dict | None:
    if decision not in ("BLOCKED", "APPROVED"):
        raise ValueError(f"Invalid guardian decision: {decision}")
    resolved_at = _now_str()
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM guardian_approvals WHERE id = ?",
            (request_id,),
        ).fetchone()
        if row is None:
            return None
        conn.execute(
            "UPDATE guardian_approvals SET status = ?, resolved_at = ? WHERE id = ?",
            (decision, resolved_at, request_id),
        )
        tx_id = row["transaction_id"]
        if decision == "BLOCKED":
            conn.execute(
                "UPDATE transactions SET status = 'BLOCKED' WHERE id = ?",
                (tx_id,),
            )
            # Log ₹0 debited shield entry directly inside passbook
            existing = conn.execute(
                "SELECT id FROM ledger_entries WHERE txn_id = ? AND status = 'BLOCKED'",
                (tx_id,),
            ).fetchone()
            if existing is None:
                conn.execute(
                    """
                    INSERT INTO ledger_entries (
                        id, utr, txn_id, from_upi, to_upi, from_name, to_name,
                        amount, note, payment_type, status, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BLOCKED', ?)
                    """,
                    (
                        f"LDG-{uuid.uuid4().hex[:8].upper()}",
                        "FAMILY-SHIELD",
                        tx_id,
                        _normalize_upi(row["sender_upi"]),
                        _normalize_upi(row["payee_upi_id"]),
                        row["sender_name"],
                        row["payee_name"],
                        float(row["amount"]),
                        "₹0 debited — Blocked by Trusted Family",
                        "transfer",
                        resolved_at,
                    ),
                )
        else:
            conn.execute(
                "UPDATE transactions SET status = 'GUARDIAN_APPROVED' WHERE id = ?",
                (tx_id,),
            )
        updated_row = conn.execute(
            "SELECT * FROM guardian_approvals WHERE id = ?",
            (request_id,),
        ).fetchone()
    return _row_to_guardian(updated_row) if updated_row else None


def get_user_profile(sender_id: str) -> dict:
    with get_conn() as conn:
        acc_row = conn.execute(
            "SELECT * FROM accounts WHERE sender_id = ?",
            (sender_id,),
        ).fetchone()
        if acc_row is not None:
            return {
                "sender_id": acc_row["sender_id"],
                "name": acc_row["name"],
                "avg_txn_amount": acc_row["avg_txn_amount"],
                "max_normal_amount": 5000.0,
                "known_payees": json.loads(acc_row["known_payees_json"] or "[]"),
                "upi_id": acc_row["upi_id"],
            }
        row = conn.execute(
            "SELECT * FROM user_profiles WHERE sender_id = ?",
            (sender_id,),
        ).fetchone()
    if row is None:
        return {
            "sender_id": sender_id,
            "name": sender_id,
            "avg_txn_amount": 500.0,
            "max_normal_amount": 5000.0,
            "known_payees": [],
        }
    return {
        "sender_id": row["sender_id"],
        "name": row["name"],
        "avg_txn_amount": row["avg_txn_amount"],
        "max_normal_amount": row["max_normal_amount"],
        "known_payees": json.loads(row["known_payees_json"]),
    }


def list_user_profiles() -> list[dict]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM user_profiles ORDER BY rowid ASC").fetchall()
    return [
        {
            "sender_id": row["sender_id"],
            "name": row["name"],
            "avg_txn_amount": row["avg_txn_amount"],
            "max_normal_amount": row["max_normal_amount"],
            "known_payees": json.loads(row["known_payees_json"]),
        }
        for row in rows
    ]


def count_distinct_senders_recent(
    payee_upi_id: str,
    current_sender_id: str,
    window_seconds: int = 1800,
) -> int:
    normalized = _normalize_upi(payee_upi_id)
    cutoff = time.time() - float(window_seconds)
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT DISTINCT sender_id
            FROM transactions
            WHERE LOWER(payee_upi_id) = ? AND created_at_epoch >= ?
            """,
            (normalized, cutoff),
        ).fetchall()
    senders = {row["sender_id"] for row in rows if row["sender_id"]}
    if current_sender_id:
        senders.add(current_sender_id)
    return len(senders)


def get_blocklist_entry(upi_id: str) -> dict | None:
    normalized = _normalize_upi(upi_id)
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM blocklist WHERE upi_id = ?",
            (normalized,),
        ).fetchone()
    if row is None:
        return None
    return {
        "upi_id": row["upi_id"],
        "reason": row["reason"],
        "blocked_by": row["blocked_by"],
        "blocked_at": row["blocked_at"],
    }


def list_blocklist() -> list[dict]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM blocklist ORDER BY blocked_at DESC, rowid DESC"
        ).fetchall()
    return [
        {
            "upi_id": row["upi_id"],
            "reason": row["reason"],
            "blocked_by": row["blocked_by"],
            "blocked_at": row["blocked_at"],
        }
        for row in rows
    ]


def upsert_blocklist(
    upi_id: str,
    reason: str,
    blocked_by: str = "Bank Risk Operations Team",
) -> dict:
    normalized = _normalize_upi(upi_id)
    blocked_at = _now_str()
    clean_reason = reason.strip() or "Confirmed fraud reported to Bank Risk Console"
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO blocklist (upi_id, reason, blocked_by, blocked_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(upi_id) DO UPDATE SET
                reason = excluded.reason,
                blocked_by = excluded.blocked_by,
                blocked_at = excluded.blocked_at
            """,
            (normalized, clean_reason, blocked_by, blocked_at),
        )
    return {
        "upi_id": normalized,
        "reason": clean_reason,
        "blocked_by": blocked_by,
        "blocked_at": blocked_at,
    }


def delete_blocklist(upi_id: str) -> bool:
    normalized = _normalize_upi(upi_id)
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM blocklist WHERE upi_id = ?", (normalized,))
    return cur.rowcount > 0


def generate_next_transaction_id() -> str:
    with get_conn() as conn:
        rows = conn.execute("SELECT id FROM transactions").fetchall()
    max_num = 98414
    for row in rows:
        raw_id: str = row["id"]
        if raw_id.startswith("TXN-"):
            suffix = raw_id[4:]
            if suffix.isdigit():
                num = int(suffix)
                if num > max_num:
                    max_num = num
    return f"TXN-{max_num + 1}"


def _row_to_transaction(row: sqlite3.Row, blocklisted_set: set[str]) -> dict:
    payee_upi = row["payee_upi_id"]
    currently_blocked = _normalize_upi(payee_upi) in blocklisted_set
    keys = row.keys()
    explanation_source = (
        row["explanation_source"] if "explanation_source" in keys else "edge_rules"
    )
    behavioral_anomaly = (
        json.loads(row["behavioral_anomaly_json"] or "{}")
        if "behavioral_anomaly_json" in keys
        else {}
    )
    evaluation = {
        "risk_score": row["risk_score"],
        "risk_tier": row["risk_tier"],
        "latency_ms": row["latency_ms"],
        "factor_breakdown": json.loads(row["factor_breakdown_json"]),
        "triggered_signals": json.loads(row["triggered_signals_json"]),
        "explanations": json.loads(row["explanations_json"]),
        "mule_distinct_senders": row["mule_distinct_senders"],
        "is_blocklisted": bool(row["is_blocklisted"]) or currently_blocked,
        "explanation_source": explanation_source,
        "behavioral_anomaly": behavioral_anomaly or None,
    }
    return {
        "transaction_id": row["id"],
        "timestamp": row["timestamp"],
        "sender_id": row["sender_id"],
        "sender_name": row["sender_name"],
        "payee_name": row["payee_name"],
        "payee_upi_id": payee_upi,
        "amount": row["amount"],
        "note": row["note"],
        "payment_type": row["payment_type"],
        "signals": json.loads(row["signals_json"]),
        "evaluation": evaluation,
        "mule_distinct_senders": row["mule_distinct_senders"],
        "is_blocklisted": currently_blocked,
        "status": row["status"],
    }


def insert_transaction(record: dict) -> None:
    ev = record["evaluation"]
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO transactions (
                id, timestamp, sender_id, sender_name,
                payee_name, payee_upi_id, amount, payment_type, note,
                risk_score, risk_tier, status, latency_ms,
                factor_breakdown_json, triggered_signals_json, explanations_json,
                signals_json, mule_distinct_senders, is_blocklisted,
                explanation_source, behavioral_anomaly_json,
                created_at_epoch
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                record["transaction_id"],
                record["timestamp"],
                record["sender_id"],
                record["sender_name"],
                record["payee_name"],
                record["payee_upi_id"],
                float(record["amount"]),
                record["payment_type"],
                record["note"],
                int(ev["risk_score"]),
                ev["risk_tier"],
                record["status"],
                float(ev["latency_ms"]),
                json.dumps(ev["factor_breakdown"]),
                json.dumps(ev["triggered_signals"]),
                json.dumps(ev["explanations"]),
                json.dumps(record["signals"]),
                int(ev.get("mule_distinct_senders", 0)),
                1 if ev.get("is_blocklisted", False) else 0,
                ev.get("explanation_source", "edge_rules"),
                json.dumps(ev.get("behavioral_anomaly") or {}),
                time.time(),
            ),
        )


def update_transaction_status(transaction_id: str, status: str) -> dict | None:
    with get_conn() as conn:
        cur = conn.execute(
            "UPDATE transactions SET status = ? WHERE id = ?",
            (status, transaction_id),
        )
        if cur.rowcount == 0:
            return None
        row = conn.execute(
            "SELECT * FROM transactions WHERE id = ?",
            (transaction_id,),
        ).fetchone()
        bl_rows = conn.execute("SELECT upi_id FROM blocklist").fetchall()
    bl_set = {r["upi_id"].lower() for r in bl_rows}
    if status in ("BLOCKED", "CANCELLED_SAFELY"):
        record_blocked_ledger_entry(transaction_id)
    return _row_to_transaction(row, bl_set) if row else None


def list_transactions() -> list[dict]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM transactions ORDER BY created_at_epoch DESC, rowid DESC"
        ).fetchall()
        bl_rows = conn.execute("SELECT upi_id FROM blocklist").fetchall()
    bl_set = {r["upi_id"].lower() for r in bl_rows}
    return [_row_to_transaction(row, bl_set) for row in rows]


def compute_summary(records: list[dict] | None = None) -> dict:
    if records is None:
        records = list_transactions()
    total = len(records)
    scams_blocked = sum(
        1 for r in records if r["status"] in ("BLOCKED", "CANCELLED_SAFELY")
    )
    trusted_holds = sum(
        1 for r in records if r["status"] == "TRUSTED_CONTACT_HOLD"
    )
    money_saved = sum(
        r["amount"]
        for r in records
        if r["status"] in ("BLOCKED", "CANCELLED_SAFELY", "TRUSTED_CONTACT_HOLD")
    )
    avg_latency_ms = (
        round(sum(r["evaluation"]["latency_ms"] for r in records) / total, 1)
        if total > 0
        else 0.0
    )
    return {
        "transactions_checked": total,
        "scams_blocked": scams_blocked,
        "trusted_contact_holds": trusted_holds,
        "money_saved": round(money_saved),
        "avg_latency_ms": avg_latency_ms,
    }
