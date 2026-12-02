# PRD — AI Job Application Tracker

**Owner:** Salman Alfaris · **Status:** Draft v2 · **Target:** 1–2 hari

---

## 1. Masalah

Mencari kerja = banjir email lamaran, postingan lowongan, dan follow-up yang berserakan
di inbox. Status tiap lamaran (applied → screening → interview → offer) sulit dilacak,
dan data tersebar di email/chat/catatan.

**Pain point konkret:** kandidat menyalin teks lowongan/email, lalu harus isi ulang
secara manual ke spreadsheet — lambat, error-prone, dan tak ada satu sumber kebenaran.

## 2. Tujuan Produk

Satu tempat untuk melacak lamaran kerja, diisi **secepat paste teks**:

- Tempel/forward teks lowongan atau email → **LLM ekstrak data terstruktur** otomatis.
- Dashboard web menampilkan semua lamaran sebagai kanban + statistik + fitur AI.
- Semua aksesibel dari **Telegram** (add/list/update via bahasa natural) dan **web**.

### Mengapa cocok untuk posisi AI Developer (Ryvo)
- **LLM API nyata**: structured output (JSON mode), **tool/function calling**, prompt engineering.
- **Otomasi end-to-end**: input mentah → LLM → DB → dashboard → notifikasi.
- Produk yang *jalan* (live demo), bukan notebook.

## 3. Non-Goals (MVP)

- Bukan ATS / parser CV / auto-apply. Hanya tracker + parser teks.
- Tidak parsing lampiran PDF/gambar di MVP (teks saja).
- Tidak multi-tenant/saas. Single-user dulu, arsitektur siap multi-user.

## 4. Persona & Use Case

| Persona | Kebutuhan |
|---|---|
| Job seeker (penulis) | Catat & update lamaran dari HP secepat mungkin |
| (Diri sendiri) | Demo portofolio + pemakai nyata |

**Use case utama:** *"Farisz apply Ryvo (status `applied`) → terima email balasan → forward
ke bot Telegram → sistem upsert baris yang sama → status jadi `screening` → Farisz klik
tombol `[Interview]` di bawah pesan → dashboard ikut ter-update real-time."*

## 5. Fitur (MVP Scope)

### 5.1 Telegram Bot
- **Add via paste/forward**: kirim teks lowongan/email → LLM parse → **upsert** (lihat §5.4) → balas ringkasan terstruktur + konfirmasi.
- **Update via bahasa natural (LLM tool calling)**: kirim kalimat santai seperti
  *"Lamaran Ryvo naik ke interview besok"* → LLM memanggil fungsi
  `update_application_status(company="Ryvo", new_status="interview", note="...")`.
  Tanpa perlu mengetik UUID.
- **Inline keyboard** di bawah tiap pesan balasan: `[Screening] [Interview] [Offer] [Rejected]`
  → ubah status satu klik (callback query).
- `/list` — daftar lamaran terbaru (company, role, status).
- `/stats` — hitung per status.
- `/help` — panduan.

### 5.2 LLM Parser (inti)
- Input: teks bebas (email/HTML/postingan).
- Output: JSON terstruktur via **structured output / JSON schema**.
- Skema field:
  - `company`, `role`, `status` (enum), `job_url`, `deadline` (ISO date),
    `salary_range`, `location`, `source`, `notes`, `confidence`, `missing_fields[]`.
- Provider: OpenAI-compatible, dikonfigurasi via env `LLM_BASE_URL/LLM_API_KEY/LLM_MODEL`
  (default **Google Gemini Flash — free, JSON mode**; fallback OpenRouter free).
- Prompt engineering: instruksi eksplisit + few-shot + enum ketat + "jangan mengarang,
  kosongkan field yang tak ada" (anti-halusinasi).

### 5.3 LLM Tool Calling (update status)
- LLM diberi satu alat: `update_application_status(company, role, new_status, note)`.
- Keputusan matching (company/role mana yang dimaksud) dilakukan LLM, lalu di-*enforce*
  ulang oleh backend (lihat §5.4) — LLM menyarankan, backend memutuskan.

### 5.4 Upsert / Anti-Duplikat
- Sebelum simpan, backend cocokkan **`(company + role)`** (case-insensitive, normalized).
- Ada → **update** baris lama (status, deadline, dll) + catat riwayat ke tabel `events`.
- Tidak ada → **insert** baris baru.
- `id` tetap uuid, tapi user tak pernah mengetiknya — semua aksi via tool-call/button/list.

