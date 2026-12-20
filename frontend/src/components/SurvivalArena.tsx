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

const CARD = "rounded-2xl border border-slate-200 bg-white p-4";
const LABEL = "block text-[11px] font-semibold uppercase tracking-wide text-slate-400";

const HEALTH_COLOR: Record<string, string> = {
  healthy: "#10B981", // emerald-500
  tight: "#F59E0B",   // amber-500
  danger: "#EF4444",  // red-500
  closed: "#475569",  // slate-600
};

interface Props {
  initialCustomShock?: any | null;
}

export const SurvivalArena: React.FC<Props> = ({ initialCustomShock }) => {
  const [data, setData] = useState<any>(null);
  const [seed, setSeed] = useState<number>(42);
  const [shocks, setShocks] = useState<ShockScheduleItem[]>([
    { id: "monsoon_drop", start_day: 8, duration_days: 5 },
    { id: "ingredient_spike", start_day: 15, duration_days: 5 },
  ]);
  const [customInput, setCustomInput] = useState<string>("");
  const [customShock, setCustomShock] = useState<any | null>(initialCustomShock || null);
  const [comparePlan, setComparePlan] = useState<string>("saathi_plan");
  const [dayIdx, setDayIdx] = useState<number>(0); // 0..29
  const [playing, setPlaying] = useState<boolean>(true);
  const [speed, setSpeed] = useState<number>(1); // 1x (~18s for 30 days), 2x, 4x
  const [loading, setLoading] = useState<boolean>(false);
  const [selectedStallId, setSelectedStallId] = useState<string | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  const runLiveArena = useCallback(
    async (nextSeed: number, nextShocks: ShockScheduleItem[], nextCustom?: any | null, autoPlay = true) => {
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
          custom_shock: nextCustom || undefined,
        });
        clearTimeout(timer);
        setData(res);
        setDayIdx(0);
        setPlaying(autoPlay);
      } catch {
        clearTimeout(timer);
        const sample = await api.arenaSample();
        setData(sample);
        setFallbackNotice("Live run timed out · showing sample run");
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
    if (initialCustomShock) {
      setCustomShock(initialCustomShock);
      runLiveArena(seed, shocks, initialCustomShock, true);
    } else {
      runLiveArena(seed, shocks, null, true);
    }
  }, [initialCustomShock]);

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
    runLiveArena(seed, updated, customShock, true);
  };

  const handleApplyCustomSituation = (e: React.FormEvent) => {
    e.preventDefault();
    const text = customInput.trim();
    if (!text) return;
    const low = text.toLowerCase();
    const nextObj = {
      label: text.slice(0, 44),
      start_day: Math.min(25, Math.max(2, dayIdx + 1)),
      duration_days: 5,
      sales_mult: /crowd|festival|rush/.test(low) ? 1.4 : /rain|barish|monsoon/.test(low) ? 0.65 : 0.85,
      cost_mult: /oil|onion|price|spike|gas|cylinder/.test(low) ? 1.28 : 1.12,
      extra_cost_inr: /gas|cylinder/.test(low) ? 400 : /oil|onion/.test(low) ? 200 : 100,
      due_pressure: /supplier|due|credit|gas|cylinder/.test(low),
    };
    setCustomShock(nextObj);
    runLiveArena(seed, shocks, nextObj, true);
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
      <div className={CARD}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <span className={`text-[11px] font-semibold uppercase tracking-wide ${accentClass}`}>{title}</span>
          <div className="flex gap-6 text-right">
            <div>
              <p className={LABEL}>Surviving</p>
              <p className="text-2xl font-bold leading-tight text-slate-900">
                {dStats?.surviving_count ?? 0}
                <span className="text-sm font-normal text-slate-400">/50</span>
              </p>
            </div>
            <div>
              <p className={LABEL}>Median cash</p>
              <p className="text-2xl font-bold leading-tight text-paytm-navy">{formatINR(dStats?.median_cash_inr)}</p>
            </div>
          </div>
        </div>

        {/* 50-stall street grid */}
        <div className="relative mt-3 overflow-hidden rounded-xl bg-slate-50 ring-1 ring-slate-100">
          <svg viewBox="0 0 100 100" className="h-56 w-full select-none lg:h-[clamp(9rem,26vh,15rem)]">
            {[20, 40, 60, 80].map((y) => (
              <line key={`h-${y}`} x1="0" y1={y} x2="100" y2={y} stroke="#E2E8F0" strokeWidth="0.6" strokeDasharray="2,2" />
            ))}
            {[25, 50, 75].map((x) => (
              <line key={`v-${x}`} x1={x} y1="0" x2={x} y2="100" stroke="#E2E8F0" strokeWidth="0.6" />
            ))}

            {hasFest && <rect x="0" y="0" width="100" height="100" fill="rgba(168, 85, 247, 0.08)" />}
            {hasCrunch && <rect x="0" y="0" width="100" height="100" fill="rgba(244, 63, 94, 0.07)" />}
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

            {planObj.stalls.map((st: any) => {
              const ds = st.daily_states[dayIdx];
              const r = Math.max(1.5, Math.min(3.3, 1.4 + (ds.sales_inr / 3500) * 1.8));
              const fill = HEALTH_COLOR[ds.health] || "#10B981";
              const isSelected = selectedStallId === st.id;
              return (
                <g key={st.id} onClick={() => setSelectedStallId(st.id)} className="cursor-pointer">
                  {isSelected && (
                    <circle cx={st.grid_x} cy={st.grid_y} r={r + 1.8} fill="none" stroke="#002970" strokeWidth="0.7" />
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
                    <text x={st.grid_x} y={st.grid_y + 1.2} textAnchor="middle" fontSize="3.2" fill="#DC2626" fontWeight="bold">
                      ×
                    </text>
                  )}
                </g>
              );
            })}

            {hasRain && (
              <text x="3" y="8" fontSize="3.6" fill="#0284C7" fontWeight="bold">
                🌧 Monsoon −35%
              </text>
            )}
            {hasPrice && (
              <text x="3" y={hasRain ? "13.5" : "8"} fontSize="3.6" fill="#D97706" fontWeight="bold">
                🏷 Prices +28%
              </text>
            )}
            {hasFest && (
              <text x="62" y="8" fontSize="3.6" fill="#9333EA" fontWeight="bold">
                🎉 Festival +45%
              </text>
            )}
            {hasCrunch && (
              <text x="62" y="13.5" fontSize="3.6" fill="#E11D48" fontWeight="bold">
                💳 Credit crunch
              </text>
            )}
          </svg>
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <div className="flex gap-3">
            <span>🟢 {dStats?.healthy}</span>
            <span>🟡 {dStats?.tight}</span>
            <span>🔴 {dStats?.danger}</span>
            <span>✖ {dStats?.closed}</span>
          </div>
          <span>
            Worst D{planObj.worst_day.day} · {formatINR(planObj.worst_day.median_cash_inr)}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4 pb-10 lg:grid lg:h-full lg:grid-cols-[330px_minmax(0,1fr)] lg:gap-3 lg:space-y-0 lg:pb-0">
      {/* Left column: status, results, controls, stall inspector */}
      <aside className="space-y-3 lg:min-h-0 lg:space-y-2.5 lg:overflow-y-auto lg:pr-0.5">
      {/* Status badges */}
      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
        <span className="flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-amber-800 ring-1 ring-amber-200">
          <AlertTriangle className="h-3.5 w-3.5" /> Simulation · not credit · not shared
        </span>
        <span className="rounded-full bg-paytm-light px-2.5 py-1 text-paytm-navy">
          {data?.mode === "sample_prerecorded" ? "Sample run" : `Live · ${data?.compute_ms ?? 0}ms`}
        </span>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">
          Policy: {data?.decision_source || "deterministic"}
        </span>
        {data && (
          <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5" /> Validator {data.summary_validator_passed ? "pass" : "check"}
          </span>
        )}
      </div>

      {fallbackNotice && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
          {fallbackNotice}
        </div>
      )}

      {/* Results + clean survival progress bars */}
      {data && (
        <div className={`${CARD} space-y-2.5`}>
          <div className="space-y-1.5">
            <div className="flex items-end justify-between">
              <div>
                <p className={LABEL}>{activePlan?.plan?.label} · survived</p>
                <p className="text-xs text-slate-400">Do nothing: {basePlan?.survived_out_of_100}/100</p>
              </div>
              <p className="text-3xl font-bold text-emerald-600">
                {activePlan?.survived_out_of_100}
                <span className="text-base font-normal text-slate-400">/100</span>
              </p>
            </div>
            <div className="space-y-1">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-emerald-500 transition-all duration-300" style={{ width: `${activePlan?.survived_out_of_100 ?? 0}%` }} />
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-rose-400 transition-all duration-300" style={{ width: `${basePlan?.survived_out_of_100 ?? 0}%` }} />
              </div>
            </div>
          </div>
          <div className="flex items-end justify-between border-t border-slate-100 pt-2.5">
            <div>
              <p className={LABEL}>Median ending cash</p>
              <p className="text-xs text-slate-400">Do nothing: {formatINR(basePlan?.median_ending_cash_inr)}</p>
            </div>
            <p className="text-2xl font-bold text-paytm-navy">{formatINR(activePlan?.median_ending_cash_inr)}</p>
          </div>
          <div className="flex items-end justify-between border-t border-slate-100 pt-2.5">
            <div>
              <p className={LABEL}>Range p10–p90</p>
              <p className="text-xs text-slate-400">50 stalls · seed #{data.seed}</p>
            </div>
            <p className="text-sm font-bold text-slate-900">
              {formatINR(activePlan?.confidence_range_inr?.p10)} – {formatINR(activePlan?.confidence_range_inr?.p90)}
            </p>
          </div>
        </div>
      )}

      {/* Controls */}
      <div className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                if (dayIdx >= 29) setDayIdx(0);
                setPlaying((p) => !p);
              }}
              className="flex items-center gap-1.5 rounded-xl bg-paytm-navy px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-900"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {playing ? "Pause" : dayIdx >= 29 ? "Replay" : "Play"}
            </button>
            <button
              onClick={() => setSpeed((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))}
              className="flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-700"
            >
              <FastForward className="h-3.5 w-3.5" /> {speed}x
            </button>
            <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-1.5">
              <span className="text-xs font-semibold text-paytm-navy">Day {currentDayNum}/30</span>
              <input
                type="range"
                min={0}
                max={29}
                value={dayIdx}
                onChange={(e) => {
                  setPlaying(false);
                  setDayIdx(Number(e.target.value));
                }}
                className="w-28 accent-paytm-navy sm:w-40 lg:w-32"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={comparePlan}
              onChange={(e) => setComparePlan(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-paytm-navy"
            >
              <option value="saathi_plan">Saathi plan</option>
              <option value="pay_dues_early">Pay dues early</option>
              <option value="restock_smaller">Restock smaller</option>
            </select>
            <input
              type="number"
              value={seed}
              onChange={(e) => setSeed(Number(e.target.value) || 42)}
              className="w-16 rounded-xl border border-slate-200 px-2 py-1.5 text-xs"
              title="Seed"
            />
            <button
              onClick={() => runLiveArena(seed, shocks, customShock, true)}
              disabled={loading}
              className="flex items-center gap-1 rounded-xl bg-paytm-cyan px-3 py-1.5 text-xs font-semibold text-paytm-navy"
            >
              <RotateCcw className="h-3.5 w-3.5" /> {loading ? "Running…" : "Re-run"}
            </button>
            <button
              onClick={loadSampleRun}
              disabled={loading}
              className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Sample
            </button>
          </div>
        </div>

        {/* Clean Day Progress Bar */}
        <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full bg-paytm-navy transition-all duration-300"
            style={{ width: `${Math.round((currentDayNum / (data?.horizon_days || 30)) * 100)}%` }}
          />
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
          <span className={`${LABEL} w-full`}>Shocks</span>
          {SHOCK_BUTTONS.map((sb) => {
            const Icon = sb.icon;
            const active = shocks.some((s) => s.id === sb.id);
            return (
              <button
                key={sb.id}
                onClick={() => handleFireShockLive(sb.id, sb.dur)}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                  active ? `${sb.color} text-white` : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {sb.label}
              </button>
            );
          })}
          <form onSubmit={handleApplyCustomSituation} className="mt-1.5 flex w-full gap-1.5">
            <input
              type="text"
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              placeholder="Merchant shock (e.g. Oil +₹40, Cylinder empty)"
              className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
            />
            <button type="submit" disabled={loading} className="rounded-lg bg-paytm-navy px-2.5 py-1 text-xs font-semibold text-white">
              Apply
            </button>
          </form>
        </div>
      </div>

      {/* Stall inspector */}
        <div className={CARD}>
          <div className="flex items-center justify-between">
            <p className={LABEL}>Stall</p>
            {inspectedStall && (
              <button onClick={() => setSelectedStallId(null)} className="text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {!inspectedStall ? (
            <div className="mt-4 rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
              Tap a stall
            </div>
          ) : (
            (() => {
              const bDay = inspectedStall.base.daily_states[dayIdx];
              const aDay = inspectedStall.active.daily_states[dayIdx];
              const savedByPlan = inspectedStall.active.survived && !inspectedStall.base.survived;
              return (
                <div className="mt-3 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-bold text-slate-900">{inspectedStall.active.name}</p>
                      <p className="text-[11px] text-slate-400">
                        {inspectedStall.active.cohort} · {inspectedStall.active.persona_ref}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        savedByPlan ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {savedByPlan ? "Saved" : inspectedStall.active.survived ? "Survived" : "At risk"}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl bg-slate-50 p-3">
                      <span className={LABEL}>Do nothing · D{currentDayNum}</span>
                      <span className="block text-lg font-bold text-rose-600">{formatINR(bDay.cash_inr)}</span>
                      <span className="block text-[10px] text-slate-400">{bDay.health}</span>
                    </div>
                    <div className="rounded-xl bg-paytm-light p-3">
                      <span className={LABEL}>Plan · D{currentDayNum}</span>
                      <span className="block text-lg font-bold text-paytm-navy">{formatINR(aDay.cash_inr)}</span>
                      <span className="block text-[10px] text-slate-400">{aDay.action}</span>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>Scores · {aDay.decision_source}</span>
                      <span>{aDay.decision_latency_ms}ms</span>
                    </div>
                    <div className="mt-1.5 space-y-1">
                      {Object.entries(aDay.decision_scores || {}).map(([act, sc]: any) => (
                        <div key={act} className="flex items-center gap-2">
                          <span className="w-28 truncate text-[10px] text-slate-600">{act}</span>
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                            <div className="h-full rounded-full bg-paytm-navy" style={{ width: `${Math.round(Number(sc) * 100)}%` }} />
                          </div>
                          <span className="w-8 text-right text-[10px] font-semibold text-slate-700">{Number(sc).toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {aDay.traits && (
                    <div className="border-t border-slate-100 pt-2">
                      <span className="text-[10px] text-slate-400">Sticky habits · D{currentDayNum}</span>
                      <div className="mt-1 space-y-1">
                        {Object.entries(aDay.traits).map(([tr, val]: any) => (
                          <div key={tr} className="flex items-center gap-2">
                            <span className="w-28 truncate text-[10px] text-slate-600">{tr}</span>
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                              <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.round(Number(val) * 100)}%` }} />
                            </div>
                            <span className="w-8 text-right text-[10px] font-semibold text-slate-700">{Math.round(Number(val) * 100)}%</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()
          )}
        </div>
      </aside>

      {/* Right: the two streets side by side, cash curve below */}
      <section className="space-y-4 lg:flex lg:min-h-0 lg:flex-col lg:gap-3 lg:space-y-0">
      <div className="grid shrink-0 gap-4 lg:grid-cols-2 lg:gap-3">
        {renderStreetGrid(basePlan, "Do nothing", "text-rose-500")}
        {renderStreetGrid(activePlan, activePlan?.plan?.label || "Saathi plan", "text-paytm-navy")}
      </div>

      <div className="lg:flex lg:min-h-0 lg:flex-1">
        {/* Cash curve */}
        <div className={`${CARD} lg:flex lg:min-h-0 lg:w-full lg:flex-col`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className={LABEL}>Cash over 30 days</p>
            <div className="flex gap-3 text-[11px] font-semibold">
              <span className="text-paytm-cyan">━ {activePlan?.plan?.label}</span>
              <span className="text-rose-500">━ Do nothing</span>
              <span className="text-red-600">┄ ₹450</span>
            </div>
          </div>

          {chartGeom && (
            <svg viewBox={`0 0 ${chartGeom.W} ${chartGeom.H}`} className="mt-2 h-52 w-full lg:h-auto lg:min-h-0 lg:flex-1">
              {shocks.map((sh) => (
                <rect
                  key={sh.id}
                  x={chartGeom.xAt(Math.max(0, sh.start_day - 1))}
                  y={chartGeom.padT}
                  width={Math.max(6, chartGeom.xAt(Math.min(29, sh.start_day - 1 + sh.duration_days)) - chartGeom.xAt(Math.max(0, sh.start_day - 1)))}
                  height={chartGeom.innerH}
                  fill="rgba(251, 191, 36, 0.12)"
                />
              ))}

              <path d={chartGeom.baseFanPath} fill="rgba(244, 63, 94, 0.10)" />
              <path d={chartGeom.activeFanPath} fill="rgba(0, 186, 242, 0.14)" />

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
                Min cash ₹450
              </text>

              <path d={chartGeom.baseMedianPath} fill="none" stroke="#F43F5E" strokeWidth="2.4" />
              <path d={chartGeom.activeMedianPath} fill="none" stroke="#00BAF2" strokeWidth="2.8" />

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

              {[1, 5, 10, 15, 20, 25, 30].map((d) => (
                <text key={d} x={chartGeom.xAt(d - 1)} y={chartGeom.H - 6} textAnchor="middle" fontSize="9" fill="#94A3B8">
                  D{d}
                </text>
              ))}
            </svg>
          )}
        </div>

      </div>
      </section>
    </div>
  );
};
