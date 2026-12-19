import React, { useEffect, useState } from "react";
import { CheckCircle2, Eye, Lock, ShieldCheck, ShieldOff, XCircle } from "lucide-react";
import { api } from "../api";

const CARD = "rounded-2xl border border-slate-200 bg-white p-5";
const LABEL = "text-[11px] font-semibold uppercase tracking-wide text-slate-400";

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
      <div className="space-y-5">
        {/* Consents */}
        <div className={CARD}>
          <div className="flex items-center justify-between">
            <p className={LABEL}>Consents</p>
            <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
              <ShieldCheck className="h-3 w-3" /> DPDP · revocable
            </span>
          </div>
          <p className="mt-1 text-3xl font-bold text-paytm-navy">
            {consents.filter((c) => !c.revoked_at).length}
            <span className="text-base font-normal text-slate-400"> active</span>
          </p>

          <div className="mt-4 space-y-2">
            {consents.length === 0 && <p className="text-xs text-slate-400">None yet</p>}
            {consents.map((c) => {
              const active = !c.revoked_at;
              return (
                <div
                  key={c.id}
                  className={`rounded-xl border border-slate-100 p-3 text-xs ${active ? "bg-white" : "bg-slate-50 opacity-70"}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{c.purpose}</span>
                    {active ? (
                      <button
                        onClick={() => handleRevoke(c.id)}
                        disabled={busy}
                        className="flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50"
                      >
                        <ShieldOff className="h-3 w-3" /> Revoke
                      </button>
                    ) : (
                      <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-600">Revoked</span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {c.grantee} · {c.language} · {c.script_version}
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    {c.granted_at} {c.revoked_at ? `→ ${c.revoked_at}` : ""}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Partner offers */}
        <div className={CARD}>
          <p className={LABEL}>Partner offers</p>
          <div className="mt-3 space-y-3">
            {offers.length === 0 && <p className="text-xs text-slate-400">No offers · try Ramesh or Farid</p>}
            {offers.map((o) => (
              <div key={o.id} className="rounded-xl border border-slate-100 p-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-paytm-navy">{o.title}</span>
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">Mock</span>
                </div>
                <p className="mt-1 text-slate-600">{o.summary}</p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {o.requested_fields.map((f: string) => (
                    <span key={f} className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">
                      {f}
                    </span>
                  ))}
                </div>
                <p className="mt-2 text-[10px] text-slate-400">{o.disclaimer}</p>
                <div className="mt-3 flex gap-2">
                  <button
                    onClick={() => handleInspectPartnerInbox(o)}
                    disabled={busy}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 py-2 font-semibold text-paytm-navy hover:bg-slate-50"
                  >
                    <Eye className="h-3.5 w-3.5" /> Partner view
                  </button>
                  {!o.is_consented && (
                    <button
                      onClick={() => handleGrantOfferConsent(o)}
                      disabled={busy}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-paytm-navy py-2 font-semibold text-white hover:bg-blue-900"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Grant
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-5">
        {/* Partner inbox */}
        <div className={CARD}>
          <div className="flex items-center justify-between">
            <p className={`${LABEL} flex items-center gap-1`}>
              <Lock className="h-3 w-3" /> Partner inbox
            </p>
            <span className="rounded-full bg-paytm-light px-2 py-0.5 text-[10px] font-semibold text-paytm-navy">
              Consented fields only
            </span>
          </div>

          {!inboxResult ? (
            <div className="mt-4 rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
              Open “Partner view” on an offer
            </div>
          ) : inboxResult.access_granted ? (
            <div className="mt-4 space-y-2">
              <div className="flex items-center gap-2 text-emerald-600">
                <CheckCircle2 className="h-5 w-5" />
                <span className="text-lg font-bold">Access granted</span>
              </div>
              <p className="text-xs text-slate-500">{inboxResult.message}</p>
              <details className="rounded-xl bg-slate-50 p-3 text-xs">
                <summary className="cursor-pointer font-semibold text-slate-600">Details</summary>
                <pre className="mt-2 overflow-auto font-mono text-[11px] text-slate-700">
                  {JSON.stringify(inboxResult.consented_payload, null, 2)}
                </pre>
              </details>
            </div>
          ) : (
            <div className="mt-4 space-y-1 py-4 text-center">
              <XCircle className="mx-auto h-8 w-8 text-red-500" />
              <p className="text-lg font-bold text-red-600">Blocked · inbox empty</p>
              <p className="text-xs text-slate-500">{inboxResult.message}</p>
              <p className="text-[10px] text-slate-400">Logged</p>
            </div>
          )}
        </div>

        {/* Access log */}
        <div className={CARD}>
          <p className={LABEL}>Read log</p>
          <div className="mt-3 max-h-64 space-y-1.5 overflow-y-auto">
            {accessLogs.length === 0 && <p className="text-xs text-slate-400">No reads yet</p>}
            {accessLogs.map((log) => (
              <div key={log.id} className="flex items-center justify-between rounded-lg px-1 py-1.5 text-xs">
                <div>
                  <span className="font-semibold text-slate-800">{log.partner_id}</span>
                  <p className="text-[11px] text-slate-400">{log.reason}</p>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    log.allowed ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-600"
                  }`}
                >
                  {log.allowed ? "Allowed" : "Blocked"}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
