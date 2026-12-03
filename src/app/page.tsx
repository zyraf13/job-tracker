"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
  Banknote,
  Bot,
  Braces,
  Briefcase,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Columns3,
  Copy,
  MapPin,
  Moon,
  Plus,
  PlusCircle,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Sun,
  Table2,
  TrendingUp,
  X,
  Zap,
} from "lucide-react";

type Status = "applied" | "screening" | "interview" | "offer" | "rejected" | "withdrawn";

type App = {
  id: string;
  company: string;
  role: string;
  status: Status;
  source: string | null;
  job_url: string | null;
  applied_date: string;
  deadline: string | null;
  salary_range: string | null;
  location: string | null;
  notes: string | null;
  raw_input: string | null;
  confidence: number | null;
  created_at: string;
  updated_at: string;
};

type Event = { id: string; type: string; note: string | null; created_at: string };
type ChatLine = { who: "YOU" | "BOT"; text: string; tone?: "ok" | "info" };

const COLUMNS: { id: Status; label: string; dot: string }[] = [
  { id: "applied", label: "Applied", dot: "bg-slate-400" },
  { id: "screening", label: "Screening", dot: "bg-sky-400" },
  { id: "interview", label: "Interview", dot: "bg-purple-400" },
  { id: "offer", label: "Offer", dot: "bg-emerald-400" },
  { id: "rejected", label: "Rejected", dot: "bg-rose-400" },
];

const SOURCES = ["ALL", "Telegram Bot", "JobStreet", "Glints", "manual"];

const SAMPLE = {
  ryvo: "Fwd email Ryvo: posisi AI Developer remote Rp 100.000/jam lanjut screening, kirim portofolio ke aidev@ryvo.co",
  new_job:
    "Baru lamar posisi AI Automation Engineer di GoTo Financial via LinkedIn, gaji Rp 18.000.000, lokasi Jakarta Hybrid",
  update: "Update lamaran Ryvo naik ke tahap interview teknis besok jam 10 pagi lewat Google Meet",
};

const money = (v: string | null) => v || "Not disclosed";
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const pct = (v: number | null) => `${Math.round((v ?? 0) * 100)}%`;
const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });

