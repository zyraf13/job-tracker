import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Lazy: importing this module must not throw when env is absent (CI, `next build`).
let _client: SupabaseClient | null = null;

export function supabase(): SupabaseClient {
  if (!_client) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_ANON_KEY;
    if (!url || !key) throw new Error("SUPABASE_URL / SUPABASE_ANON_KEY belum diset.");
    // Server-side only (webhook + API routes) — never shipped to the browser.
    _client = createClient(url, key, { auth: { persistSession: false } });
  }
  return _client;
}
