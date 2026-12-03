import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { ParsedApplication, Status } from "./llm";

// Storage abstraction: Supabase when configured, JSON file otherwise so the app still
// runs (local demo, offline dev). ponytail: file store has no concurrency control —
// swap to Postgres before real multi-user traffic.
export type Application = {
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

export type Event = {
  id: string;
  application_id: string;
  type: string;
  note: string | null;
  created_at: string;
};

const norm = (s: string) => s.trim().toLowerCase();
// Vercel/serverless: only /tmp is writable, and it resets between cold starts.
// ponytail: JSON store is a demo fallback; set SUPABASE_* for durable data.
const DATA_DIR =
  process.env.DATA_DIR ||
  (process.env.VERCEL ? path.join(os.tmpdir(), "job-tracker") : path.join(process.cwd(), ".data"));
const APPS = path.join(DATA_DIR, "applications.json");
const EVENTS = path.join(DATA_DIR, "events.json");

async function readJson<T>(file: string): Promise<T[]> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as T[];
  } catch {
    return [];
  }
}

async function writeJson(file: string, rows: unknown[]) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(file, JSON.stringify(rows, null, 2), "utf8");
}

const hasSupabase = () => Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY);

async function sb() {
  const { supabase } = await import("./supabase");
  return supabase();
}

export async function upsertApplication(
  parsed: ParsedApplication,
  rawInput: string,
): Promise<{ app: Application; created: boolean }> {
  if (hasSupabase()) {
    const db = await sb();
    const { data: existing, error: findErr } = await db
      .from("applications")
      .select("*")
      .eq("normalized_company", norm(parsed.company))
      .eq("normalized_role", norm(parsed.role))
      .maybeSingle();
    if (findErr) throw new Error(findErr.message);
    if (existing) {
      const { data, error } = await db
        .from("applications")
        .update({
          status: parsed.status,
          deadline: parsed.deadline ?? existing.deadline,
          salary_range: parsed.salary_range ?? existing.salary_range,
          location: parsed.location ?? existing.location,
          job_url: parsed.job_url ?? existing.job_url,
          notes: parsed.notes ?? existing.notes,
          source: parsed.source ?? existing.source,
          raw_input: rawInput,
          confidence: parsed.confidence,
        })
        .eq("id", existing.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      await logEvent(existing.id, "status_change", `re-parsed → ${parsed.status}`);
      return { app: data as Application, created: false };
    }
    const { data, error } = await db
      .from("applications")
      .insert({
        company: parsed.company,
        role: parsed.role,
        status: parsed.status,
        source: parsed.source,
        job_url: parsed.job_url,
        deadline: parsed.deadline,
        salary_range: parsed.salary_range,
        location: parsed.location,
        notes: parsed.notes,
        raw_input: rawInput,
        confidence: parsed.confidence,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    await logEvent(data.id, "created", `${parsed.company} · ${parsed.role}`);
    return { app: data as Application, created: true };
  }

  // ---- file store
  const rows = await readJson<Application>(APPS);
  const now = new Date().toISOString();
  const idx = rows.findIndex(
    (r) => norm(r.company) === norm(parsed.company) && norm(r.role) === norm(parsed.role),
  );
  if (idx >= 0) {
    const prev = rows[idx];
    rows[idx] = {
      ...prev,
      status: parsed.status,
      deadline: parsed.deadline ?? prev.deadline,
      salary_range: parsed.salary_range ?? prev.salary_range,
      location: parsed.location ?? prev.location,
      job_url: parsed.job_url ?? prev.job_url,
      notes: parsed.notes ?? prev.notes,
      source: parsed.source ?? prev.source,
      raw_input: rawInput,
      confidence: parsed.confidence,
      updated_at: now,
    };
    await writeJson(APPS, rows);
    await logEvent(prev.id, "status_change", `re-parsed → ${parsed.status}`);
    return { app: rows[idx], created: false };
  }
  const app: Application = {
    id: randomUUID(),
    company: parsed.company,
    role: parsed.role,
    status: parsed.status,
    source: parsed.source,
    job_url: parsed.job_url,
    applied_date: now.slice(0, 10),
    deadline: parsed.deadline,
    salary_range: parsed.salary_range,
    location: parsed.location,
    notes: parsed.notes,
    raw_input: rawInput,
    confidence: parsed.confidence,
    created_at: now,
    updated_at: now,
  };
  rows.push(app);
  await writeJson(APPS, rows);
  await logEvent(app.id, "created", `${app.company} · ${app.role}`);
  return { app, created: true };
}

export async function setStatus(
  id: string,
  status: Status,
  note?: string | null,
): Promise<Application> {
  if (hasSupabase()) {
    const db = await sb();
    const { data, error } = await db
      .from("applications")
      .update({ status })
      .eq("id", id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    await logEvent(id, "status_change", note || `→ ${status}`);
    return data as Application;
  }
  const rows = await readJson<Application>(APPS);
  const row = rows.find((r) => r.id === id);
  if (!row) throw new Error("Lamaran tidak ditemukan.");
  row.status = status;
  row.updated_at = new Date().toISOString();
  await writeJson(APPS, rows);
  await logEvent(id, "status_change", note || `→ ${status}`);
  return row;
}

export async function findByCompany(
  company: string,
  role?: string | null,
): Promise<Application | null> {
  const rows = await listApplications(500);
  const hit = rows.filter((r) => norm(r.company).includes(norm(company)));
  if (hit.length === 0) return null;
  if (role) {
    const exact = hit.find((r) => norm(r.role).includes(norm(role)));
    if (exact) return exact;
  }
  return hit[0];
}

export async function listApplications(limit = 200): Promise<Application[]> {
  if (hasSupabase()) {
    const db = await sb();
    const { data, error } = await db
      .from("applications")
      .select("*")
      .order("updated_at", { ascending: false })
      .limit(limit);
    if (error) throw new Error(error.message);
    return (data || []) as Application[];
  }
  const rows = await readJson<Application>(APPS);
  return rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, limit);
}

export async function logEvent(
  applicationId: string,
  type: "created" | "status_change" | "note" | "interview" | "ai",
  note: string | null,
) {
  if (hasSupabase()) {
    const db = await sb();
    await db.from("events").insert({ application_id: applicationId, type, note });
    return;
  }
  const rows = await readJson<Event>(EVENTS);
  rows.push({
    id: randomUUID(),
    application_id: applicationId,
    type,
    note,
    created_at: new Date().toISOString(),
  });
  await writeJson(EVENTS, rows);
}

export async function listEvents(applicationId: string): Promise<Event[]> {
  if (hasSupabase()) {
    const db = await sb();
    const { data } = await db
      .from("events")
      .select("*")
      .eq("application_id", applicationId)
      .order("created_at", { ascending: false });
    return (data || []) as Event[];
  }
  return (await readJson<Event>(EVENTS))
    .filter((e) => e.application_id === applicationId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}
