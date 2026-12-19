import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, KeyRound, ShieldAlert, XCircle } from "lucide-react";
import { api } from "../api";
import { formatINR } from "../speech";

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
      {/* Create Supplier Payment Proposal */}
      <div className="space-y-4">
        <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <h3 className="text-base font-extrabold text-paytm-navy">Supplier Payment Proposal (Simulated)</h3>
          <p className="mt-1 text-xs text-slate-600">
            Every proposal carries a unique idempotency key, a 10-minute expiry, NPCI fee transparency, and anomaly holds. Ends at a simulated UPI PIN handoff — <b>no money ever moves</b>.
          </p>

          {errorMsg && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-700">Payee Name (Verified Suppliers)</label>
              <input
                type="text"
                value={payeeName}
                onChange={(e) => setPayeeName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700">Amount (₹)</label>
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              onClick={() => handlePropose()}
              disabled={busy}
              className="w-full rounded-xl bg-paytm-navy py-2.5 text-sm font-bold text-white shadow hover:bg-blue-900"
            >
              Create Expiring Payment Proposal
            </button>
          </div>

          {/* Quick Demo Buttons for Anomaly Holds */}
          <div className="mt-4 border-t border-slate-200 pt-3">
            <p className="text-[11px] font-bold uppercase text-slate-500">Test Fraud & Anomaly Holds</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                onClick={() => handlePropose(counterparties[0]?.name || "Balaji Gas", 2500)}
                disabled={busy}
                className="rounded-lg border border-amber-400 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-900"
              >
                Test High-Amount Spike (₹2,500)
              </button>
              <button
                onClick={() => handlePropose("Unknown Stranger VPA", 500)}
                disabled={busy}
                className="rounded-lg border border-red-300 bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-800"
              >
                Test Unverified New Payee
              </button>
            </div>
          </div>
        </div>

        {/* Simulated UPI PIN Handoff Modal/Card */}
        {pinModal && (
          <div className="rounded-2xl border-2 border-paytm-cyan bg-paytm-navy p-5 text-white shadow-xl">
            <div className="flex items-center gap-2 text-paytm-cyan">
              <KeyRound className="h-6 w-6" />
              <h4 className="text-base font-extrabold">SIMULATED UPI PIN HANDOFF</h4>
            </div>
            <p className="mt-2 text-sm text-blue-100">{pinModal.pin_handoff_message}</p>
            <div className="mt-3 rounded-xl bg-white/10 p-3 text-xs">
              <p>Payee: <b>{pinModal.payee_name}</b> ({pinModal.verified_vpa})</p>
              <p>Amount: <b>{formatINR(pinModal.amount_inr)}</b> · Vendor Fee: <b>₹0</b></p>
              <p>Money Moved: <b className="text-emerald-300">FALSE (Simulated Demo Only)</b></p>
            </div>
          </div>
        )}
      </div>

      {/* Proposal List */}
      <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <h3 className="text-base font-extrabold text-slate-800">Payment Proposals & Audit State</h3>
        <div className="mt-3 space-y-3">
          {proposals.length === 0 && (
            <p className="text-xs text-slate-500">No proposals yet. Create one on the left (e.g. "Pay gas supplier ₹400").</p>
          )}
          {proposals.map((p) => (
            <div key={p.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-sm font-extrabold text-slate-900">{p.payee_name}</span>
                  <span className="ml-2 font-mono text-slate-500">{p.verified_vpa}</span>
                </div>
                <span className="text-base font-extrabold text-paytm-navy">{formatINR(p.amount_inr)}</span>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                <span className="flex items-center gap-1">
                  <Clock className="h-3 w-3" /> Expires: {new Date(p.expires_at).toLocaleTimeString()}
                </span>
                <span>· Fee: ₹{p.fee_inr} ({p.fee_bearer})</span>
              </div>

              {p.anomaly_flags?.length > 0 && (
                <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-amber-100 p-2 text-amber-950">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <div>
                    <b>Anomaly Hold:</b> {p.anomaly_flags.join("; ")}
                  </div>
                </div>
              )}

              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="rounded bg-slate-200 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-slate-800">
                  {p.state}
                </span>
                <div className="flex gap-2">
                  {(p.state === "proposed" || p.state === "held_for_review") && (
                    <>
                      <button
                        onClick={() => handleApprove(p, false)}
                        disabled={busy}
                        className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve (PIN Handoff)
                      </button>
                      <button
                        onClick={() => handleCancel(p.id)}
                        disabled={busy}
                        className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-bold text-slate-700"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Cancel
                      </button>
                    </>
                  )}
                  {p.state === "approved_pin_handoff" && (
                    <button
                      onClick={() => handleApprove(p, false)}
                      disabled={busy}
                      className="rounded-lg border border-red-300 bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-700"
                    >
                      Test Single-Use Replay (Will Reject)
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
