import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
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

interface Props {
  initialCustomShock?: any | null;
}

const SHOCK_BUTTONS = [
  { id: "monsoon_drop", label: "Monsoon", icon: CloudRain, color: "bg-sky-600 hover:bg-sky-700", dur: 5 },
  { id: "ingredient_spike", label: "Oil Spike", icon: Tag, color: "bg-amber-600 hover:bg-amber-700", dur: 6 },
  { id: "festival_rush", label: "Festival", icon: Flame, color: "bg-purple-600 hover:bg-purple-700", dur: 4 },
  { id: "credit_crunch", label: "Credit Crunch", icon: CreditCard, color: "bg-rose-600 hover:bg-rose-700", dur: 6 },
  { id: "missed_closes", label: "Missed Close", icon: VolumeX, color: "bg-slate-600 hover:bg-slate-700", dur: 4 },
];

const CARD = "rounded-2xl border border-slate-200 bg-white p-3.5";
const LABEL = "block text-[11px] font-semibold uppercase tracking-wide text-slate-400";

const HEALTH_PALETTE: Record<string, { roof: string; glow: string; dot: string }> = {
  healthy: { roof: "#22c55e", glow: "rgba(34,197,94,0.28)", dot: "#4ade80" },
  tight: { roof: "#f59e0b", glow: "rgba(245,158,11,0.30)", dot: "#fbbf24" },
  danger: { roof: "#ef4444", glow: "rgba(239,68,68,0.38)", dot: "#f87171" },
  closed: { roof: "#475569", glow: "rgba(71,85,105,0.12)", dot: "#64748b" },
};

const SIG_COLOR: Record<string, string> = {
  "!": "#fbbf24",
  "+": "#34d399",
  ">": "#38bdf8",
  "?": "#fb7185",
};

/**
 * Jevolution-inspired HTML5 Pixel-Terrain Habitat Canvas (60 FPS, zero DOM bloat).
 * Draws a crisp Bengaluru street-market world: tiled green parks, paved food streets,
 * Mandi/Gas/Office-Gate resource hubs, 50 pixel-art stalls, smooth flowing customer agents,
 * peer signal ripples (! + > ?), weather/shock overlays, and click-to-follow reticle.
 */
