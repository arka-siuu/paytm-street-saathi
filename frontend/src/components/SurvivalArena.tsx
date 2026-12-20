import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  CloudRain,
  Compass,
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

      // 1. Warm Indian Evening Bazaar Terrain (terracotta bazaar blocks + neem trees, NOT generic green forest)
      const TILE = 16;
      for (let ty = 0; ty < H; ty += TILE) {
        for (let tx = 0; tx < W; tx += TILE) {
          const checker = ((tx / TILE) + (ty / TILE)) % 2 === 0;
          ctx.fillStyle = hasRain
            ? checker ? "#1f2430" : "#1b202b"
            : checker ? "#2b2421" : "#26201d";
          ctx.fillRect(tx, ty, TILE, TILE);
        }
      }

      // Warm neem/banyan street trees & terracotta corner planters
      const trees = [
        [22, 14], [116, 14], [360, 14], [456, 14],
        [22, 140], [186, 140], [294, 140], [456, 140],
        [22, 264], [128, 264], [352, 264], [456, 264],
      ];
      for (const [tx, ty] of trees) {
        ctx.fillStyle = "#166534";
        ctx.fillRect(tx - 5, ty - 4, 10, 8);
        ctx.fillStyle = "#22c55e";
        ctx.fillRect(tx - 3, ty - 6, 6, 5);
      }

      // 2. Sandstone Indian Footpaths & Evening Asphalt Food Streets
      const hRoad1 = Math.round(H * 0.26);
      const hRoad2 = Math.round(H * 0.74);
      const vRoad = Math.round(W * 0.50);

      // Warm sandstone curb/footpaths
      ctx.fillStyle = "#4b3b32";
      ctx.fillRect(0, hRoad1 - 16, W, 32);
      ctx.fillRect(0, hRoad2 - 16, W, 32);
      ctx.fillRect(vRoad - 17, 0, 34, H);

      // Asphalt surface
      ctx.fillStyle = hasRain ? "#141d2e" : "#1e2430";
      ctx.fillRect(0, hRoad1 - 10, W, 20);
      ctx.fillRect(0, hRoad2 - 10, W, 20);
      ctx.fillRect(vRoad - 11, 0, 22, H);

      // Yellow Indian road center dashes
      ctx.fillStyle = "rgba(250, 204, 21, 0.45)";
      for (let x = 8; x < W; x += 22) {
        ctx.fillRect(x, hRoad1 - 1, 10, 2);
        ctx.fillRect(x, hRoad2 - 1, 10, 2);
      }
      for (let y = 8; y < H; y += 20) {
        ctx.fillRect(vRoad - 1, y, 2, 9);
      }

      // Warm sodium-vapor streetlamp pools & marigold festival bunting
      for (const lx of [76, 168, 312, 404]) {
        for (const ly of [hRoad1, hRoad2]) {
          ctx.fillStyle = hasFest ? "rgba(251, 146, 60, 0.20)" : "rgba(253, 224, 71, 0.11)";
          ctx.beginPath();
          ctx.arc(lx, ly, 16, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (hasFest) {
        // Marigold & fairy lights strung across the bazaar road!
        for (let fx = 16; fx < W - 16; fx += 14) {
          ctx.fillStyle = fx % 28 === 0 ? "#fb923c" : "#facc15";
          ctx.fillRect(fx, hRoad1 - 13, 4, 3);
          ctx.fillRect(fx, hRoad2 - 13, 4, 3);
        }
      }

      // 3. Real Indian Bazaar Landmarks (KR Market Mandi, Gas Cylinders, Tech Park, Namma Metro)
      const drawHub = (x: number, y: number, w: number, h: number, fill: string, border: string, text: string) => {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = border;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x, y, w, h);
        ctx.fillStyle = "#fffbeb";
        ctx.font = "bold 8px monospace";
        ctx.textAlign = "center";
        ctx.fillText(text, x + w / 2, y + h / 2 + 3);
      };
      drawHub(vRoad - 42, 4, 84, 16, hasPrice ? "#9a3412" : "#78350f", hasPrice ? "#fbbf24" : "#f59e0b", hasPrice ? "KR MANDI +28%" : "KR MARKET MANDI");
      drawHub(vRoad - 38, H - 20, 76, 16, hasCrunch ? "#881337" : "#7f1d1d", hasCrunch ? "#fb7185" : "#ef4444", hasCrunch ? "GAS CRUNCH!" : "GAS CYLINDERS");
      drawHub(6, hRoad1 - 8, 56, 16, hasFest ? "#6b21a8" : "#002970", hasFest ? "#facc15" : "#00baf2", "TECH PARK");
      drawHub(W - 68, hRoad2 - 8, 62, 16, hasFest ? "#6b21a8" : "#14532d", hasFest ? "#facc15" : "#4ade80", "NAMMA METRO");

      // Bengaluru Food-Street Labels
      ctx.fillStyle = "rgba(254,243,199,0.58)";
      ctx.font = "bold 8px monospace";
      ctx.textAlign = "left";
      ctx.fillText("KORAMANGALA CHAAT ST", 8, 13);
      ctx.fillText("INDIRANAGAR TIFFIN", 8, H - 6);
      ctx.textAlign = "right";
      ctx.fillText("HSR TEA & BAJJI", W - 8, 13);
      ctx.fillText("BTM BIRYANI LANE", W - 8, H - 6);

      // 3b. Bengaluru Yellow-Green Auto-Rickshaws cruising smoothly along the asphalt avenues!
      const autos = [
        { y: hRoad1 - 4, speed: 0.75, dir: 1, start: 40 },
        { y: hRoad2 + 3, speed: 0.65, dir: -1, start: 320 },
      ];
      for (const a of autos) {
        const ax = ((a.start + tick * a.speed * a.dir * (hasRain ? 0.55 : 1)) % (W + 40) + (W + 40)) % (W + 40) - 20;
        // Green lower body + yellow hood (iconic Bengaluru auto!)
        ctx.fillStyle = "#15803d";
        ctx.fillRect(Math.round(ax) - 6, a.y - 3, 12, 6);
        ctx.fillStyle = "#facc15";
        ctx.fillRect(Math.round(ax) - 4, a.y - 3, 7, 3);
        // Warm headlight beam
        ctx.fillStyle = "rgba(254, 240, 138, 0.35)";
        ctx.fillRect(a.dir > 0 ? Math.round(ax) + 6 : Math.round(ax) - 12, a.y - 2, 6, 4);
      }

      // 4. Flowing Indian Evening Customers (saffron/blue/white kurtas strolling footpaths)
      const activeWalkers = hasFest ? 28 : hasRain ? 8 : 18;
      const kurtaColors = ["#fde68a", "#93c5fd", "#fca5a5", "#f8fafc", "#fdba74"];
      for (let i = 0; i < activeWalkers; i++) {
        const w = walkers[i];
        const move = (tick * w.speed * (hasRain ? 0.5 : hasFest ? 1.45 : 1.0) * w.dir * 100 + w.offset + 1000) % 100;
        let px = 0;
        let py = 0;
        if (w.lane === 0) {
          px = (move / 100) * W;
          py = hRoad1 + (w.jitter > 0 ? 12 : -12);
        } else if (w.lane === 1) {
          px = (move / 100) * W;
          py = hRoad2 + (w.jitter > 0 ? 12 : -12);
        } else {
          px = vRoad + (w.jitter > 0 ? 13 : -13);
          py = (move / 100) * H;
        }
        ctx.fillStyle = "#fdba74"; // head
        ctx.fillRect(Math.round(px) - 1, Math.round(py) - 3, 2, 2);
        ctx.fillStyle = kurtaColors[i % kurtaColors.length]; // kurta
        ctx.fillRect(Math.round(px) - 1, Math.round(py) - 1, 3, 3);
        if (hasRain) {
          ctx.fillStyle = "#38bdf8"; // rain umbrella
          ctx.fillRect(Math.round(px) - 3, Math.round(py) - 5, 6, 2);
        }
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

        // Pixel-art Indian Thela (wooden cart + wheels + steaming tawa + Paytm QR blue pixel!)
        if (ds.health === "closed") {
          ctx.fillStyle = "#334155";
          ctx.fillRect(cx - 6, cy - 3, 12, 6);
          ctx.strokeStyle = "#ef4444";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(cx - 4, cy - 2);
          ctx.lineTo(cx + 4, cy + 2);
          ctx.moveTo(cx + 4, cy - 2);
          ctx.lineTo(cx - 4, cy + 2);
          ctx.stroke();
        } else {
          // Wooden thela base + two wheels
          ctx.fillStyle = "#92400e";
          ctx.fillRect(cx - 6, cy, 12, 4);
          ctx.fillStyle = "#0f172a";
          ctx.fillRect(cx - 5, cy + 4, 2, 2);
          ctx.fillRect(cx + 3, cy + 4, 2, 2);
          // Canopy awning (emerald/amber/red by cash health)
          ctx.fillStyle = pal.roof;
          ctx.fillRect(cx - 7, cy - 5, 14, 4);
          ctx.fillStyle = "rgba(255,255,255,0.65)";
          ctx.fillRect(cx - 3, cy - 5, 2, 4);
          ctx.fillRect(cx + 2, cy - 5, 2, 4);
          // Warm bulb / steaming tawa + Paytm QR cyan pixel on Saathi carts
          ctx.fillStyle = "#fef08a";
          ctx.fillRect(cx - 2, cy - 1, 3, 2);
          if (isSaathi) {
            ctx.fillStyle = "#00baf2";
            ctx.fillRect(cx + 3, cy - 1, 2, 3);
          }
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
  const [scenarioEvidence, setScenarioEvidence] = useState<any | null>(null);
  const [scenarioProgress, setScenarioProgress] = useState<number>(0);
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

  const runScenarioText = async (rawText: string) => {
    const text = rawText.trim();
    if (!text) return;
    setScenarioProgress(35);
    try {
      const interpreted = await api.interpretShock(text, Math.min(25, Math.max(2, dayIdx + 1)));
      setScenarioProgress(75);
      setScenarioEvidence(interpreted);
      const nextObj = {
        label: interpreted.category,
        start_day: interpreted.start_day,
        duration_days: interpreted.duration_days,
        sales_mult: interpreted.sales_mult,
        cost_mult: interpreted.cost_mult,
        extra_cost_inr: interpreted.extra_cost_inr,
        due_pressure: interpreted.due_pressure,
      };
      setCustomShock(nextObj);
      await runLiveArena(seed, shocks, nextObj, true);
      setScenarioProgress(100);
      setTimeout(() => setScenarioProgress(0), 250);
    } catch {
      setScenarioProgress(0);
    }
  };

  const handleApplyCustomSituation = (e: React.FormEvent) => {
    e.preventDefault();
    runScenarioText(customInput);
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
              placeholder="Any real scenario (rain, family crisis, bandh, oil +₹40)..."
              className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-paytm-navy focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || scenarioProgress > 0}
              className="rounded-lg bg-paytm-navy px-3 py-1.5 text-xs font-bold text-white transition active:scale-95 disabled:opacity-50"
            >
              {scenarioProgress > 0 ? `${scenarioProgress}%` : "Simulate"}
            </button>
          </form>

          {/* Animated Progress Indicator when interpreting & running any custom scenario */}
          {scenarioProgress > 0 && (
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div className="h-full bg-paytm-cyan transition-all duration-150" style={{ width: `${scenarioProgress}%` }} />
            </div>
          )}

          {/* 1-click real-life Indian merchant scenario chips */}
          <div className="mt-1.5 flex flex-wrap gap-1">
            {["Family medical emergency", "BBMP road work", "Gas cylinder empty", "IPL match crowd"].map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => {
                  setCustomInput(ex);
                  runScenarioText(ex);
                }}
                className="rounded-md bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600 ring-1 ring-slate-200 hover:bg-paytm-light hover:text-paytm-navy"
              >
                + {ex}
              </button>
            ))}
          </div>

          {/* Ground-Truth Reality & Evidence Card for ANY entered scenario */}
          {scenarioEvidence && (
            <div className="mt-2 space-y-1.5 rounded-xl border border-sky-200 bg-sky-50/70 p-2.5 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-paytm-navy">{scenarioEvidence.category}</span>
                <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                  D{scenarioEvidence.start_day}–D{scenarioEvidence.start_day + scenarioEvidence.duration_days - 1} · Sales{" "}
                  {Math.round((scenarioEvidence.sales_mult - 1) * 100)}% · Cost +
                  {Math.round((scenarioEvidence.cost_mult - 1) * 100)}%
                  {scenarioEvidence.extra_cost_inr > 0 ? ` · +₹${scenarioEvidence.extra_cost_inr}/d` : ""}
                </span>
              </div>
              <p className="leading-snug text-slate-800">
                <b>Ground-truth reality:</b> {scenarioEvidence.ground_truth_context}
              </p>
              <p className="leading-snug text-slate-600">{scenarioEvidence.evidence_note}</p>
              <p className="text-[10px] font-medium text-amber-900">{scenarioEvidence.honest_limit}</p>
            </div>
          )}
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
                const attrs = inspectedStall.active.attributes;
                const saved = inspectedStall.active.survived && !inspectedStall.base.survived;
                return (
                  <div className="space-y-2 text-xs">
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

                    {/* Stall Object Ground-Truth Attributes */}
                    {attrs && (
                      <div className="flex flex-wrap gap-1 text-[10px] text-slate-500">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5">Start {formatINR(attrs.start_cash_inr)}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5">Base {formatINR(attrs.base_sales_inr)}/d</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5">Rent/Home {formatINR(attrs.fixed_overhead_inr)}/d</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5">Floor {formatINR(attrs.min_operating_cash_inr)}</span>
                      </div>
                    )}

                    {/* Day N Accounting Diff Table (Bina Plan vs Saathi Plan) */}
                    <div className="overflow-hidden rounded-xl border border-slate-100 text-[10px]">
                      <div className="grid grid-cols-3 bg-slate-50 px-2 py-1 font-bold text-slate-500">
                        <span>Day {currentDayNum} Ledger</span>
                        <span className="text-right text-rose-600">Bina Plan</span>
                        <span className="text-right text-paytm-navy">Saathi Plan</span>
                      </div>
                      <div className="divide-y divide-slate-100 px-2">
                        <div className="grid grid-cols-3 py-1">
                          <span className="text-slate-600">Sales</span>
                          <span className="text-right font-mono">{formatINR(bDay.sales_inr)}</span>
                          <span className="text-right font-mono font-bold text-emerald-700">{formatINR(aDay.sales_inr)}</span>
                        </div>
                        <div className="grid grid-cols-3 py-1">
                          <span className="text-slate-600">Mandi Cost</span>
                          <span className="text-right font-mono">−{formatINR(bDay.cost_inr)}</span>
                          <span className="text-right font-mono font-bold text-paytm-navy">−{formatINR(aDay.cost_inr)}</span>
                        </div>
                        <div className="grid grid-cols-3 py-1">
                          <span className="text-slate-600">Rent + Home</span>
                          <span className="text-right font-mono">−{formatINR(bDay.fixed_overhead_inr ?? 650)}</span>
                          <span className="text-right font-mono">−{formatINR(aDay.fixed_overhead_inr ?? 650)}</span>
                        </div>
                        <div className="grid grid-cols-3 py-1">
                          <span className="text-slate-600">Penalties</span>
                          <span className="text-right font-mono text-rose-600">−{formatINR(bDay.penalty_inr ?? 0)}</span>
                          <span className="text-right font-mono text-emerald-700">−{formatINR(aDay.penalty_inr ?? 0)}</span>
                        </div>
                        <div className="grid grid-cols-3 bg-slate-50/70 py-1 font-bold">
                          <span className="text-slate-800">Cash Balance</span>
                          <span className="text-right font-mono text-rose-600">{formatINR(bDay.cash_inr)}</span>
                          <span className="text-right font-mono text-paytm-navy">{formatINR(aDay.cash_inr)}</span>
                        </div>
                      </div>
                    </div>

                    {/* Exact Plain-English Causal Reason for Day N */}
                    <div className="space-y-1 text-[10px]">
                      {bDay.reason_text && (
                        <p className="rounded-lg bg-rose-50 px-2 py-1 text-rose-800">
                          <b>Why Bina Plan lost:</b> {bDay.reason_text}
                        </p>
                      )}
                      {aDay.reason_text && (
                        <p className="rounded-lg bg-sky-50 px-2 py-1 text-paytm-navy">
                          <b>Why Saathi held:</b> {aDay.reason_text}
                        </p>
                      )}
                    </div>

                    <div>
                      <div className="flex justify-between text-[10px] text-slate-400">
                        <span>Habits · D{currentDayNum}</span>
                        <span>{aDay.decision_source} · {aDay.decision_latency_ms}ms</span>
                      </div>
                      <div className="mt-1 space-y-1">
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

      {/* RIGHT: Dual Pixel-Art Habitats + 30-Day Cash Trajectory + Actionable Playbook */}
      <section className="space-y-3 lg:flex lg:min-h-0 lg:flex-col lg:gap-3 lg:space-y-0 lg:overflow-y-auto lg:pr-0.5">
        <div className="grid shrink-0 gap-3 lg:grid-cols-2">
          {renderHabitatCard(basePlan, "Bazaar A · Bina Plan (Do Nothing)", "text-rose-500", false)}
          {renderHabitatCard(activePlan, `Bazaar B · ${activePlan?.plan?.label || "Paytm Street Saathi"}`, "text-paytm-navy", true)}
        </div>

        <div className="grid shrink-0 gap-3 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
          {/* 30-Day Cash Trajectory */}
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

          {/* CAUSAL EXPLAINABILITY PANEL: WHY SAATHI PLAN BEATS DO NOTHING (Rupee-by-Rupee Ground Truth) */}
          {baseDay && activeDay && (() => {
            const salesGain = (activeDay.avg_cum_sales_inr ?? 0) - (baseDay.avg_cum_sales_inr ?? 0);
            const costSaved = (baseDay.avg_cum_cost_inr ?? 0) - (activeDay.avg_cum_cost_inr ?? 0);
            const penSaved = (baseDay.avg_cum_penalty_inr ?? 0) - (activeDay.avg_cum_penalty_inr ?? 0);
            const netAdvantage = (activeDay.median_cash_inr ?? 0) - (baseDay.median_cash_inr ?? 0);
            const maxBar = Math.max(1, Math.abs(salesGain), Math.abs(costSaved), Math.abs(penSaved));
            const drivers = [
              {
                label: "Stockout sales protected",
                why: "Do Nothing loses 16% sales whenever morning cash falls short",
                val: salesGain,
                color: "bg-sky-500",
              },
              {
                label: "Perishable mandi stock saved",
                why: "Saathi gap alert trims perishable buying 18% before shock",
                val: costSaved,
                color: "bg-emerald-500",
              },
              {
                label: "Late gas & drift fees avoided",
                why: "Early ₹250 due pay & close nudge avoid ₹180–₹190 penalties",
                val: penSaved,
                color: "bg-amber-500",
              },
            ];
            return (
              <div className={`${CARD} flex flex-col justify-between`}>
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <p className={LABEL}>Why Saathi Beats Do Nothing · Day {currentDayNum}</p>
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-700">
                      {netAdvantage >= 0 ? "+" : ""}{formatINR(netAdvantage)} median
                    </span>
                  </div>

                  <div className="mt-2.5 space-y-2">
                    {drivers.map((d) => (
                      <div key={d.label} className="text-[11px]">
                        <div className="flex items-center justify-between font-semibold">
                          <span className="text-slate-800">{d.label}</span>
                          <span className={`font-mono font-bold ${d.val >= 0 ? "text-emerald-700" : "text-rose-600"}`}>
                            {d.val >= 0 ? "+" : ""}{formatINR(d.val)}
                          </span>
                        </div>
                        <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${d.color} transition-all duration-300`}
                            style={{ width: `${Math.min(100, Math.round((Math.abs(d.val) / maxBar) * 100))}%` }}
                          />
                        </div>
                        <p className="mt-0.5 text-[10px] text-slate-400">{d.why}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-2 border-t border-slate-100 pt-2 text-[10px] text-slate-500">
                  <b>Ground-truth formula:</b> Cash = Start + Sales − Mandi Stock − <b>₹650/d Rent &amp; Home</b> − Penalties. Buffer reserve today: <b>{formatINR(activeDay.avg_buffer_inr ?? 0)}</b>.
                </div>
              </div>
            );
          })()}
        </div>

        {/* WHAT TO DO NOW: Deterministic Saathi Action Playbook (Tailored to Active Shocks & Custom Scenario) */}
        {data && basePlan && activePlan && baseDay && activeDay && (() => {
          const dangerFloor = data.danger_line_inr || 450;
          const survivalLift = (activePlan.survived_out_of_100 ?? 0) - (basePlan.survived_out_of_100 ?? 0);
          const endingLift = (activePlan.median_ending_cash_inr ?? 0) - (basePlan.median_ending_cash_inr ?? 0);
          const worstBaseDay = basePlan.worst_day?.day ?? 15;
          const avgBufferToday = Math.round(activeDay.avg_buffer_inr ?? 0);
          const dailySetAsideRec = Math.max(100, Math.min(300, Math.round((avgBufferToday / Math.max(1, currentDayNum)) / 25) * 25 || 150));

          // Rank all 4 simulated plans deterministically by survival rate, then median ending cash
          const rankedPlans = Object.entries(data.plans || {})
            .map(([key, p]: [string, any]) => ({
              key,
              label: p?.plan?.label || key,
              survived: p?.survived_out_of_100 ?? 0,
              medianEnd: p?.median_ending_cash_inr ?? 0,
            }))
            .sort((a, b) => (b.survived - a.survived) || (b.medianEnd - a.medianEnd));
          const bestPlan = rankedPlans[0];

          const shockIds = shocks.map((s) => s.id);
          const firstMonsoon = shocks.find((s) => s.id === "monsoon_drop");
          const firstSpike = shocks.find((s) => s.id === "ingredient_spike");
          const firstCrunch = shocks.find((s) => s.id === "credit_crunch");
          const firstFestival = shocks.find((s) => s.id === "festival_rush");

          // Tailored operational recommendation based on exact active shocks / custom scenario
          let shockActionTitle = "Lock daily buffer & split morning mandi buying";
          let shockActionBody = `Keep at least ${formatINR(dangerFloor)} untouched as stall floor. Trim slow-moving perishable prep by 18% whenever daily sales dip.`;

          if (customShock) {
            const cLabel = scenarioEvidence?.category || customShock.label || "Custom shock";
            const cStart = customShock.start_day ?? 4;
            const cEnd = cStart + (customShock.duration_days ?? 4) - 1;
            const salesPct = Math.round(((customShock.sales_mult ?? 1) - 1) * 100);
            const extraCost = customShock.extra_cost_inr ?? 0;
            shockActionTitle = `Prepare for "${cLabel}" (Days ${cStart}–${cEnd})`;
            shockActionBody =
              salesPct < -5
                ? `Projected sales drop (${salesPct}%)${extraCost > 0 ? ` plus +${formatINR(extraCost)}/d cash drain` : ""}: cut perishable mandi purchase 20% before Day ${cStart}, pause non-essential buys, and hold ${formatINR(Math.max(dangerFloor, extraCost * 2))} liquid.`
                : extraCost > 0
                  ? `Extra daily cash drain (+${formatINR(extraCost)}/d): lock ${formatINR(dailySetAsideRec)}/day buffer early and split supplier payments to avoid hitting the ${formatINR(dangerFloor)} shut-down floor.`
                  : `Demand / cost shift detected: pre-check oil & gas stock before Day ${cStart} and keep working cash above ${formatINR(dangerFloor)}.`;
          } else if (shockIds.includes("monsoon_drop") && shockIds.includes("ingredient_spike")) {
            shockActionTitle = `Double-shock defence (Rain D${firstMonsoon?.start_day} + Oil Spike D${firstSpike?.start_day})`;
            shockActionBody = `Cut perishable vegetables & batter by 18% ahead of rain (D${firstMonsoon?.start_day}), then switch to smaller 2-day oil/dry-stock lots during the D${firstSpike?.start_day} mandi price spike.`;
          } else if (shockIds.includes("monsoon_drop")) {
            shockActionTitle = `Monsoon rain playbook (before Day ${firstMonsoon?.start_day})`;
            shockActionBody = `Reduce perishable prep 18–20% on wet days and push higher-margin evening chai/hot snacks to protect cash flow.`;
          } else if (shockIds.includes("ingredient_spike")) {
            shockActionTitle = `Oil & mandi spike playbook (before Day ${firstSpike?.start_day})`;
            shockActionBody = `Avoid bulk cash lockup — split mandi restock into smaller lots and trim low-margin fried batch size until prices settle.`;
          } else if (shockIds.includes("credit_crunch")) {
            shockActionTitle = `Supplier credit crunch playbook (before Day ${firstCrunch?.start_day})`;
            shockActionBody = `Pay ₹250 supplier dues 24h early so gas cylinder & dry-stock supply stays uninterrupted without ₹180–₹190 late fees.`;
          } else if (shockIds.includes("festival_rush")) {
            shockActionTitle = `Festival surge playbook (before Day ${firstFestival?.start_day})`;
            shockActionBody = `Pre-book extra dry stock for rush volume while keeping ${formatINR(dangerFloor)} operating cash untouched for post-festival slowdown.`;
          } else if (shockIds.includes("missed_closes")) {
            shockActionTitle = "Stop silent cash drift (Missed Closes)";
            shockActionBody = "Complete a 30-second voice close every night — 2+ missed nights hide cash leakage and trigger surprise supplier dues.";
          }

          const steps = [
            {
              tag: "1 · Tonight's Cash Rule",
              title: `Set aside ~${formatINR(dailySetAsideRec)}/day above ${formatINR(dangerFloor)} floor`,
              body: `By Day ${currentDayNum}, Saathi stalls hold ${formatINR(avgBufferToday)} average buffer reserve — lifting 30-day survival by ${survivalLift >= 0 ? "+" : ""}${survivalLift}/100 bad months.`,
            },
            {
              tag: "2 · Shock-Specific Move",
              title: shockActionTitle,
              body: shockActionBody,
            },
            {
              tag: "3 · Danger Window Watch",
              title: `Watch Day ${worstBaseDay} — peak cash crunch`,
              body: `Unplanned stalls hit their worst trough on Day ${worstBaseDay}. ${activePlan.plan.label} finishes ${endingLift >= 0 ? "+" : ""}${formatINR(endingLift)} ahead in median cash (${formatINR(activePlan.median_ending_cash_inr)} vs ${formatINR(basePlan.median_ending_cash_inr)}).`,
            },
          ];

          return (
            <div className={`${CARD} shrink-0 border-paytm-cyan/40 bg-gradient-to-br from-white via-white to-sky-50/50`}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div className="flex items-center gap-2">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-paytm-navy text-paytm-cyan">
                    <Compass className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-xs font-extrabold text-paytm-navy">
                      What To Do Now · Saathi Action Playbook
                    </p>
                    <p className="text-[10px] text-slate-500">
                      Concrete merchant actions derived deterministically from this simulation · Not a prediction or credit advice
                    </p>
                  </div>
                </div>

                {/* Best Plan deterministic selector */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {rankedPlans.slice(0, 3).map((rp, i) => {
                    const isBest = i === 0;
                    const isSelected = comparePlan === rp.key;
                    return (
                      <button
                        key={rp.key}
                        type="button"
                        disabled={rp.key === "do_nothing"}
                        onClick={() => rp.key !== "do_nothing" && setComparePlan(rp.key)}
                        className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold transition ${
                          isSelected
                            ? "bg-paytm-navy text-white"
                            : isBest
                              ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-300 hover:bg-emerald-100"
                              : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {isBest && <CheckCircle2 className="h-3 w-3 text-emerald-500" />}
                        {isBest ? `#1 ${rp.label}` : rp.label}: {rp.survived}/100
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-2.5 grid gap-2.5 md:grid-cols-3">
                {steps.map((st) => (
                  <div key={st.tag} className="rounded-xl border border-slate-200/80 bg-white p-3">
                    <p className="text-[10px] font-extrabold uppercase tracking-wide text-paytm-cyan">{st.tag}</p>
                    <p className="mt-0.5 text-xs font-extrabold text-slate-900">{st.title}</p>
                    <p className="mt-1 text-[11px] leading-snug text-slate-600">{st.body}</p>
                  </div>
                ))}
              </div>
              {bestPlan && bestPlan.key !== comparePlan && bestPlan.key !== "do_nothing" && (
                <div className="mt-2 flex items-center justify-between rounded-lg bg-emerald-50 px-3 py-1.5 text-[11px] text-emerald-900">
                  <span>
                    <b>Top-performing plan for this shock mix:</b> {bestPlan.label} ({bestPlan.survived}/100 survived, {formatINR(bestPlan.medianEnd)} median cash).
                  </span>
                  <button
                    type="button"
                    onClick={() => setComparePlan(bestPlan.key)}
                    className="rounded-md bg-emerald-700 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-emerald-800"
                  >
                    Switch to {bestPlan.label}
                  </button>
                </div>
              )}
            </div>
          );
        })()}
      </section>
    </div>
  );
};
