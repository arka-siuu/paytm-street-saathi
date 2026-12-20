import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CloudRain,
  CreditCard,
  FastForward,
  Flame,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Tag,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import { api } from "../api";
import { formatINR } from "../speech";

interface ShockScheduleItem {
  id: string;
  start_day: number;
  duration_days: number;
}

interface Props {
  initialCustomShock?: any | null;
}

const SHOCK_BUTTONS = [
  { id: "monsoon_drop", label: "Monsoon Rain", icon: CloudRain, color: "bg-sky-600 hover:bg-sky-700", dur: 5 },
  { id: "ingredient_spike", label: "Oil/Onion Spike", icon: Tag, color: "bg-amber-600 hover:bg-amber-700", dur: 6 },
  { id: "festival_rush", label: "Festival Crowd", icon: Flame, color: "bg-purple-600 hover:bg-purple-700", dur: 4 },
  { id: "credit_crunch", label: "Credit Crunch", icon: CreditCard, color: "bg-rose-600 hover:bg-rose-700", dur: 6 },
  { id: "missed_closes", label: "Missed Closes", icon: VolumeX, color: "bg-slate-600 hover:bg-slate-700", dur: 4 },
];

const HEALTH_THEME: Record<string, { canopy: string; glow: string; label: string }> = {
  healthy: { canopy: "#10B981", glow: "rgba(16,185,129,0.35)", label: "Healthy" },
  tight: { canopy: "#F59E0B", glow: "rgba(245,158,11,0.35)", label: "Tight" },
  danger: { canopy: "#EF4444", glow: "rgba(239,68,68,0.45)", label: "Danger" },
  closed: { canopy: "#475569", glow: "rgba(71,85,105,0.18)", label: "Closed" },
};

const SIGNAL_META: Record<string, { color: string; desc: string }> = {
  "!": { color: "#FBBF24", desc: "Shock warning broadcast" },
  "+": { color: "#34D399", desc: "Buffer/margin tip shared" },
  ">": { color: "#38BDF8", desc: "Early supplier due action" },
  "?": { color: "#FB7185", desc: "Missed close / dropped signal" },
};

