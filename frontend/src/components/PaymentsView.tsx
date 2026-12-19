import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, KeyRound, ShieldAlert, XCircle } from "lucide-react";
import { api } from "../api";
import { formatINR } from "../speech";

const CARD = "rounded-2xl border border-slate-200 bg-white p-5";
const LABEL = "block text-[11px] font-semibold uppercase tracking-wide text-slate-400";

interface Props {
  vendorId: string;
  counterparties: any[];
  onRefresh: () => void;
}

export const PaymentsView: React.FC<Props> = ({ vendorId, counterparties, onRefresh }) => {
  const [proposals, setProposals] = useState<any[]>([]);
  const [payeeName, setPayeeName] = useState("Balaji Gas");
  const [amount, setAmount] = useState("400");
  const [pinModal, setPinModal] = useState<any>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadProposals = async () => {
    const data = await api.listPayments(vendorId);
    setProposals(data);
  };

  useEffect(() => {
    setPinModal(null);
    setErrorMsg(null);
    if (counterparties?.length > 0) {
      setPayeeName(counterparties[0].name);
      setAmount(String(counterparties[0].typical_amount_inr));
    }
    loadProposals();
  }, [vendorId, counterparties]);

  const handlePropose = async (customPayee?: string, customAmt?: number) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const pName = customPayee || payeeName;
      const pAmt = customAmt || Number(amount) || 400;
      await api.proposePayment(vendorId, {
        payee_name: pName,
        amount_inr: pAmt,
        idempotency_key: `ui_pay_${vendorId}_${Date.now()}`,
      });
      await loadProposals();
      onRefresh();
    } catch (e: any) {
      setErrorMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const handleApprove = async (proposal: any, overrideHold = false) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await api.approvePayment(vendorId, proposal.id, "owner", overrideHold);
      setPinModal(res);
      await loadProposals();
      onRefresh();
    } catch (e: any) {
      setErrorMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async (proposalId: string) => {
    setBusy(true);
    try {
      await api.cancelPayment(vendorId, proposalId);
      await loadProposals();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-5 pb-10 lg:grid-cols-2">
      <div className="space-y-5">
        {/* New proposal */}
        <div className={CARD}>
          <div className="flex items-center justify-between">
            <p className={LABEL}>Pay supplier</p>
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
              Simulated · no money moves
            </span>
          </div>

          {errorMsg && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="mt-4 space-y-3">
            <div>
              <label className={LABEL}>Payee</label>
              <input
                type="text"
                value={payeeName}
                onChange={(e) => setPayeeName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className={LABEL}>Amount (₹)</label>
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <button
              onClick={() => handlePropose()}
              disabled={busy}
              className="w-full rounded-xl bg-paytm-navy py-2.5 text-sm font-semibold text-white hover:bg-blue-900"
            >
              Create proposal
            </button>
          </div>

          <div className="mt-5 border-t border-slate-100 pt-4">
            <p className={LABEL}>Test holds</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                onClick={() => handlePropose(counterparties[0]?.name || "Balaji Gas", 2500)}
                disabled={busy}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-50"
              >
                Spike ₹2,500
              </button>
              <button
                onClick={() => handlePropose("Unknown Stranger VPA", 500)}
                disabled={busy}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
              >
                New payee
              </button>
            </div>
          </div>
        </div>

        {/* UPI PIN handoff */}
        {pinModal && (
          <div className="rounded-2xl border-2 border-paytm-cyan bg-white p-5">
            <div className="flex items-center gap-2 text-paytm-navy">
              <KeyRound className="h-5 w-5" />
              <p className="text-sm font-bold">UPI PIN step (simulated)</p>
            </div>
            <p className="mt-3 text-3xl font-bold text-paytm-navy">{formatINR(pinModal.amount_inr)}</p>
            <p className="mt-1 text-xs text-slate-500">
              {pinModal.payee_name} · {pinModal.verified_vpa}
            </p>
            <p className="mt-2 text-xs text-slate-500">{pinModal.pin_handoff_message}</p>
            <div className="mt-3 flex flex-wrap gap-2 text-[10px] font-semibold">
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">Vendor fee ₹0</span>
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">Money moved: no</span>
            </div>
          </div>
        )}
      </div>

      {/* Proposals */}
      <div className={CARD}>
        <p className={LABEL}>Proposals</p>
        <div className="mt-3 space-y-3">
          {proposals.length === 0 && <p className="text-xs text-slate-400">None yet</p>}
          {proposals.map((p) => (
            <div key={p.id} className="rounded-xl border border-slate-100 p-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-sm font-bold text-slate-900">{p.payee_name}</span>
                  <span className="block text-[11px] text-slate-400">{p.verified_vpa}</span>
                </div>
                <span className="text-xl font-bold text-paytm-navy">{formatINR(p.amount_inr)}</span>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                <span className="flex items-center gap-1">
                  <Clock className="h-3 w-3" /> {new Date(p.expires_at).toLocaleTimeString()}
                </span>
                <span>
                  Fee ₹{p.fee_inr} · {p.fee_bearer}
                </span>
              </div>

              {p.anomaly_flags?.length > 0 && (
                <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-amber-50 p-2 text-amber-800">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    <b>Hold:</b> {p.anomaly_flags.join("; ")}
                  </span>
                </div>
              )}

              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                  {p.state}
                </span>
                <div className="flex gap-2">
                  {(p.state === "proposed" || p.state === "held_for_review") && (
                    <>
                      <button
                        onClick={() => handleApprove(p, false)}
                        disabled={busy}
                        className="flex items-center gap-1 rounded-lg bg-paytm-navy px-3 py-1.5 font-semibold text-white hover:bg-blue-900"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                      </button>
                      <button
                        onClick={() => handleCancel(p.id)}
                        disabled={busy}
                        className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold text-slate-600"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Cancel
                      </button>
                    </>
                  )}
                  {p.state === "approved_pin_handoff" && (
                    <button
                      onClick={() => handleApprove(p, false)}
                      disabled={busy}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50"
                    >
                      Test replay
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
