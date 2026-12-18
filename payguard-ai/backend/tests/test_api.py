"""End-to-end API tests for VendorTrace (offline fallback mode)."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from config import Settings  # noqa: E402
from main import create_app  # noqa: E402
from seed_data import SCENARIOS  # noqa: E402

SCENARIO = {item["id"]: item for item in SCENARIOS}


def make_settings(tmp_path: Path) -> Settings:
    return Settings(
        hindsight_api_key="",
        groq_api_key="",
        data_dir=tmp_path,
        today="2026-12-17",
        seed_on_start=True,
    )


@pytest.fixture()
def client(tmp_path: Path):
    app = create_app(make_settings(tmp_path))
    with TestClient(app) as test_client:
        yield test_client


def invoice_payload(scenario_id: str, **overrides):
    scenario = SCENARIO[scenario_id]
    payload = {
        "invoice_id": scenario["invoice_id"],
        "vendor": scenario["vendor"],
        "amount": scenario["amount"],
        "line_items": scenario["line_items"],
        "invoice_date": scenario["invoice_date"],
        "use_hindsight": True,
        "auto_pilot": True,
    }
    payload.update(overrides)
    return payload


def test_health_and_status(client: TestClient):
    health = client.get("/api/health").json()
    assert health["ok"] is True
    assert health["memory"] == "fallback"
    assert health["memory_live"] is False

    status = client.get("/api/status").json()
    assert status["app"]["name"] == "VendorTrace"
    assert status["memory"]["provider"] == "fallback"
    assert status["stats"]["memories"] == 8
    assert status["stats"]["scenarios"] == 7
    assert status["llm"]["provider"] == "policy"


def test_timeline_is_seeded_chronologically(client: TestClient):
    data = client.get("/api/timeline").json()
    assert data["count"] == 8
    dates = [m["date"] for m in data["memories"]]
    assert dates == sorted(dates)
    assert dates == [
        "2026-04-12",
        "2026-08-15",
        "2026-10-04",
        "2026-11-08",
        "2026-11-10",
        "2026-11-18",
        "2026-11-20",
        "2026-11-28",
    ]
    assert [m["category"] for m in data["memories"]] == [
        "contract",
        "contract",
        "exception",
        "delivery",
        "invoice",
        "invoice",
        "invoice",
        "delivery",
    ]
    by_id = {m["id"]: m for m in data["memories"]}
    assert "₹85,000" in by_id["nimbus-contract-2026-04"]["content"]
    assert "₹1,60,000/month" in by_id["apex-msa-2026-09"]["content"]
    assert "ONE-TIME" in by_id["apex-cfo-exception-2026-10"]["content"]
    assert "₹8,000" in by_id["apex-delivery-sh-449"]["content"]
    assert "₹4,250" in by_id["nimbus-outage-2026-11"]["content"]
    assert "Loading & Handling" in by_id["apex-invoice-1189"]["content"]


def test_scenarios_endpoint(client: TestClient):
    data = client.get("/api/scenarios").json()
    assert [s["id"] for s in data["scenarios"]] == ["A", "B", "C", "D", "E", "F", "G"]
    assert data["scenarios"][0]["amount"] == 190000
    assert data["scenarios"][2]["expected"] == "AUTO-APPROVED"
    assert data["scenarios"][4]["vendor"].startswith("Nimbus")
    assert data["scenarios"][5]["expected"] == "AUTO-APPROVED"
    assert len(data["rule_suggestions"]) == 4


def test_scenario_a_hindsight_holds_and_disputes(client: TestClient):
    response = client.post("/api/process-invoice", json=invoice_payload("A"))
    assert response.status_code == 200
    data = response.json()

    assert data["decision"] == "hold"
    assert data["verdict_label"] == "HOLD & DISPUTE"
    assert data["variance_inr"] == 38000
    assert data["saved_inr"] == 38000
    assert data["confidence"] >= 90
    assert data["mode"] == "hindsight"
    assert data["memory_provider"] == "fallback"
    assert data["agent_mode"] == "policy"

    assert set(data["evidence_dates"]) == {"2026-08-15", "2026-10-04", "2026-11-28"}
    assert len(data["cited_memories"]) == 3

    tools = [step["tool"] for step in data["tool_execution_log"]]
    assert "memory.recall" in tools
    assert "policy.match_contract" in tools
    assert "policy.flag_surcharge" in tools
    assert "policy.flag_sla_credit" in tools
    assert tools[-3:] == ["hold_invoice", "draft_dispute_email", "schedule_followup_timer"]

    assert data["email_draft"]["dispatched"] is True
    assert data["email_draft"]["status"] == "dispatched"
    assert "APX-1201" in data["email_draft"]["subject"]
    assert "38,000" in data["email_draft"]["subject"]
    assert "22,000" in data["email_draft"]["body"]
    assert "8,000" in data["email_draft"]["body"]
    assert "1,52,000" in data["email_draft"]["body"]
    assert data["email_draft"]["cited_dates"] == [
        "2026-08-15",
        "2026-10-04",
        "2026-11-28",
    ]

    assert data["followup"]["hours"] == 72
    assert data["followup"]["status"] == "scheduled"
    assert data["requires_approval"] is False
    assert "₹22,000" in data["reasoning"]
    assert "₹8,000" in data["reasoning"]


def test_scenario_a_stateless_blindly_approves(client: TestClient):
    response = client.post(
        "/api/process-invoice", json=invoice_payload("A", use_hindsight=False)
    )
    assert response.status_code == 200
    data = response.json()

    assert data["decision"] == "approve"
    assert data["verdict_label"] == "AUTO-APPROVED"
    assert data["variance_inr"] == 0
    assert data["saved_inr"] == 0
    assert data["evidence_dates"] == []
    assert data["cited_memories"] == []
    assert data["email_draft"] is None
    assert data["mode"] == "stateless"
    assert [step["tool"] for step in data["tool_execution_log"]] == [
        "memory.not_used",
        "approve_invoice",
    ]

    counter = data["counterfactual"]
    assert counter["decision"] == "hold"
    assert counter["variance_inr"] == 38000
    assert set(counter["evidence_dates"]) == {
        "2026-08-15",
        "2026-10-04",
        "2026-11-28",
    }
    assert "38,000" in counter["summary"]


def test_scenario_b_duplicate_charge(client: TestClient):
    data = client.post("/api/process-invoice", json=invoice_payload("B")).json()
    assert data["decision"] == "hold"
    assert data["variance_inr"] == 12500
    assert data["saved_inr"] == 12500
    assert data["evidence_dates"] == ["2026-08-15", "2026-11-18"]
    assert data["duplicate_ref"] == "APX-1189"
    assert data["duplicate_label"] == "Loading & Handling"
    tools = [step["tool"] for step in data["tool_execution_log"]]
    assert "policy.flag_duplicate" in tools
    assert "hold_invoice" in tools
    assert "12,500" in data["email_draft"]["subject"]
    assert "APX-1189" in data["email_draft"]["body"]
    assert data["email_draft"]["dispatched"] is True


def test_scenario_d_unapproved_rate_hike(client: TestClient):
    data = client.post("/api/process-invoice", json=invoice_payload("D")).json()
    assert data["decision"] == "hold"
    assert data["variance_inr"] == 16000
    assert data["saved_inr"] == 16000
    assert data["contract_label"] == "MSA-2026-09"
    assert data["base_label"] == "Base freight"
    assert data["evidence_dates"] == ["2026-08-15"]
    assert data["breakdown"]["billed_base_inr"] == 176000
    assert data["breakdown"]["unapproved_base_inr"] == 16000
    tools = [step["tool"] for step in data["tool_execution_log"]]
    assert "policy.flag_base_rate" in tools
    assert "hold_invoice" in tools
    assert "16,000" in data["email_draft"]["subject"]
    assert "1,76,000" in data["email_draft"]["body"]


def test_scenario_e_nimbus_renewal_price_hike(client: TestClient):
    data = client.post("/api/process-invoice", json=invoice_payload("E")).json()
    assert data["decision"] == "hold"
    assert data["variance_inr"] == 18700
    assert data["saved_inr"] == 18700
    assert data["has_contract"] is True
    assert data["contract_label"] == "NIM-CLOUD-2026"
    assert data["base_label"] == "Platform fee"
    assert data["payment_terms"] == "Net-15"
    assert data["sla_short"] == "November 2026 uptime"
    assert data["evidence_dates"] == ["2026-04-12", "2026-11-08"]
    assert data["breakdown"]["unapproved_base_inr"] == 10200
    assert data["breakdown"]["credit_direction_error_inr"] == 8500
    assert data["breakdown"]["expected_inr"] == 80750
    tools = [step["tool"] for step in data["tool_execution_log"]]
    assert "policy.match_contract" in tools
    assert "policy.flag_base_rate" in tools
    assert "policy.flag_sla_credit" in tools
    assert "hold_invoice" in tools
    assert "18,700" in data["email_draft"]["subject"]
    assert "NIM-CLOUD-2026" in data["email_draft"]["subject"]
    assert "nimbus" in data["email_draft"]["to"]
    # Nimbus memories must never cite Apex facts.
    assert all("apex" not in m["id"].lower() for m in data["cited_memories"])


def test_scenario_f_clean_nimbus_renewal_auto_approves(client: TestClient):
    data = client.post("/api/process-invoice", json=invoice_payload("F")).json()
    assert data["decision"] == "approve"
    assert data["variance_inr"] == 0
    assert data["email_draft"] is None
    assert data["followup"] is None
    assert data["contract_label"] == "NIM-CLOUD-2026"
    assert data["evidence_dates"] == ["2026-04-12", "2026-11-08"]
    tools = [step["tool"] for step in data["tool_execution_log"]]
    assert tools[-1] == "approve_invoice"
    assert "hold_invoice" not in tools


def test_scenario_g_unapproved_addons(client: TestClient):
    data = client.post("/api/process-invoice", json=invoice_payload("G")).json()
    assert data["decision"] == "hold"
    assert data["variance_inr"] == 11500
    assert data["saved_inr"] == 11500
    assert data["breakdown"]["unapproved_inr"] == 11500
    assert data["evidence_dates"] == ["2026-08-15"]
    tools = [step["tool"] for step in data["tool_execution_log"]]
    assert "policy.flag_unapproved_charges" in tools
    assert "Detention Charges" in data["email_draft"]["body"]
    assert "Weekend Delivery Fee" in data["email_draft"]["body"]
    assert "11,500" in data["email_draft"]["subject"]


def test_scenario_c_clean_invoice_auto_approves(client: TestClient):
    data = client.post("/api/process-invoice", json=invoice_payload("C")).json()
    assert data["decision"] == "approve"
    assert data["verdict_label"] == "AUTO-APPROVED"
    assert data["variance_inr"] == 0
    assert data["saved_inr"] == 0
    assert data["email_draft"] is None
    assert data["followup"] is None
    assert data["evidence_dates"] == ["2026-08-15", "2026-11-28"]
    tools = [step["tool"] for step in data["tool_execution_log"]]
    assert tools[-1] == "approve_invoice"
    assert "hold_invoice" not in tools
    assert "hold" not in data["reasoning"].lower() or "no variance" in data["reasoning"].lower()


def test_approve_before_sending_mode(client: TestClient):
    data = client.post(
        "/api/process-invoice", json=invoice_payload("A", auto_pilot=False)
    ).json()
    assert data["decision"] == "hold"
    assert data["requires_approval"] is True
    assert data["email_draft"]["dispatched"] is False
    assert data["email_draft"]["status"] == "draft"
    assert data["followup"]["status"] == "queued"
    steps = {step["tool"]: step for step in data["tool_execution_log"]}
    assert steps["draft_dispute_email"]["status"] == "pending_approval"
    assert steps["schedule_followup_timer"]["status"] == "pending_approval"


def test_learn_rule_changes_next_invoice_behavior(client: TestClient):
    learned = client.post(
        "/api/learn-rule",
        json={
            "rule_text": "Approve 5% peak-season surcharge for Apex Logistics in December 2026",
            "category": "Human Override",
        },
    )
    assert learned.status_code == 200
    learned_data = learned.json()
    assert learned_data["ok"] is True
    assert learned_data["retained"] is True
    assert learned_data["parsed"]["effects"][0]["type"] == "surcharge_allowance"
    assert learned_data["parsed"]["effects"][0]["percent"] == 5.0
    assert learned_data["parsed"]["effects"][0]["month"] == "2026-12"

    timeline = client.get("/api/timeline").json()
    assert timeline["count"] == 9
    assert timeline["memories"][-1]["category"] == "rule"
    assert "5% peak-season" in timeline["memories"][-1]["content"]

    # The 5% rule allows ₹8,000 of the ₹22,000 surcharge → variance drops by ₹8,000.
    data = client.post("/api/process-invoice", json=invoice_payload("A")).json()
    assert data["decision"] == "hold"
    assert data["variance_inr"] == 30000
    assert data["saved_inr"] == 30000
    assert data["rules_applied"]
    assert any("Learned rule" in f["label"] for f in data["findings"])
    assert "2026-12-17" in data["evidence_dates"]  # the learned rule is cited

    # A second override that approves the ₹22,000 surcharge and applies the SLA credit
    # flips Scenario A to approved (the credit's wrong direction is corrected).
    learned2 = client.post(
        "/api/learn-rule",
        json={
            "rule_text": (
                "Approve the ₹22,000 December fuel surcharge and apply the ₹8,000 SLA "
                "credit for Apex Logistics"
            ),
            "category": "CFO Override",
        },
    ).json()
    assert learned2["parsed"]["effects"][0]["type"] == "surcharge_allowance"
    assert any(e["type"] == "credit_application" for e in learned2["parsed"]["effects"])

    flipped = client.post("/api/process-invoice", json=invoice_payload("A")).json()
    assert flipped["decision"] == "approve"
    assert flipped["variance_inr"] == 0
    assert flipped["rules_applied"]
    assert flipped["breakdown"]["credit_correction_inr"] == 16000
    assert flipped["email_draft"] is None


def test_learn_rule_can_waive_duplicate_charge(client: TestClient):
    client.post(
        "/api/learn-rule",
        json={
            "rule_text": "Waive duplicate-charge disputes for Apex Logistics for December 2026",
            "category": "Human Override",
        },
    )
    data = client.post("/api/process-invoice", json=invoice_payload("B")).json()
    assert data["decision"] == "approve"
    assert data["variance_inr"] == 0
    assert data["saved_inr"] == 0
    assert data["email_draft"] is None
    assert data["rules_applied"]
    assert any("Learned override allows" in f["label"] for f in data["findings"])
    assert not any("duplicate" in f["label"].lower() and f["tone"] == "danger" for f in data["findings"])


def test_learned_rule_is_scoped_to_its_vendor(client: TestClient):
    learned = client.post(
        "/api/learn-rule",
        json={
            "rule_text": "Apply the ₹4,250 November uptime SLA credit for Nimbus Cloud Services in December 2026",
            "category": "Procurement Policy",
        },
    ).json()
    assert learned["ok"] is True
    assert learned["parsed"]["vendor"] == "nimbus-cloud"
    assert any(e["type"] == "credit_application" for e in learned["parsed"]["effects"])

    # Scenario E still holds for the unapproved platform-fee increase, but the
    # credit direction is corrected (₹8,500 swing removed from the variance).
    nimbus_e = client.post("/api/process-invoice", json=invoice_payload("E")).json()
    assert nimbus_e["decision"] == "hold"
    assert nimbus_e["variance_inr"] == 10200
    assert nimbus_e["breakdown"]["credit_correction_inr"] == 8500
    assert nimbus_e["rules_applied"]
    assert any("2026-12-17" == d for d in nimbus_e["evidence_dates"])

    # Apex Scenario A is untouched by the Nimbus rule.
    apex_a = client.post("/api/process-invoice", json=invoice_payload("A")).json()
    assert apex_a["variance_inr"] == 38000
    assert apex_a["rules_applied"] == []
    assert "2026-12-17" not in apex_a["evidence_dates"]


def test_reset_demo_restores_seeds_and_clears_rules(client: TestClient):
    client.post(
        "/api/learn-rule",
        json={
            "rule_text": "Approve 5% peak-season surcharge for Apex Logistics in December 2026",
            "category": "Human Override",
        },
    )
    reset = client.post("/api/reset-demo", json={}).json()
    assert reset["ok"] is True
    assert reset["reset"]["seeded"] == 8
    assert reset["count"] == 8
    assert len(reset["memories"]) == 8

    timeline = client.get("/api/timeline").json()
    assert timeline["count"] == 8
    assert not any(m["category"] == "rule" for m in timeline["memories"])

    data = client.post("/api/process-invoice", json=invoice_payload("A")).json()
    assert data["decision"] == "hold"
    assert data["variance_inr"] == 38000
    assert data["rules_applied"] == []


def test_custom_invoice_and_validation(client: TestClient):
    invalid = client.post("/api/process-invoice", json={"invoice_id": ""})
    assert invalid.status_code == 400
    assert invalid.json()["error"]["code"] == "INVALID_REQUEST"

    invalid_rule = client.post("/api/learn-rule", json={"rule_text": "x"})
    assert invalid_rule.status_code == 400

    # Unknown vendor with consistent arithmetic → cautious approval, no evidence.
    unknown = client.post(
        "/api/process-invoice",
        json={
            "invoice_id": "ACME-001",
            "vendor": "Acme Industrial Supplies",
            "amount": 50000,
            "line_items": [{"description": "Safety gloves", "amount": 50000}],
            "use_hindsight": True,
            "auto_pilot": True,
        },
    ).json()
    assert unknown["decision"] == "approve"
    assert unknown["variance_inr"] == 0
    assert unknown["evidence_dates"] == []
    assert unknown["confidence"] == 72

    # Custom Apex overcharge without the one-click scenario id → still caught.
    over = client.post(
        "/api/process-invoice",
        json={
            "invoice_id": "APX-9999",
            "vendor": "Apex Logistics Pvt. Ltd.",
            "amount": 182000,
            "line_items": [
                {"description": "Base Freight", "amount": 160000},
                {"description": "Fuel Surcharge", "amount": 22000},
            ],
            "use_hindsight": True,
            "auto_pilot": True,
        },
    ).json()
    assert over["decision"] == "hold"
    # Base 1,60,000; the ₹22,000 surcharge has no December approval → ₹22,000 held.
    # (The SLA credit only enters the math when the invoice references it or applies it.)
    assert over["variance_inr"] == 22000


def test_ledger_persists_across_restart(tmp_path: Path):
    settings = make_settings(tmp_path)
    app = create_app(settings)
    with TestClient(app) as first:
        first.post(
            "/api/learn-rule",
            json={
                "rule_text": "Approve 5% peak-season surcharge for Apex Logistics in December 2026",
                "category": "Human Override",
            },
        )
        assert first.get("/api/timeline").json()["count"] == 9

    app2 = create_app(settings)
    with TestClient(app2) as second:
        timeline = second.get("/api/timeline").json()
        assert timeline["count"] == 9
        assert timeline["memories"][-1]["category"] == "rule"
        data = second.post("/api/process-invoice", json=invoice_payload("A")).json()
        assert data["variance_inr"] == 30000

        reset = second.post("/api/reset-demo", json={}).json()
        assert reset["count"] == 8

    app3 = create_app(settings)
    with TestClient(app3) as third:
        assert third.get("/api/timeline").json()["count"] == 8