export default function Home() {
  const [apps, setApps] = useState<App[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [dark, setDark] = useState(true);
  const [showSim, setShowSim] = useState(true);
  const [view, setView] = useState<"kanban" | "table">("kanban");
  const [source, setSource] = useState("ALL");
  const [query, setQuery] = useState("");
  const [input, setInput] = useState("");
  const [chat, setChat] = useState<ChatLine[]>([
    {
      who: "BOT",
      text: 'Halo Salman! Kirim atau forward teks lowongan, balasan email HR, atau update status (misal: "Ryvo lanjut interview besok jam 10"). Saya ekstrak ke JSON dan sinkron ke Kanban.',
    },
  ]);
  const [llmJson, setLlmJson] = useState<Record<string, unknown> | null>(null);
  const [llmBadge, setLlmBadge] = useState<{ text: string; ok: boolean }>({
    text: "ready",
    ok: true,
  });
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<"summary" | "json" | "aiprep">("summary");
  const [events, setEvents] = useState<Event[]>([]);
  const [aiText, setAiText] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const chatRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/applications", { cache: "no-store" });
    const data = await res.json();
    setApps(data.applications ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  useEffect(() => {
    if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight;
  }, [chat]);

  const flash = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  }, []);

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    return apps.filter((a) => {
      const srcOk = source === "ALL" || a.source === source;
      const qOk =
        !q || a.company.toLowerCase().includes(q) || a.role.toLowerCase().includes(q);
      return srcOk && qOk;
    });
  }, [apps, source, query]);

  const stats = useMemo(() => {
    const total = apps.length;
    const active = apps.filter((a) => ["applied", "screening", "interview"].includes(a.status)).length;
    const progress = apps.filter((a) => ["screening", "interview", "offer"].includes(a.status)).length;
    const responded = apps.filter((a) => a.status !== "applied").length;
    return { total, active, progress, rate: total ? Math.round((responded / total) * 100) : 0 };
  }, [apps]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    setChat((c) => [...c, { who: "YOU", text }]);
    setInput("");
    setBusy(true);
    setLlmBadge({ text: "parsing…", ok: false });

    try {
      const res = await fetch("/api/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLlmBadge({ text: "error", ok: false });
        setChat((c) => [...c, { who: "BOT", text: `⚠️ ${data.error ?? "gagal"}` }]);
        setBusy(false);
        return;
      }
      setLlmJson(data.json);
      setLlmBadge({ text: `${data.mode} · ${data.ms}ms`, ok: true });
      setHighlight(data.app.id);
      setChat((c) => [
        ...c,
        {
          who: "BOT",
          text:
            data.action === "upsert_status_update"
              ? `Upsert berhasil! ${data.app.company} (${data.app.role}) → ${data.app.status.toUpperCase()} via tool call.`
              : `${data.action === "create_application" ? "Tersimpan" : "Diperbarui"}! ${data.app.company} — ${data.app.role} masuk kolom ${data.app.status.toUpperCase()} (confidence ${pct(data.app.confidence)}).`,
          tone: data.action === "upsert_status_update" ? "ok" : "info",
        },
      ]);
      flash(
        data.action === "upsert_status_update"
          ? `Status ${data.app.company} → ${cap(data.app.status)}`
          : `Lamaran ${data.app.company} tersimpan`,
      );
      await load();
    } catch (err) {
      setLlmBadge({ text: "error", ok: false });
      setChat((c) => [...c, { who: "BOT", text: `⚠️ ${String(err)}` }]);
    }
    setBusy(false);
  }

  async function move(id: string, status: Status) {
    setBusy(true);
    await fetch("/api/applications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    await load();
    const a = apps.find((x) => x.id === id);
    flash(`${a?.company ?? "Kartu"} → ${cap(status)}`);
    setBusy(false);
  }

  async function runAi(id: string, kind: "interview" | "followup") {
    setBusy(true);
    setAiText("…");
    const res = await fetch("/api/applications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, kind }),
    });
    const data = await res.json();
    setAiText(data.text ?? data.error ?? "(gagal)");
    setBusy(false);
  }

  async function openDetail(id: string) {
    setSelected(id);
    setTab("summary");
    setAiText(null);
    const res = await fetch(`/api/events?id=${id}`, { cache: "no-store" });
    const data = await res.json();
    setEvents(data.events ?? []);
  }

  async function addManual(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    const res = await fetch("/api/applications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        company: f.get("company"),
        role: f.get("role"),
        status: f.get("status"),
        source: f.get("source"),
        salary_range: f.get("salary") || null,
        location: f.get("location") || null,
        notes: f.get("notes") || null,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setHighlight(data.app.id);
      flash(`Lamaran ${data.app.company} ditambahkan`);
      setAddOpen(false);
      await load();
    } else {
      flash(data.error ?? "Gagal menambah");
    }
    setBusy(false);
  }

  const active = apps.find((a) => a.id === selected) ?? null;

  return (
    <div>
      {/* Toasts */}
      <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {toast && (
          <div className="pointer-events-auto flex items-center gap-2.5 bg-slate-900 dark:bg-slate-800 text-white border border-yellow-400/50 px-4 py-3 rounded-xl shadow-xl text-xs font-medium">
            <span className="w-2 h-2 rounded-full bg-yellow-400 shrink-0" />
            <span>{toast}</span>
          </div>
        )}
      </div>

      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0F172A]/90 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-yellow-400 text-slate-950 flex items-center justify-center shadow-sm shadow-yellow-400/20">
              <Bot className="w-5 h-5 stroke-[2.25]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-display font-bold text-lg tracking-tight text-slate-900 dark:text-white">
                  JobPulse AI
                </span>
                <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Telegram + LLM Sync
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 hidden md:block">
                Forward email/lowongan ke Telegram → Structured JSON → Kanban Real-Time
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <button
              onClick={() => setShowSim((v) => !v)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-yellow-400 hover:bg-yellow-300 text-slate-950 shadow-sm transition active:scale-[0.98]"
            >
              <Send className="w-4 h-4" />
              <span>Demo Bot Telegram</span>
            </button>
            <button
              onClick={() => setAddOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Tambah Manual</span>
            </button>
            <button
              onClick={() => setDark((v) => !v)}
              aria-label="Toggle tema"
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition"
            >
              {dark ? <Sun className="w-4 h-4 text-yellow-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Simulator */}
        {showSim && (
          <section className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#1E293B] shadow-lg shadow-slate-950/5 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/50 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs">
                <span className="font-display font-bold uppercase tracking-wider text-yellow-600 dark:text-yellow-400 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" /> Cara Kerja Sistem:
                </span>
                {[
                  ["1", "Paste / Forward ke Telegram", "bg-sky-500/20 text-sky-500"],
                  ["2", "LLM Structured JSON + Upsert", "bg-purple-500/20 text-purple-400"],
                  ["3", "Kanban & AI Prep Terbarui", "bg-emerald-500/20 text-emerald-400"],
                ].map(([n, label, cls], i) => (
                  <div key={n} className="flex items-center gap-2">
                    {i > 0 && <ArrowRight className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />}
                    <div className="flex items-center gap-2 bg-white dark:bg-slate-800 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
                      <span
                        className={`w-5 h-5 rounded-full font-bold flex items-center justify-center text-[11px] ${cls}`}
                      >
                        {n}
                      </span>
                      <span className="font-medium">{label}</span>
                    </div>
                  </div>
                ))}
              </div>
              <button
                onClick={() => setShowSim(false)}
                className="self-end lg:self-auto text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white inline-flex items-center gap-1"
              >
                <span>Sembunyikan Simulator</span>
                <ChevronUp className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-700/80">
              {/* Chat */}
              <div className="lg:col-span-7 p-5 flex flex-col justify-between space-y-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-sky-500 text-white flex items-center justify-center">
                    <Send className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      @JobPulseTrackerBot
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500 border border-emerald-500/20">
                        LLM LIVE
                      </span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Klik contoh di bawah atau ketik pembaruan lamaran dengan bahasa santai
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ["ryvo", "Contoh 1: Forward Email Ryvo (AI Dev)", "sky", Zap],
                      ["new_job", "Contoh 2: Lamar Baru (GoTo AI Engineer)", "purple", PlusCircle],
                      ["update", "Contoh 3: Update Status ke Interview", "emerald", RefreshCw],
                    ] as const
                  ).map(([key, label, tone, Icon]) => (
                    <button
                      key={key}
                      onClick={() => setInput(SAMPLE[key])}
                      className={`text-xs px-3 py-1.5 rounded-lg font-medium transition flex items-center gap-1.5 border bg-${tone}-500/10 hover:bg-${tone}-500/20 text-${tone}-600 dark:text-${tone}-300 border-${tone}-500/25`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {label}
                    </button>
                  ))}
                </div>

                <div
                  ref={chatRef}
                  className="bg-slate-100/80 dark:bg-slate-900/80 rounded-xl p-3.5 space-y-2.5 max-h-44 overflow-y-auto border border-slate-200/80 dark:border-slate-800 text-xs"
                >
                  {chat.map((line, i) => (
                    <div
                      key={i}
                      className={`flex items-start gap-2.5 ${line.who === "YOU" ? "justify-end" : ""}`}
                    >
                      {line.who === "BOT" ? (
                        <>
                          <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-400 font-mono text-[10px] shrink-0 mt-0.5">
                            BOT
                          </span>
                          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{line.text}</p>
                        </>
                      ) : (
                        <>
                          <div className="bg-yellow-400/15 border border-yellow-400/30 text-slate-800 dark:text-slate-100 rounded-xl px-3 py-1.5 max-w-[85%]">
                            {line.text}
                          </div>
                          <span className="px-1.5 py-0.5 rounded bg-yellow-400 text-slate-950 font-mono text-[10px] font-bold shrink-0 mt-0.5">
                            YOU
                          </span>
                        </>
                      )}
                    </div>
                  ))}
                </div>

                <form onSubmit={submit} className="flex flex-col sm:flex-row gap-2">
                  <input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Contoh: Baru lamar posisi AI Automation Engineer di Tokopedia via LinkedIn, remote, gaji 18jt..."
                    className="flex-1 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-xs sm:text-sm focus:outline-none focus:border-yellow-400 text-slate-900 dark:text-white placeholder:text-slate-400"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-yellow-400 hover:bg-yellow-300 disabled:opacity-50 text-slate-950 font-semibold text-xs sm:text-sm shadow-sm transition shrink-0"
                  >
                    <Send className="w-4 h-4" />
                    <span>{busy ? "Memproses…" : "Kirim ke Bot"}</span>
                  </button>
                </form>
              </div>

              {/* JSON preview */}
              <div className="lg:col-span-5 p-5 bg-slate-900 text-slate-100 flex flex-col justify-between space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Braces className="w-4 h-4 text-yellow-400" />
                    <span className="font-mono text-xs font-semibold text-slate-200">
                      LLM Structured Output (JSON Schema)
                    </span>
                  </div>
                  <span
                    className={`font-mono text-[11px] px-2 py-0.5 rounded border ${
                      llmBadge.ok
                        ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                        : "bg-yellow-400/20 text-yellow-400 border-yellow-400/30"
                    }`}
                  >
                    {llmBadge.text}
                  </span>
                </div>
                <pre className="font-mono text-[11px] leading-relaxed bg-slate-950/90 border border-slate-800 rounded-xl p-3.5 overflow-x-auto text-sky-300 max-h-56">
                  {llmJson
                    ? JSON.stringify(llmJson, null, 2)
                    : `{\n  "action": "waiting_for_input",\n  "hint": "Kirim pesan di kiri untuk melihat output LLM asli"\n}`}
                </pre>
                <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    Anti-halusinasi aktif (strict enum & upsert)
                  </span>
                  <span className="font-mono text-slate-500">Store: {apps.length} rows</span>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* KPI */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[
            ["Total Lamaran", stats.total, "tercatat", Briefcase, "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300", "text-emerald-500"],
            ["Aktif Diproses", stats.active, "pipeline aktif", Activity, "bg-sky-500/10 text-sky-500", "text-sky-500"],
            ["Screening & Interview", stats.progress, "tahap lanjut", CalendarCheck, "bg-purple-500/10 text-purple-400", "text-purple-400"],
            ["Response Rate", `${stats.rate}%`, "direspons HR", TrendingUp, "bg-yellow-400/15 text-yellow-500", "text-slate-400"],
          ].map(([label, value, sub, Icon, iconCls, subCls]) => (
            <div
              key={String(label)}
              className="rounded-2xl p-4 sm:p-5 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700/80 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{String(label)}</span>
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${iconCls as string}`}>
                  {/* @ts-expect-error lucide component from tuple */}
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
                  {String(value)}
                </span>
                <span className={`text-xs font-medium ${subCls as string}`}>{String(sub)}</span>
              </div>
            </div>
          ))}
        </section>

        {/* Filters + view switch */}
        <section className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white dark:bg-[#1E293B] p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700/80">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari perusahaan atau posisi..."
                className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm focus:outline-none focus:border-yellow-400"
              />
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
              {SOURCES.map((s) => (
                <button
                  key={s}
                  onClick={() => setSource(s)}
                  className={`px-3 py-1.5 rounded-lg text-xs transition whitespace-nowrap ${
                    source === s
                      ? "font-semibold bg-yellow-400 text-slate-950"
                      : "font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  {s === "ALL" ? "Semua" : s}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5 self-end md:self-auto bg-slate-100 dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-800">
            <button
              onClick={() => setView("kanban")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs ${
                view === "kanban"
                  ? "font-semibold bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm"
                  : "font-medium text-slate-500 dark:text-slate-400"
              }`}
            >
              <Columns3 className="w-3.5 h-3.5 text-yellow-500" /> Kanban
            </button>
            <button
              onClick={() => setView("table")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs ${
                view === "table"
                  ? "font-semibold bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm"
                  : "font-medium text-slate-500 dark:text-slate-400"
              }`}
            >
              <Table2 className="w-3.5 h-3.5" /> Tabel Ringkas
            </button>
          </div>
        </section>

        {loading ? (
          <p className="text-slate-500 text-sm">Memuat…</p>
        ) : view === "kanban" ? (
          <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 items-start">
            {COLUMNS.map((col) => {
              const rows = filtered.filter((a) => a.status === col.id);
              return (
                <div
                  key={col.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.currentTarget.classList.add("kanban-col-drag-over");
                  }}
                  onDragLeave={(e) => e.currentTarget.classList.remove("kanban-col-drag-over")}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.currentTarget.classList.remove("kanban-col-drag-over");
                    const id = e.dataTransfer.getData("text/plain");
                    if (id) move(id, col.id);
                  }}
                  className="rounded-2xl bg-slate-100/80 dark:bg-[#1E293B]/75 border border-slate-200 dark:border-slate-800 p-3.5 min-h-[420px] flex flex-col gap-3 transition-colors"
                >
                  <div className="flex items-center justify-between px-1">
                    <div className="flex items-center gap-2">
                      <span className={`w-2.5 h-2.5 rounded-full ${col.dot}`} />
                      <h3 className="font-display font-bold text-xs uppercase tracking-wider text-slate-700 dark:text-slate-200">
                        {col.label}
                      </h3>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                      {rows.length}
                    </span>
                  </div>

                  <div className="space-y-3 flex-1">
                    {rows.length === 0 && (
                      <div className="h-28 rounded-xl border border-dashed border-slate-300 dark:border-slate-700/80 flex items-center justify-center text-center p-4">
                        <span className="text-xs text-slate-400">Seret kartu ke sini</span>
                      </div>
                    )}
                    {rows.map((a) => {
                      const isTg = a.source === "Telegram Bot";
                      const idx = COLUMNS.findIndex((c) => c.id === a.status);
                      return (
                        <div
                          key={a.id}
                          draggable
                          onDragStart={(e) => e.dataTransfer.setData("text/plain", a.id)}
                          className={`group rounded-xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700/90 p-3.5 shadow-sm hover:border-yellow-400/80 transition cursor-grab active:cursor-grabbing space-y-3 ${
                            highlight === a.id ? "highlight-new-card" : ""
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                                {a.company}
                              </span>
                              <h4 className="font-display font-bold text-sm text-slate-900 dark:text-white leading-snug mt-0.5">
                                {a.role}
                              </h4>
                            </div>
                            <span
                              className={`shrink-0 font-mono text-[10px] px-1.5 py-0.5 rounded ${
                                isTg
                                  ? "bg-sky-500/15 text-sky-400 border border-sky-500/25"
                                  : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                              }`}
                            >
                              {isTg ? `AI ${pct(a.confidence)}` : a.source || "manual"}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800/90">
                              <Banknote className="w-3 h-3 text-emerald-400" />
                              {money(a.salary_range)}
                            </span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800/90">
                              <MapPin className="w-3 h-3 text-sky-400" />
                              {a.location || "—"}
                            </span>
                          </div>

                          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                            <button
                              onClick={() => openDetail(a.id)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-yellow-600 dark:text-yellow-400 hover:underline"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              Detail & AI Prep
                            </button>
                            <div className="flex items-center gap-1">
                              {idx > 0 && (
                                <button
                                  onClick={() => move(a.id, COLUMNS[idx - 1].id)}
                                  title={`Pindah ke ${COLUMNS[idx - 1].label}`}
                                  className="p-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300"
                                >
                                  <ChevronLeft className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {idx < COLUMNS.length - 1 && (
                                <button
                                  onClick={() => move(a.id, COLUMNS[idx + 1].id)}
                                  title={`Pindah ke ${COLUMNS[idx + 1].label}`}
                                  className="p-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-yellow-400 hover:text-slate-950 text-slate-500 dark:text-slate-300 transition"
                                >
                                  <ChevronRight className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </section>
        ) : (
          <section className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#1E293B] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/50">
                    <th className="py-3.5 px-4">Perusahaan & Posisi</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4">Kompensasi / Lokasi</th>
                    <th className="py-3.5 px-4">Sumber & AI Score</th>
                    <th className="py-3.5 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-700/70 text-xs sm:text-sm">
                  {filtered.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900 dark:text-white">{a.role}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">{a.company}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold uppercase tracking-wide bg-sky-500/15 text-sky-500">
                          {a.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        <div className="font-medium">{money(a.salary_range)}</div>
                        <div className="text-slate-400">{a.location || "—"}</div>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs">
                        {a.source || "manual"} · <span className="text-emerald-400">{pct(a.confidence)}</span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          onClick={() => openDetail(a.id)}
                          className="px-3 py-1.5 rounded-lg bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-semibold text-xs"
                        >
                          Buka Detail
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500 text-xs">
                        Belum ada lamaran.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>

      {/* Drawer */}
      {active && (
        <>
          <div
            onClick={() => setSelected(null)}
            className="fixed inset-0 bg-slate-950/60 z-40"
          />
          <aside className="fixed top-0 right-0 h-full w-full max-w-xl bg-white dark:bg-[#0F172A] border-l border-slate-200 dark:border-slate-800 z-50 flex flex-col shadow-2xl">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 bg-slate-50/70 dark:bg-[#1E293B]/60">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-sky-500/15 text-sky-500 border border-sky-500/20">
                    {active.source || "manual"}
                  </span>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/20">
                    AI {pct(active.confidence)}
                  </span>
                </div>
                <h2 className="font-display font-bold text-lg sm:text-xl text-slate-900 dark:text-white mt-1.5">
                  {active.role}
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 font-medium">
                  {active.company} · {active.location || "—"}
                </p>
              </div>
              <button
                onClick={() => setSelected(null)}
                className="p-2 rounded-xl bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Status Lamaran:
              </label>
              <select
                value={active.status}
                onChange={(e) => {
                  move(active.id, e.target.value as Status);
                  setApps((prev) =>
                    prev.map((x) => (x.id === active.id ? { ...x, status: e.target.value as Status } : x)),
                  );
                }}
                className="rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-yellow-400"
              >
                {[...COLUMNS.map((c) => c.id), "withdrawn"].map((s) => (
                  <option key={s} value={s}>
                    {cap(s)}
                  </option>
                ))}
              </select>
            </div>

            <div className="px-6 border-b border-slate-200 dark:border-slate-800 flex gap-4 text-xs font-semibold">
              {(
                [
                  ["summary", "Ringkasan & Timeline"],
                  ["json", "Raw Input vs JSON"],
                  ["aiprep", "AI Interview & Follow-Up"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setTab(key)}
                  className={`py-3 border-b-2 flex items-center gap-1 ${
                    tab === key
                      ? "border-yellow-400 text-yellow-600 dark:text-yellow-400"
                      : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  }`}
                >
                  {key === "aiprep" && <Sparkles className="w-3.5 h-3.5 text-yellow-400" />}
                  {label}
                </button>
              ))}
            </div>

            <div className="p-6 overflow-y-auto flex-1 space-y-5 text-sm">
              {tab === "summary" && (
                <div className="space-y-5">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800">
                      <span className="text-[11px] text-slate-400 block">Kompensasi / Rate</span>
                      <span className="font-semibold text-slate-900 dark:text-white mt-0.5 block">
                        {money(active.salary_range)}
                      </span>
                    </div>
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800">
                      <span className="text-[11px] text-slate-400 block">Tanggal Lamar</span>
                      <span className="font-semibold text-slate-900 dark:text-white mt-0.5 block">
                        {shortDate(active.applied_date)}
                      </span>
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800">
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 block mb-1.5">
                      Catatan Ekstraksi AI
                    </span>
                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                      {active.notes || "—"}
                    </p>
                  </div>
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
                      Riwayat Aktivitas (Events)
                    </h4>
                    <div className="space-y-3 border-l-2 border-slate-200 dark:border-slate-700 ml-2 pl-4">
                      {events.map((ev) => (
                        <div key={ev.id} className="relative">
                          <span className="w-2.5 h-2.5 rounded-full bg-yellow-400 absolute -left-[21px] top-1" />
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            {ev.type}{" "}
                            <span className="font-normal text-slate-400 ml-1">
                              · {shortDate(ev.created_at)}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{ev.note || "—"}</p>
                        </div>
                      ))}
                      {events.length === 0 && (
                        <p className="text-xs text-slate-500">Belum ada riwayat.</p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {tab === "json" && (
                <div className="space-y-4">
                  <div>
                    <span className="text-xs font-semibold text-slate-400 block mb-1.5">
                      1. Teks Mentah (Forward Email / Chat Telegram)
                    </span>
                    <div className="p-3.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                      {active.raw_input || "(tidak ada raw input — entri manual)"}
                    </div>
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-yellow-500 block mb-1.5">
                      2. Output Terstruktur LLM (Tersimpan)
                    </span>
                    <pre className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 font-mono text-[11px] text-emerald-400 overflow-x-auto leading-relaxed">
                      {JSON.stringify(
                        {
                          id: active.id,
                          company: active.company,
                          role: active.role,
                          status: active.status,
                          source: active.source,
                          salary_range: active.salary_range,
                          location: active.location,
                          deadline: active.deadline,
                          confidence: active.confidence,
                        },
                        null,
                        2,
                      )}
                    </pre>
                  </div>
                </div>
              )}

              {tab === "aiprep" && (
                <div className="space-y-5">
                  <div className="p-4 rounded-xl bg-yellow-400/10 border border-yellow-400/30 flex items-start gap-3">
                    <Sparkles className="w-5 h-5 text-yellow-500 shrink-0 mt-0.5" />
                    <div className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                      <strong>Asisten Persiapan AI:</strong> Hasil di bawah digenerate LLM dari teks
                      lowongan asli kartu ini — bukan template.
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={() => runAi(active.id, "interview")}
                      disabled={busy}
                      className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold"
                    >
                      AI Interview Prep
                    </button>
                    <button
                      onClick={() => runAi(active.id, "followup")}
                      disabled={busy}
                      className="px-3 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-semibold"
                    >
                      AI Follow-up
                    </button>
                    {aiText && (
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(aiText);
                          flash("Disalin ke clipboard");
                        }}
                        className="px-3 py-2 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Copy className="w-3.5 h-3.5" /> Salin
                      </button>
                    )}
                  </div>

                  <pre className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed min-h-24">
                    {aiText ?? "Klik salah satu tombol di atas untuk generate."}
                  </pre>
                </div>
              )}
            </div>
          </aside>
        </>
      )}

      {/* Manual add modal */}
      {addOpen && (
        <div className="fixed inset-0 bg-slate-950/70 z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg text-slate-900 dark:text-white">
                Tambah Lamaran Manual
              </h3>
              <button
                onClick={() => setAddOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={addManual} className="space-y-3.5 text-xs sm:text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Nama Perusahaan *
                </label>
                <input
                  name="company"
                  required
                  placeholder="Contoh: PT Traveloka Indonesia"
                  className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 py-2 focus:outline-none focus:border-yellow-400"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Posisi / Role *
                </label>
                <input
                  name="role"
                  required
                  placeholder="Contoh: AI Engineer"
                  className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 py-2 focus:outline-none focus:border-yellow-400"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Status
                  </label>
                  <select
                    name="status"
                    className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 py-2 focus:outline-none focus:border-yellow-400"
                  >
                    {COLUMNS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Platform Sumber
                  </label>
                  <select
                    name="source"
                    className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 py-2 focus:outline-none focus:border-yellow-400"
                  >
                    <option>JobStreet</option>
                    <option>Glints</option>
                    <option>LinkedIn</option>
                    <option>Email</option>
                    <option>manual</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Gaji / Rate
                  </label>
                  <input
                    name="salary"
                    placeholder="Opsional"
                    className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 py-2 focus:outline-none focus:border-yellow-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Lokasi
                  </label>
                  <input
                    name="location"
                    defaultValue="Remote"
                    className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 py-2 focus:outline-none focus:border-yellow-400"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Catatan
                </label>
                <textarea
                  name="notes"
                  rows={2}
                  placeholder="Catatan tambahan..."
                  className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 py-2 focus:outline-none focus:border-yellow-400"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-yellow-400 hover:bg-yellow-300 disabled:opacity-50 text-slate-950"
                >
                  Simpan Lamaran
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