### 5.5 Web Dashboard (Next.js)
- Kanban per status (tombol pindah status).
- Form tambah/edit manual (tanpa LLM) sebagai fallback.
- Statistik: total, aktif, interview, offer.
- Filter company/status + detail tiap lamaran.
- **AI Interview Prep / Follow-up Draft** di kartu detail: backend kirim `raw_input`
  (deskripsi lowongan/email) ke LLM → hasilkan 5 prediksi pertanyaan wawancara **atau**
  draf email follow-up siap kirim.

## 6. User Flow

1. User forward teks → bot webhook.
2. Backend panggil LLM (structured output) → validasi JSON.
3. **Upsert** ke Supabase (Postgres) dengan matching company+role.
4. Bot balas konfirmasi (company · role · status · deadline) + inline keyboard.
5. User ubah status: klik tombol / kalimat natural (tool call) → update + sinkron.
6. User buka dashboard → kanban real-time + tombol AI prep/follow-up.

## 7. Arsitektur (Monorepo Next.js di Vercel)

```
Telegram (webhook) ──► Next.js API Route /api/telegram ──► LLM (Gemini/OpenRouter)
   ▲                              │  ▲                          │
   │ callback (inline)            │  │ /api/* (CRUD + AI)       ▼
   └──────────────────────────────┘  └──────────► Supabase (Postgres)
                                     Dashboard (Next.js, Vercel) ◄── RLS
```

| Komponen | Teknologi | Catatan |
|---|---|---|
| Bot | **Next.js API Route `/api/telegram` (webhook)** | tanpa server Python terpisah |
| LLM | OpenAI-compatible SDK | JSON mode + tool calling |
| DB | Supabase (Postgres) | + Row Level Security |
| Dashboard | Next.js + TypeScript + Tailwind + Shadcn | deploy Vercel |
| Auth | Supabase Auth (opsional MVP) | single-user dulu |

**Alasan monorepo:** menghindari cold-start Render free tier (30–50 detik bangun, bikin
demo gagal target ≤3 detik). Webhook Vercel = satu repo, satu deploy, bangun cepat, tanpa
proses long-polling terpisah.

## 8. Data Model (Supabase)

**`applications`**
| Kolom | Tipe | Keterangan |
|---|---|---|
| id | uuid pk | |
| user_id | uuid fk auth.users | multi-user ready |
| company | text | |
| role | text | |
| status | text | enum: applied/screening/interview/offer/rejected/withdrawn |
| source | text | email/board/referral/… |
| job_url | text nullable | |
| applied_date | date | |
| deadline | date nullable | |
| salary_range | text nullable | |
| location | text nullable | |
| notes | text nullable | |
| raw_input | text | teks asli (audit/retry parse) |
| confidence | numeric nullable | skor LLM |
| created_at / updated_at | timestamptz | default now() |

- **Unique constraint**: `(user_id, normalized_company, normalized_role)` → lapisan
  anti-duplikat di level DB (bukan cuma aplikasi).

**`events`** (timeline riwayat)
| Kolom | Tipe |
|---|---|
| id | uuid pk |
| application_id | uuid fk |
| type | text (status_change/note/interview/created) |
| note | text |
| created_at | timestamptz |

## 9. Non-Fungsional

- **Keamanan:** API key LLM & bot token hanya di env Vercel, tak pernah di repo. Supabase RLS.
- **Anti-halusinasi:** skema enum ketat + `missing_fields` + validasi ulang di backend.
- **Anti-duplikat:** upsert `(company, role)` + unique constraint DB + riwayat `events`.
- **Biaya:** LLM free-tier (Gemini Flash / OpenRouter free) → \$0 untuk demo.
- **Latensi:** webhook Vercel (bukan cold-start Render) → target respons bot ≤3 detik.

## 10. Milestone (1–2 hari)

| Hari | Deliverable |
|---|---|
| H1 | Schema Supabase (RLS + unique constraint) + parser LLM (structured output, tested) + bot webhook (add/upsert + inline keyboard + tool-call update) |
| H2 | Dashboard Next.js (kanban + stats + form + AI prep/follow-up) + deploy Vercel + rekam demo |

## 11. Kriteria Sukses / Demo Script

Demo 60 detik:
1. Forward email Ryvo → bot balas ringkasan terstruktur (≤ 3 detik).
2. Klik `[Interview]` pada inline keyboard → status berubah.
3. Atau kirim *"Lamaran Ryvo naik ke interview besok"* → tool call update status.
4. `/stats` → tampil hitungan.
5. Buka dashboard → kartu Ryvo di kanban "interview" (real-time).
6. Klik **AI Follow-up Draft** di kartu → LLM tulis draf email follow-up.

## 12. Out of Scope (MVP)

- Parse lampiran PDF/gambar, auto-apply, scraping board, multi-bahasa penuh,
  reminder/deadline notifikasi, export CSV (nice-to-have H2+).
