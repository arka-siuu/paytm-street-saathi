import React, { useCallback, useEffect, useState } from "react";
import { Award, Compass, Cpu, Flame, IndianRupee, Network, ShieldCheck, Smartphone, Users } from "lucide-react";
import { api } from "./api";
import { CommunityGraphView } from "./components/CommunityGraphView";
import { ConsentPartnerView } from "./components/ConsentPartnerView";
import { FieldHeroBanner } from "./components/FieldHeroBanner";
import { GuidedTour, TOUR_STEPS } from "./components/GuidedTour";
import { OperatorConsole } from "./components/OperatorConsole";
import { PaymentsView } from "./components/PaymentsView";
import { RolesAndLabView } from "./components/RolesAndLabView";
import { SurvivalArena } from "./components/SurvivalArena";
import { VendorView } from "./components/VendorView";

const TABS = [
  { id: "vendor", label: "Vendor Phone", icon: Smartphone },
  { id: "arena", label: "Boxing Ring Arena", icon: Flame },
  { id: "community", label: "Community Graph & Field", icon: Network },
  { id: "ops", label: "Operator Console (AI Brain)", icon: Cpu },
  { id: "consent", label: "Consent & Partner", icon: ShieldCheck },
  { id: "payments", label: "Payments", icon: IndianRupee },
  { id: "roles", label: "Roles", icon: Users },
];

const JUDGE_BEATS = [
  { num: "01", time: "0:00–0:30", label: "Voice Close + Shock", tab: "vendor" },
  { num: "02", time: "0:30–1:10", label: "Boxing Ring Arena", tab: "arena" },
  { num: "03", time: "1:10–1:35", label: "Community Graph & Field", tab: "community" },
  { num: "04", time: "1:35–2:00", label: "AI Brain & AI-Off", tab: "ops" },
];

