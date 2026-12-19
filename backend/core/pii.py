"""PII masking before any LLM call and restoration only for display."""

from __future__ import annotations

import re
from dataclasses import dataclass, field

PHONE_RE = re.compile(r"(?:\+91[\s-]?)?[6-9]\d{9}\b")
VPA_RE = re.compile(r"\b[a-zA-Z0-9.\-_]{2,}@[a-zA-Z]{2,}\b")


@dataclass
class MaskResult:
    masked_text: str
    token_map: dict[str, str] = field(default_factory=dict)

    def unmask(self, text: str) -> str:
        restored = text
        for token, original in self.token_map.items():
            restored = restored.replace(token, original)
        return restored


def mask_pii(text: str, known_names: list[str] | None = None) -> MaskResult:
    """Replace phone numbers, UPI VPAs, and known personal names with deterministic placeholders."""
    masked = text
    token_map: dict[str, str] = {}

    # 1. Mask UPI VPAs first (so '@' tokens aren't partially mangled)
    vpa_idx = 1
    for match in list(VPA_RE.finditer(masked)):
        val = match.group(0)
        if val not in token_map.values():
            token = f"[VPA_{vpa_idx}]"
            token_map[token] = val
            masked = masked.replace(val, token)
            vpa_idx += 1

    # 2. Mask Indian mobile phone numbers
    phone_idx = 1
    for match in list(PHONE_RE.finditer(masked)):
        val = match.group(0)
        if val not in token_map.values():
            token = f"[PHONE_{phone_idx}]"
            token_map[token] = val
            masked = masked.replace(val, token)
            phone_idx += 1

    # 3. Mask known personal names (case-insensitive whole-word match)
    if known_names:
        person_idx = 1
        # Sort longest first so full names match before first names
        for name in sorted({n.strip() for n in known_names if n and len(n.strip()) >= 3}, key=len, reverse=True):
            pattern = re.compile(rf"\b{re.escape(name)}\b", re.IGNORECASE)
            if pattern.search(masked):
                token = f"[PERSON_{person_idx}]"
                token_map[token] = name
                masked = pattern.sub(token, masked)
                person_idx += 1

    return MaskResult(masked_text=masked, token_map=token_map)
