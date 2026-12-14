import { MAX_CANVAS_POINTS, MAX_CANVAS_STROKES, MAX_STROKE_POINTS, type Stroke } from "@dudl/shared";

interface StoredStroke extends Stroke {
  authorId: string;
}

/**
 * Authoritative copy of a room's drawing. Used to bring late joiners up to
 * date and to check that players only extend their own strokes.
 */
export class CanvasState {
  private strokes: StoredStroke[] = [];
  private readonly byId = new Map<string, StoredStroke>();
  private totalPoints = 0;

  get pointCount(): number {
    return this.totalPoints;
  }

  /** Adds a stroke. Returns false if the id already exists or a limit would be exceeded. */
  start(stroke: Stroke, authorId: string): boolean {
    const count = stroke.points.length / 2;
    if (this.byId.has(stroke.id)) return false;
    if (count > MAX_STROKE_POINTS) return false;
    if (this.strokes.length >= MAX_CANVAS_STROKES) return false;
    if (this.totalPoints + count > MAX_CANVAS_POINTS) return false;

    const stored: StoredStroke = { ...stroke, points: [...stroke.points], authorId };
    this.strokes.push(stored);
    this.byId.set(stored.id, stored);
    this.totalPoints += count;
    return true;
  }

  /** Appends points to an existing stroke owned by `authorId`. Returns false if rejected. */
  append(id: string, authorId: string, points: number[]): boolean {
    const stroke = this.byId.get(id);
    if (!stroke || stroke.authorId !== authorId) return false;

    const count = points.length / 2;
    if (stroke.points.length / 2 + count > MAX_STROKE_POINTS) return false;
    if (this.totalPoints + count > MAX_CANVAS_POINTS) return false;

    stroke.points.push(...points);
    this.totalPoints += count;
    return true;
  }

  clear(): void {
    this.strokes = [];
    this.byId.clear();
    this.totalPoints = 0;
  }

  /** Strokes in drawing order, without server-only fields. */
  snapshot(): Stroke[] {
    return this.strokes.map(({ id, tool, color, size, points }) => ({ id, tool, color, size, points }));
  }
}