export default function App() {
  const [activeTab, setActiveTab] = useState(() => (typeof window !== "undefined" && window.location.hash.slice(1)) || "vendor");
  const [judgeView, setJudgeView] = useState<boolean>(true);
  const [vendors, setVendors] = useState<any[]>([]);
  const [vendorId, setVendorId] = useState("vendor_ramesh");
  const [summary, setSummary] = useState<any>(null);
  const [health, setHealth] = useState<any>(null);
  const [clips, setClips] = useState<any[]>([]);
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [arenaCustomShock, setArenaCustomShock] = useState<any | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [vList, h, sum, cList] = await Promise.all([
        api.listVendors(),
        api.health(),
        api.vendorSummary(vendorId, "owner"),
        api.demoClips(),
      ]);
      setVendors(vList);
      setHealth(h);
      setSummary(sum);
      setClips(cList);
    } catch {
      // ignore initial boot hiccup
    }
  }, [vendorId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleTourStep = (nextIdx: number) => {
    setJudgeView(true);
    setTourStep(nextIdx);
    const step = TOUR_STEPS[nextIdx];
    if (step) setActiveTab(step.tab);
  };

  const handleToggleJudgeView = () => {
    setJudgeView((prev) => {
      const next = !prev;
      if (!next) {
        // Flipping Judge View OFF switches cleanly to the pure real-vendor phone screen!
        setActiveTab("vendor");
        setTourStep(null);
      }
      return next;
    });
  };

  const handleSimulateSituation = (customShock: any) => {
    setJudgeView(true);
    setArenaCustomShock(customShock);
    setActiveTab("arena");
  };

  const renderTabs = () =>
    TABS.map((t) => {
      const Icon = t.icon;
      const active = activeTab === t.id;
      return (
        <button
          key={t.id}
          onClick={() => setActiveTab(t.id)}
          className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
            active ? "tab-active bg-paytm-navy text-white shadow-sm" : "text-slate-600 hover:bg-white/70"
          }`}
        >
          <Icon className="h-3.5 w-3.5" />
          {t.label}
        </button>
      );
    });

  // Laptop surfaces (everything except the vendor's phone) fill one screen with no page scroll.
  const laptop = judgeView && activeTab !== "vendor";
  const width = laptop ? "max-w-[1680px]" : "max-w-6xl";

  return (
    <div className={laptop ? "theme-detect min-h-screen lg:flex lg:h-screen lg:flex-col lg:overflow-hidden" : "min-h-screen bg-slate-100"}>
      {/* Top Demo Navigation Bar */}
      <header className="sticky top-0 z-20 shrink-0 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className={`mx-auto flex ${width} flex-wrap items-center justify-between gap-2 px-4 ${laptop ? "py-1.5" : "py-2"}`}>
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-paytm-navy text-xs font-black text-paytm-cyan">
              SS
            </div>
            <div>
              <h1 className="text-sm font-extrabold text-paytm-navy">Paytm Street Saathi</h1>
              <p className="text-[10px] font-medium text-slate-500">
                Team Bosonic String Theory · Build for India AI Hackathon
              </p>
            </div>
          </div>

          {/* PROMINENT HIGHLIGHTED 2-MIN JUDGE VIEW ON/OFF TOGGLE + Persona Switcher */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleToggleJudgeView}
              role="switch"
              aria-checked={judgeView}
              className={`group flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-black shadow-md transition-all active:scale-95 ${
                judgeView
                  ? "bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 text-slate-950 ring-2 ring-amber-500/70"
                  : "bg-slate-900 text-white ring-2 ring-paytm-cyan"
              }`}
              title="Toggle between 2-Minute Judge Showcase and Pure Vendor User View"
            >
              <Award className={`h-4 w-4 ${judgeView ? "text-paytm-navy" : "text-amber-300"}`} />
              <span>{judgeView ? "2-Min Judge View: ON" : "Vendor User View (Switch to Judge View)"}</span>
              <span
                className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 transition ${
                  judgeView ? "bg-paytm-navy justify-end" : "bg-slate-600 justify-start"
                }`}
              >
                <span className="h-4 w-4 rounded-full bg-white shadow" />
              </span>
            </button>

            {judgeView && (
              <button
                onClick={() => handleTourStep(0)}
                className="flex items-center gap-1 rounded-lg bg-paytm-light px-2.5 py-1.5 text-xs font-extrabold text-paytm-navy ring-1 ring-paytm-cyan/40 hover:bg-sky-100"
              >
                <Compass className="h-3.5 w-3.5" /> Guided Script
              </button>
            )}

            <select
              value={vendorId}
              onChange={(e) => setVendorId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-paytm-navy"
            >
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.language.toUpperCase()} · {v.stall_type})
                </option>
              ))}
            </select>
            <span
              className={`rounded-full px-2.5 py-1 text-[10px] font-extrabold ${
                health?.ai_enabled ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-700"
              }`}
            >
              AI {health?.ai_enabled ? "ON" : "OFF"}
            </span>
          </div>
        </div>

        {/* 2-MINUTE JUDGE STAGE BEAT BAR (Only when Judge View is ON) */}
        {judgeView && (
          <div className="border-t border-amber-200/70 bg-gradient-to-r from-amber-50 via-sky-50 to-amber-50">
            <div className={`mx-auto flex ${width} flex-wrap items-center justify-between gap-2 px-4 py-1.5`}>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-black uppercase tracking-wider text-paytm-navy">2-Min Pitch Flow:</span>
                {JUDGE_BEATS.map((b) => {
                  const active = activeTab === b.tab;
                  return (
                    <button
                      key={b.num}
                      onClick={() => setActiveTab(b.tab)}
                      className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold transition ${
                        active
                          ? "bg-paytm-navy text-white shadow ring-2 ring-amber-400"
                          : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-sky-100"
                      }`}
                    >
                      <span className={`font-mono text-[10px] ${active ? "text-amber-300" : "text-sky-700"}`}>{b.num}</span>
                      <span>{b.label}</span>
                      <span className={`hidden font-mono text-[9px] sm:inline ${active ? "text-sky-200" : "text-slate-400"}`}>
                        {b.time}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-1 overflow-x-auto">{renderTabs()}</div>
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className={`mx-auto w-full ${width} px-4 ${laptop ? "pb-6 pt-3 lg:min-h-0 lg:flex-1 lg:pb-3" : "pt-4"}`}>
        {/* HERO HIGHLIGHT: Real Bengaluru Field Photos & Merchant Suggestions (shown prominently on Vendor tab in Judge View!) */}
        {judgeView && activeTab === "vendor" && <FieldHeroBanner onJumpToTab={setActiveTab} />}

        {/* Pure User View subtle cue when Judge View is OFF */}
        {!judgeView && (
          <div className="mx-auto mb-3 flex max-w-md items-center justify-between rounded-xl bg-white px-3.5 py-2 text-xs shadow-sm ring-1 ring-slate-200">
            <span className="font-bold text-slate-700">Pure Street-Vendor Phone View (Zero Demo Clutter)</span>
            <button onClick={handleToggleJudgeView} className="font-extrabold text-paytm-navy underline">
              Judge View →
            </button>
          </div>
        )}

        {activeTab === "vendor" && (
          <VendorView
            vendorId={vendorId}
            summary={summary}
            clips={clips}
            onRefresh={refresh}
            onJumpToTab={setActiveTab}
            onSimulateSituation={handleSimulateSituation}
            judgeView={judgeView}
          />
        )}
        {judgeView && activeTab === "arena" && <SurvivalArena initialCustomShock={arenaCustomShock} />}
        {judgeView && activeTab === "community" && (
          <div className="lg:h-full lg:overflow-y-auto lg:pr-1">
            <CommunityGraphView vendorId={vendorId} onJumpToTab={setActiveTab} />
          </div>
        )}
        {judgeView && activeTab === "ops" && (
          <OperatorConsole vendorId={vendorId} health={health} summary={summary} onRefresh={refresh} onSelectVendor={setVendorId} />
        )}
        {judgeView && ["consent", "payments", "roles"].includes(activeTab) && (
          <div className="lg:h-full lg:overflow-y-auto lg:pr-1">
            {activeTab === "consent" && (
              <ConsentPartnerView
                vendorId={vendorId}
                vendorLanguage={summary?.vendor?.language || "hi"}
                onRefresh={refresh}
              />
            )}
            {activeTab === "payments" && (
              <PaymentsView
                vendorId={vendorId}
                counterparties={summary?.counterparties || []}
                onRefresh={refresh}
              />
            )}
            {activeTab === "roles" && <RolesAndLabView vendorId={vendorId} />}
          </div>
        )}
      </main>

      {tourStep !== null && (
        <GuidedTour
          stepIdx={tourStep}
          onStepChange={handleTourStep}
          onClose={() => setTourStep(null)}
        />
      )}
    </div>
  );
}
