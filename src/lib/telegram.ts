// Minimal Telegram Bot API helper (fetch only, no SDK).
const API = (method: string) =>
  `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`;

export type TgUpdate = {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number };
    text?: string;
  };
  callback_query?: {
    id: string;
    data?: string;
    message?: { message_id: number; chat: { id: number } };
  };
};

export async function tg(method: string, payload: Record<string, unknown>) {
  const res = await fetch(API(method), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export function statusKeyboard(id: string) {
  const b = (label: string, status: string) => ({
    text: label,
    callback_data: `st:${id}:${status}`,
  });
  return {
    inline_keyboard: [
      [b("Screening", "screening"), b("Interview", "interview")],
      [b("Offer", "offer"), b("Rejected", "rejected")],
    ],
  };
}

export async function sendMessage(
  chatId: number,
  text: string,
  replyMarkup?: object,
) {
  return tg("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    reply_markup: replyMarkup,
  });
}

export async function answerCallback(id: string, text?: string) {
  return tg("answerCallbackQuery", { callback_query_id: id, text });
}
