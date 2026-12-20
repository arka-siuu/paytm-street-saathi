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
  Shield,
  ShieldCheck,
  Sparkles,
  Swords,
  Tag,
  Trophy,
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

const HEALTH_THEME: Record<string, { canopy: string; glow: string }> = {
  healthy: { canopy: "#10B981", glow: "rgba(16,185,129,0.40)" },
  tight: { canopy: "#F59E0B", glow: "rgba(245,158,11,0.40)" },
  danger: { canopy: "#EF4444", glow: "rgba(239,68,68,0.50)" },
  closed: { canopy: "#475569", glow: "rgba(71,85,105,0.20)" },
};

const SIGNAL_COLOR: Record<string, string> = {
  "!": "#FBBF24",
  "+": "#34D399",
  ">": "#38BDF8",
  "?": "#FB7185",
};

/** Illustrated Real-Merchant Fighter Avatar beside their Street-Food Cart inside the Boxing Ring. */
function MerchantFighterSVG({
  side,
  hpPct,
  shockActive,
  tick,
  cashLabel,
  surviving,
}: {
  side: "red" | "blue";
  hpPct: number;
  shockActive: boolean;
  tick: number;
  cashLabel: string;
  surviving: number;
}) {
  const isBlue = side === "blue";
  const bob = Math.sin(tick * 0.45 + (isBlue ? 1.5 : 0)) * 2.2;
  const hitShake = shockActive && !isBlue ? Math.sin(tick * 1.8) * 3.5 : 0;
  const knockedDown = hpPct <= 35;

  return (
    <svg viewBox="0 0 180 120" className="h-28 w-full select-none">
      {/* Spotlight cone */}
      <polygon
        points={isBlue ? "120,0 180,0 165,120 50,120" : "0,0 60,0 130,120 15,120"}
        fill={isBlue ? "rgba(0, 186, 242, 0.12)" : "rgba(244, 63, 94, 0.12)"}
      />

      {/* Ring mat shadow */}
      <ellipse cx="90" cy="106" rx="64" ry="8" fill="rgba(0,0,0,0.45)" />

      {/* Street-Food Cart behind/beside merchant */}
      <g transform={`translate(${isBlue ? 105 : 18}, 48)`}>
        {/* Striped Awning Canopy */}
        <path d="M0,12 L56,12 L50,0 L6,0 Z" fill={isBlue ? "#00BAF2" : "#F43F5E"} />
        <path d="M14,12 L24,12 L22,0 L14,0 Z" fill="#FFFFFF" opacity="0.85" />
        <path d="M34,12 L44,12 L42,0 L34,0 Z" fill="#FFFFFF" opacity="0.85" />
        {/* Cart counter */}
        <rect x="4" y="12" width="48" height="28" rx="3" fill="#F8FAFC" stroke={isBlue ? "#004e74" : "#881337"} strokeWidth="2" />
        {/* Paytm QR Standee on Saathi cart */}
        {isBlue ? (
          <g transform="translate(34, 16)">
            <rect x="0" y="0" width="13" height="16" rx="2" fill="#002970" />
            <rect x="2" y="2" width="9" height="8" fill="#FFFFFF" />
            <rect x="3" y="11.5" width="7" height="2.5" rx="1" fill="#00BAF2" />
          </g>
        ) : (
          <text x="28" y="30" textAnchor="middle" fontSize="9" fill="#9F1239" fontWeight="bold">
            NO PLAN
          </text>
        )}
        {/* Cooking pots */}
        <ellipse cx="18" cy="12" rx="9" ry="3" fill="#94A3B8" />
        {/* Cart wheels */}
        <circle cx="14" cy="44" r="6" fill="#334155" stroke="#94A3B8" strokeWidth="1.5" />
        <circle cx="42" cy="44" r="6" fill="#334155" stroke="#94A3B8" strokeWidth="1.5" />
      </g>

      {/* Human Merchant Character (Animated boxing/guard stance!) */}
      <g transform={`translate(${(isBlue ? 64 : 114) + hitShake}, ${48 + bob})`}>
        {/* Shield Bubble on Saathi Merchant when Shock Hits */}
        {isBlue && shockActive && (
          <g>
            <circle cx="0" cy="22" r="30" fill="rgba(16, 185, 129, 0.16)" stroke="#34D399" strokeWidth="2" strokeDasharray="5,3" />
            <text x="0" y="-12" textAnchor="middle" fontSize="9" fill="#6EE7B7" fontWeight="bold">
              🛡 BUFFER SHIELD!
            </text>
          </g>
        )}

        {/* Impact Shock Stars on Do-Nothing Merchant when Shock Hits */}
        {!isBlue && (shockActive || knockedDown) && (
          <g>
            <text x="0" y="-12" textAnchor="middle" fontSize="9.5" fill="#FDA4AF" fontWeight="bold">
              {knockedDown ? "💥 CASH KO!" : "⚡ SHOCK HIT!"}
            </text>
            <circle cx="-14" cy="-2" r="2.5" fill="#FBBF24" />
            <circle cx="15" cy="-4" r="2" fill="#FB7185" />
          </g>
        )}

        {/* Legs */}
        <line x1="-6" y1="42" x2="-10" y2="56" stroke="#1E293B" strokeWidth="4.5" strokeLinecap="round" />
        <line x1="6" y1="42" x2="10" y2="56" stroke="#1E293B" strokeWidth="4.5" strokeLinecap="round" />
        {/* Kurta / Shirt Torso */}
        <rect
          x="-12"
          y="16"
          width="24"
          height="28"
          rx="7"
          fill={isBlue ? "#0284C7" : "#BE123C"}
          stroke="#FFFFFF"
          strokeWidth="1"
        />
        {/* Apron */}
        <rect x="-8" y="24" width="16" height="19" rx="3" fill={isBlue ? "#E0F2FE" : "#FFE4E6"} opacity="0.9" />
        {/* Arms (Guard up for Saathi, drooping/staggered for Do Nothing) */}
        <path
          d={isBlue ? "M-12,22 L-22,12 L-16,6" : "M-12,22 L-22,30 L-20,38"}
          fill="none"
          stroke="#FDBA74"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path
          d={isBlue ? "M12,22 L22,12 L16,6" : "M12,22 L22,28 L24,36"}
          fill="none"
          stroke="#FDBA74"
          strokeWidth="4"
          strokeLinecap="round"
        />
        {/* Boxing / Action Gloves or Phone in hand */}
        <circle cx={isBlue ? -16 : -20} cy={isBlue ? 5 : 38} r="4.2" fill={isBlue ? "#00BAF2" : "#F43F5E"} />
        <circle cx={isBlue ? 16 : 24} cy={isBlue ? 5 : 36} r="4.2" fill={isBlue ? "#10B981" : "#F43F5E"} />

        {/* Head + Hair + Facial Expression */}
        <circle cx="0" cy="5" r="10.5" fill="#FDBA74" stroke="#9A3412" strokeWidth="0.8" />
        <path d="M-10,3 Q-9,-7 0,-7 Q9,-7 10,3 Q4,-1 -10,3 Z" fill="#1E293B" />
        {/* Eyes */}
        <circle cx="-3.5" cy="4" r="1.2" fill="#0F172A" />
        <circle cx="3.5" cy="4" r="1.2" fill="#0F172A" />
        {/* Smile vs Worried mouth */}
        {isBlue ? (
          <path d="M-4,8.5 Q0,12 4,8.5" fill="none" stroke="#7C2D12" strokeWidth="1.4" strokeLinecap="round" />
        ) : (
          <path d="M-4,10.5 Q0,7.5 4,10.5" fill="none" stroke="#7C2D12" strokeWidth="1.4" strokeLinecap="round" />
        )}
      </g>

      {/* Corner Score Pill */}
      <rect x="6" y="6" width="84" height="18" rx="6" fill="rgba(15,23,42,0.85)" stroke={isBlue ? "#38BDF8" : "#FB7185"} strokeWidth="1" />
      <text x="12" y="18" fontSize="8.5" fill="#FFFFFF" fontWeight="bold">
        {surviving}/50 OPEN · {cashLabel}
      </text>
    </svg>
  );
}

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
      setLoadingPct(30);
      setFallbackNotice(null);
      const t1 = setTimeout(() => setLoadingPct(75), 75);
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
        setTimeout(() => setLoadingPct(0), 220);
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

  useEffect(() => {
    if (!playing || !data) return;
    const intervalMs = Math.max(120, Math.round(580 / speed));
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

  // Smooth animation heartbeat for boxing stance, ropes, pedestrians & rain
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setAnimTick((n) => (n + 1) % 240), 80);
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
  const shockActiveNow = activeShocksNow.length > 0;
  const dayProgressPct = Math.round((currentDayNum / (data?.horizon_days || 30)) * 100);

  const baseHpPct = Math.round(((baseDay?.surviving_count ?? 50) / 50) * 100);
  const saathiHpPct = Math.round(((activeDay?.surviving_count ?? 50) / 50) * 100);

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
    const H = 155;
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

  // 50-Cart Living Street-Market Inside Each Corner's Ring Canvas
  const renderCornerCartRing = (planObj: any, isSaathi: boolean) => {
    if (!planObj) return null;
    const dStats = planObj.daily_series[dayIdx];
    const hasRain = activeShocksNow.includes("monsoon_drop");
    const hasFest = activeShocksNow.includes("festival_rush");
    const crowdCount = hasFest ? 14 : hasRain ? 4 : 9;

    return (
      <div className="relative overflow-hidden rounded-xl bg-[#0A111F] ring-1 ring-slate-700">
        <svg viewBox="0 0 100 100" className="h-44 w-full select-none">
          {/* Ring canvas & avenues */}
          <rect x="0" y="0" width="100" height="100" fill="#0F172A" />
          <rect x="0" y="21.5" width="100" height="9" fill="#1E293B" />
          <rect x="0" y="69.5" width="100" height="9" fill="#1E293B" />
          <rect x="46.5" y="0" width="7" height="100" fill="#1E293B" />
          {/* Boxing Ring Ropes framing the neighborhood */}
          <rect
            x="1.2"
            y="1.2"
            width="97.6"
            height="97.6"
            rx="4"
            fill="none"
            stroke={isSaathi ? "#00BAF2" : "#F43F5E"}
            strokeWidth="1.2"
            opacity="0.7"
          />
          <text x="4" y="7.5" fontSize="2.8" fill="#64748B" fontWeight="bold">KORAMANGALA</text>
          <text x="68" y="7.5" fontSize="2.8" fill="#64748B" fontWeight="bold">HSR LAYOUT</text>
          <text x="4" y="55" fontSize="2.8" fill="#64748B" fontWeight="bold">INDIRANAGAR</text>
          <text x="72" y="55" fontSize="2.8" fill="#64748B" fontWeight="bold">BTM ST</text>

          {/* Animated Walking Customers */}
          {Array.from({ length: crowdCount }).map((_, ci) => {
            const laneY = ci % 2 === 0 ? 24.5 + (ci % 3) * 1.4 : 72.5 + (ci % 3) * 1.4;
            const dir = ci % 3 === 0 ? -1 : 1;
            const rawX = (ci * 13 + animTick * (hasRain ? 0.5 : 1.05) * dir + 1000) % 100;
            return (
              <g key={`ped-${ci}`} transform={`translate(${rawX.toFixed(1)}, ${laneY.toFixed(1)})`}>
                <circle cx="0" cy="-1.1" r="0.7" fill={hasFest ? "#FDE68A" : "#CBD5E1"} />
                <line x1="0" y1="-0.3" x2="0" y2="1.0" stroke="#94A3B8" strokeWidth="0.65" />
                {hasRain && <path d="M-1.2,-1.8 Q0,-3.0 1.2,-1.8 Z" fill="#38BDF8" />}
              </g>
            );
          })}

          {/* Jevolution Peer Signal Arcs */}
          {(dStats?.signal_links || []).map((lnk: any, li: number) => (
            <path
              key={`sig-${li}`}
              d={`M${lnk.from_x},${lnk.from_y} Q${(lnk.from_x + lnk.to_x) / 2},${(lnk.from_y + lnk.to_y) / 2 - 4} ${lnk.to_x},${lnk.to_y}`}
              fill="none"
              stroke={SIGNAL_COLOR[lnk.signal] || "#38BDF8"}
              strokeWidth="0.6"
              strokeDasharray="1.6,1.2"
              opacity="0.8"
            />
          ))}

          {/* 50 Street-Food Carts */}
          {planObj.stalls.map((st: any) => {
            const ds = st.daily_states[dayIdx];
            const th = HEALTH_THEME[ds.health] || HEALTH_THEME.healthy;
            const isSelected = selectedStallId === st.id;
            return (
              <g
                key={st.id}
                transform={`translate(${st.grid_x}, ${st.grid_y})`}
                onClick={() => setSelectedStallId(st.id)}
                className="cursor-pointer"
              >
                <circle cx="0" cy="0" r="3.4" fill={th.glow} />
                {isSelected && <circle cx="0" cy="0" r="4.6" fill="none" stroke="#FFFFFF" strokeWidth="0.75" />}
                <rect x="-2.1" y="-0.6" width="4.2" height="2.4" rx="0.5" fill={ds.health === "closed" ? "#334155" : "#F8FAFC"} stroke={th.canopy} strokeWidth="0.45" opacity={ds.health === "closed" ? 0.45 : 0.95} />
                <path d="M-2.6,-0.7 L2.6,-0.7 L2.1,-2.2 L-2.1,-2.2 Z" fill={th.canopy} opacity={ds.health === "closed" ? 0.45 : 1} />
                {ds.health !== "closed" ? (
                  <circle cx="0" cy="-0.2" r="0.65" fill="#FDBA74" />
                ) : (
                  <text x="0" y="1.3" textAnchor="middle" fontSize="3.2" fill="#F87171" fontWeight="bold">×</text>
                )}
                {ds.signal && (
                  <g transform="translate(2.4, -2.5)">
                    <circle cx="0" cy="0" r="1.45" fill="#0F172A" stroke={SIGNAL_COLOR[ds.signal] || "#38BDF8"} strokeWidth="0.4" />
                    <text x="0" y="0.7" textAnchor="middle" fontSize="2.0" fill={SIGNAL_COLOR[ds.signal] || "#38BDF8"} fontWeight="bold">
                      {ds.signal}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Monsoon Rain */}
          {hasRain &&
            Array.from({ length: 22 }).map((_, i) => {
              const rx = (i * 11 + animTick * 2.1) % 100;
              const ry = (i * 17 + animTick * 3.3) % 95;
              return <line key={`r-${i}`} x1={rx} y1={ry} x2={rx - 1.8} y2={ry + 6} stroke="#38BDF8" strokeWidth="0.45" opacity="0.65" />;
            })}
        </svg>
      </div>
    );
  };

  return (
    <div className="space-y-3 pb-6 lg:h-full lg:overflow-y-auto lg:pr-1">
      {/* BOXING RING STADIUM SCOREBOARD HEADER */}
      <div className="relative overflow-hidden rounded-2xl border-2 border-amber-400/50 bg-gradient-to-b from-slate-950 via-[#071A33] to-slate-900 p-4 text-white shadow-2xl">
        {/* Top Fight Banner + Hard Honesty Label */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1 rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-slate-950">
              <Swords className="h-3.5 w-3.5" /> Merchant Survival Boxing Ring · Round {currentDayNum}/30
            </span>
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-bold text-amber-200 ring-1 ring-amber-400/30">
              Simulation, not a prediction · Not a credit assessment
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] font-bold">
            <span className="flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-emerald-200 ring-1 ring-emerald-400/40">
              <ShieldCheck className="h-3 w-3" /> {data?.mode === "sample_prerecorded" ? "SAMPLE" : `LIVE ${data?.compute_ms ?? 0}ms`}
            </span>
            <span className="rounded-full bg-sky-500/20 px-2 py-0.5 text-sky-200">
              Seed #{data?.seed ?? seed} · {data?.decision_source || "deterministic"}
            </span>
          </div>
        </div>

        {/* FIGHT NIGHT HP BARS: RED CORNER (DO NOTHING) vs BLUE CORNER (SAATHI PLAN) */}
        <div className="mt-3 grid items-center gap-3 md:grid-cols-11">
          {/* RED CORNER */}
          <div className="rounded-xl border border-rose-500/50 bg-rose-950/35 p-2.5 md:col-span-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-rose-400">
                🥊 Red Corner · Do Nothing
              </span>
              <span className="font-mono text-sm font-black text-rose-300">{baseHpPct}% HP</span>
            </div>
            <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-slate-900 ring-1 ring-rose-500/40">
              <div className="h-full bg-gradient-to-r from-rose-600 to-rose-400 transition-all duration-300" style={{ width: `${baseHpPct}%` }} />
            </div>
            <MerchantFighterSVG
              side="red"
              hpPct={baseHpPct}
              shockActive={shockActiveNow}
              tick={animTick}
              cashLabel={formatINR(baseDay?.median_cash_inr)}
              surviving={baseDay?.surviving_count ?? 50}
            />
          </div>

          {/* CENTER VS BELL */}
          <div className="flex flex-col items-center justify-center text-center md:col-span-1">
            <div className={`flex h-12 w-12 items-center justify-center rounded-full border-2 text-base font-black shadow-lg ${
              shockActiveNow
                ? "animate-pulse border-amber-300 bg-amber-500 text-slate-950"
                : "border-sky-400 bg-paytm-navy text-amber-300"
            }`}>
              VS
            </div>
            <span className="mt-1 font-mono text-[10px] font-extrabold text-sky-300">DAY {currentDayNum}</span>
            {shockActiveNow && (
              <span className="mt-0.5 rounded bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-black text-amber-300">
                SHOCK!
              </span>
            )}
          </div>

          {/* BLUE CORNER */}
          <div className="rounded-xl border border-sky-400/60 bg-sky-950/40 p-2.5 md:col-span-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-sky-300">
                🛡 Blue Corner · {activePlan?.plan?.label || "Saathi Plan"}
              </span>
              <span className="font-mono text-sm font-black text-emerald-300">{saathiHpPct}% HP</span>
            </div>
            <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-slate-900 ring-1 ring-sky-400/40">
              <div className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-300" style={{ width: `${saathiHpPct}%` }} />
            </div>
            <MerchantFighterSVG
              side="blue"
              hpPct={saathiHpPct}
              shockActive={shockActiveNow}
              tick={animTick}
              cashLabel={formatINR(activeDay?.median_cash_inr)}
              surviving={activeDay?.surviving_count ?? 50}
            />
          </div>
        </div>

        {/* PLAIN-WORDS WINNER SCOREBOARD + 30-DAY RING PROGRESS BAR */}
        {data && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/10 px-3.5 py-2 text-xs">
            <div className="flex items-center gap-2 font-extrabold">
              <Trophy className="h-4 w-4 text-amber-300" />
              <span>
                {activePlan?.plan?.label}:{" "}
                <span className="text-emerald-300">{activePlan?.survived_out_of_100} of 100</span> bad months survived vs{" "}
                <span className="text-rose-300">{basePlan?.survived_out_of_100}</span> doing nothing
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-sky-200">
              <span>Round Progress: <b>{dayProgressPct}%</b></span>
              <div className="h-1.5 w-24 overflow-hidden rounded-full bg-white/15">
                <div className="h-full bg-emerald-400 transition-all duration-300" style={{ width: `${dayProgressPct}%` }} />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Animated Computation Progress Bar */}
      {loadingPct > 0 && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-900">
          <div className="flex justify-between">
            <span>Running 50-merchant × 30-day deterministic ring simulation...</span>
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

      {/* RING CONTROLS + LIVE SHOCK PUNCHES + MERCHANT SUDDEN SITUATION */}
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
              {playing ? "Pause" : dayIdx >= 29 ? "Rematch" : "Fight"}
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
              <option value="saathi_plan">Blue Corner: Saathi Plan</option>
              <option value="pay_dues_early">Blue Corner: Pay Dues Early</option>
              <option value="restock_smaller">Blue Corner: Restock Smaller</option>
            </select>
            <input
              type="number"
              value={seed}
              onChange={(e) => setSeed(Number(e.target.value) || 42)}
              className="w-14 rounded-xl border border-slate-300 px-2 py-1.5 font-mono text-xs"
            />
            <button
              onClick={() => runLiveArena(seed, shocks, activeCustomShock, true)}
              className="flex items-center gap-1 rounded-xl bg-paytm-cyan px-2.5 py-1.5 text-xs font-extrabold text-white active:scale-95"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Live
            </button>
            <button onClick={loadSampleRun} className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs font-bold text-slate-600">
              Sample
            </button>
          </div>
        </div>

        {/* Shock Buttons + Custom Merchant Situation */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
          <span className="flex items-center gap-1 text-[10px] font-extrabold uppercase text-slate-500">
            <Zap className="h-3.5 w-3.5 text-amber-500" /> Throw Shock Punch:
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

          <form onSubmit={handleMerchantCustomShock} className="ml-auto flex flex-1 items-center gap-1.5 sm:min-w-[240px] sm:max-w-sm">
            <input
              type="text"
              value={customSituationText}
              onChange={(e) => setCustomSituationText(e.target.value)}
              placeholder="Merchant sudden event (e.g. cylinder empty)..."
              className="flex-1 rounded-full border border-slate-300 px-3 py-1 text-xs focus:border-paytm-navy focus:outline-none"
            />
            <button type="submit" className="flex items-center gap-1 rounded-full bg-amber-500 px-3 py-1 text-xs font-extrabold text-white hover:bg-amber-600">
              <Send className="h-3 w-3" /> Hit Ring
            </button>
          </form>
        </div>
      </div>

      {/* 50-CART LIVE RING MAPS (RED vs BLUE) */}
      <div className="grid gap-3 lg:grid-cols-2">
        {renderCornerCartRing(basePlan, false)}
        {renderCornerCartRing(activePlan, true)}
      </div>

      {/* CASH-CURVE FAN CHART + CLICK-TO-INSPECT CART HABITS */}
      <div className="grid gap-3 lg:grid-cols-3">
        <div className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wide text-paytm-navy">
              30-Day Cash Trajectory (p10–p90 Fan + Median + ₹450 KO Line)
            </h3>
            <div className="flex gap-3 text-[11px] font-bold">
              <span className="text-sky-600">━ Blue Corner ({activePlan?.plan?.label})</span>
              <span className="text-rose-500">━ Red Corner (Do Nothing)</span>
            </div>
          </div>
          {chartGeom && (
            <svg viewBox={`0 0 ${chartGeom.W} ${chartGeom.H}`} className="mt-1 h-36 w-full">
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
              <path d={chartGeom.baseFanPath} fill="rgba(244, 63, 94, 0.12)" />
              <path d={chartGeom.activeFanPath} fill="rgba(0, 186, 242, 0.18)" />
              <line x1={chartGeom.padL} y1={chartGeom.dangerY} x2={chartGeom.W - 12} y2={chartGeom.dangerY} stroke="#DC2626" strokeWidth="1.2" strokeDasharray="4,3" />
              <path d={chartGeom.baseMedianPath} fill="none" stroke="#F43F5E" strokeWidth="2.3" />
              <path d={chartGeom.activeMedianPath} fill="none" stroke="#0284C7" strokeWidth="2.8" />
              <line x1={chartGeom.xAt(dayIdx)} y1={chartGeom.padT} x2={chartGeom.xAt(dayIdx)} y2={chartGeom.padT + chartGeom.innerH} stroke="#004e74" strokeWidth="1.4" strokeDasharray="2,2" />
              <circle cx={chartGeom.xAt(dayIdx)} cy={chartGeom.yAt(baseDay.median_cash_inr)} r="3.8" fill="#F43F5E" />
              <circle cx={chartGeom.xAt(dayIdx)} cy={chartGeom.yAt(activeDay.median_cash_inr)} r="4.2" fill="#0284C7" />
              {[1, 5, 10, 15, 20, 25, 30].map((d) => (
                <text key={d} x={chartGeom.xAt(d - 1)} y={chartGeom.H - 5} textAnchor="middle" fontSize="9" fill="#64748B">D{d}</text>
              ))}
            </svg>
          )}
        </div>

        {/* Cart Inspector */}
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
            <div className="mt-3 rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
              Click any of the <b>50 food carts</b> in either corner to inspect its sticky habits & typed decision scores.
            </div>
          ) : (
            (() => {
              const bDay = inspectedStall.base.daily_states[dayIdx];
              const aDay = inspectedStall.active.daily_states[dayIdx];
              const saved = inspectedStall.active.survived && !inspectedStall.base.survived;
              return (
                <div className="mt-2 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-extrabold text-slate-900">{inspectedStall.active.name}</p>
                      <p className="text-[10px] text-slate-500">{inspectedStall.active.zone} · {inspectedStall.active.cohort}</p>
                    </div>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${saved ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>
                      {saved ? "SAVED BY SAATHI" : inspectedStall.active.survived ? "SURVIVED" : "KO"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="rounded-lg bg-rose-50 p-1.5">
                      <span className="block text-[9px] font-bold text-rose-700">Red Corner (D{currentDayNum})</span>
                      <span className="text-sm font-extrabold text-rose-900">{formatINR(bDay.cash_inr)}</span>
                    </div>
                    <div className="rounded-lg bg-sky-50 p-1.5">
                      <span className="block text-[9px] font-bold text-paytm-navy">Blue Corner (D{currentDayNum})</span>
                      <span className="text-sm font-extrabold text-paytm-navy">{formatINR(aDay.cash_inr)}</span>
                    </div>
                  </div>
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
