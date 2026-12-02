import assert from "node:assert/strict";
import { test } from "node:test";
import { validateParsed } from "../src/lib/llm.ts";

// Run: node --test tests/parser.test.ts   (Node 22+ strips types natively)

test("valid LLM output passes through", () => {
  const out = validateParsed({
    company: " Ryvo ",
    role: "AI Developer",
    status: "screening",
    job_url: "https://ryvo.co/jobs/1",
    deadline: "2026-12-15",
    salary_range: null,
    location: "Remote",
    source: "email",
    notes: null,
    confidence: 0.92,
    missing_fields: ["salary_range"],
  });
  assert.equal(out.company, "Ryvo");
  assert.equal(out.status, "screening");
  assert.equal(out.deadline, "2026-12-15");
  assert.deepEqual(out.missing_fields, ["salary_range"]);
});

test("unknown status falls back to applied", () => {
  const out = validateParsed({ company: "Acme", role: "Dev", status: "ghosted" });
  assert.equal(out.status, "applied");
});

test("bad deadline is dropped, not invented", () => {
  const out = validateParsed({
    company: "Acme",
    role: "Dev",
    status: "applied",
    deadline: "next friday",
  });
  assert.equal(out.deadline, null);
});

test("missing company/role throws instead of storing junk", () => {
  assert.throws(() => validateParsed({ company: "", role: "Dev" }));
  assert.throws(() => validateParsed({ company: "Acme" }));
});

test("null-ish fields normalise to null", () => {
  const out = validateParsed({
    company: "Acme",
    role: "Dev",
    status: "applied",
    location: "   ",
    notes: 42,
    confidence: "high",
  });
  assert.equal(out.location, null);
  assert.equal(out.notes, null);
  assert.equal(out.confidence, 0);
});
