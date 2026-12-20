/** Typed API client for Paytm Street Saathi FastAPI backend. */

const API_BASE = "";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    ...init,
  });
  if (!res.ok) {
    let detail: any = res.statusText;
    try {
      const errBody = await res.json();
      detail = errBody.detail || errBody;
    } catch {
      // ignore
    }
    const err = new Error(typeof detail === "string" ? detail : detail?.message || JSON.stringify(detail));
    (err as any).code = detail?.code;
    (err as any).status = res.status;
    throw err;
  }
  return res.json();
}

export const api = {
  health: () => request<any>("/api/health"),
  listVendors: () => request<any[]>("/api/vendors"),
  vendorSummary: (vendorId: string, role = "owner") =>
    request<any>(`/api/vendors/${vendorId}/summary?role=${encodeURIComponent(role)}`),
  demoClips: () => request<any[]>("/api/demo/clips"),
  resetDemo: () => request<any>("/api/demo/reset", { method: "POST" }),
  toggleAI: (ai_enabled: boolean) =>
    request<any>("/api/settings/ai-toggle?role=ops", {
      method: "POST",
      body: JSON.stringify({ ai_enabled }),
    }),
  updateProvider: (llm_provider: string, stt_provider: string) =>
    request<any>("/api/settings/provider?role=ops", {
      method: "POST",
      body: JSON.stringify({ llm_provider, stt_provider }),
    }),

  providerStats: () => request<any>("/api/ops/providers"),
  modelCard: () => request<any>("/api/ops/models"),
  insights: () => request<any>("/api/insights"),
  setLearningLoop: (enabled: boolean) =>
    request<any>("/api/settings/learning-loop?role=ops", { method: "POST", body: JSON.stringify({ enabled }) }),
  learningReplay: () => request<any>("/api/insights/learning/replay", { method: "POST" }),
  tts: (text: string) => request<any>("/api/tts", { method: "POST", body: JSON.stringify({ text }) }),
  updateIntent: (vendorId: string, intentId: string, status: string) =>
    request<any>(`/api/vendors/${vendorId}/intents/${intentId}`, { method: "POST", body: JSON.stringify({ status }) }),
  ageIntents: (vendorId: string, days = 3) =>
    request<any>(`/api/demo/intents/age?vendor_id=${vendorId}&days=${days}`, { method: "POST" }),
  modelBoard: () => request<any>("/api/ops/model-board"),
  agentsBoard: () => request<any>("/api/agents/board"),
  runAgents: () => request<any>("/api/agents/run", { method: "POST" }),
  setRecommendation: (id: string, status: "done" | "dismissed") =>
    request<any>(`/api/agents/recommendations/${id}`, { method: "POST", body: JSON.stringify({ status }) }),
  forecastCalibration: (vendorId?: string) => request<any>(`/api/ops/forecast-calibration${vendorId ? `?vendor_id=${vendorId}` : ""}`),
  observability: (window = "all") => request<any>(`/api/ops/observability?window=${window}`),
  zoneAnalytics: () => request<any>("/api/analytics/zones"),
  dataSchema: () => request<any[]>("/api/analytics/schema"),
  probeProviders: () => request<any>("/api/ops/providers/probe?role=ops", { method: "POST" }),

  // Consent
  consentScript: (lang: string) => request<any>(`/api/consent/script/${lang}`),
  listConsents: (vendorId: string) => request<any[]>(`/api/vendors/${vendorId}/consents`),
  grantConsent: (vendorId: string, purpose: string, grantee: string, language: string) =>
    request<any>(`/api/vendors/${vendorId}/consents`, {
      method: "POST",
      body: JSON.stringify({ purpose, grantee, language }),
    }),
  revokeConsent: (vendorId: string, consentId: string) =>
    request<any>(`/api/vendors/${vendorId}/consents/${consentId}/revoke`, { method: "POST" }),

  // Closes
  submitVoiceClose: (vendorId: string, body: any) =>
    request<any>(`/api/vendors/${vendorId}/closes`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  transcribe: (vendorId: string, body: any) =>
    request<any>(`/api/vendors/${vendorId}/transcribe`, { method: "POST", body: JSON.stringify(body) }),
  submitAudioClose: (vendorId: string, body: any) =>
    request<any>(`/api/vendors/${vendorId}/closes/audio`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  submitManualClose: (vendorId: string, body: any) =>
    request<any>(`/api/vendors/${vendorId}/closes/manual`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listCloses: (vendorId: string) => request<any[]>(`/api/vendors/${vendorId}/closes`),

  // Soundbox / Settlement webhook simulator
  simulateWebhook: (vendor_id: string, amount_inr: number, txn_count: number) =>
    request<any>("/api/paytm/webhook/settlement", {
      method: "POST",
      body: JSON.stringify({ vendor_id, amount_inr, txn_count }),
    }),

  // Operator Console
  opsTraces: (vendorId?: string) =>
    request<any[]>(vendorId ? `/api/ops/traces?vendor_id=${encodeURIComponent(vendorId)}` : "/api/ops/traces"),
  opsBudget: () => request<any>("/api/ops/budget"),

  // P1 Payments
  listPayments: (vendorId: string) => request<any[]>(`/api/vendors/${vendorId}/payments`),
  proposePayment: (vendorId: string, body: any) =>
    request<any>(`/api/vendors/${vendorId}/payments/propose`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  approvePayment: (vendorId: string, proposalId: string, role = "owner", override_anomaly_hold = false) =>
    request<any>(`/api/vendors/${vendorId}/payments/${proposalId}/approve?role=${role}`, {
      method: "POST",
      body: JSON.stringify({ override_anomaly_hold }),
    }),
  cancelPayment: (vendorId: string, proposalId: string) =>
    request<any>(`/api/vendors/${vendorId}/payments/${proposalId}/cancel`, { method: "POST" }),

  // P1 Partner Inbox
  listOffers: (vendorId: string) => request<any[]>(`/api/vendors/${vendorId}/offers`),
  readPartnerInbox: (partnerId: string, vendorId: string, offerId: string) =>
    request<any>(`/api/partner/${partnerId}/inbox/${vendorId}/${offerId}`),
  partnerAccessLogs: (vendorId: string) => request<any[]>(`/api/partner/access-logs/${vendorId}`),

  // P1 History by voice
  queryHistory: (vendorId: string, question: string, language?: string) =>
    request<any>(`/api/vendors/${vendorId}/history/query`, {
      method: "POST",
      body: JSON.stringify({ question, language }),
    }),

  // P2 Scenario Lab & Live Merchant Survival Arena
  scenarioLab: () => request<any>("/api/scenario-lab"),
  arenaRun: (body: { seed: number; horizon_days: number; plans: string[]; shocks: any[]; custom_shock?: any }) =>
    request<any>("/api/arena/run", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  arenaSample: () => request<any>("/api/arena/sample"),
  interpretShock: (scenario_text: string, start_day = 8) =>
    request<any>("/api/arena/interpret-shock", {
      method: "POST",
      body: JSON.stringify({ scenario_text, start_day }),
    }),
  reportSituation: (vendorId: string, situation_text: string, preset_id?: string) =>
    request<any>(`/api/vendors/${vendorId}/situation`, {
      method: "POST",
      body: JSON.stringify({ situation_text, preset_id }),
    }),
  communityGraph: (vendorId?: string) =>
    request<any>(vendorId ? `/api/community/graph?vendor_id=${encodeURIComponent(vendorId)}` : "/api/community/graph"),
};
