import { MAX_CANVAS_POINTS, MAX_CANVAS_STROKES, MAX_STROKE_POINTS, type Stroke } from "@dudl/shared";

interface StoredStroke extends Stroke {
  authorId: string;
}

/** How many undone strokes can be redone. */
const MAX_REDO = 50;

/**
 * Authoritative copy of a room's drawing. Used to bring late joiners up to
 * date, to check that players only extend their own strokes, and to keep the
 * undo/redo history.
 */
export class CanvasState {
  private strokes: StoredStroke[] = [];
  private readonly byId = new Map<string, StoredStroke>();
  private totalPoints = 0;
  /** Undone strokes, most recent last. */
  private redoStack: StoredStroke[] = [];

  get pointCount(): number {
    return this.totalPoints;
  }

  /** Adds a stroke. Returns false if the id already exists or a limit would be exceeded. */
  start(stroke: Stroke, authorId: string): boolean {
    if (!this.add({ ...stroke, points: [...stroke.points], authorId })) return false;
    // Drawing something new discards the redo history, as in any editor.
    this.redoStack = [];
    return true;
  }

  /** Appends points to an existing stroke owned by `authorId`. Returns false if rejected. */
  append(id: string, authorId: string, points: number[]): boolean {
    const stroke = this.byId.get(id);
    if (!stroke || stroke.authorId !== authorId || stroke.tool === "fill") return false;

    const count = points.length / 2;
    if (stroke.points.length / 2 + count > MAX_STROKE_POINTS) return false;
    if (this.totalPoints + count > MAX_CANVAS_POINTS) return false;

    stroke.points.push(...points);
    this.totalPoints += count;
    return true;
  }

  /** Removes the author's most recent stroke. Returns its id, or null if there is nothing to undo. */
  undo(authorId: string): string | null {
    for (let i = this.strokes.length - 1; i >= 0; i--) {
      const stroke = this.strokes[i]!;
      if (stroke.authorId !== authorId) continue;
      this.strokes.splice(i, 1);
      this.byId.delete(stroke.id);
      this.totalPoints -= stroke.points.length / 2;
      this.redoStack.push(stroke);
      if (this.redoStack.length > MAX_REDO) this.redoStack.shift();
      return stroke.id;
    }
    return null;
  }

  /** Restores the most recently undone stroke if it belongs to the author. */
  redo(authorId: string): Stroke | null {
    const stroke = this.redoStack.at(-1);
    if (!stroke || stroke.authorId !== authorId) return null;
    if (!this.add(stroke)) return null;
    this.redoStack.pop();
    return toPublic(stroke);
  }

  clear(): void {
    this.strokes = [];
    this.byId.clear();
    this.totalPoints = 0;
    this.redoStack = [];
  }

  /** Strokes in drawing order, without server-only fields. */
  snapshot(): Stroke[] {
    return this.strokes.map(toPublic);
  }

  private add(stroke: StoredStroke): boolean {
    const count = stroke.points.length / 2;
    if (this.byId.has(stroke.id)) return false;
    if (count > MAX_STROKE_POINTS) return false;
    if (this.strokes.length >= MAX_CANVAS_STROKES) return false;
    if (this.totalPoints + count > MAX_CANVAS_POINTS) return false;

    this.strokes.push(stroke);
    this.byId.set(stroke.id, stroke);
    this.totalPoints += count;
    return true;
  }
}

function toPublic({ id, tool, color, size, points }: StoredStroke): Stroke {
  return { id, tool, color, size, points: [...points] };
}
