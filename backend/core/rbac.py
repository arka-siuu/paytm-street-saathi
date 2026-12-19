"""Server-side Role-Based Access Control (RBAC) and field-level scoping."""

from __future__ import annotations

from typing import Any

VALID_ROLES = {"owner", "staff", "field_agent", "ops", "partner"}


class PermissionDeniedError(PermissionError):
    """Raised when a role attempts an unauthorized read or write."""


def validate_role(role: str) -> str:
    if role not in VALID_ROLES:
        raise PermissionDeniedError(f"Unknown role: {role}")
    return role


def require_permission(role: str, action: str) -> None:
    validate_role(role)
    permissions = {
        "owner": {
            "record_close",
            "view_full_ledger",
            "view_today_sales",
            "approve_payment",
            "manage_consent",
            "view_history",
            "view_activity_status",
        },
        "staff": {
            "record_close",
            "view_today_sales",
        },
        "field_agent": {
            "view_activity_status",
            "onboard_vendor",
        },
        "ops": {
            "view_ops_console",
            "view_traces",
            "toggle_ai_mode",
            "view_aggregates",
            "view_activity_status",
        },
        "partner": {
            "view_consented_partner_inbox",
        },
    }
    if action not in permissions[role]:
        raise PermissionDeniedError(f"Role '{role}' is not permitted to perform '{action}'.")


def scope_vendor_summary_for_role(role: str, summary: dict[str, Any]) -> dict[str, Any]:
    """Strip money/sensitive fields strictly on the server based on caller role."""
    validate_role(role)

    if role == "owner":
        return {**summary, "role_scope": "owner_full"}

    if role == "staff":
        # Staff sees today's sales ONLY — no purchases, no dues, no gap, no partner offers, no history
        today = summary.get("today_ledger", {})
        return {
            "vendor": {
                "id": summary["vendor"]["id"],
                "name": summary["vendor"]["name"],
                "stall_type": summary["vendor"]["stall_type"],
                "language": summary["vendor"]["language"],
            },
            "role_scope": "staff_today_sales_only",
            "today_sales": {
                "cash_sales_inr": today.get("cash_sales_inr", 0),
                "digital_sales_inr": today.get("digital_sales_inr", 0),
                "total_sales_inr": today.get("total_sales_inr", 0),
            },
            "restricted_notice": "Purchases, supplier dues, cash gap, and partner offers are hidden for Staff role.",
        }

    if role == "field_agent":
        # Field agent sees activity and close status with ZERO money figures
        return {
            "vendor": {
                "id": summary["vendor"]["id"],
                "name": summary["vendor"]["name"],
                "stall_type": summary["vendor"]["stall_type"],
                "language": summary["vendor"]["language"],
                "cluster_id": summary["vendor"]["cluster_id"],
            },
            "role_scope": "field_agent_no_money",
            "activity": {
                "has_ledger_consent": summary.get("has_ledger_consent", False),
                "closes_last_7_days": summary.get("closes_last_7_days", 0),
                "last_close_date": summary.get("last_close_date"),
                "status": "active" if summary.get("closes_last_7_days", 0) >= 4 else "needs_followup",
            },
            "restricted_notice": "All monetary figures are stripped for Field Agent role.",
        }

    if role == "ops":
        # Ops sees aggregates, traces, and operational metrics
        return {
            "vendor": {
                "id": summary["vendor"]["id"],
                "cluster_id": summary["vendor"]["cluster_id"],
                "language": summary["vendor"]["language"],
                "segment": summary["vendor"]["segment"],
            },
            "role_scope": "ops_aggregates_and_traces",
            "metrics": {
                "closes_last_7_days": summary.get("closes_last_7_days", 0),
                "last_close_date": summary.get("last_close_date"),
                "has_ledger_consent": summary.get("has_ledger_consent", False),
            },
            "recent_runs_count": summary.get("recent_runs_count", 0),
        }

    # Partner sees nothing through vendor summary; must go through consent-gated partner inbox
    raise PermissionDeniedError("Partner role must use the consent-gated partner inbox endpoint.")
