import React, { useCallback, useEffect, useState } from "react";
import { Compass, Cpu, Flame, IndianRupee, Network, ShieldCheck, Smartphone, Users } from "lucide-react";
import { api } from "./api";
import { CommunityGraphView } from "./components/CommunityGraphView";
import { ConsentPartnerView } from "./components/ConsentPartnerView";
import { GuidedTour, TOUR_STEPS } from "./components/GuidedTour";
import { OperatorConsole } from "./components/OperatorConsole";
import { PaymentsView } from "./components/PaymentsView";
import { RolesAndLabView } from "./components/RolesAndLabView";
import { SurvivalArena } from "./components/SurvivalArena";
import { VendorView } from "./components/VendorView";

const TABS = [
  { id: "vendor", label: "Vendor Screen", icon: Smartphone },
  { id: "arena", label: "Survival Arena (50 Carts)", icon: Flame },
  { id: "community", label: "Community Graph & Field", icon: Network },
  { id: "ops", label: "Operator Console (AI Brain)", icon: Cpu },
  { id: "consent", label: "Consent & Partner", icon: ShieldCheck },
  { id: "payments", label: "Payments", icon: IndianRupee },
  { id: "roles", label: "Roles", icon: Users },
];

export default function App() {
  const [activeTab, setActiveTab] = useState(() => (typeof window !== "undefined" && window.location.hash.slice(1)) || "vendor");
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
    setTourStep(nextIdx);
    const step = TOUR_STEPS[nextIdx];
    if (step) setActiveTab(step.tab);
  };

  const handleSimulateSituation = (customShock: any) => {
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
  const laptop = activeTab !== "vendor";
  const width = laptop ? "max-w-[1680px]" : "max-w-6xl";

  return (
    <div className={laptop ? "theme-detect min-h-screen lg:flex lg:h-screen lg:flex-col lg:overflow-hidden" : "min-h-screen bg-slate-100"}>
      {/* Top Demo Navigation Bar */}
      <header className="sticky top-0 z-20 shrink-0 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className={`mx-auto flex ${width} flex-wrap items-center justify-between gap-2 px-4 ${laptop ? "py-1.5" : "py-2.5"}`}>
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

          {/* Persona Switcher + 2-Min Judge Tour */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => handleTourStep(0)}
              className="flex items-center gap-1 rounded-lg bg-paytm-light px-2.5 py-1.5 text-xs font-extrabold text-paytm-navy ring-1 ring-paytm-cyan/40 hover:bg-sky-100"
            >
              <Compass className="h-3.5 w-3.5" /> 2-Min Judge Tour
            </button>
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

        {/* Surface Tabs */}
        <div className={`mx-auto flex ${width} gap-1 overflow-x-auto px-4 ${laptop ? "pb-1.5" : "pb-2"}`}>{renderTabs()}</div>
      </header>

      {/* Main Content */}
      <main className={`mx-auto w-full ${width} px-4 ${laptop ? "pb-6 pt-3 lg:min-h-0 lg:flex-1 lg:pb-3" : "pt-5"}`}>
        {activeTab === "vendor" && (
          <VendorView
            vendorId={vendorId}
            summary={summary}
            clips={clips}
            onRefresh={refresh}
            onJumpToTab={setActiveTab}
            onSimulateSituation={handleSimulateSituation}
          />
        )}
        {activeTab === "arena" && <SurvivalArena initialCustomShock={arenaCustomShock} />}
        {activeTab === "community" && (
          <div className="lg:h-full lg:overflow-y-auto lg:pr-1">
            <CommunityGraphView vendorId={vendorId} onJumpToTab={setActiveTab} />
          </div>
        )}
        {activeTab === "ops" && (
          <OperatorConsole vendorId={vendorId} health={health} summary={summary} onRefresh={refresh} onSelectVendor={setVendorId} />
        )}
        {["consent", "payments", "roles"].includes(activeTab) && (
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
