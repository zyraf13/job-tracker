import { NextRequest, NextResponse } from "next/server";
import { parseApplication, detectStatusIntent, STATUSES, type Status } from "@/lib/llm";
import { upsertApplication, setStatus, findByCompany, listApplications } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Same two-LLM-call pipeline as the Telegram webhook, but returns JSON for the
// dashboard simulator instead of sending a Telegram message.
export async function POST(req: NextRequest) {
  const { text } = await req.json();
  if (typeof text !== "string" || !text.trim()) {
    return NextResponse.json({ error: "text required" }, { status: 400 });
  }
  const started = Date.now();

  try {
    const known = (await listApplications(100)).map((a) => ({ company: a.company, role: a.role }));
    const intent = await detectStatusIntent(text, known);

    if (intent) {
      const target = await findByCompany(intent.company, intent.role);
      if (target) {
        const app = await setStatus(target.id, intent.new_status, intent.note);
        return NextResponse.json({
          action: "upsert_status_update",
          mode: "tool_call",
          app,
          json: {
            action: "update_application_status",
            company: app.company,
            role: app.role,
            status: app.status,
            note: intent.note,
          },
          ms: Date.now() - started,
        });
      }
    }

    const parsed = await parseApplication(text);
    const { app, created } = await upsertApplication(parsed, text);
    return NextResponse.json({
      action: created ? "create_application" : "upsert_application",
      mode: "structured_output",
      app,
      json: {
        action: created ? "create_application" : "upsert_application",
        company: parsed.company,
        role: parsed.role,
        status: parsed.status,
        salary_range: parsed.salary_range,
        location: parsed.location,
        deadline: parsed.deadline,
        source: parsed.source ?? "Telegram Bot",
        confidence: parsed.confidence,
        missing_fields: parsed.missing_fields,
      },
      ms: Date.now() - started,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function GET() {
  return NextResponse.json({ ok: true, statuses: STATUSES satisfies readonly Status[] });
}