export const SurvivalArena: React.FC<Props> = ({ initialCustomShock }) => {
  const [data, setData] = useState<any>(null);
  const [seed, setSeed] = useState<number>(42);
  const [shocks, setShocks] = useState<ShockScheduleItem[]>([
    { id: "monsoon_drop", start_day: 8, duration_days: 5 },
    { id: "ingredient_spike", start_day: 15, duration_days: 5 },
  ]);
  const [customSituationText, setCustomSituationText] = useState<string>("");
  const [activeCustomShock, setActiveCustomShock] = useState<any | null>(initialCustomShock || null);
  const [comparePlan, setComparePlan] = useState<string>("saathi_plan");
  const [dayIdx, setDayIdx] = useState<number>(0);
  const [animTick, setAnimTick] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(true);
  const [speed, setSpeed] = useState<number>(1);
  const [loadingPct, setLoadingPct] = useState<number>(0);
  const [selectedStallId, setSelectedStallId] = useState<string | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  const runLiveArena = useCallback(
    async (nextSeed: number, nextShocks: ShockScheduleItem[], customShockObj?: any | null, autoPlay = true) => {
      setLoadingPct(28);
      setFallbackNotice(null);
      const t1 = setTimeout(() => setLoadingPct(72), 80);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await api.arenaRun({
          seed: nextSeed,
          horizon_days: 30,
          plans: ["do_nothing", "saathi_plan", "pay_dues_early", "restock_smaller"],
          shocks: nextShocks,
          custom_shock: customShockObj || undefined,
        });
        clearTimeout(timer);
        clearTimeout(t1);
        setLoadingPct(100);
        setData(res);
        setDayIdx(0);
        setPlaying(autoPlay);
        setTimeout(() => setLoadingPct(0), 260);
      } catch {
        clearTimeout(timer);
        clearTimeout(t1);
        const sample = await api.arenaSample();
        setData(sample);
        setFallbackNotice("Live run exceeded 5s — showing instant pre-recorded Sample Run.");
        setDayIdx(0);
        setPlaying(autoPlay);
        setLoadingPct(0);
      }
    },
    [],
  );

  const loadSampleRun = async () => {
    setLoadingPct(50);
    setFallbackNotice(null);
    try {
      const sample = await api.arenaSample();
      setData(sample);
      setDayIdx(0);
      setPlaying(true);
    } finally {
      setLoadingPct(0);
    }
  };

  useEffect(() => {
    if (initialCustomShock) {
      setActiveCustomShock(initialCustomShock);
      runLiveArena(seed, shocks, initialCustomShock, true);
    } else {
      runLiveArena(seed, shocks, null, true);
    }
  }, [initialCustomShock]);

  // 30-day playback clock (~18s at 1x)
  useEffect(() => {
    if (!playing || !data) return;
    const intervalMs = Math.max(120, Math.round(600 / speed));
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

  // Smooth walking pedestrian & rain animation heartbeat (~12 FPS lightweight SVG state)
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setAnimTick((n) => (n + 1) % 120), 90);
    return () => clearInterval(t);
  }, [playing]);

  const handleFireShockLive = (shockId: string, defaultDur: number) => {
    const startDay = Math.min(25, Math.max(2, dayIdx + 1));
    const exists = shocks.some((s) => s.id === shockId);
    const updated = exists
      ? shocks.filter((s) => s.id !== shockId)
      : [...shocks, { id: shockId, start_day: startDay, duration_days: defaultDur }];
    setShocks(updated);
    runLiveArena(seed, updated, activeCustomShock, true);
  };

  const handleMerchantCustomShock = (e: React.FormEvent) => {
    e.preventDefault();
    const text = customSituationText.trim();
    if (!text) return;
    const low = text.toLowerCase();
    const isRain = /rain|barish|monsoon|storm/.test(low);
    const isPrice = /oil|tel|onion|pyaaz|price|spike|mehnga|gas|cylinder/.test(low);
    const isCrowd = /festival|crowd|rush|match|bheed/.test(low);
    const customObj = {
      label: text.slice(0, 48),
      start_day: Math.min(24, Math.max(2, dayIdx + 1)),
      duration_days: 5,
      sales_mult: isCrowd ? 1.4 : isRain ? 0.65 : 0.85,
      cost_mult: isPrice ? 1.28 : isCrowd ? 1.2 : 1.12,
      extra_cost_inr: /cylinder|gas/.test(low) ? 400 : isPrice ? 200 : 100,
      due_pressure: /supplier|due|credit|cylinder|gas/.test(low),
    };
    setActiveCustomShock(customObj);
    runLiveArena(seed, shocks, customObj, true);
  };

  const basePlan = data?.plans?.do_nothing;
  const activePlan = data?.plans?.[comparePlan] || data?.plans?.saathi_plan;
  const currentDayNum = dayIdx + 1;
  const baseDay = basePlan?.daily_series?.[dayIdx];
  const activeDay = activePlan?.daily_series?.[dayIdx];
  const activeShocksNow: string[] = activeDay?.active_shocks || [];
  const dayProgressPct = Math.round((currentDayNum / (data?.horizon_days || 30)) * 100);

  const inspectedStall = useMemo(() => {
    if (!selectedStallId || !basePlan || !activePlan) return null;
    const b = basePlan.stalls.find((s: any) => s.id === selectedStallId);
    const a = activePlan.stalls.find((s: any) => s.id === selectedStallId);
    return b && a ? { base: b, active: a } : null;
  }, [selectedStallId, basePlan, activePlan]);

  // SVG Cash-Curve Fan Chart geometry
  const chartGeom = useMemo(() => {
    if (!basePlan || !activePlan) return null;
    const W = 540;
    const H = 165;
    const padL = 42;
    const padR = 12;
    const padT = 12;
    const padB = 22;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;
    const days = data.horizon_days || 30;
    const allVals: number[] = [0, data.danger_line_inr || 450];
    for (const pt of basePlan.daily_series) allVals.push(pt.p10_cash_inr, pt.p90_cash_inr);
    for (const pt of activePlan.daily_series) allVals.push(pt.p10_cash_inr, pt.p90_cash_inr);
    const minY = Math.min(-400, ...allVals);
    const maxY = Math.max(2400, ...allVals);
    const xAt = (i: number) => padL + (i / Math.max(1, days - 1)) * innerW;
    const yAt = (v: number) => padT + innerH - ((v - minY) / Math.max(1, maxY - minY)) * innerH;
    const linePath = (series: any[], key: string) =>
      series.map((pt, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)},${yAt(pt[key]).toFixed(1)}`).join(" ");
    const fanPath = (series: any[]) => {
      const top = series.map((pt, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)},${yAt(pt.p90_cash_inr).toFixed(1)}`).join(" ");
      const bot = [...series]
        .reverse()
        .map((pt, idx) => `L${xAt(series.length - 1 - idx).toFixed(1)},${yAt(pt.p10_cash_inr).toFixed(1)}`)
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

  // Living Bengaluru Street-Market Canvas/SVG Renderer
  const renderLivingMarket = (planObj: any, title: string, accentClass: string, isSaathi: boolean) => {
    if (!planObj) return null;
    const dStats = planObj.daily_series[dayIdx];
    const hasRain = activeShocksNow.includes("monsoon_drop");
    const hasPrice = activeShocksNow.includes("ingredient_spike");
    const hasFest = activeShocksNow.includes("festival_rush");
    const hasCrunch = activeShocksNow.includes("credit_crunch");
    const hasCustom = activeShocksNow.includes("custom_merchant_shock");

    const survPct = Math.round(((dStats?.surviving_count ?? 0) / 50) * 100);
    const habitPct = dStats?.avg_habit_pct ?? 50;
    const crowdCount = hasFest ? 16 : hasRain ? 4 : 10;

    return (
      <div className="flex flex-col rounded-2xl bg-slate-900 p-3 text-white shadow-lg ring-1 ring-slate-700/80">
        {/* Header + Big Counters */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className={`text-xs font-extrabold uppercase tracking-wider ${accentClass}`}>{title}</span>
            <p className="text-[10px] text-slate-400">
              Live Bengaluru food streets · Click any cart to inspect habits & scores
            </p>
          </div>
          <div className="flex items-center gap-3 text-right">
            <div>
              <p className="text-base font-black leading-none text-white">
                {dStats?.surviving_count ?? 0}
                <span className="text-[11px] font-normal text-slate-400">/50</span>
              </p>
              <p className="text-[9px] uppercase text-slate-400">Open Carts</p>
            </div>
            <div>
              <p className="text-base font-black leading-none text-sky-300">{formatINR(dStats?.median_cash_inr)}</p>
              <p className="text-[9px] uppercase text-slate-400">Median Cash</p>
            </div>
            <div>
              <p className="text-base font-black leading-none text-emerald-300">{habitPct}%</p>
              <p className="text-[9px] uppercase text-slate-400">Habit Strength</p>
            </div>
          </div>
        </div>

        {/* Live Indicator Progress Bars */}
        <div className="mt-2 grid grid-cols-2 gap-2 text-[10px]">
          <div>
            <div className="flex justify-between text-slate-300">
              <span>Stall Survival</span>
              <span className="font-mono font-bold">{survPct}%</span>
            </div>
            <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full transition-all duration-300 ${isSaathi ? "bg-emerald-400" : "bg-rose-400"}`}
                style={{ width: `${survPct}%` }}
              />
            </div>
          </div>
          <div>
            <div className="flex justify-between text-slate-300">
              <span>Signals Sent / Dropped</span>
              <span className="font-mono font-bold">
                <span className="text-sky-300">{dStats?.signals_sent ?? 0}</span> /{" "}
                <span className="text-rose-400">{dStats?.signals_dropped ?? 0}?</span>
              </span>
            </div>
            <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-sky-400 transition-all duration-300"
                style={{ width: `${Math.min(100, habitPct)}%` }}
              />
            </div>
          </div>
        </div>

        {/* LIVING BENGALURU STREET-MARKET SVG (Carts + Humans + Signals + Weather) */}
        <div className="relative mt-2 overflow-hidden rounded-xl bg-[#0B1320] ring-1 ring-slate-800">
          <svg viewBox="0 0 100 100" className="h-52 w-full select-none">
            {/* Dusk city blocks & warm footpaths */}
            <rect x="0" y="0" width="100" height="100" fill="#0F172A" />
            {/* Main horizontal & vertical Bengaluru food-street avenues */}
            <rect x="0" y="21.5" width="100" height="9" fill="#1E293B" />
            <rect x="0" y="69.5" width="100" height="9" fill="#1E293B" />
            <rect x="46.5" y="0" width="7" height="100" fill="#1E293B" />
            {/* Road lane dashes */}
            <line x1="0" y1="26" x2="100" y2="26" stroke="#334155" strokeWidth="0.45" strokeDasharray="3,3" />
            <line x1="0" y1="74" x2="100" y2="74" stroke="#334155" strokeWidth="0.45" strokeDasharray="3,3" />
            <line x1="50" y1="0" x2="50" y2="100" stroke="#334155" strokeWidth="0.45" strokeDasharray="3,3" />

            {/* Neighborhood Zone Labels */}
            <text x="3" y="7" fontSize="2.8" fill="#64748B" fontWeight="bold">KORAMANGALA 80FT</text>
            <text x="64" y="7" fontSize="2.8" fill="#64748B" fontWeight="bold">HSR 27TH MAIN</text>
            <text x="3" y="55" fontSize="2.8" fill="#64748B" fontWeight="bold">INDIRANAGAR 100FT</text>
            <text x="66" y="55" fontSize="2.8" fill="#64748B" fontWeight="bold">BTM FOOD ST</text>

            {/* Warm street lamps along avenues */}
            {[15, 35, 65, 85].map((lx) => (
              <g key={`lamp-${lx}`}>
                <circle cx={lx} cy="26" r="2.6" fill="rgba(253, 224, 71, 0.12)" />
                <circle cx={lx} cy="26" r="0.6" fill="#FDE047" />
                <circle cx={lx} cy="74" r="2.6" fill="rgba(253, 224, 71, 0.12)" />
                <circle cx={lx} cy="74" r="0.6" fill="#FDE047" />
              </g>
            ))}

            {/* Shock ambient lighting */}
            {hasFest && <rect x="0" y="0" width="100" height="100" fill="rgba(168, 85, 247, 0.14)" />}
            {hasCrunch && <rect x="0" y="0" width="100" height="100" fill="rgba(244, 63, 94, 0.11)" />}

            {/* Animated Human Customers Walking Along the Food Streets */}
            {Array.from({ length: crowdCount }).map((_, ci) => {
              const laneY = ci % 2 === 0 ? 24.5 + (ci % 3) * 1.4 : 72.5 + (ci % 3) * 1.4;
              const dir = ci % 3 === 0 ? -1 : 1;
              const rawX = (ci * 13 + animTick * (hasRain ? 0.55 : 1.1) * dir + 1000) % 100;
              const bob = Math.sin((animTick + ci * 3) * 0.6) * 0.4;
              return (
                <g key={`ped-${ci}`} transform={`translate(${rawX.toFixed(1)}, ${(laneY + bob).toFixed(1)})`}>
                  {/* Tiny human head + torso */}
                  <circle cx="0" cy="-1.2" r="0.7" fill={hasFest ? "#FDE68A" : "#CBD5E1"} />
                  <line x1="0" y1="-0.4" x2="0" y2="1.0" stroke={hasFest ? "#F59E0B" : "#94A3B8"} strokeWidth="0.65" />
                  {hasRain && <path d="M-1.2,-1.9 Q0,-3.1 1.2,-1.9 Z" fill="#38BDF8" opacity="0.85" />}
                </g>
              );
            })}

            {/* Jevolution-style Local Peer Signal Arcs (! + >) */}
            {(dStats?.signal_links || []).map((lnk: any, li: number) => {
              const mx = (lnk.from_x + lnk.to_x) / 2;
              const my = (lnk.from_y + lnk.to_y) / 2 - 4;
              const col = SIGNAL_META[lnk.signal]?.color || "#38BDF8";
              return (
                <path
                  key={`sig-${li}`}
                  d={`M${lnk.from_x},${lnk.from_y} Q${mx},${my} ${lnk.to_x},${lnk.to_y}`}
                  fill="none"
                  stroke={col}
                  strokeWidth="0.55"
                  strokeDasharray="1.6,1.2"
                  opacity="0.75"
                />
              );
            })}

            {/* 50 Street-Food Carts (Canopy + Vendor Silhouette + Health Halo + Signal Badge) */}
            {planObj.stalls.map((st: any) => {
              const ds = st.daily_states[dayIdx];
              const th = HEALTH_THEME[ds.health] || HEALTH_THEME.healthy;
              const scale = Math.max(0.82, Math.min(1.22, 0.8 + ds.sales_inr / 4200));
              const isSelected = selectedStallId === st.id;
              return (
                <g
                  key={st.id}
                  transform={`translate(${st.grid_x}, ${st.grid_y}) scale(${scale.toFixed(2)})`}
                  onClick={() => setSelectedStallId(st.id)}
                  className="cursor-pointer"
                >
                  {/* Warm cash-health aura */}
                  <circle cx="0" cy="0" r="3.4" fill={th.glow} />
                  {isSelected && <circle cx="0" cy="0" r="4.5" fill="none" stroke="#FFFFFF" strokeWidth="0.7" />}

                  {/* Cart body */}
                  <rect
                    x="-2.1"
                    y="-0.6"
                    width="4.2"
                    height="2.4"
                    rx="0.5"
                    fill={ds.health === "closed" ? "#334155" : "#F8FAFC"}
                    stroke={th.canopy}
                    strokeWidth="0.45"
                    opacity={ds.health === "closed" ? 0.5 : 0.95}
                  />
                  {/* Striped cart canopy awning */}
                  <path
                    d="M-2.6,-0.7 L2.6,-0.7 L2.1,-2.2 L-2.1,-2.2 Z"
                    fill={th.canopy}
                    opacity={ds.health === "closed" ? 0.45 : 1}
                  />
                  {/* Tiny vendor head behind cart when open */}
                  {ds.health !== "closed" ? (
                    <circle cx="0" cy="-0.2" r="0.65" fill="#FDBA74" />
                  ) : (
                    <text x="0" y="1.3" textAnchor="middle" fontSize="3.2" fill="#F87171" fontWeight="bold">
                      ×
                    </text>
                  )}

                  {/* Live Jevolution Signal Bubble (! + > ?) */}
                  {ds.signal && (
                    <g transform="translate(2.5, -2.6)">
                      <circle cx="0" cy="0" r="1.5" fill="#0F172A" stroke={SIGNAL_META[ds.signal]?.color || "#38BDF8"} strokeWidth="0.4" />
                      <text
                        x="0"
                        y="0.7"
                        textAnchor="middle"
                        fontSize="2.1"
                        fill={SIGNAL_META[ds.signal]?.color || "#38BDF8"}
                        fontWeight="bold"
                      >
                        {ds.signal}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* Animated Monsoon Raindrops */}
            {hasRain &&
              Array.from({ length: 24 }).map((_, i) => {
                const rx = (i * 11 + animTick * 2.1) % 100;
                const ry = (i * 17 + animTick * 3.4) % 95;
                return (
                  <line
                    key={`rain-${i}`}
                    x1={rx}
                    y1={ry}
                    x2={rx - 1.8}
                    y2={ry + 6.5}
                    stroke="#38BDF8"
                    strokeWidth="0.45"
                    opacity="0.65"
                  />
                );
              })}

            {/* Active Shock HUD Pill inside scene */}
            {(hasRain || hasPrice || hasFest || hasCrunch || hasCustom) && (
              <g>
                <rect x="2" y="90.5" width="96" height="7.5" rx="2" fill="rgba(15, 23, 42, 0.88)" stroke="#38BDF8" strokeWidth="0.35" />
                <text x="5" y="95.4" fontSize="2.9" fill="#E0F2FE" fontWeight="bold">
                  {[
                    hasRain && "🌧 MONSOON (-35%)",
                    hasPrice && "🏷 OIL/ONION (+28%)",
                    hasFest && "🎉 FESTIVAL (+45%)",
                    hasCrunch && "💳 CREDIT CRUNCH",
                    hasCustom && `⚡ ${activeCustomShock?.label || "MERCHANT SHOCK"}`,
                  ]
                    .filter(Boolean)
                    .join("  ·  ")}
                </text>
              </g>
            )}
          </svg>
        </div>

        {/* Footer Legend */}
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-300">
          <div className="flex gap-2">
            <span>🟢 {dStats?.healthy}</span>
            <span>🟡 {dStats?.tight}</span>
            <span>🔴 {dStats?.danger}</span>
            <span>✖ {dStats?.closed}</span>
          </div>
          <span className="font-mono text-slate-400">
            Worst: D{planObj.worst_day.day} ({formatINR(planObj.worst_day.median_cash_inr)})
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3 pb-6 lg:h-full lg:overflow-y-auto lg:pr-1">
      {/* Top Row: Hard Honesty Banner + Plain-Words Result Headline */}
      <div className="rounded-2xl bg-gradient-to-r from-[#004e74] via-[#003a5c] to-slate-900 p-3.5 text-white shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-sky-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Offline Jevolution-Inspired Street-Market Arena (50 Stalls · Seed #{data?.seed ?? seed})</span>
              <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-amber-200 ring-1 ring-amber-400/40">
                Simulation, not a prediction · Not a credit assessment
              </span>
            </div>
            {data && (
              <h2 className="mt-1 text-base font-black sm:text-lg">
                {activePlan?.plan?.label}:{" "}
                <span className="text-emerald-300">{activePlan?.survived_out_of_100} of 100</span> bad months survived vs{" "}
                <span className="text-rose-300">{basePlan?.survived_out_of_100}</span> doing nothing
              </h2>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-1 text-[10px] font-bold text-emerald-200 ring-1 ring-emerald-400/40">
              <ShieldCheck className="h-3.5 w-3.5" />
              {data?.mode === "sample_prerecorded" ? "SAMPLE RUN" : `LIVE (${data?.compute_ms ?? 0}ms)`}
            </span>
            <span className="rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-bold text-sky-200">
              Policy: {data?.decision_source || "deterministic"}
            </span>
          </div>
        </div>

        {/* Animated 30-Day Progress Bar */}
        <div className="mt-2.5">
          <div className="flex items-center justify-between text-[10px] text-sky-200">
            <span>
              Day {currentDayNum} of {data?.horizon_days || 30} ({dayProgressPct}%)
            </span>
            <span>Signals: ! Alert · + Buffer Tip · &gt; Due Action · ? Dropped/Missed Close</span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-300"
              style={{ width: `${dayProgressPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Animated Computation Progress Indicator when re-running */}
      {loadingPct > 0 && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-900">
          <div className="flex justify-between">
            <span>Running 50-stall × 30-day deterministic simulation...</span>
            <span className="font-mono">{loadingPct}%</span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-sky-200">
            <div className="h-full bg-paytm-navy transition-all duration-150" style={{ width: `${loadingPct}%` }} />
          </div>
        </div>
      )}

      {fallbackNotice && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900">
          <AlertTriangle className="h-4 w-4" /> {fallbackNotice}
        </div>
      )}

      {/* Controls + Live Shock Buttons + Merchant Sudden Situation Input */}
      <div className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                if (dayIdx >= 29) setDayIdx(0);
                setPlaying((p) => !p);
              }}
              className="flex items-center gap-1.5 rounded-xl bg-paytm-navy px-3 py-1.5 text-xs font-bold text-white shadow hover:brightness-110 active:scale-95"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {playing ? "Pause" : dayIdx >= 29 ? "Replay" : "Play"}
            </button>
            <button
              onClick={() => setSpeed((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))}
              className="flex items-center gap-1 rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs font-bold text-slate-700"
            >
              <FastForward className="h-3.5 w-3.5" /> {speed}x
            </button>
            <input
              type="range"
              min={0}
              max={29}
              value={dayIdx}
              onChange={(e) => {
                setPlaying(false);
                setDayIdx(Number(e.target.value));
              }}
              className="w-28 accent-paytm-navy sm:w-44"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value={comparePlan}
              onChange={(e) => setComparePlan(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-paytm-navy"
            >
              <option value="saathi_plan">vs Saathi Plan</option>
              <option value="pay_dues_early">vs Pay Dues Early</option>
              <option value="restock_smaller">vs Restock Smaller</option>
            </select>
            <input
              type="number"
              value={seed}
              onChange={(e) => setSeed(Number(e.target.value) || 42)}
              className="w-14 rounded-xl border border-slate-300 px-2 py-1.5 font-mono text-xs"
              title="Reproducible Seed"
            />
            <button
              onClick={() => runLiveArena(seed, shocks, activeCustomShock, true)}
              className="flex items-center gap-1 rounded-xl bg-paytm-cyan px-2.5 py-1.5 text-xs font-extrabold text-white shadow active:scale-95"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Live
            </button>
            <button
              onClick={loadSampleRun}
              className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
            >
              Sample
            </button>
          </div>
        </div>

        {/* Shock Pills + Merchant Custom Sudden Situation Input */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
          <span className="flex items-center gap-1 text-[10px] font-extrabold uppercase text-slate-500">
            <Zap className="h-3.5 w-3.5 text-amber-500" /> Shocks:
          </span>
          {SHOCK_BUTTONS.map((sb) => {
            const Icon = sb.icon;
            const active = shocks.some((s) => s.id === sb.id);
            return (
              <button
                key={sb.id}
                onClick={() => handleFireShockLive(sb.id, sb.dur)}
                className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition active:scale-95 ${
                  active ? `${sb.color} text-white shadow` : "border border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                <Icon className="h-3 w-3" /> {sb.label} {active ? "✓" : ""}
              </button>
            );
          })}

          <form onSubmit={handleMerchantCustomShock} className="ml-auto flex flex-1 items-center gap-1.5 sm:min-w-[260px] sm:max-w-sm">
            <input
              type="text"
              value={customSituationText}
              onChange={(e) => setCustomSituationText(e.target.value)}
              placeholder="Merchant sudden event (e.g. cylinder empty + rain)..."
              className="flex-1 rounded-full border border-slate-300 px-3 py-1 text-xs focus:border-paytm-navy focus:outline-none"
            />
            <button
              type="submit"
              className="flex items-center gap-1 rounded-full bg-amber-500 px-3 py-1 text-xs font-extrabold text-white hover:bg-amber-600 active:scale-95"
            >
              <Send className="h-3 w-3" /> Throw
            </button>
          </form>
        </div>
      </div>

      {/* Side-by-Side Living Bengaluru Market Worlds */}
      <div className="grid gap-3 lg:grid-cols-2">
        {renderLivingMarket(basePlan, "Cohort A · Do Nothing (Baseline)", "text-rose-400", false)}
        {renderLivingMarket(activePlan, `Cohort B · ${activePlan?.plan?.label || "Saathi Plan"}`, "text-emerald-300", true)}
      </div>

      {/* Cash-Curve Fan Chart + Click-to-Inspect Stall Decision & Habit Traits */}
      <div className="grid gap-3 lg:grid-cols-3">
        <div className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wide text-paytm-navy">
              30-Day Cash-Curve Trajectory (p10–p90 Fan + Median + Danger Line)
            </h3>
            <div className="flex gap-3 text-[11px] font-bold">
              <span className="text-sky-600">━ {activePlan?.plan?.label}</span>
              <span className="text-rose-500">━ Do Nothing</span>
              <span className="text-red-600">┄ ₹450 Danger</span>
            </div>
          </div>

          {chartGeom && (
            <svg viewBox={`0 0 ${chartGeom.W} ${chartGeom.H}`} className="mt-1.5 h-40 w-full">
              {shocks.map((sh) => (
                <rect
                  key={sh.id}
                  x={chartGeom.xAt(Math.max(0, sh.start_day - 1))}
                  y={chartGeom.padT}
                  width={Math.max(
                    6,
                    chartGeom.xAt(Math.min(29, sh.start_day - 1 + sh.duration_days)) - chartGeom.xAt(Math.max(0, sh.start_day - 1)),
                  )}
                  height={chartGeom.innerH}
                  fill="rgba(251, 191, 36, 0.14)"
                />
              ))}
              <path d={chartGeom.baseFanPath} fill="rgba(244, 63, 94, 0.12)" />
              <path d={chartGeom.activeFanPath} fill="rgba(0, 186, 242, 0.18)" />
              <line x1={chartGeom.padL} y1={chartGeom.dangerY} x2={chartGeom.W - 12} y2={chartGeom.dangerY} stroke="#DC2626" strokeWidth="1.2" strokeDasharray="4,3" />
              <path d={chartGeom.baseMedianPath} fill="none" stroke="#F43F5E" strokeWidth="2.3" />
              <path d={chartGeom.activeMedianPath} fill="none" stroke="#0284C7" strokeWidth="2.8" />
              <line x1={chartGeom.xAt(dayIdx)} y1={chartGeom.padT} x2={chartGeom.xAt(dayIdx)} y2={chartGeom.padT + chartGeom.innerH} stroke="#004e74" strokeWidth="1.4" strokeDasharray="2,2" />
              <circle cx={chartGeom.xAt(dayIdx)} cy={chartGeom.yAt(baseDay.median_cash_inr)} r="3.8" fill="#F43F5E" />
              <circle cx={chartGeom.xAt(dayIdx)} cy={chartGeom.yAt(activeDay.median_cash_inr)} r="4.2" fill="#0284C7" />
              {[1, 5, 10, 15, 20, 25, 30].map((d) => (
                <text key={d} x={chartGeom.xAt(d - 1)} y={chartGeom.H - 5} textAnchor="middle" fontSize="9" fill="#64748B">
                  D{d}
                </text>
              ))}
            </svg>
          )}
        </div>

        {/* Click-to-Inspect Stall Habit & Decision Panel */}
        <div className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-paytm-navy">
              <Radio className="h-3.5 w-3.5 text-sky-600" /> Cart Inspector (Habits & Scores)
            </h3>
            {inspectedStall && (
              <button onClick={() => setSelectedStallId(null)} className="text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {!inspectedStall ? (
            <div className="mt-4 rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
              Click any <b>food cart</b> on either Bengaluru street map to inspect its inherited habits (stock discipline, UPI push, restock thrift, due vigilance) and typed decision scores.
            </div>
          ) : (
            (() => {
              const bDay = inspectedStall.base.daily_states[dayIdx];
              const aDay = inspectedStall.active.daily_states[dayIdx];
              const savedByPlan = inspectedStall.active.survived && !inspectedStall.base.survived;
              return (
                <div className="mt-2 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-extrabold text-slate-900">{inspectedStall.active.name}</p>
                      <p className="text-[10px] text-slate-500">
                        {inspectedStall.active.zone} · {inspectedStall.active.cohort}
                      </p>
                    </div>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${savedByPlan ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>
                      {savedByPlan ? "SAVED BY SAATHI" : inspectedStall.active.survived ? "SURVIVED" : "AT RISK"}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="rounded-lg bg-rose-50 p-1.5">
                      <span className="block text-[9px] font-bold text-rose-700">Do Nothing (D{currentDayNum})</span>
                      <span className="text-sm font-extrabold text-rose-900">{formatINR(bDay.cash_inr)}</span>
                    </div>
                    <div className="rounded-lg bg-sky-50 p-1.5">
                      <span className="block text-[9px] font-bold text-paytm-navy">Saathi Plan (D{currentDayNum})</span>
                      <span className="text-sm font-extrabold text-paytm-navy">{formatINR(aDay.cash_inr)}</span>
                      <span className="block text-[9px] text-slate-600">Action: {aDay.action}</span>
                    </div>
                  </div>

                  {/* Inherited Sticky Stall Habits (Jevolution traits) */}
                  <div className="rounded-xl bg-slate-50 p-2">
                    <p className="text-[10px] font-bold text-slate-600">Sticky Stall Habits (Day {currentDayNum})</p>
                    <div className="mt-1 space-y-1">
                      {Object.entries(aDay.traits || {}).map(([tr, val]: any) => (
                        <div key={tr} className="flex items-center gap-1.5">
                          <span className="w-24 truncate font-mono text-[10px] text-slate-700">{tr}</span>
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                            <div className="h-full bg-emerald-500" style={{ width: `${Math.round(Number(val) * 100)}%` }} />
                          </div>
                          <span className="w-7 text-right font-mono text-[10px] font-bold">{Math.round(Number(val) * 100)}%</span>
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
