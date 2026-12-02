import OpenAI from "openai";

// Provider-agnostic: any OpenAI-compatible endpoint (Gemini OpenAI-compat, OpenRouter, 9router, ...).
let _client: OpenAI | null = null;
export function llmClient(): OpenAI {
  if (!_client) {
    _client = new OpenAI({
      apiKey: process.env.LLM_API_KEY || "missing",
      baseURL:
        process.env.LLM_BASE_URL ||
        "https://generativelanguage.googleapis.com/v1beta/openai/",
    });
  }
  return _client;
}

export const LLM_MODEL = process.env.LLM_MODEL || "gemini-2.5-flash";

export const STATUSES = [
  "applied",
  "screening",
  "interview",
  "offer",
  "rejected",
  "withdrawn",
] as const;
export type Status = (typeof STATUSES)[number];

export type ParsedApplication = {
  company: string;
  role: string;
  status: Status;
  job_url: string | null;
  deadline: string | null; // ISO date
  salary_range: string | null;
  location: string | null;
  source: string | null;
  notes: string | null;
  confidence: number;
  missing_fields: string[];
};

const PARSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "company",
    "role",
    "status",
    "job_url",
    "deadline",
    "salary_range",
    "location",
    "source",
    "notes",
    "confidence",
    "missing_fields",
  ],
  properties: {
    company: { type: "string" },
    role: { type: "string" },
    status: { type: "string", enum: [...STATUSES] },
    job_url: { type: ["string", "null"] },
    deadline: { type: ["string", "null"], description: "ISO date YYYY-MM-DD" },
    salary_range: { type: ["string", "null"] },
    location: { type: ["string", "null"] },
    source: { type: ["string", "null"] },
    notes: { type: ["string", "null"] },
    confidence: { type: "number" },
    missing_fields: { type: "array", items: { type: "string" } },
  },
};

const PARSE_SYSTEM = `You extract structured job-application data from raw text (email, job posting, chat message).

Rules:
- Never invent data. If a field is not stated in the text, set it to null and add its name to missing_fields.
- "company" = the hiring company (not the job board, not the recipient).
- "role" = the job title being applied for.
- "status" = current stage implied by the text. Default "applied" if the text is a first application; use "screening"/"interview"/"offer"/"rejected" when the email says so.
- "deadline" only when the text states a concrete date; ISO YYYY-MM-DD.
- "confidence" = 0..1, how sure you are of company+role.
- Output JSON only.`;

export async function parseApplication(text: string): Promise<ParsedApplication> {
  const res = await llmClient().chat.completions.create({
    model: LLM_MODEL,
    messages: [
      { role: "system", content: PARSE_SYSTEM },
      { role: "user", content: text.slice(0, 12000) },
    ],
    response_format: {
      type: "json_schema",
      json_schema: { name: "application", strict: true, schema: PARSE_SCHEMA },
    },
  });
  const raw = res.choices[0]?.message?.content || "{}";
  return validateParsed(JSON.parse(raw));
}

/** Backend enforcement: LLM output is untrusted until it passes here. */
export function validateParsed(obj: Record<string, unknown>): ParsedApplication {
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const status = STATUSES.includes(obj.status as Status)
    ? (obj.status as Status)
    : "applied";
  const company = str(obj.company);
  const role = str(obj.role);
  if (!company || !role) {
    throw new Error(
      `Tidak bisa menemukan company/role di teks ini (company=${company}, role=${role}).`,
    );
  }
  const deadline = str(obj.deadline);
  return {
    company,
    role,
    status,
    job_url: str(obj.job_url),
    deadline: deadline && /^\d{4}-\d{2}-\d{2}$/.test(deadline) ? deadline : null,
    salary_range: str(obj.salary_range),
    location: str(obj.location),
    source: str(obj.source),
    notes: str(obj.notes),
    confidence: typeof obj.confidence === "number" ? obj.confidence : 0,
    missing_fields: Array.isArray(obj.missing_fields)
      ? obj.missing_fields.filter((f): f is string => typeof f === "string")
      : [],
  };
}

// ---------------------------------------------------------------- tool calling

const UPDATE_TOOL = {
  type: "function" as const,
  function: {
    name: "update_application_status",
    description:
      "Change the status of an existing job application the user refers to in natural language.",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["company", "new_status"],
      properties: {
        company: { type: "string", description: "Company name as mentioned by the user" },
        role: { type: ["string", "null"] },
        new_status: { type: "string", enum: [...STATUSES] },
        note: { type: ["string", "null"] },
      },
    },
  },
};

export type StatusIntent = {
  company: string;
  role: string | null;
  new_status: Status;
  note: string | null;
};

export async function detectStatusIntent(
  text: string,
  known: { company: string; role: string }[],
): Promise<StatusIntent | null> {
  const listing = known
    .map((a) => `- ${a.company} | ${a.role}`)
    .slice(0, 100)
    .join("\n");
  const res = await llmClient().chat.completions.create({
    model: LLM_MODEL,
    messages: [
      {
        role: "system",
        content: `You map a user's casual message to a job-application status change.
Known applications (company | role):
${listing || "(none yet)"}

Call update_application_status only when the message clearly changes an existing application's status.
If the message is a new application or unrelated, do not call the tool.`,
      },
      { role: "user", content: text.slice(0, 2000) },
    ],
    tools: [UPDATE_TOOL],
  });
  const call = res.choices[0]?.message?.tool_calls?.[0];
  if (!call || call.type !== "function") return null;
  let args: Record<string, unknown>;
  try {
    args = JSON.parse(call.function.arguments || "{}");
  } catch {
    return null;
  }
  const company = typeof args.company === "string" ? args.company.trim() : "";
  if (!company || !STATUSES.includes(args.new_status as Status)) return null;
  return {
    company,
    role: typeof args.role === "string" && args.role.trim() ? args.role.trim() : null,
    new_status: args.new_status as Status,
    note: typeof args.note === "string" && args.note.trim() ? args.note.trim() : null,
  };
}

// ------------------------------------------------------------ dashboard AI

export async function draftForApplication(
  kind: "interview" | "followup",
  app: { company: string; role: string; status: string; raw_input: string | null },
): Promise<string> {
  const instruction =
    kind === "interview"
      ? "List 5 likely interview questions for this role, each with a one-line hint on how to answer. Plain text, numbered."
      : "Write a short, polite follow-up email (max 120 words) to the recruiter. Include a subject line. Plain text.";
  const res = await llmClient().chat.completions.create({
    model: LLM_MODEL,
    messages: [
      {
        role: "system",
        content:
          "You are a job-search assistant. Use only the provided context. Be concrete, no fluff.",
      },
      {
        role: "user",
        content: `Company: ${app.company}\nRole: ${app.role}\nStatus: ${app.status}\n\nOriginal posting/email:\n${(app.raw_input || "(not provided)").slice(0, 8000)}\n\nTask: ${instruction}`,
      },
    ],
  });
  return res.choices[0]?.message?.content?.trim() || "(kosong)";
}
