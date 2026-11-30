import assert from "node:assert/strict";
import { mergeConfirmedContext } from "../src/lib/projectContextMerge.ts";
import type { ContextCandidate } from "../src/lib/contextExtractor.ts";

function candidate(
  id: string,
  category: ContextCandidate["category"],
  content: string,
  status: ContextCandidate["status"] = "confirmed"
): ContextCandidate {
  return {
    id,
    category,
    content,
    source: "test-source.txt",
    status,
  };
}

let passed = 0;

function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`PASS ${passed}: ${name}`);
}

// Test 1: Existing context is preserved
test("preserves existing context", () => {
  const existing = {
    objective: "Old objective",
    background: "Existing project background",
    instructions: "Existing instruction",
  };

  const result = mergeConfirmedContext(existing, [
    candidate("1", "decision", "Use SQLite"),
  ]);

  assert.equal(result.objective, "Old objective");
  assert.ok(result.background.includes("Existing project background"));
  assert.ok(result.background.includes("Use SQLite"));
  assert.ok(result.instructions.includes("Existing instruction"));
});

// Test 2: New candidates go to the correct sections
test("adds confirmed candidates to the correct sections", () => {
  const result = mergeConfirmedContext(
    { objective: "", background: "", instructions: "" },
    [
      candidate("2", "decision", "Use SQLite"),
      candidate("3", "requirement", "Support Markdown imports"),
      candidate("4", "next_action", "Integrate Project Hub"),
    ]
  );

  assert.ok(result.background.includes("Decisions"));
  assert.ok(result.background.includes("Use SQLite"));
  assert.ok(result.background.includes("Requirements"));
  assert.ok(result.background.includes("Support Markdown imports"));
  assert.ok(result.instructions.includes("Integrate Project Hub"));
  assert.ok(!result.background.includes("Integrate Project Hub"));
});

// Test 3: Repeated imports do not duplicate content
test("does not duplicate content on repeated merge", () => {
  const existing = {
    objective: "",
    background: "",
    instructions: "",
  };

  const items = [
    candidate("5", "decision", "Use SQLite"),
    candidate("6", "next_action", "Integrate Project Hub"),
  ];

  const first = mergeConfirmedContext(existing, items);
  const second = mergeConfirmedContext(first, items);

  assert.equal(second.background, first.background);
  assert.equal(second.instructions, first.instructions);
});

// Test 4: Only confirmed candidates are included
test("ignores needs_review and rejected candidates", () => {
  const result = mergeConfirmedContext(
    { objective: "", background: "", instructions: "" },
    [
      candidate("7", "decision", "Confirmed decision", "confirmed"),
      candidate("8", "requirement", "Unreviewed requirement", "needs_review"),
      candidate("9", "constraint", "Rejected constraint", "rejected"),
    ]
  );

  assert.ok(result.background.includes("Confirmed decision"));
  assert.ok(!result.background.includes("Unreviewed requirement"));
  assert.ok(!result.background.includes("Rejected constraint"));
});

// Test 5: Existing objective is not silently overwritten
test("preserves existing objective by default", () => {
  const result = mergeConfirmedContext(
    {
      objective: "Original objective",
      background: "",
      instructions: "",
    },
    [candidate("10", "objective", "New objective")],
  );

  assert.equal(result.objective, "Original objective");
});

// Test 6: Objective is replaced only when explicitly requested
test("replaces objective only when requested", () => {
  const result = mergeConfirmedContext(
    {
      objective: "Original objective",
      background: "",
      instructions: "",
    },
    [candidate("11", "objective", "Replacement objective")],
    true
  );

  assert.equal(result.objective, "Replacement objective");
});

console.log(`\n${passed}/6 tests passed.`);
