import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Stroke } from "@dudl/shared";
import { CanvasState } from "./canvas";
import { parseStroke } from "./validation/drawing";

const stroke = (id: string, extra: Partial<Stroke> = {}): Stroke => ({
  id,
  tool: "brush",
  color: "#000000",
  size: 10,
  points: [10, 10, 20, 20],
  ...extra,
});

describe("CanvasState undo/redo", () => {
  test("undo removes the author's latest stroke; redo restores it", () => {
    const canvas = new CanvasState();
    canvas.start(stroke("aaaaaa1"), "alice");
    canvas.start(stroke("aaaaaa2"), "alice");
    assert.equal(canvas.undo("alice"), "aaaaaa2");
    assert.deepEqual(canvas.snapshot().map((s) => s.id), ["aaaaaa1"]);
    assert.equal(canvas.redo("alice")?.id, "aaaaaa2");
    assert.deepEqual(canvas.snapshot().map((s) => s.id), ["aaaaaa1", "aaaaaa2"]);
  });

  test("undo only touches the requesting author's strokes", () => {
    const canvas = new CanvasState();
    canvas.start(stroke("aaaaaa1"), "alice");
    canvas.start(stroke("bbbbbb1"), "bob");
    assert.equal(canvas.undo("alice"), "aaaaaa1");
    assert.equal(canvas.undo("alice"), null);
    assert.equal(canvas.redo("bob"), null, "bob cannot redo alice's stroke");
  });

  test("a new stroke clears the redo history", () => {
    const canvas = new CanvasState();
    canvas.start(stroke("aaaaaa1"), "alice");
    canvas.undo("alice");
    canvas.start(stroke("aaaaaa2"), "alice");
    assert.equal(canvas.redo("alice"), null);
  });

  test("clear empties the canvas and the redo history", () => {
    const canvas = new CanvasState();
    canvas.start(stroke("aaaaaa1"), "alice");
    canvas.undo("alice");
    canvas.clear();
    assert.equal(canvas.redo("alice"), null);
    assert.equal(canvas.pointCount, 0);
  });

  test("point totals stay correct through undo and redo", () => {
    const canvas = new CanvasState();
    canvas.start(stroke("aaaaaa1"), "alice");
    canvas.append("aaaaaa1", "alice", [30, 30]);
    assert.equal(canvas.pointCount, 3);
    canvas.undo("alice");
    assert.equal(canvas.pointCount, 0);
    canvas.redo("alice");
    assert.equal(canvas.pointCount, 3);
  });

  test("fills cannot be extended with more points", () => {
    const canvas = new CanvasState();
    canvas.start(stroke("ffffff1", { tool: "fill", points: [50, 50] }), "alice");
    assert.equal(canvas.append("ffffff1", "alice", [60, 60]), false);
  });
});

describe("fill validation", () => {
  test("a fill must be exactly one point", () => {
    assert.ok(parseStroke(stroke("ffffff1", { tool: "fill", points: [50, 50] })));
    assert.equal(parseStroke(stroke("ffffff2", { tool: "fill", points: [50, 50, 60, 60] })), null);
    assert.equal(parseStroke(stroke("ffffff3", { tool: "spray" as never })), null);
  });
});
