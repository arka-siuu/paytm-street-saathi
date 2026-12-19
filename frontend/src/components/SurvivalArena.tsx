import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CloudRain,
  CreditCard,
  FastForward,
  Flame,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Tag,
  VolumeX,
  X,
} from "lucide-react";
import { api } from "../api";
import { formatINR } from "../speech";

interface ShockScheduleItem {
  id: string;
  start_day: number;
  duration_days: number;
}

const SHOCK_BUTTONS = [
  { id: "monsoon_drop", label: "Monsoon Drop", icon: CloudRain, color: "bg-sky-600 hover:bg-sky-700", dur: 5 },
  { id: "ingredient_spike", label: "Price Spike", icon: Tag, color: "bg-amber-600 hover:bg-amber-700", dur: 6 },
  { id: "festival_rush", label: "Festival Rush", icon: Flame, color: "bg-purple-600 hover:bg-purple-700", dur: 4 },
  { id: "credit_crunch", label: "Credit Crunch", icon: CreditCard, color: "bg-rose-600 hover:bg-rose-700", dur: 6 },
  { id: "missed_closes", label: "Missed Closes", icon: VolumeX, color: "bg-slate-600 hover:bg-slate-700", dur: 4 },
];

const HEALTH_COLOR: Record<string, string> = {
  healthy: "#10B981", // emerald-500
  tight: "#F59E0B",   // amber-500
  danger: "#EF4444",  // red-500
  closed: "#475569",  // slate-600
};

