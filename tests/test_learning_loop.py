"""Learning loop keeps only role and item words, ASR number spellings parse, hint echoes are caught."""

from __future__ import annotations

from backend.adapters.language import deterministic_extract_close
from backend.adapters.local_speech import _echoes_hint, build_vocab_hint
from backend.services.learning import terms_from_extraction


def test_terms_never_contain_names_or_amounts() -> None:
    ext = {"purchases": [{"item": "aloo aur besan 600"}], "dues": [{"counterparty": "Ramesh bhai"}, {"counterparty": "doodh wale"}]}
    terms = terms_from_extraction(ext, "Suresh ko 300 dena hai, gas wale ko 400")
    assert terms == ["aloo", "besan", "doodh wale", "gas wale"]
    assert not any(ch.isdigit() for t in terms for ch in t)


def test_hint_has_no_digits_and_echo_is_detected() -> None:
    hint = build_vocab_hint(["aloo", "besan", "doodh wale"])
    assert not any(ch.isdigit() for ch in hint) and "aloo aur besan" in hint
    assert _echoes_hint(hint, hint)
    assert not _echoes_hint("Aaj bhai sau cash aaya, 7 sau paytm pe aloo aur besan ka liya, doodh wale ko dena hai.", hint)


def test_speech_to_text_number_spellings_parse() -> None:
    rec, _ = deterministic_extract_close("Aaj athara sau cash aaya, bhara sa paytm pe aaya", "hi")
    assert (rec.cash_sales_inr, rec.digital_sales_claimed_inr) == (1800, 1200)
    rec, _ = deterministic_extract_close("ek hazaar do sau ka tel liya", "hi")
    assert rec.purchases_total_inr == 1200
