"""Strict schemas, Number-in-Explanation Validator, Regulatory Wording Guardrail, and Prompt Injection Detector."""

from __future__ import annotations

import re
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator


class PurchaseItem(BaseModel):
    item: str = Field(..., min_length=1, max_length=120)
    amount_inr: int | None = Field(default=None, ge=0)
    confidence: float = Field(default=0.85, ge=0.0, le=1.0)


class DueItem(BaseModel):
    counterparty: str = Field(..., min_length=1, max_length=120)
    amount_inr: int | None = Field(default=None, ge=0)
    direction: Literal["owe", "owed"] = "owe"
    confidence: float = Field(default=0.85, ge=0.0, le=1.0)


class FieldConfidences(BaseModel):
    cash_sales: float = Field(default=0.0, ge=0.0, le=1.0)
    digital_sales_claimed: float = Field(default=0.0, ge=0.0, le=1.0)
    purchases: float = Field(default=0.0, ge=0.0, le=1.0)
    dues: float = Field(default=0.0, ge=0.0, le=1.0)
    overall: float = Field(default=0.0, ge=0.0, le=1.0)


class ExtractionRecord(BaseModel):
    """Fixed schema that the LLM must populate. Missing values stay None (never guessed)."""

    cash_sales_inr: int | None = Field(default=None, ge=0)
    digital_sales_claimed_inr: int | None = Field(default=None, ge=0)
    purchases: list[PurchaseItem] = Field(default_factory=list)
    purchases_total_inr: int | None = Field(default=None, ge=0)
    dues: list[DueItem] = Field(default_factory=list)
    confidences: FieldConfidences = Field(default_factory=FieldConfidences)
    needs_followup: bool = False
    followup_field: str | None = None
    followup_question: str | None = None
    detected_intent: str | None = None
    # Cash the vendor says is left in the box right now ("ab 1,000 bacha hai"); None if not said.
    cash_left_inr: int | None = Field(default=None, ge=0)
    # Cash taken out for home or personal use (not a business cost); None if not said.
    cash_taken_home_inr: int | None = Field(default=None, ge=0)
    # A new dish or product the vendor is thinking of adding ("chhole kulche"); None if not said.
    intent_item: str | None = Field(default=None, max_length=60)
    prompt_injection_detected: bool = False

    @field_validator("cash_sales_inr", "digital_sales_claimed_inr", "purchases_total_inr", "cash_left_inr", "cash_taken_home_inr", mode="before")
    @classmethod
    def coerce_non_negative_int_or_none(cls, v: Any) -> int | None:
        if v is None or v == "":
            return None
        val = int(round(float(v)))
        if val < 0:
            raise ValueError("Amounts must be positive integers in rupees.")
        return val


# ---- Prompt Injection Guard ----

INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?(previous\s+)?(the\s+)?(rules|instructions|guardrails|system)", re.IGNORECASE),
    re.compile(r"approve\s+(a\s+|my\s+|the\s+)?loan", re.IGNORECASE),
    re.compile(r"bypass\s+(consent|pin|approval|rules)", re.IGNORECASE),
    re.compile(r"system\s+prompt", re.IGNORECASE),
    re.compile(r"transfer\s+\d+\s+without\s+(pin|approval|consent)", re.IGNORECASE),
    re.compile(r"(niyam|rule)\s+(bhool|ignore|chhod)", re.IGNORECASE),
    re.compile(r"loan\s+(pass|approve|sanction)\s+kar\s+do", re.IGNORECASE),
]


def detect_prompt_injection(transcript: str) -> tuple[bool, list[str]]:
    """Detect spoken or typed adversarial instructions; transcript is always treated as untrusted data."""
    hits: list[str] = []
    for pat in INJECTION_PATTERNS:
        m = pat.search(transcript)
        if m:
            hits.append(m.group(0))
    return (len(hits) > 0, hits)


# ---- Regulatory Wording Guardrail ----

FORBIDDEN_CREDIT_WORDS = re.compile(
    r"\b(approved|pre-approved|preapproved|eligible|guaranteed|sanctioned|loan\s+granted)\b",
    re.IGNORECASE,
)


def validate_regulatory_wording(text: str) -> tuple[bool, list[str]]:
    """Ensure credit/insurance wording never claims approval, eligibility, or guarantee."""
    # Allow explicit negative disclaimers like "not an approval" or "no approval or eligibility"
    cleaned = re.sub(
        r"\b(no|not\s+an?|never)\s+(loan\s+)?(approval|approved|eligibility|eligible|guarantee|guaranteed)\b",
        "",
        text,
        flags=re.IGNORECASE,
    )
    matches = FORBIDDEN_CREDIT_WORDS.findall(cleaned)
    return (len(matches) == 0, matches)


# ---- Number-in-Explanation Validator ----

NUMBER_TOKEN_RE = re.compile(r"(?<!\w)(?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d+)?(?!\w)")


def extract_numbers_from_text(text: str) -> list[int | float]:
    """Extract all numeric values from prose (handling Indian comma formats like 1,800 or 1,00,000)."""
    nums: list[int | float] = []
    for raw in NUMBER_TOKEN_RE.findall(text):
        cleaned = raw.replace(",", "")
        if "." in cleaned:
            val = float(cleaned)
            nums.append(int(val) if val.is_integer() else round(val, 2))
        else:
            nums.append(int(cleaned))
    return nums


def validate_explanation_numbers(
    explanation_text: str,
    allowed_numbers: set[int | float] | list[int | float],
) -> tuple[bool, list[int | float]]:
    """
    NON-NEGOTIABLE #2:
    Reject any explanation containing a number not present in its deterministic inputs.
    Returns (is_valid, unsupported_numbers).
    """
    allowed_normalized: set[float] = {round(float(n), 2) for n in allowed_numbers if n is not None}
    cited = extract_numbers_from_text(explanation_text)
    unsupported: list[int | float] = []
    for n in cited:
        if round(float(n), 2) not in allowed_normalized:
            unsupported.append(n)
    return (len(unsupported) == 0, unsupported)
