import React, { useEffect, useState } from "react";
import { CheckCircle2, Eye, Lock, ShieldCheck, ShieldOff, XCircle } from "lucide-react";
import { api } from "../api";

interface Props {
  vendorId: string;
  vendorLanguage: string;
  onRefresh: () => void;
}

export const ConsentPartnerView: React.FC<Props> = ({ vendorId, vendorLanguage, onRefresh }) => {
  const [consents, setConsents] = useState<any[]>([]);
  const [offers, setOffers] = useState<any[]>([]);
  const [inboxResult, setInboxResult] = useState<any>(null);
  const [accessLogs, setAccessLogs] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);

  const loadAll = async () => {
    const [c, o, l] = await Promise.all([
      api.listConsents(vendorId),
      api.listOffers(vendorId),
      api.partnerAccessLogs(vendorId),
    ]);
    setConsents(c);
    setOffers(o);
    setAccessLogs(l);
  };

  useEffect(() => {
    setInboxResult(null);
    loadAll();
  }, [vendorId]);

  const handleGrantOfferConsent = async (offer: any) => {
    setBusy(true);
    try {
      await api.grantConsent(vendorId, offer.consent_purpose, offer.partner_id, vendorLanguage);
      await loadAll();
      const inbox = await api.readPartnerInbox(offer.partner_id, vendorId, offer.id);
      setInboxResult(inbox);
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (consentId: string) => {
    setBusy(true);
    try {
      await api.revokeConsent(vendorId, consentId);
      await loadAll();
      // Immediately re-query partner inbox if currently inspecting an offer to prove instant empty state!
      if (inboxResult) {
        const refreshed = await api.readPartnerInbox(inboxResult.partner_id, vendorId, inboxResult.offer_id);
        setInboxResult(refreshed);
        const logs = await api.partnerAccessLogs(vendorId);
        setAccessLogs(logs);
      }
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleInspectPartnerInbox = async (offer: any) => {
    setBusy(true);
    try {
      const res = await api.readPartnerInbox(offer.partner_id, vendorId, offer.id);
      setInboxResult(res);
      const logs = await api.partnerAccessLogs(vendorId);
      setAccessLogs(logs);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-5 pb-10 lg:grid-cols-2">
      {/* LEFT: Vendor Consent List + Purpose-Bound Revocation */}
      <div className="space-y-4">
        <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <h3 className="flex items-center gap-2 text-base font-extrabold text-paytm-navy">
            <ShieldCheck className="h-5 w-5 text-emerald-600" /> Vendor Consent Ledger (DPDP)
          </h3>
          <p className="mt-1 text-xs text-slate-600">
            Every consent is purpose-bound, language-recorded, and revocable immediately. Revocation blocks partner reads on the very next request.
          </p>

          <div className="mt-4 space-y-2.5">
            {consents.length === 0 && (
              <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">No consents granted yet for this vendor.</p>
            )}
            {consents.map((c) => {
              const active = !c.revoked_at;
              return (
                <div
                  key={c.id}
                  className={`rounded-xl border p-3 text-xs ${
                    active ? "border-emerald-200 bg-emerald-50/40" : "border-slate-200 bg-slate-50 opacity-75"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-slate-900">{c.purpose}</span>
                    {active ? (
                      <button
                        onClick={() => handleRevoke(c.id)}
                        disabled={busy}
                        className="flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-700"
                      >
                        <ShieldOff className="h-3 w-3" /> Revoke Now
                      </button>
                    ) : (
                      <span className="rounded bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">REVOKED</span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-600">
                    Grantee: <b>{c.grantee}</b> · Lang: {c.language} · Script: {c.script_version}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                    Granted: {c.granted_at} {c.revoked_at ? `· Revoked: ${c.revoked_at}` : ""}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Mock Partner Offers for this vendor */}
        <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <h3 className="text-sm font-extrabold text-slate-800">Mock Partner Offers (Partner Decides)</h3>
          <p className="mt-1 text-xs text-slate-500">
            No offer is ever marked "approved" or "eligible". The vendor decides whether to share specific fields with a named partner.
          </p>
          <div className="mt-3 space-y-3">
            {offers.length === 0 && (
              <p className="text-xs text-slate-500">No mock partner offers seeded for this vendor (switch to Ramesh or Farid to demo).</p>
            )}
            {offers.map((o) => (
              <div key={o.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-paytm-navy">{o.title}</span>
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">MOCK</span>
                </div>
                <p className="mt-1 text-slate-700">{o.summary}</p>
                <p className="mt-1.5 rounded bg-white p-2 text-[11px] text-slate-600 ring-1 ring-slate-200">
                  <b>Requested fields:</b> {o.requested_fields.join(", ")}
                </p>
                <p className="mt-1 text-[10px] italic text-slate-500">{o.disclaimer}</p>
                <div className="mt-3 flex gap-2">
                  <button
                    onClick={() => handleInspectPartnerInbox(o)}
                    disabled={busy}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-paytm-navy bg-white py-2 font-bold text-paytm-navy"
                  >
                    <Eye className="h-3.5 w-3.5" /> Check Partner Inbox
                  </button>
                  {!o.is_consented && (
                    <button
                      onClick={() => handleGrantOfferConsent(o)}
                      disabled={busy}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 py-2 font-bold text-white"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Grant Share Consent
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* RIGHT: Partner-Facing Mock Inbox + Blocked Read Audit */}
      <div className="space-y-4">
        <div className="rounded-2xl bg-slate-900 p-5 text-white shadow-lg">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-base font-extrabold text-paytm-cyan">
              <Lock className="h-5 w-5" /> Partner-Facing Mock Inbox
            </h3>
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-bold">LIVE CONSENT GATE</span>
          </div>
          <p className="mt-1 text-xs text-slate-300">
            Demonstrates the 10-second judge beat: Empty without consent → Consented fields only after grant → Empty again immediately on revocation.
          </p>

          {!inboxResult ? (
            <div className="mt-6 rounded-xl border border-dashed border-slate-700 p-6 text-center text-xs text-slate-400">
              Click <b>"Check Partner Inbox"</b> on an offer to test the live consent gate.
            </div>
          ) : inboxResult.access_granted ? (
            <div className="mt-4 space-y-3 rounded-xl border border-emerald-500/50 bg-emerald-950/40 p-4">
              <div className="flex items-center gap-2 text-emerald-300">
                <CheckCircle2 className="h-5 w-5" />
                <span className="text-sm font-bold">ACCESS GRANTED — Consented Fields Only</span>
              </div>
              <p className="text-xs text-emerald-100">{inboxResult.message}</p>
              <pre className="overflow-auto rounded-lg bg-black/50 p-3 font-mono text-xs text-emerald-300">
                {JSON.stringify(inboxResult.consented_payload, null, 2)}
              </pre>
            </div>
          ) : (
            <div className="mt-4 space-y-2 rounded-xl border border-red-500/50 bg-red-950/40 p-5 text-center">
              <XCircle className="mx-auto h-8 w-8 text-red-400" />
              <p className="text-sm font-extrabold text-red-300">INBOX EMPTY — ACCESS BLOCKED</p>
              <p className="text-xs text-red-100">{inboxResult.message}</p>
              <p className="font-mono text-[10px] text-red-300">
                Blocked read has been permanently logged in partner_access_logs & agent_steps.
              </p>
            </div>
          )}
        </div>

        {/* Partner Access Audit Log */}
        <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <h3 className="text-sm font-extrabold text-slate-800">Partner Read Audit Log (Allowed & Blocked)</h3>
          <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">
            {accessLogs.length === 0 && <p className="text-xs text-slate-400">No partner inbox reads yet.</p>}
            {accessLogs.map((log) => (
              <div key={log.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
                <div>
                  <span className="font-mono font-bold text-slate-800">{log.partner_id}</span>
                  <p className="text-[11px] text-slate-500">{log.reason}</p>
                </div>
                <span
                  className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                    log.allowed ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"
                  }`}
                >
                  {log.allowed ? "ALLOWED" : "BLOCKED"}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