function HabitatCanvas({
  planObj,
  dayIdx,
  activeShocks,
  selectedStallId,
  onSelectStall,
  isSaathi,
  playing,
}: {
  planObj: any;
  dayIdx: number;
  activeShocks: string[];
  selectedStallId: string | null;
  onSelectStall: (id: string) => void;
  isSaathi: boolean;
  playing: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<number>(0);

  // Deterministic lightweight pedestrian pool
  const walkers = useMemo(() => {
    const arr = [];
    for (let i = 0; i < 28; i++) {
      arr.push({
        lane: i % 3, // 0: top street, 1: bottom street, 2: vertical avenue
        offset: (i * 37) % 100,
        speed: 0.018 + (i % 5) * 0.005,
        dir: i % 2 === 0 ? 1 : -1,
        jitter: ((i * 13) % 7) - 3,
      });
    }
    return arr;
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !planObj) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    const W = 480;
    const H = 280;
    const dStats = planObj.daily_series[dayIdx];
    const hasRain = activeShocks.includes("monsoon_drop");
    const hasPrice = activeShocks.includes("ingredient_spike");
    const hasFest = activeShocks.includes("festival_rush");
    const hasCrunch = activeShocks.includes("credit_crunch");

    const draw = () => {
      if (playing) frameRef.current += 1;
      const tick = frameRef.current;

      ctx.imageSmoothingEnabled = false;

      // 1. Tiled Pixel Terrain (warm Bengaluru evening park grass + sidewalks)
      const TILE = 16;
      for (let ty = 0; ty < H; ty += TILE) {
        for (let tx = 0; tx < W; tx += TILE) {
          const checker = ((tx / TILE) + (ty / TILE)) % 2 === 0;
          ctx.fillStyle = hasRain
            ? checker ? "#1a2f2a" : "#172925"
            : checker ? "#20392c" : "#1d3428";
          ctx.fillRect(tx, ty, TILE, TILE);
        }
      }

      // Subtle park tree pixel clusters in corners/medians
      const trees = [
        [24, 14], [116, 14], [358, 14], [456, 14],
        [24, 140], [190, 140], [290, 140], [456, 140],
        [24, 264], [130, 264], [350, 264], [456, 264],
      ];
      for (const [tx, ty] of trees) {
        ctx.fillStyle = "#14532d";
        ctx.fillRect(tx - 6, ty - 5, 12, 10);
        ctx.fillStyle = "#166534";
        ctx.fillRect(tx - 4, ty - 7, 8, 8);
        ctx.fillStyle = "#22c55e";
        ctx.fillRect(tx - 2, ty - 6, 4, 3);
      }

      // 2. Paved Footpaths & Asphalt Food Streets (2 horizontal + 1 central vertical)
      const hRoad1 = Math.round(H * 0.26);
      const hRoad2 = Math.round(H * 0.74);
      const vRoad = Math.round(W * 0.50);

      // Footpath borders
      ctx.fillStyle = "#334155";
      ctx.fillRect(0, hRoad1 - 15, W, 30);
      ctx.fillRect(0, hRoad2 - 15, W, 30);
      ctx.fillRect(vRoad - 16, 0, 32, H);

      // Asphalt surface
      ctx.fillStyle = hasRain ? "#182436" : "#1e293b";
      ctx.fillRect(0, hRoad1 - 10, W, 20);
      ctx.fillRect(0, hRoad2 - 10, W, 20);
      ctx.fillRect(vRoad - 11, 0, 22, H);

      // Lane dashes
      ctx.fillStyle = "#475569";
      for (let x = 8; x < W; x += 22) {
        ctx.fillRect(x, hRoad1 - 1, 10, 2);
        ctx.fillRect(x, hRoad2 - 1, 10, 2);
      }
      for (let y = 8; y < H; y += 20) {
        ctx.fillRect(vRoad - 1, y, 2, 9);
      }

      // 3. Landmark Resource Hubs (Mandi, Gas Depot, Office Gates — like Jevolution water/food sources!)
      const drawHub = (x: number, y: number, w: number, h: number, fill: string, border: string, text: string) => {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = border;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x, y, w, h);
        ctx.fillStyle = "#f8fafc";
        ctx.font = "bold 8px monospace";
        ctx.textAlign = "center";
        ctx.fillText(text, x + w / 2, y + h / 2 + 3);
      };
      drawHub(vRoad - 30, 5, 60, 16, hasPrice ? "#92400e" : "#1e3a5f", hasPrice ? "#fbbf24" : "#38bdf8", hasPrice ? "MANDI +28%" : "MANDI");
      drawHub(vRoad - 30, H - 21, 60, 16, hasCrunch ? "#881337" : "#312e81", hasCrunch ? "#fb7185" : "#818cf8", hasCrunch ? "GAS CRUNCH" : "GAS DEPOT");
      drawHub(6, hRoad1 - 8, 44, 16, hasFest ? "#581c87" : "#0f172a", hasFest ? "#c084fc" : "#475569", "TECH GATE");
      drawHub(W - 50, hRoad2 - 8, 44, 16, hasFest ? "#581c87" : "#0f172a", hasFest ? "#c084fc" : "#475569", "METRO");

      // Zone captions
      ctx.fillStyle = "rgba(226,232,240,0.48)";
      ctx.font = "bold 8px monospace";
      ctx.textAlign = "left";
      ctx.fillText("KORAMANGALA", 8, 13);
      ctx.fillText("INDIRANAGAR", 8, H - 7);
      ctx.textAlign = "right";
      ctx.fillText("HSR 27TH MAIN", W - 8, 13);
      ctx.fillText("BTM FOOD ST", W - 8, H - 7);

      // 4. Flowing Pixel Customers along the food streets
      const activeWalkers = hasFest ? 28 : hasRain ? 8 : 18;
      for (let i = 0; i < activeWalkers; i++) {
        const w = walkers[i];
        const move = (tick * w.speed * (hasRain ? 0.5 : hasFest ? 1.45 : 1.0) * w.dir * 100 + w.offset + 1000) % 100;
        let px = 0;
        let py = 0;
        if (w.lane === 0) {
          px = (move / 100) * W;
          py = hRoad1 + w.jitter;
        } else if (w.lane === 1) {
          px = (move / 100) * W;
          py = hRoad2 + w.jitter;
        } else {
          px = vRoad + w.jitter;
          py = (move / 100) * H;
        }
        ctx.fillStyle = hasFest ? "#fde68a" : "#e2e8f0";
        ctx.fillRect(Math.round(px) - 1, Math.round(py) - 2, 3, 3);
        ctx.fillStyle = hasRain ? "#38bdf8" : "#64748b";
        ctx.fillRect(Math.round(px) - 1, Math.round(py) + 1, 3, 2);
      }

      // 5. Jevolution Local Signaling Arcs (! + >)
      const links = dStats?.signal_links || [];
      for (const lnk of links) {
        const x1 = (lnk.from_x / 100) * W;
        const y1 = (lnk.from_y / 100) * H;
        const x2 = (lnk.to_x / 100) * W;
        const y2 = (lnk.to_y / 100) * H;
        ctx.save();
        ctx.strokeStyle = SIG_COLOR[lnk.signal] || "#38bdf8";
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 3]);
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.quadraticCurveTo((x1 + x2) / 2, (y1 + y2) / 2 - 14, x2, y2);
        ctx.stroke();
        ctx.restore();
      }

      // 6. 50 Pixel-Art Street-Food Carts
      for (const st of planObj.stalls) {
        const ds = st.daily_states[dayIdx];
        const cx = Math.round((st.grid_x / 100) * W);
        const cy = Math.round((st.grid_y / 100) * H);
        const pal = HEALTH_PALETTE[ds.health] || HEALTH_PALETTE.healthy;
        const isSel = selectedStallId === st.id;

        // Warm stall glow
        ctx.fillStyle = pal.glow;
        ctx.beginPath();
        ctx.arc(cx, cy, ds.health === "closed" ? 5 : 9, 0, Math.PI * 2);
        ctx.fill();

        // Pixel-art cart body + awning canopy
        if (ds.health === "closed") {
          ctx.fillStyle = "#334155";
          ctx.fillRect(cx - 5, cy - 3, 10, 6);
          ctx.strokeStyle = "#ef4444";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(cx - 3, cy - 2);
          ctx.lineTo(cx + 3, cy + 2);
          ctx.moveTo(cx + 3, cy - 2);
          ctx.lineTo(cx - 3, cy + 2);
          ctx.stroke();
        } else {
          // Cart counter
          ctx.fillStyle = "#f8fafc";
          ctx.fillRect(cx - 5, cy - 1, 10, 5);
          // Canopy awning colored by health
          ctx.fillStyle = pal.roof;
          ctx.fillRect(cx - 6, cy - 5, 12, 4);
          // Crisp stripe pixel
          ctx.fillStyle = "rgba(255,255,255,0.6)";
          ctx.fillRect(cx - 2, cy - 5, 2, 4);
          ctx.fillRect(cx + 2, cy - 5, 2, 4);
          // Vendor pixel dot
          ctx.fillStyle = "#fdba74";
          ctx.fillRect(cx - 1, cy, 2, 2);
        }

        // Local signal ripple badge (! + > ?)
        if (ds.signal) {
          const pulse = 5 + ((tick + cx) % 18) * 0.45;
          ctx.strokeStyle = SIG_COLOR[ds.signal] || "#38bdf8";
          ctx.lineWidth = 1;
          ctx.globalAlpha = Math.max(0.15, 1 - pulse / 14);
          ctx.beginPath();
          ctx.arc(cx, cy, pulse, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;

          ctx.fillStyle = "#0f172a";
          ctx.fillRect(cx + 4, cy - 11, 8, 9);
          ctx.fillStyle = SIG_COLOR[ds.signal] || "#38bdf8";
          ctx.font = "bold 8px monospace";
          ctx.textAlign = "center";
          ctx.fillText(ds.signal, cx + 8, cy - 4);
        }

        // Follow-agent reticle (just like Jevolution click-to-follow!)
        if (isSel) {
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 1.6;
          ctx.strokeRect(cx - 9, cy - 8, 18, 16);
        }
      }

      // 7. Animated Pixel Rain Shader during Monsoon
      if (hasRain) {
        ctx.strokeStyle = "rgba(125, 211, 252, 0.55)";
        ctx.lineWidth = 1;
        for (let i = 0; i < 42; i++) {
          const rx = ((i * 29 + tick * 2.5) % (W + 40)) - 20;
          const ry = (i * 41 + tick * 6.5) % H;
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx - 4, ry + 10);
          ctx.stroke();
        }
      }

      // Subtle corner tint border distinguishing Do Nothing vs Saathi Plan
      ctx.strokeStyle = isSaathi ? "rgba(56,189,248,0.55)" : "rgba(244,63,94,0.45)";
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, W - 2, H - 2);

      if (playing) rafId = requestAnimationFrame(draw);
    };

    draw();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [planObj, dayIdx, activeShocks, selectedStallId, isSaathi, playing, walkers]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current || !planObj) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const gx = ((e.clientX - rect.left) / rect.width) * 100;
    const gy = ((e.clientY - rect.top) / rect.height) * 100;
    let bestId: string | null = null;
    let bestDist = 9;
    for (const st of planObj.stalls) {
      const d = Math.hypot(st.grid_x - gx, st.grid_y - gy);
      if (d < bestDist) {
        bestDist = d;
        bestId = st.id;
      }
    }
    if (bestId) onSelectStall(bestId);
  };

  return (
    <canvas
      ref={canvasRef}
      width={480}
      height={280}
      onClick={handleClick}
      className="h-52 w-full cursor-crosshair rounded-xl lg:h-[clamp(10rem,28vh,16.5rem)]"
      title="Click any pixel-art cart to follow its vitals, habits & decision latency"
    />
  );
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
  const [sideTab, setSideTab] = useState<"inspector" | "notes" | "guide">("inspector");
  const [dayIdx, setDayIdx] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(true);
  const [speed, setSpeed] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(false);
  const [selectedStallId, setSelectedStallId] = useState<string | null>("stall_01");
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

  useEffect(() => {
    if (!playing || !data) return;
    const intervalMs = Math.max(120, Math.round(620 / speed));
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

  const inspectedStall = useMemo(() => {
    if (!selectedStallId || !basePlan || !activePlan) return null;
    const b = basePlan.stalls.find((s: any) => s.id === selectedStallId);
    const a = activePlan.stalls.find((s: any) => s.id === selectedStallId);
    return b && a ? { base: b, active: a } : null;
  }, [selectedStallId, basePlan, activePlan]);

  // Jevolution-style Field Notes log built deterministically from daily series
  const fieldNotes = useMemo(() => {
    if (!basePlan || !activePlan) return [];
    const notes: { day: number; text: string; kind: "shock" | "win" | "loss" }[] = [];
    for (let i = 0; i <= dayIdx; i++) {
      const bd = basePlan.daily_series[i];
      const ad = activePlan.daily_series[i];
      if (!bd || !ad) continue;
      if (i === 0) {
        notes.push({ day: 1, text: `50 stalls seeded across 4 Bengaluru food streets (seed #${data.seed}).`, kind: "win" });
      } else {
        const prevShocks = activePlan.daily_series[i - 1]?.active_shocks || [];
        for (const s of ad.active_shocks || []) {
          if (!prevShocks.includes(s)) {
            notes.push({ day: i + 1, text: `Shock active: ${s.replace("_", " ")} hit the habitat.`, kind: "shock" });
          }
        }
        if (bd.closed > (basePlan.daily_series[i - 1]?.closed || 0) && ad.closed <= (activePlan.daily_series[i - 1]?.closed || 0)) {
          notes.push({
            day: i + 1,
            text: `Do-Nothing closed count rose to ${bd.closed} while ${activePlan.plan.label} held at ${ad.surviving_count}/50 open.`,
            kind: "loss",
          });
        }
      }
    }
    return notes.reverse().slice(0, 8);
  }, [basePlan, activePlan, dayIdx, data]);

  // Cash-Curve Fan Chart geometry
  const chartGeom = useMemo(() => {
    if (!basePlan || !activePlan) return null;
    const W = 560;
    const H = 175;
    const padL = 44;
    const padR = 14;
    const padT = 14;
    const padB = 24;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;
    const days = data.horizon_days || 30;
    const allVals: number[] = [0, data.danger_line_inr || 450];
    for (const pt of basePlan.daily_series) allVals.push(pt.p10_cash_inr, pt.p90_cash_inr);
    for (const pt of activePlan.daily_series) allVals.push(pt.p10_cash_inr, pt.p90_cash_inr);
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

  const renderHabitatCard = (planObj: any, title: string, accentClass: string, isSaathi: boolean) => {
    if (!planObj) return null;
    const dStats = planObj.daily_series[dayIdx];
    const survPct = Math.round(((dStats?.surviving_count ?? 0) / 50) * 100);
    return (
      <div className={CARD}>
        <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
          <div>
            <span className={`text-[11px] font-bold uppercase tracking-wide ${accentClass}`}>{title}</span>
            <div className="mt-1 h-1.5 w-28 overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all duration-300 ${isSaathi ? "bg-emerald-500" : "bg-rose-400"}`}
                style={{ width: `${survPct}%` }}
              />
            </div>
          </div>
          <div className="flex gap-5 text-right">
            <div>
              <p className={LABEL}>Open</p>
              <p className="text-xl font-bold leading-tight text-slate-900">
                {dStats?.surviving_count ?? 0}
                <span className="text-xs font-normal text-slate-400">/50</span>
              </p>
            </div>
            <div>
              <p className={LABEL}>Median cash</p>
              <p className="text-xl font-bold leading-tight text-paytm-navy">{formatINR(dStats?.median_cash_inr)}</p>
            </div>
            <div>
              <p className={LABEL}>Signals</p>
              <p className="text-sm font-bold leading-tight text-slate-700">
                <span className="text-sky-600">{dStats?.signals_sent ?? 0}</span> /{" "}
                <span className="text-rose-500">{dStats?.signals_dropped ?? 0}?</span>
              </p>
            </div>
          </div>
        </div>

        <HabitatCanvas
          planObj={planObj}
          dayIdx={dayIdx}
          activeShocks={activeShocksNow}
          selectedStallId={selectedStallId}
          onSelectStall={(id) => {
            setSelectedStallId(id);
            setSideTab("inspector");
          }}
          isSaathi={isSaathi}
          playing={playing}
        />

        <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
          <div className="flex gap-2.5">
            <span>🟢 {dStats?.healthy}</span>
            <span>🟡 {dStats?.tight}</span>
            <span>🔴 {dStats?.danger}</span>
            <span>✖ {dStats?.closed}</span>
          </div>
          <span>
            Habit {dStats?.avg_habit_pct ?? 50}% · Worst D{planObj.worst_day.day}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3 pb-10 lg:grid lg:h-full lg:grid-cols-[340px_minmax(0,1fr)] lg:gap-3 lg:space-y-0 lg:pb-0">
      {/* LEFT RAIL: Status, Results, Controls, and Jevolution Tabs (Inspector / Field Notes / Guide) */}
      <aside className="space-y-2.5 lg:min-h-0 lg:overflow-y-auto lg:pr-0.5">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
          <span className="flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-amber-800 ring-1 ring-amber-200">
            <AlertTriangle className="h-3 w-3" /> Simulation · not credit
          </span>
          <span className="rounded-full bg-paytm-light px-2 py-0.5 text-paytm-navy">
            {data?.mode === "sample_prerecorded" ? "Sample" : `Live ${data?.compute_ms ?? 0}ms`}
          </span>
          {data && (
            <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">
              <ShieldCheck className="h-3 w-3" /> Validator {data.summary_validator_passed ? "pass" : "check"}
            </span>
          )}
        </div>

        {fallbackNotice && (
          <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs text-sky-900">{fallbackNotice}</div>
        )}

        {/* Results */}
        {data && (
          <div className={`${CARD} space-y-2`}>
            <div className="flex items-end justify-between">
              <div>
                <p className={LABEL}>{activePlan?.plan?.label} · survived</p>
                <p className="text-xs text-slate-400">Do nothing: {basePlan?.survived_out_of_100}/100</p>
              </div>
              <p className="text-3xl font-bold text-emerald-600">
                {activePlan?.survived_out_of_100}
                <span className="text-sm font-normal text-slate-400">/100</span>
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
            <div className="flex items-end justify-between border-t border-slate-100 pt-2">
              <div>
                <p className={LABEL}>Median ending cash</p>
                <p className="text-[11px] text-slate-400">Do nothing: {formatINR(basePlan?.median_ending_cash_inr)}</p>
              </div>
              <p className="text-xl font-bold text-paytm-navy">{formatINR(activePlan?.median_ending_cash_inr)}</p>
            </div>
          </div>
        )}

        {/* Playback + Shocks + Merchant Situation Input */}
        <div className={CARD}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => {
                  if (dayIdx >= 29) setDayIdx(0);
                  setPlaying((p) => !p);
                }}
                className="flex items-center gap-1 rounded-xl bg-paytm-navy px-3 py-1.5 text-xs font-semibold text-white"
              >
                {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {playing ? "Pause" : dayIdx >= 29 ? "Replay" : "Play"}
              </button>
              <button
                onClick={() => setSpeed((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))}
                className="flex items-center gap-1 rounded-xl border border-slate-200 px-2 py-1.5 text-xs font-semibold text-slate-700"
              >
                <FastForward className="h-3.5 w-3.5" /> {speed}x
              </button>
              <span className="font-mono text-xs font-bold text-paytm-navy">D{currentDayNum}/30</span>
            </div>
            <div className="flex items-center gap-1">
              <input
                type="number"
                value={seed}
                onChange={(e) => setSeed(Number(e.target.value) || 42)}
                className="w-12 rounded-lg border border-slate-200 px-1.5 py-1 text-xs"
                title="Seed"
              />
              <button
                onClick={() => runLiveArena(seed, shocks, customShock, true)}
                disabled={loading}
                className="rounded-lg bg-paytm-cyan px-2 py-1 text-xs font-semibold text-paytm-navy"
                title="Re-run live"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <button onClick={loadSampleRun} className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-600">
                Sample
              </button>
            </div>
          </div>

          <input
            type="range"
            min={0}
            max={29}
            value={dayIdx}
            onChange={(e) => {
              setPlaying(false);
              setDayIdx(Number(e.target.value));
            }}
            className="mt-2 w-full accent-paytm-navy"
          />

          <div className="mt-2 flex items-center justify-between gap-2">
            <select
              value={comparePlan}
              onChange={(e) => setComparePlan(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-paytm-navy"
            >
              <option value="saathi_plan">Compare: Saathi plan</option>
              <option value="pay_dues_early">Compare: Pay dues early</option>
              <option value="restock_smaller">Compare: Restock smaller</option>
            </select>
          </div>

          <div className="mt-2.5 flex flex-wrap gap-1 border-t border-slate-100 pt-2.5">
            {SHOCK_BUTTONS.map((sb) => {
              const Icon = sb.icon;
              const active = shocks.some((s) => s.id === sb.id);
              return (
                <button
                  key={sb.id}
                  onClick={() => handleFireShockLive(sb.id, sb.dur)}
                  className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                    active ? `${sb.color} text-white` : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <Icon className="h-3 w-3" /> {sb.label}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleApplyCustomSituation} className="mt-2 flex gap-1.5">
            <input
              type="text"
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              placeholder="Merchant shock (e.g. Oil +₹40, Cylinder)"
              className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
            />
            <button type="submit" disabled={loading} className="rounded-lg bg-paytm-navy px-2.5 py-1 text-xs font-semibold text-white">
              Apply
            </button>
          </form>
        </div>

        {/* Jevolution Sidebar Tabs: Follow Inspector | Field Notes | Field Guide */}
        <div className={CARD}>
          <div className="mb-2.5 flex items-center justify-between border-b border-slate-100 pb-2">
            <div className="flex gap-1">
              {(
                [
                  ["inspector", "Follow Cart"],
                  ["notes", "Field Notes"],
                  ["guide", "Guide"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setSideTab(id)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-bold ${
                    sideTab === id ? "bg-paytm-navy text-white" : "text-slate-500 hover:bg-slate-100"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {sideTab === "inspector" && inspectedStall && (
              <button onClick={() => setSelectedStallId(null)} className="text-slate-400 hover:text-slate-700">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {sideTab === "inspector" && (
            !inspectedStall ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400">
                Click any cart on the habitat canvas to follow it
              </div>
            ) : (
              (() => {
                const bDay = inspectedStall.base.daily_states[dayIdx];
                const aDay = inspectedStall.active.daily_states[dayIdx];
                const saved = inspectedStall.active.survived && !inspectedStall.base.survived;
                return (
                  <div className="space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-bold text-slate-900">{inspectedStall.active.name}</p>
                        <p className="text-[10px] text-slate-400">
                          {inspectedStall.active.zone} · {inspectedStall.active.cohort}
                        </p>
                      </div>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${saved ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                        {saved ? "Saved" : inspectedStall.active.survived ? "Survived" : "Closed"}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-xl bg-slate-50 p-2">
                        <span className={LABEL}>Do nothing · D{currentDayNum}</span>
                        <span className="block text-base font-bold text-rose-600">{formatINR(bDay.cash_inr)}</span>
                      </div>
                      <div className="rounded-xl bg-paytm-light p-2">
                        <span className={LABEL}>Plan · D{currentDayNum}</span>
                        <span className="block text-base font-bold text-paytm-navy">{formatINR(aDay.cash_inr)}</span>
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-[10px] text-slate-400">
                        <span>Action: <b className="text-slate-700">{aDay.action}</b></span>
                        <span>{aDay.decision_source} · {aDay.decision_latency_ms}ms</span>
                      </div>
                      <div className="mt-1.5 space-y-1">
                        {Object.entries(aDay.traits || {}).map(([tr, val]: any) => (
                          <div key={tr} className="flex items-center gap-2">
                            <span className="w-24 truncate text-[10px] text-slate-600">{tr}</span>
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                              <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.round(Number(val) * 100)}%` }} />
                            </div>
                            <span className="w-7 text-right text-[10px] font-semibold text-slate-700">{Math.round(Number(val) * 100)}%</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()
            )
          )}

          {sideTab === "notes" && (
            <div className="max-h-48 space-y-1.5 overflow-y-auto text-[11px]">
              {fieldNotes.map((n, i) => (
                <div key={i} className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-slate-700">
                  <span className="mr-1.5 font-mono font-bold text-paytm-navy">D{n.day}</span>
                  {n.text}
                </div>
              ))}
            </div>
          )}

          {sideTab === "guide" && (
            <div className="space-y-1.5 text-[11px] text-slate-600">
              <p className="flex items-center gap-1.5 font-bold text-slate-800">
                <BookOpen className="h-3.5 w-3.5 text-paytm-navy" /> Habitat Legend
              </p>
              <p><b>!</b> Shock warning · <b>+</b> Buffer tip · <b>&gt;</b> Due action · <b>?</b> Dropped close</p>
              <p><b>Mandi / Gas / Tech Gate:</b> Resource & demand hubs reacting live to shocks.</p>
              <p><b>White reticle:</b> Click any pixel-art cart to follow its cash, habits & decision latency.</p>
            </div>
          )}
        </div>
      </aside>

      {/* RIGHT: Dual Pixel-Art Habitats + 30-Day Cash Trajectory */}
      <section className="space-y-3 lg:flex lg:min-h-0 lg:flex-col lg:gap-3 lg:space-y-0">
        <div className="grid shrink-0 gap-3 lg:grid-cols-2">
          {renderHabitatCard(basePlan, "Habitat A · Do Nothing", "text-rose-500", false)}
          {renderHabitatCard(activePlan, `Habitat B · ${activePlan?.plan?.label || "Saathi Plan"}`, "text-paytm-navy", true)}
        </div>

        <div className="lg:flex lg:min-h-0 lg:flex-1">
          <div className={`${CARD} lg:flex lg:min-h-0 lg:w-full lg:flex-col`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className={LABEL}>Cash over 30 days (p10–p90 fan · median · ₹450 floor)</p>
              <div className="flex gap-3 text-[11px] font-semibold">
                <span className="text-paytm-cyan">━ {activePlan?.plan?.label}</span>
                <span className="text-rose-500">━ Do nothing</span>
                <span className="text-red-600">┄ ₹450</span>
              </div>
            </div>

            {chartGeom && (
              <svg viewBox={`0 0 ${chartGeom.W} ${chartGeom.H}`} className="mt-1.5 h-44 w-full lg:h-auto lg:min-h-0 lg:flex-1">
                {shocks.map((sh) => (
                  <rect
                    key={sh.id}
                    x={chartGeom.xAt(Math.max(0, sh.start_day - 1))}
                    y={chartGeom.padT}
                    width={Math.max(6, chartGeom.xAt(Math.min(29, sh.start_day - 1 + sh.duration_days)) - chartGeom.xAt(Math.max(0, sh.start_day - 1)))}
                    height={chartGeom.innerH}
                    fill="rgba(251, 191, 36, 0.13)"
                  />
                ))}
                <path d={chartGeom.baseFanPath} fill="rgba(244, 63, 94, 0.10)" />
                <path d={chartGeom.activeFanPath} fill="rgba(0, 186, 242, 0.15)" />
                <line x1={chartGeom.padL} y1={chartGeom.dangerY} x2={chartGeom.W - 14} y2={chartGeom.dangerY} stroke="#DC2626" strokeWidth="1.2" strokeDasharray="4,3" />
                <path d={chartGeom.baseMedianPath} fill="none" stroke="#F43F5E" strokeWidth="2.4" />
                <path d={chartGeom.activeMedianPath} fill="none" stroke="#00BAF2" strokeWidth="2.8" />
                <line x1={chartGeom.xAt(dayIdx)} y1={chartGeom.padT} x2={chartGeom.xAt(dayIdx)} y2={chartGeom.padT + chartGeom.innerH} stroke="#002970" strokeWidth="1.5" strokeDasharray="2,2" />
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
