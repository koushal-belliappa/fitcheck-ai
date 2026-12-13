export type AuthChannel = "email" | "phone";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?\d{7,15}$/;

export function normalizeEmailInput(raw: string): string | null {
  const cleaned = raw.trim().toLowerCase();
  return EMAIL_PATTERN.test(cleaned) ? cleaned : null;
}

export function normalizePhoneInput(raw: string): string | null {
  let stripped = raw.trim().replace(/[\s\-().]+/g, "");
  if (stripped.startsWith("00") && stripped.length > 4) {
    stripped = `+${stripped.slice(2)}`;
  }
  return PHONE_PATTERN.test(stripped) ? stripped : null;
}

export function isPhoneLikeInput(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes("@")) return false;
  return /^[+\d(\s][\d\s\-().+]*$/.test(trimmed);
}

export function classifyAuthIdentifier(
  raw: string
): { channel: AuthChannel; normalized: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.includes("@")) {
    const email = normalizeEmailInput(trimmed);
    return email ? { channel: "email", normalized: email } : null;
  }
  const phone = normalizePhoneInput(trimmed);
  return phone ? { channel: "phone", normalized: phone } : null;
}

export function maskAuthDestination(channel: AuthChannel, normalized: string): string {
  if (channel === "email") {
    const [local, domain] = normalized.split("@");
    const prefix = local.slice(0, Math.min(2, local.length));
    return `${prefix}***@${domain}`;
  }
  const tail = normalized.slice(-4);
  return normalized.startsWith("+") ? `+•••${tail}` : `•••${tail}`;
}
