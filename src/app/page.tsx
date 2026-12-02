"use client";

import { useCallback, useEffect, useState } from "react";

type Status =
  | "applied"
  | "screening"
  | "interview"
  | "offer"
  | "rejected"
  | "withdrawn";

type App = {
  id: string;
  company: string;
  role: string;
  status: Status;
  deadline: string | null;
  location: string | null;
  salary_range: string | null;
  confidence: number | null;
  updated_at: string;
};

const COLUMNS: { key: Status; label: string; accent: string }[] = [
  { key: "applied", label: "Applied", accent: "border-slate-400" },
  { key: "screening", label: "Screening", accent: "border-sky-400" },
  { key: "interview", label: "Interview", accent: "border-amber-400" },
  { key: "offer", label: "Offer", accent: "border-emerald-400" },
  { key: "rejected", label: "Rejected", accent: "border-rose-400" },
];

export default function Home() {
  const [apps, setApps] = useState<App[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ id: string; text: string } | null>(null);
  const [form, setForm] = useState({ company: "", role: "", location: "" });

  const load = useCallback(async () => {
    const res = await fetch("/api/applications", { cache: "no-store" });
    const data = await res.json();
    setApps(data.applications ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 15000); // near-real-time sync with the bot
    return () => clearInterval(t);
  }, [load]);

  async function move(id: string, status: Status) {
    setBusy(id);
    await fetch("/api/applications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    await load();
    setBusy(null);
  }

  async function ai(id: string, kind: "interview" | "followup") {
    setBusy(id);
    setDraft({ id, text: "…" });
    const res = await fetch("/api/applications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, kind }),
    });
    const data = await res.json();
    setDraft({ id, text: data.text ?? data.error ?? "(gagal)" });
    setBusy(null);
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!form.company.trim() || !form.role.trim()) return;
    setBusy("new");
    await fetch("/api/applications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, source: "manual" }),
    });
    setForm({ company: "", role: "", location: "" });
    await load();
    setBusy(null);
  }

  const stats = {
    total: apps.length,
    active: apps.filter((a) => ["applied", "screening", "interview"].includes(a.status)).length,
    interview: apps.filter((a) => a.status === "interview").length,
    offer: apps.filter((a) => a.status === "offer").length,
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-6">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">Job Application Tracker</h1>
        <p className="text-sm text-slate-400">
          Diisi otomatis dari Telegram bot · LLM structured output + tool calling
        </p>
      </header>

      <section className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        {[
          ["Total", stats.total],
          ["Aktif", stats.active],
          ["Interview", stats.interview],
          ["Offer", stats.offer],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-xl bg-slate-900 border border-slate-800 p-4">
            <div className="text-xs uppercase tracking-wide text-slate-500">{label}</div>
            <div className="text-2xl font-semibold">{value}</div>
          </div>
        ))}
      </section>

      <form onSubmit={add} className="mb-6 flex flex-wrap gap-2">
        <input
          className="flex-1 min-w-40 rounded-lg bg-slate-900 border border-slate-800 px-3 py-2 text-sm"
          placeholder="Company"
          value={form.company}
          onChange={(e) => setForm({ ...form, company: e.target.value })}
        />
        <input
          className="flex-1 min-w-40 rounded-lg bg-slate-900 border border-slate-800 px-3 py-2 text-sm"
          placeholder="Role"
          value={form.role}
          onChange={(e) => setForm({ ...form, role: e.target.value })}
        />
        <input
          className="flex-1 min-w-32 rounded-lg bg-slate-900 border border-slate-800 px-3 py-2 text-sm"
          placeholder="Location (opsional)"
          value={form.location}
          onChange={(e) => setForm({ ...form, location: e.target.value })}
        />
        <button
          disabled={busy === "new"}
          className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-sm font-medium disabled:opacity-50"
        >
          Tambah
        </button>
      </form>

      {loading ? (
        <p className="text-slate-500">Memuat…</p>
      ) : (
        <section className="grid gap-4 md:grid-cols-5">
          {COLUMNS.map((col) => {
            const rows = apps.filter((a) => a.status === col.key);
            return (
              <div key={col.key} className="rounded-xl bg-slate-900/60 border border-slate-800 p-3">
                <h2 className={`mb-3 border-l-4 ${col.accent} pl-2 text-sm font-semibold`}>
                  {col.label} <span className="text-slate-500">({rows.length})</span>
                </h2>
                <div className="space-y-2">
                  {rows.map((a) => (
                    <article
                      key={a.id}
                      className="rounded-lg bg-slate-900 border border-slate-800 p-3 text-sm"
                    >
                      <div className="font-medium">{a.company}</div>
                      <div className="text-slate-400 text-xs">{a.role}</div>
                      {a.deadline && (
                        <div className="mt-1 text-xs text-amber-400">⏳ {a.deadline}</div>
                      )}
                      <div className="mt-2 flex flex-wrap gap-1">
                        <select
                          value={a.status}
                          disabled={busy === a.id}
                          onChange={(e) => move(a.id, e.target.value as Status)}
                          className="rounded bg-slate-800 px-2 py-1 text-xs"
                        >
                          {[...COLUMNS.map((c) => c.key), "withdrawn" as Status].map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                        <button
                          onClick={() => ai(a.id, "interview")}
                          disabled={busy === a.id}
                          className="rounded bg-indigo-600/80 hover:bg-indigo-500 px-2 py-1 text-xs disabled:opacity-50"
                        >
                          AI Interview Prep
                        </button>
                        <button
                          onClick={() => ai(a.id, "followup")}
                          disabled={busy === a.id}
                          className="rounded bg-purple-600/80 hover:bg-purple-500 px-2 py-1 text-xs disabled:opacity-50"
                        >
                          AI Follow-up
                        </button>
                      </div>
                    </article>
                  ))}
                  {rows.length === 0 && <p className="text-xs text-slate-600">—</p>}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {draft && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="w-full max-w-2xl rounded-xl bg-slate-900 border border-slate-700 p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-semibold">Hasil AI</h3>
              <button
                onClick={() => setDraft(null)}
                className="rounded bg-slate-800 px-3 py-1 text-sm"
              >
                Tutup
              </button>
            </div>
            <pre className="max-h-96 overflow-auto whitespace-pre-wrap text-sm text-slate-300">
              {draft.text}
            </pre>
          </div>
        </div>
      )}
    </main>
  );
}
