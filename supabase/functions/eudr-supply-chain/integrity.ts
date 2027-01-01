export const MAX_SHIPMENT_DOSSIER_BYTES = 10 * 1024 * 1024;

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  const record = value as Record<string, unknown>;
  return "{" + Object.keys(record).sort().map((key) =>
    JSON.stringify(key) + ":" + canonicalJson(record[key])
  ).join(",") + "}";
}

export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  const digestInput = new Uint8Array(bytes.byteLength);
  digestInput.set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", digestInput.buffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function isValidArchiveObjectPath(actorId: string, shipmentId: string, path: string): boolean {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuid.test(actorId) || !uuid.test(shipmentId)) return false;
  const file = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
  return new RegExp("^" + actorId + "/" + shipmentId + "/" + file + "\\.pdf$", "i").test(path);
}

export function validatePdfBytes(bytes: Uint8Array): "empty" | "too_large" | "invalid_signature" | null {
  if (bytes.byteLength < 1) return "empty";
  if (bytes.byteLength > MAX_SHIPMENT_DOSSIER_BYTES) return "too_large";
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") return "invalid_signature";
  return null;
}
