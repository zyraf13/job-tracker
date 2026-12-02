import { NextRequest, NextResponse } from "next/server";
import {
  listApplications,
  setStatus,
  upsertApplication,
} from "@/lib/store";
import { draftForApplication, STATUSES, type Status, validateParsed } from "@/lib/llm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ applications: await listApplications() });
}

// Manual add/edit from the dashboard (no LLM).
export async function POST(req: NextRequest) {
  const body = await req.json();
  try {
    const parsed = validateParsed({
      company: body.company,
      role: body.role,
      status: body.status ?? "applied",
      job_url: body.job_url ?? null,
      deadline: body.deadline ?? null,
      salary_range: body.salary_range ?? null,
      location: body.location ?? null,
      source: body.source ?? "manual",
      notes: body.notes ?? null,
      confidence: 1,
      missing_fields: [],
    });
    const { app, created } = await upsertApplication(parsed, body.raw_input ?? "");
    return NextResponse.json({ app, created });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

// Status change + AI draft (kind=interview|followup).
export async function PATCH(req: NextRequest) {
  const body = await req.json();
  if (body.kind === "interview" || body.kind === "followup") {
    const rows = await listApplications();
    const app = rows.find((r) => r.id === body.id);
    if (!app) return NextResponse.json({ error: "not found" }, { status: 404 });
    const text = await draftForApplication(body.kind, app);
    return NextResponse.json({ text });
  }
  if (body.id && STATUSES.includes(body.status as Status)) {
    const app = await setStatus(body.id, body.status as Status, "via dashboard");
    return NextResponse.json({ app });
  }
  return NextResponse.json({ error: "bad request" }, { status: 400 });
}