export const SurvivalArena: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [seed, setSeed] = useState<number>(42);
  const [shocks, setShocks] = useState<ShockScheduleItem[]>([
    { id: "monsoon_drop", start_day: 8, duration_days: 5 },
    { id: "ingredient_spike", start_day: 15, duration_days: 5 },
  ]);
  const [comparePlan, setComparePlan] = useState<string>("saathi_plan");
  const [dayIdx, setDayIdx] = useState<number>(0); // 0..29
  const [playing, setPlaying] = useState<boolean>(true);
  const [speed, setSpeed] = useState<number>(1); // 1x (~18s for 30 days), 2x, 4x
  const [loading, setLoading] = useState<boolean>(false);
  const [selectedStallId, setSelectedStallId] = useState<string | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  const runLiveArena = useCallback(
    async (nextSeed: number, nextShocks: ShockScheduleItem[], autoPlay = true) => {
      setLoading(true);
      setFallbackNotice(null);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await api.arenaRun({
          seed: nextSeed,
          horizon_days: 30,
          plans: ["do_nothing", "saathi_plan", "pay_dues_early", "restock_smaller"],
          shocks: nextShocks,
        });
        clearTimeout(timer);
        setData(res);
        setDayIdx(0);
        setPlaying(autoPlay);
      } catch {
        clearTimeout(timer);
        // Automatic 5-second timeout / error fallback to instant pre-recorded sample run
        const sample = await api.arenaSample();
        setData(sample);
        setFallbackNotice("Live run exceeded 5s or failed — loaded pre-recorded Sample Run automatically.");
        setDayIdx(0);
        setPlaying(autoPlay);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const loadSampleRun = async () => {
    setLoading(true);
    setFallbackNotice(null);
    try {
      const sample = await api.arenaSample();
      setData(sample);
      setDayIdx(0);
      setPlaying(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runLiveArena(seed, shocks, true);
  }, []); // initial mount

  // 30-day playback clock (~19s at 1x speed = 630ms per day)
  useEffect(() => {
    if (!playing || !data) return;
    const intervalMs = Math.max(120, Math.round(630 / speed));
    const t = setInterval(() => {
      setDayIdx((prev) => {
        if (prev >= (data.horizon_days || 30) - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => clearInterval(t);
  }, [playing, speed, data]);

  const handleFireShockLive = (shockId: string, defaultDur: number) => {
    const startDay = Math.min(26, Math.max(2, dayIdx + 1));
    const exists = shocks.some((s) => s.id === shockId);
    const updated = exists
      ? shocks.filter((s) => s.id !== shockId)
      : [...shocks, { id: shockId, start_day: startDay, duration_days: defaultDur }];
    setShocks(updated);
    runLiveArena(seed, updated, true);
  };

  const basePlan = data?.plans?.do_nothing;
  const activePlan = data?.plans?.[comparePlan] || data?.plans?.saathi_plan;
  const currentDayNum = dayIdx + 1;
  const baseDay = basePlan?.daily_series?.[dayIdx];
  const activeDay = activePlan?.daily_series?.[dayIdx];
  const activeShocksNow: string[] = activeDay?.active_shocks || [];

  // Selected stall comparison for click-to-inspect
  const inspectedStall = useMemo(() => {
    if (!selectedStallId || !basePlan || !activePlan) return null;
    const b = basePlan.stalls.find((s: any) => s.id === selectedStallId);
    const a = activePlan.stalls.find((s: any) => s.id === selectedStallId);
    if (!b || !a) return null;
    return { base: b, active: a };
  }, [selectedStallId, basePlan, activePlan]);

  // SVG Cash-Curve Fan Chart geometry
  const chartGeom = useMemo(() => {
    if (!basePlan || !activePlan) return null;
    const W = 560;
    const H = 200;
    const padL = 44;
    const padR = 14;
    const padT = 14;
    const padB = 26;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;
    const days = data.horizon_days || 30;

    const allVals: number[] = [0, data.danger_line_inr || 450];
    for (const pt of basePlan.daily_series) {
      allVals.push(pt.p10_cash_inr, pt.p90_cash_inr);
    }
    for (const pt of activePlan.daily_series) {
      allVals.push(pt.p10_cash_inr, pt.p90_cash_inr);
    }
    const minY = Math.min(-500, ...allVals);
    const maxY = Math.max(2500, ...allVals);
    const xAt = (i: number) => padL + (i / Math.max(1, days - 1)) * innerW;
    const yAt = (v: number) => padT + innerH - ((v - minY) / Math.max(1, maxY - minY)) * innerH;

    const linePath = (series: any[], key: string) =>
      series.map((pt, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)},${yAt(pt[key]).toFixed(1)}`).join(" ");

    const fanPath = (series: any[]) => {
      const top = series.map((pt, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)},${yAt(pt.p90_cash_inr).toFixed(1)}`).join(" ");
      const bot = [...series]
        .reverse()
        .map((pt, idx) => {
          const i = series.length - 1 - idx;
          return `L${xAt(i).toFixed(1)},${yAt(pt.p10_cash_inr).toFixed(1)}`;
        })
        .join(" ");
      return `${top} ${bot} Z`;
    };

    return {
      W,
      H,
      padL,
      padT,
      innerH,
      xAt,
      yAt,
      dangerY: yAt(data.danger_line_inr || 450),
      baseMedianPath: linePath(basePlan.daily_series, "median_cash_inr"),
      activeMedianPath: linePath(activePlan.daily_series, "median_cash_inr"),
      baseFanPath: fanPath(basePlan.daily_series),
      activeFanPath: fanPath(activePlan.daily_series),
    };
  }, [basePlan, activePlan, data]);

  const renderStreetGrid = (planObj: any, title: string, accentClass: string) => {
    if (!planObj) return null;
    const dStats = planObj.daily_series[dayIdx];
    const hasRain = activeShocksNow.includes("monsoon_drop");
    const hasPrice = activeShocksNow.includes("ingredient_spike");
    const hasFest = activeShocksNow.includes("festival_rush");
    const hasCrunch = activeShocksNow.includes("credit_crunch");

    return (
      <div className="rounded-2xl bg-slate-900 p-3.5 text-white shadow-lg ring-1 ring-slate-700">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className={`text-xs font-extrabold uppercase tracking-wider ${accentClass}`}>{title}</span>
            <p className="text-[11px] text-slate-400">Click any stall to inspect its typed decision scores</p>
          </div>
          <div className="flex gap-3 text-right">
            <div>
              <p className="text-lg font-black leading-none text-white">
                {dStats?.surviving_count ?? 0}
                <span className="text-xs font-normal text-slate-400">/50</span>
              </p>
              <p className="text-[10px] text-slate-400">Surviving</p>
            </div>
            <div>
              <p className="text-lg font-black leading-none text-paytm-cyan">
                {formatINR(dStats?.median_cash_inr)}
              </p>
              <p className="text-[10px] text-slate-400">Median Cash</p>
            </div>
          </div>
        </div>

        {/* 50-Stall Animated Bengaluru Street-Grid SVG */}
        <div className="relative mt-2.5 overflow-hidden rounded-xl bg-slate-950 ring-1 ring-slate-800">
          <svg viewBox="0 0 100 100" className="h-56 w-full select-none">
            {/* Street grid roads */}
            {[20, 40, 60, 80].map((y) => (
              <line key={`h-${y}`} x1="0" y1={y} x2="100" y2={y} stroke="#1E293B" strokeWidth="0.6" strokeDasharray="2,2" />
            ))}
            {[25, 50, 75].map((x) => (
              <line key={`v-${x}`} x1={x} y1="0" x2={x} y2="100" stroke="#1E293B" strokeWidth="0.6" />
            ))}

            {/* Visual Shock Overlays */}
            {hasFest && <rect x="0" y="0" width="100" height="100" fill="rgba(168, 85, 247, 0.14)" />}
            {hasCrunch && <rect x="0" y="0" width="100" height="100" fill="rgba(244, 63, 94, 0.12)" />}
            {hasRain &&
              Array.from({ length: 18 }).map((_, i) => (
                <line
                  key={`rain-${i}`}
                  x1={(i * 11 + dayIdx * 7) % 100}
                  y1={(i * 17 + dayIdx * 13) % 90}
                  x2={((i * 11 + dayIdx * 7) % 100) - 2}
                  y2={((i * 17 + dayIdx * 13) % 90) + 8}
                  stroke="#38BDF8"
                  strokeWidth="0.5"
                  opacity="0.65"
                />
              ))}

            {/* 50 Stalls */}
            {planObj.stalls.map((st: any) => {
              const ds = st.daily_states[dayIdx];
              const r = Math.max(1.5, Math.min(3.3, 1.4 + (ds.sales_inr / 3500) * 1.8));
              const fill = HEALTH_COLOR[ds.health] || "#10B981";
              const isSelected = selectedStallId === st.id;
              return (
                <g
                  key={st.id}
                  onClick={() => setSelectedStallId(st.id)}
                  className="cursor-pointer"
                >
                  {isSelected && (
                    <circle
                      cx={st.grid_x}
                      cy={st.grid_y}
                      r={r + 1.8}
                      fill="none"
                      stroke="#FFFFFF"
                      strokeWidth="0.7"
                    />
                  )}
                  <circle
                    cx={st.grid_x}
                    cy={st.grid_y}
                    r={r}
                    fill={fill}
                    opacity={ds.health === "closed" ? 0.45 : 0.92}
                    style={{ transition: "all 220ms ease" }}
                  />
                  {ds.health === "closed" && (
                    <text
                      x={st.grid_x}
                      y={st.grid_y + 1.2}
                      textAnchor="middle"
                      fontSize="3.2"
                      fill="#F87171"
                      fontWeight="bold"
                    >
                      ×
                    </text>
                  )}
                </g>
              );
            })}

            {/* Shock badges inside map */}
            {hasRain && (
              <text x="3" y="8" fontSize="3.6" fill="#38BDF8" fontWeight="bold">
                🌧 MONSOON DROP (-35% FOOTFALL)
              </text>
            )}
            {hasPrice && (
              <text x="3" y={hasRain ? "13.5" : "8"} fontSize="3.6" fill="#FBBF24" fontWeight="bold">
                🏷 PRICE SPIKE (+28% OIL/ONION)
              </text>
            )}
            {hasFest && (
              <text x="58" y="8" fontSize="3.6" fill="#C084FC" fontWeight="bold">
                🎉 FESTIVAL RUSH (+45%)
              </text>
            )}
            {hasCrunch && (
              <text x="56" y="13.5" fontSize="3.6" fill="#FB7185" fontWeight="bold">
                💳 CREDIT CRUNCH
              </text>
            )}
          </svg>
        </div>

        {/* Health legend + Worst Day */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-300">
          <div className="flex gap-2.5">
            <span>🟢 Healthy: {dStats?.healthy}</span>
            <span>🟡 Tight: {dStats?.tight}</span>
            <span>🔴 Danger: {dStats?.danger}</span>
            <span>✖ Closed: {dStats?.closed}</span>
          </div>
          <span className="font-mono text-slate-400">
            Worst Day: D{planObj.worst_day.day} ({formatINR(planObj.worst_day.median_cash_inr)})
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4 pb-10">
      {/* Hard Honesty Disclaimer + Mode Badges */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
        <div className="flex items-center gap-2 font-bold">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
          <span>Simulation, not a prediction. Not a credit assessment. Never shared with any partner.</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full bg-paytm-navy px-2.5 py-0.5 text-[10px] font-bold text-white">
            {data?.mode === "sample_prerecorded" ? "SAMPLE RUN (PRE-RECORDED)" : `LIVE DETERMINISTIC (${data?.compute_ms ?? 0}ms)`}
          </span>
          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-900">
            Policy: {data?.decision_source || "deterministic"}
          </span>
        </div>
      </div>

      {fallbackNotice && (
        <div className="rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-medium text-sky-900">
          {fallbackNotice}
        </div>
      )}

      {/* Plain-Words Headline Banner (Number-Validator Verified) */}
      {data && (
        <div className="rounded-2xl bg-gradient-to-r from-paytm-navy via-blue-900 to-slate-900 p-4 text-white shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-paytm-cyan">
                <Sparkles className="h-3.5 w-3.5" /> 30-Day Merchant Survival Arena (50 Stalls · Seed #{data.seed})
              </p>
              <h2 className="mt-1 text-lg font-black sm:text-xl">
                {activePlan?.plan?.label}:{" "}
                <span className="text-emerald-300">{activePlan?.survived_out_of_100} of 100</span> bad months survived vs{" "}
                <span className="text-rose-300">{basePlan?.survived_out_of_100}</span> doing nothing
              </h2>
              <p className="mt-0.5 text-xs text-blue-200">
                Median ending cash: <b>{formatINR(activePlan?.median_ending_cash_inr)}</b> (p10–p90:{" "}
                {formatINR(activePlan?.confidence_range_inr?.p10)} to {formatINR(activePlan?.confidence_range_inr?.p90)}) vs{" "}
                <b>{formatINR(basePlan?.median_ending_cash_inr)}</b> doing nothing.
              </p>
            </div>
            <span className="flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-1 text-[10px] font-bold text-emerald-200 ring-1 ring-emerald-400/40">
              <ShieldCheck className="h-3.5 w-3.5" /> Validator: {data.summary_validator_passed ? "PASS (0 unsupported)" : "CHECK"}
            </span>
          </div>
        </div>
      )}

      {/* Controls: Playback, Scrubber, Plan Selector, Live Shocks */}
      <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Play / Pause / Speed / Scrubber */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                if (dayIdx >= 29) setDayIdx(0);
                setPlaying((p) => !p);
              }}
              className="flex items-center gap-1.5 rounded-xl bg-paytm-navy px-3.5 py-2 text-xs font-bold text-white shadow hover:bg-blue-900"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {playing ? "Pause" : dayIdx >= 29 ? "Replay" : "Play"}
            </button>
            <button
              onClick={() => setSpeed((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))}
              className="flex items-center gap-1 rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-bold text-slate-700"
            >
              <FastForward className="h-3.5 w-3.5" /> {speed}x
            </button>
            <div className="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-1.5">
              <span className="font-mono text-xs font-extrabold text-paytm-navy">Day {currentDayNum}/30</span>
              <input
                type="range"
                min={0}
                max={29}
                value={dayIdx}
                onChange={(e) => {
                  setPlaying(false);
                  setDayIdx(Number(e.target.value));
                }}
                className="w-28 accent-paytm-navy sm:w-40"
              />
            </div>
          </div>

          {/* Plan + Seed + Sample Run */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={comparePlan}
              onChange={(e) => setComparePlan(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-paytm-navy"
            >
              <option value="saathi_plan">vs Saathi Plan (Typed Policy)</option>
              <option value="pay_dues_early">vs Pay Dues Early</option>
              <option value="restock_smaller">vs Restock Smaller</option>
            </select>
            <input
              type="number"
              value={seed}
              onChange={(e) => setSeed(Number(e.target.value) || 42)}
              className="w-16 rounded-xl border border-slate-300 px-2 py-1.5 text-xs font-mono"
              title="Random Seed (reproducible)"
            />
            <button
              onClick={() => runLiveArena(seed, shocks, true)}
              disabled={loading}
              className="flex items-center gap-1 rounded-xl bg-paytm-cyan px-3 py-1.5 text-xs font-extrabold text-paytm-navy"
            >
              <RotateCcw className="h-3.5 w-3.5" /> {loading ? "Running..." : "Re-run Live"}
            </button>
            <button
              onClick={loadSampleRun}
              disabled={loading}
              className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
            >
              Sample Run
            </button>
          </div>
        </div>

        {/* Live Shock Buttons */}
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          <span className="text-[11px] font-extrabold uppercase text-slate-500">Fire Live Shocks:</span>
          {SHOCK_BUTTONS.map((sb) => {
            const Icon = sb.icon;
            const active = shocks.some((s) => s.id === sb.id);
            return (
              <button
                key={sb.id}
                onClick={() => handleFireShockLive(sb.id, sb.dur)}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition ${
                  active
                    ? `${sb.color} text-white shadow`
                    : "border border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {sb.label} {active ? "✓" : ""}
              </button>
            );
          })}
        </div>
      </div>

      {/* Side-by-Side 50-Stall Market Maps */}
      <div className="grid gap-4 lg:grid-cols-2">
        {renderStreetGrid(basePlan, "Cohort A · Do Nothing (Baseline)", "text-rose-400")}
        {renderStreetGrid(activePlan, `Cohort B · ${activePlan?.plan?.label || "Saathi Plan"}`, "text-paytm-cyan")}
      </div>

      {/* Animated Cash-Curve Fan Chart + Click-to-Inspect Stall Panel */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Cash-Curve Fan Chart */}
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-paytm-navy">
              30-Day Cash-Curve Trajectory (p10–p90 Fan + Median + Danger Line)
            </h3>
            <div className="flex gap-3 text-[11px] font-bold">
              <span className="text-paytm-cyan">━ {activePlan?.plan?.label}</span>
              <span className="text-rose-500">━ Do Nothing</span>
              <span className="text-red-600">┄ Danger (₹450)</span>
            </div>
          </div>

          {chartGeom && (
            <svg viewBox={`0 0 ${chartGeom.W} ${chartGeom.H}`} className="mt-2 h-52 w-full">
              {/* Shock shaded windows */}
              {shocks.map((sh) => (
                <rect
                  key={sh.id}
                  x={chartGeom.xAt(Math.max(0, sh.start_day - 1))}
                  y={chartGeom.padT}
                  width={Math.max(6, chartGeom.xAt(Math.min(29, sh.start_day - 1 + sh.duration_days)) - chartGeom.xAt(Math.max(0, sh.start_day - 1)))}
                  height={chartGeom.innerH}
                  fill="rgba(251, 191, 36, 0.14)"
                />
              ))}

              {/* p10-p90 confidence fans */}
              <path d={chartGeom.baseFanPath} fill="rgba(244, 63, 94, 0.12)" />
              <path d={chartGeom.activeFanPath} fill="rgba(0, 186, 242, 0.16)" />

              {/* Danger line */}
              <line
                x1={chartGeom.padL}
                y1={chartGeom.dangerY}
                x2={chartGeom.W - 14}
                y2={chartGeom.dangerY}
                stroke="#DC2626"
                strokeWidth="1.2"
                strokeDasharray="4,3"
              />
              <text x={chartGeom.padL + 4} y={chartGeom.dangerY - 4} fontSize="9" fill="#DC2626" fontWeight="bold">
                Min Operating Cash (₹450)
              </text>

              {/* Median curves */}
              <path d={chartGeom.baseMedianPath} fill="none" stroke="#F43F5E" strokeWidth="2.4" />
              <path d={chartGeom.activeMedianPath} fill="none" stroke="#00BAF2" strokeWidth="2.8" />

              {/* Current Day Scrubber Cursor */}
              <line
                x1={chartGeom.xAt(dayIdx)}
                y1={chartGeom.padT}
                x2={chartGeom.xAt(dayIdx)}
                y2={chartGeom.padT + chartGeom.innerH}
                stroke="#002970"
                strokeWidth="1.5"
                strokeDasharray="2,2"
              />
              <circle cx={chartGeom.xAt(dayIdx)} cy={chartGeom.yAt(baseDay.median_cash_inr)} r="4" fill="#F43F5E" />
              <circle cx={chartGeom.xAt(dayIdx)} cy={chartGeom.yAt(activeDay.median_cash_inr)} r="4.5" fill="#00BAF2" />

              {/* X-axis day ticks */}
              {[1, 5, 10, 15, 20, 25, 30].map((d) => (
                <text key={d} x={chartGeom.xAt(d - 1)} y={chartGeom.H - 6} textAnchor="middle" fontSize="9" fill="#64748B">
                  D{d}
                </text>
              ))}
            </svg>
          )}
        </div>

        {/* Click-to-Inspect Stall Inspector */}
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-paytm-navy">Stall Decision Inspector</h3>
            {inspectedStall && (
              <button onClick={() => setSelectedStallId(null)} className="text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {!inspectedStall ? (
            <div className="mt-6 rounded-xl border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500">
              Click any of the <b>50 stalls</b> on either street grid to inspect its Day {currentDayNum} decision scores, latency, and whether the Saathi plan saved it.
            </div>
          ) : (
            (() => {
              const bDay = inspectedStall.base.daily_states[dayIdx];
              const aDay = inspectedStall.active.daily_states[dayIdx];
              const savedByPlan = inspectedStall.active.survived && !inspectedStall.base.survived;
              return (
                <div className="mt-3 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-extrabold text-slate-900">{inspectedStall.active.name}</p>
                      <p className="text-[11px] text-slate-500">
                        Cohort: {inspectedStall.active.cohort} ({inspectedStall.active.persona_ref})
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        savedByPlan ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {savedByPlan ? "SAVED BY SAATHI" : inspectedStall.active.survived ? "SURVIVED" : "AT RISK"}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg bg-rose-50 p-2">
                      <span className="block text-[10px] font-bold text-rose-700">Do Nothing (D{currentDayNum})</span>
                      <span className="text-sm font-extrabold text-rose-900">{formatINR(bDay.cash_inr)}</span>
                      <span className="block text-[10px] text-slate-500">Status: {bDay.health}</span>
                    </div>
                    <div className="rounded-lg bg-sky-50 p-2">
                      <span className="block text-[10px] font-bold text-paytm-navy">Saathi Plan (D{currentDayNum})</span>
                      <span className="text-sm font-extrabold text-paytm-navy">{formatINR(aDay.cash_inr)}</span>
                      <span className="block text-[10px] text-slate-500">Action: {aDay.action}</span>
                    </div>
                  </div>

                  <div className="rounded-xl bg-slate-50 p-2.5">
                    <div className="flex items-center justify-between text-[10px] font-bold text-slate-600">
                      <span>Typed Decision Scores ({aDay.decision_source})</span>
                      <span className="font-mono">{aDay.decision_latency_ms}ms</span>
                    </div>
                    <div className="mt-1.5 space-y-1">
                      {Object.entries(aDay.decision_scores || {}).map(([act, sc]: any) => (
                        <div key={act} className="flex items-center gap-2">
                          <span className="w-28 truncate font-mono text-[10px] text-slate-700">{act}</span>
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200">
                            <div
                              className="h-full bg-paytm-navy"
                              style={{ width: `${Math.round(Number(sc) * 100)}%` }}
                            />
                          </div>
                          <span className="w-8 text-right font-mono text-[10px] font-bold">{Number(sc).toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()
          )}
        </div>
      </div>
    </div>
  );
};
