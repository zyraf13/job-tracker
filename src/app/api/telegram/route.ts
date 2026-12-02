import { NextRequest, NextResponse } from "next/server";
import { parseApplication, detectStatusIntent, STATUSES, type Status } from "@/lib/llm";
import {
  upsertApplication,
  setStatus,
  findByCompany,
  listApplications,
} from "@/lib/store";
import {
  sendMessage,
  statusKeyboard,
  answerCallback,
  type TgUpdate,
} from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fmtApp = (a: { company: string; role: string; status: string; deadline: string | null }) =>
  `<b>${esc(a.company)}</b> · ${esc(a.role)}\nStatus: <code>${a.status}</code>${a.deadline ? `\nDeadline: ${a.deadline}` : ""}`;

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const HELP = `<b>Job Tracker</b>
Kirim/forward teks lowongan atau email lamaran → saya simpan otomatis.
Ubah status dengan bahasa biasa: <i>"Lamaran Ryvo naik ke interview"</i>
Atau klik tombol di bawah pesan.

/list — daftar lamaran
/stats — ringkasan status
/help — bantuan ini`;

export async function POST(req: NextRequest) {
  // Shared-secret check so random POSTs can't drive the bot.
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (secret) {
    const got = req.headers.get("x-telegram-bot-api-secret-token");
    if (got !== secret) return NextResponse.json({ ok: false }, { status: 401 });
  }

  let update: TgUpdate;
  try {
    update = await req.json();
  } catch {
    return NextResponse.json({ ok: true });
  }

  try {
    if (update.callback_query) return await handleCallback(update);
    if (update.message?.text) return await handleMessage(update);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const chatId = update.message?.chat.id ?? update.callback_query?.message?.chat.id;
    if (chatId) await sendMessage(chatId, `⚠️ ${esc(msg)}`);
  }
  return NextResponse.json({ ok: true });
}

async function handleCallback(update: TgUpdate) {
  const cq = update.callback_query!;
  const chatId = cq.message?.chat.id;
  // data format: st:<applicationId>:<status>
  const [kind, id, status] = (cq.data || "").split(":");
  if (kind === "st" && id && STATUSES.includes(status as Status) && chatId) {
    const app = await setStatus(id, status as Status, "via inline button");
    await answerCallback(cq.id, `→ ${status}`);
    await sendMessage(
      chatId,
      `✅ ${fmtApp(app)}\n\n<i>Diperbarui lewat tombol.</i>`,
      statusKeyboard(app.id),
    );
  } else {
    await answerCallback(cq.id);
  }
  return NextResponse.json({ ok: true });
}

async function handleMessage(update: TgUpdate) {
  const msg = update.message!;
  const chatId = msg.chat.id;
  const text = msg.text!.trim();

  if (text.startsWith("/")) {
    const cmd = text.split(/\s+/)[0].toLowerCase();
    if (cmd === "/start" || cmd === "/help") {
      await sendMessage(chatId, HELP);
    } else if (cmd === "/list") {
      const rows = (await listApplications(10)).slice(0, 10);
      await sendMessage(
        chatId,
        rows.length
          ? rows
              .map((a, i) => `${i + 1}. ${esc(a.company)} · ${esc(a.role)} — <code>${a.status}</code>`)
              .join("\n")
          : "Belum ada lamaran tersimpan.",
      );
    } else if (cmd === "/stats") {
      const rows = await listApplications(500);
      const counts = STATUSES.map(
        (s) => `${s}: ${rows.filter((r) => r.status === s).length}`,
      );
      await sendMessage(chatId, `<b>Total ${rows.length}</b>\n${counts.join("\n")}`);
    } else {
      await sendMessage(chatId, HELP);
    }
    return NextResponse.json({ ok: true });
  }

  // 1) Try a natural-language status change against known applications.
  const known = (await listApplications(100)).map((a) => ({ company: a.company, role: a.role }));
  const intent = await detectStatusIntent(text, known);
  if (intent) {
    const target = await findByCompany(intent.company, intent.role);
    if (target) {
      const app = await setStatus(target.id, intent.new_status, intent.note);
      await sendMessage(
        chatId,
        `✅ ${fmtApp(app)}\n\n<i>Tool call: update_application_status</i>`,
        statusKeyboard(app.id),
      );
      return NextResponse.json({ ok: true });
    }
  }

  // 2) Otherwise treat it as a new application / forwarded email.
  const parsed = await parseApplication(text);
  const { app, created } = await upsertApplication(parsed, text);
  const missing = parsed.missing_fields.length
    ? `\n<i>Tidak ditemukan: ${esc(parsed.missing_fields.join(", "))}</i>`
    : "";
  await sendMessage(
    chatId,
    `${created ? "🆕" : "♻️"} ${fmtApp(app)}${missing}\n<i>confidence ${(parsed.confidence * 100).toFixed(0)}%</i>`,
    statusKeyboard(app.id),
  );
  return NextResponse.json({ ok: true });
}

export async function GET() {
  return NextResponse.json({ ok: true, service: "job-tracker telegram webhook" });
}
