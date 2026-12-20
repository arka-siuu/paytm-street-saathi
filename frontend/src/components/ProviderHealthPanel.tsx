import React, { useEffect, useState } from "react";
import { HeartPulse, RefreshCw } from "lucide-react";
import { api } from "../api";

/** Live model uptime: per-provider success rate, latency and recent calls since server start. */
export const ProviderHealthPanel: React.FC<{ health: any; compact?: boolean }> = ({ health, compact }) => {
  const [stats, setStats] = useState<any>(null);
  const [probing, setProbing] = useState(false);
  const [probe, setProbe] = useState<any>(null);

  const load = async () => {
    try {
      setStats(await api.providerStats());
    } catch {
      // panel is best-effort
    }
  };

  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [health]);

  const runProbe = async () => {
    setProbing(true);
    try {
      const res = await api.probeProviders();
      setProbe(res.probe);
      setStats(res.stats);
    } finally {
      setProbing(false);
    }
  };

  const providers: [string, any][] = Object.entries(stats?.providers || {});
  const uptimeMin = Math.floor((stats?.server_uptime_s || 0) / 60);
  const live = health?.live_llm_backend;

  const dot = (p: any) => {
    const rate = p.success_rate_pct;
    return !p.configured ? "bg-slate-300" : rate === null ? "bg-sky-400" : rate >= 95 ? "bg-emerald-500" : rate >= 80 ? "bg-amber-500" : "bg-red-500";
  };

  if (compact) {
    return (
      <div className="rounded-2xl bg-white p-3 ring-1 ring-slate-200">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[12px] font-extrabold uppercase text-slate-700">
            <HeartPulse className="h-3.5 w-3.5 text-paytm-navy" /> Uptime
            <span className="font-medium normal-case text-slate-400">· {uptimeMin} min · {live || "offline"}</span>
          </span>
          <button onClick={runProbe} disabled={probing} title="Probe now" className="rounded-md bg-slate-100 p-1 text-slate-600 hover:bg-slate-200">
            <RefreshCw className={`h-3 w-3 ${probing ? "animate-spin" : ""}`} />
          </button>
        </div>
        <div className="mt-1.5 space-y-1">
          {providers.map(([name, p]) => {
            const probed = probe?.[name];
            return (
              <div key={name} className="flex items-center gap-1.5 text-[12px]" title={p.last_error ? `last error: ${p.last_error}` : p.model || ""}>
                <span className={`h-2 w-2 shrink-0 rounded-full ${dot(p)}`} />
                <span className="w-[78px] shrink-0 truncate font-semibold text-slate-800">{name}</span>
                <span className="flex min-w-0 flex-1 gap-px">
                  {(p.recent || []).slice(-24).map((r: any, i: number) => (
                    <span key={i} className={`h-2.5 w-1 rounded-sm ${r.ok ? "bg-emerald-400" : "bg-red-400"}`} />
                  ))}
                </span>
                <span className="shrink-0 text-right font-mono text-[11px] text-slate-500">
                  {!p.configured ? "no key" : p.success_rate_pct === null ? "idle" : `${p.success_rate_pct}%${p.p50_latency_ms != null ? ` · ${p.p50_latency_ms}ms` : ""}`}
                  {probed ? (probed.ok ? " ✓" : " ✗") : ""}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-slate-700">
          <HeartPulse className="h-4 w-4 text-paytm-navy" /> Uptime
        </div>
        <button
          onClick={runProbe}
          disabled={probing}
          className="flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-200"
        >
          <RefreshCw className={`h-3 w-3 ${probing ? "animate-spin" : ""}`} /> Probe now
        </button>
      </div>
      <p className="mt-1 text-[11px] text-slate-500">
        Up {uptimeMin} min · <span className="font-bold text-slate-700">{live || "offline"}</span>
      </p>

      <div className="mt-2 space-y-2">
        {providers.map(([name, p]) => {
          const p50 = p.p50_latency_ms;
          const rate = p.success_rate_pct;
          const color = !p.configured
            ? "bg-slate-300"
            : rate === null
              ? "bg-sky-400"
              : rate >= 95
                ? "bg-emerald-500"
                : rate >= 80
                  ? "bg-amber-500"
                  : "bg-red-500";
          const probed = probe?.[name];
          return (
            <div key={name} className="rounded-xl bg-slate-50 p-2">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-bold text-slate-800">
                  <span className={`h-2 w-2 rounded-full ${color}`} />
                  {name}
                  <span className="font-normal text-slate-500">{p.model}</span>
                </span>
                <span className="font-bold text-slate-700">
                  {!p.configured ? "no key" : rate === null ? "no calls yet" : `${rate}% ok`}
                </span>
              </div>
              {p.configured && (
                <>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {p.calls} calls · {p.failures} failed
                    {p50 !== null && ` · p50 ${p50} ms · p95 ${p.p95_latency_ms} ms`}
                    {probed && (probed.ok ? ` · probe ok ${probed.latency_ms} ms` : ` · probe failed`)}
                  </p>
                  {p.recent?.length > 0 && (
                    <div className="mt-1 flex gap-0.5">
                      {p.recent.slice(-40).map((r: any, i: number) => (
                        <span
                          key={i}
                          title={`${r.ok ? "ok" : "failed"} · ${r.latency_ms} ms`}
                          className={`h-3 w-1.5 rounded-sm ${r.ok ? "bg-emerald-400" : "bg-red-400"}`}
                        />
                      ))}
                    </div>
                  )}
                  {p.last_error && (
                    <p className="mt-0.5 truncate text-[10px] text-red-600" title={p.last_error}>
                      last error: {p.last_error}
                    </p>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
