import React, { useCallback, useEffect, useState } from "react";
import { Award, Cpu, Flame, IndianRupee, Network, ShieldCheck, Smartphone, Users } from "lucide-react";
import { api } from "./api";
import { CommunityGraphView } from "./components/CommunityGraphView";
import { ConsentPartnerView } from "./components/ConsentPartnerView";
import { JudgeOverview } from "./components/JudgeOverview";
import { OperatorConsole } from "./components/OperatorConsole";
import { PaymentsView } from "./components/PaymentsView";
import { RolesAndLabView } from "./components/RolesAndLabView";
import { SurvivalArena } from "./components/SurvivalArena";
import { VendorView } from "./components/VendorView";

const TABS = [
  { id: "vendor", label: "Vendor Screen", icon: Smartphone },
  { id: "arena", label: "Survival Arena", icon: Flame },
  { id: "community", label: "Community Graph", icon: Network },
  { id: "ops", label: "Operator Console", icon: Cpu },
  { id: "consent", label: "Consent & Partner", icon: ShieldCheck },
  { id: "payments", label: "Payments", icon: IndianRupee },
  { id: "roles", label: "Roles", icon: Users },
];

export default function App() {
  const [activeTab, setActiveTab] = useState(() => (typeof window !== "undefined" && window.location.hash.slice(1)) || "vendor");
  const [judgeView, setJudgeView] = useState<boolean>(false); // OFF by default: clean functional prototype first!
  const [vendors, setVendors] = useState<any[]>([]);
  const [vendorId, setVendorId] = useState("vendor_ramesh");
  const [summary, setSummary] = useState<any>(null);
  const [health, setHealth] = useState<any>(null);
  const [clips, setClips] = useState<any[]>([]);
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

  const handleOpenFromJudge = (tab: string) => {
    setJudgeView(false);
    setActiveTab(tab);
  };

  const handleSimulateSituation = (customShock: any) => {
    setJudgeView(false);
    setArenaCustomShock(customShock);
    setActiveTab("arena");
  };

  const laptop = judgeView || activeTab !== "vendor";
  const width = laptop ? "max-w-[1680px]" : "max-w-[1460px]";

  return (
    <div className={laptop ? "theme-detect min-h-screen lg:flex lg:h-screen lg:flex-col lg:overflow-hidden" : "min-h-screen bg-slate-100"}>
      {/* Clean Single Header Bar */}
      <header className="sticky top-0 z-20 shrink-0 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className={`mx-auto flex ${width} flex-wrap items-center justify-between gap-2 px-4 ${laptop ? "py-1.5" : "py-2.5"}`}>
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-paytm-navy text-xs font-black text-paytm-cyan">
              SS
            </div>
            <div>
              <h1 className="text-sm font-extrabold text-paytm-navy">Paytm Street Saathi</h1>
              <p className="text-[10px] font-medium text-slate-500">Team Bosonic String Theory</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Highly Visible 2-Min Judge View ON/OFF Toggle (OFF by default so clean prototype loads first) */}
            <button
              onClick={() => setJudgeView((v) => !v)}
              role="switch"
              aria-checked={judgeView}
              className={`flex items-center gap-2.5 rounded-full px-4 py-2 text-sm font-black tracking-tight shadow-md transition active:scale-95 ${
                judgeView
                  ? "bg-paytm-navy text-white ring-2 ring-amber-400 shadow-amber-300/40"
                  : "bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 text-slate-950 ring-2 ring-paytm-navy hover:brightness-105"
              }`}
              title="Open 2-Minute Judge User Story Walkthrough"
            >
              <span className="relative flex h-2.5 w-2.5">
                <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${judgeView ? "bg-amber-300" : "bg-paytm-navy"}`} />
                <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${judgeView ? "bg-amber-400" : "bg-paytm-navy"}`} />
              </span>
              <Award className={`h-4 w-4 ${judgeView ? "text-amber-300" : "text-paytm-navy"}`} />
              <span>{judgeView ? "2-Min Judge Story: ON" : "2-Min Judge View"}</span>
              <span
                className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 transition ${
                  judgeView ? "bg-amber-400 justify-end" : "bg-paytm-navy justify-start"
                }`}
              >
                <span className="h-4 w-4 rounded-full bg-white shadow" />
              </span>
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

        {/* Surface Tabs (hidden only when Judge Overview screen is active) */}
        {!judgeView && (
          <div className={`mx-auto flex ${width} gap-1 overflow-x-auto px-4 ${laptop ? "pb-1.5" : "pb-2"}`}>
            {TABS.map((t) => {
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
            })}
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className={`mx-auto w-full ${width} px-4 ${laptop ? "pb-6 pt-3 lg:min-h-0 lg:flex-1 lg:pb-3" : "pt-5"}`}>
        {judgeView ? (
          <JudgeOverview onOpenFeature={handleOpenFromJudge} />
        ) : (
          <>
            {activeTab === "vendor" && (
              <VendorView
                vendorId={vendorId}
                summary={summary}
                clips={clips}
                onRefresh={refresh}
                onJumpToTab={setActiveTab}
                onSimulateSituation={handleSimulateSituation}
                judgeView={true}
              />
            )}
            {activeTab === "arena" && <SurvivalArena initialCustomShock={arenaCustomShock} />}
            {activeTab === "community" && (
              <div className="lg:h-full lg:overflow-y-auto lg:pr-1">
                <CommunityGraphView vendorId={vendorId} />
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
          </>
        )}
      </main>
    </div>
  );
}
