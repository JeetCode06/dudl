/**
 * Short random id. Uses crypto.getRandomValues, which (unlike crypto.randomUUID)
 * is also available on plain-HTTP origins such as a LAN dev server.
 */
export function createId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
