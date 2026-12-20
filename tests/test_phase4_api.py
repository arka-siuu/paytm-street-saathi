"""Phase 4 API integration tests covering full HTTP routes, AI-Off switch, RBAC, consent, payments, and partner inbox."""

from __future__ import annotations

import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.api.main import app
from backend.db.seed import seed_database


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    db_path = tmp_path / "test_api.db"
    monkeypatch.setenv("DATABASE_PATH", str(db_path))
    monkeypatch.setenv("LLM_PROVIDER", "fallback_local")
    seed_database(db_path=db_path, reset=True)
    with TestClient(app) as c:
        yield c


def test_full_api_journey_and_ai_off_switch(client: TestClient) -> None:
    # 1. Health & 4 vendors
    h = client.get("/api/health").json()
    assert h["status"] == "ok"
    assert h["ai_enabled"] is True

    vendors = client.get("/api/vendors").json()
    assert len(vendors) == 4

    # 2. Ramesh headline close via API
    r = client.post(
        "/api/vendors/vendor_ramesh/closes",
        json={
            "transcript": "Aaj 1,800 cash aaya, 1,200 Paytm pe, tel aur pyaaz 900 ka liya, gas wale ko 400 dena baaki hai.",
            "idempotency_key": "api_ramesh_001",
            "provider_override": "fallback_local",
        },
    )
    assert r.status_code == 200
    body = r.json()
    assert body["reconciliation_status"] == "mismatch_flagged"
    assert body["reconciliation"]["settlement_digital_inr"] == 1150
    assert body["gap"]["cash_gap_inr"] == 0 and body["gap"]["money_available_inr"] == 2350
    assert body["next_step"]["number_validator_passed"] is True

    # 3. Operator console trace exists
    traces = client.get("/api/ops/traces?vendor_id=vendor_ramesh").json()
    assert len(traces) >= 1
    assert any(s["stage"] == "reconciliation" for s in traces[0]["steps"])

    # 4. AI-Off switch breaks voice close -> returns 403 AI_DISABLED, manual form still works
    t_off = client.post("/api/settings/ai-toggle?role=ops", json={"ai_enabled": False})
    assert t_off.status_code == 200 and t_off.json()["ai_enabled"] is False

    blocked = client.post(
        "/api/vendors/vendor_ramesh/closes",
        json={"transcript": "Aaj 1800 cash aaya", "provider_override": "fallback_local"},
    )
    assert blocked.status_code == 403
    assert blocked.json()["detail"]["code"] == "AI_DISABLED"

    manual = client.post(
        "/api/vendors/vendor_ramesh/closes/manual",
        json={"cash_sales_inr": 1500, "purchases_total_inr": 700, "pending_dues_inr": 200},
    )
    assert manual.status_code == 200
    assert manual.json()["input_mode"] == "manual_ai_off"

    # Turn AI back ON
    client.post("/api/settings/ai-toggle?role=ops", json={"ai_enabled": True})


def test_api_role_scoping_and_partner_inbox_and_payments(client: TestClient) -> None:
    # Field agent sees zero money figures
    fa = client.get("/api/vendors/vendor_ramesh/summary?role=field_agent").json()
    assert fa["role_scope"] == "field_agent_no_money"
    assert "today_ledger" not in fa

    # Staff sees today's sales only
    st = client.get("/api/vendors/vendor_ramesh/summary?role=staff").json()
    assert st["role_scope"] == "staff_today_sales_only"
    assert "today_sales" in st

    # Partner inbox empty -> grant -> visible -> revoke -> empty
    i1 = client.get("/api/partner/partner_kiran_nbfc/inbox/vendor_ramesh/offer_ramesh_wc").json()
    assert i1["access_granted"] is False

    cns = client.post(
        "/api/vendors/vendor_ramesh/consents",
        json={"purpose": "share_with:partner_kiran_nbfc:offer_ramesh_wc", "grantee": "partner_kiran_nbfc", "language": "hi"},
    ).json()

    i2 = client.get("/api/partner/partner_kiran_nbfc/inbox/vendor_ramesh/offer_ramesh_wc").json()
    assert i2["access_granted"] is True
    assert i2["consented_payload"] is not None

    client.post(f"/api/vendors/vendor_ramesh/consents/{cns['id']}/revoke")
    i3 = client.get("/api/partner/partner_kiran_nbfc/inbox/vendor_ramesh/offer_ramesh_wc").json()
    assert i3["access_granted"] is False

    # Payment proposal + simulated PIN handoff + Staff blocked from approving
    prop = client.post(
        "/api/vendors/vendor_ramesh/payments/propose",
        json={"payee_name": "Balaji Gas", "amount_inr": 400, "idempotency_key": "api_pay_1"},
    ).json()
    assert prop["state"] == "proposed"

    staff_block = client.post(
        f"/api/vendors/vendor_ramesh/payments/{prop['id']}/approve?role=staff",
        json={"override_anomaly_hold": False},
    )
    assert staff_block.status_code == 403

    owner_ok = client.post(
        f"/api/vendors/vendor_ramesh/payments/{prop['id']}/approve?role=owner",
        json={"override_anomaly_hold": False},
    )
    assert owner_ok.status_code == 200
    assert owner_ok.json()["money_moved"] is False
    assert owner_ok.json()["is_simulated"] is True


def test_explainer_video_streams_with_seeking():
    """Judge View's 60-second video is served from docs/ and supports HTTP Range (seeking, 2x skips)."""
    from fastapi.testclient import TestClient

    from backend.api.main import app

    with TestClient(app) as client:
        r = client.get("/api/media/explainer.mp4", headers={"Range": "bytes=0-1023"})
        assert r.status_code == 206 and r.headers["content-type"] == "video/mp4"
        assert len(r.content) == 1024 and r.headers["content-range"].startswith("bytes 0-1023/")
