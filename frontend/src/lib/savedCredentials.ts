export interface SavedLoginHint {
  identifier: string;
  method: "phone" | "email" | "google";
  displayName?: string | null;
  hasBrowserCredential: boolean;
  savedAt: string;
}

const SAVED_LOGIN_STORAGE_KEY = "fitcheck.saved_login_v2";
const LEGACY_SAVED_LOGIN_STORAGE_KEYS = ["fitcheck.saved_login_v1"] as const;

interface PasswordCredentialConstructorLike {
  new (init: { id: string; password: string; name?: string }): Credential;
}

export function readSavedLoginHint(): SavedLoginHint | null {
  try {
    for (const legacyKey of LEGACY_SAVED_LOGIN_STORAGE_KEYS) {
      window.localStorage.removeItem(legacyKey);
    }
    const raw = window.localStorage.getItem(SAVED_LOGIN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedLoginHint>;
    if (typeof parsed.identifier !== "string" || !parsed.identifier.trim()) return null;
    const method =
      parsed.method === "email" || parsed.method === "google" ? parsed.method : "phone";
    return {
      identifier: parsed.identifier.trim(),
      method,
      displayName: typeof parsed.displayName === "string" ? parsed.displayName : null,
      hasBrowserCredential: Boolean(parsed.hasBrowserCredential),
      savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function writeSavedLoginHint(input: {
  identifier: string;
  method: "phone" | "email" | "google";
  displayName?: string | null;
  hasBrowserCredential?: boolean;
}): SavedLoginHint | null {
  const cleanId = input.identifier.trim();
  if (!cleanId) return null;
  const payload: SavedLoginHint = {
    identifier: cleanId,
    method: input.method,
    displayName: input.displayName ?? null,
    hasBrowserCredential: Boolean(input.hasBrowserCredential),
    savedAt: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(SAVED_LOGIN_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota / private-browsing blocks
  }
  return payload;
}

export function clearSavedLoginHint(): void {
  try {
    window.localStorage.removeItem(SAVED_LOGIN_STORAGE_KEY);
  } catch {
    // ignore storage blocks
  }
}

export function supportsBrowserCredentialStore(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as { PasswordCredential?: unknown };
  return (
    typeof navigator !== "undefined" &&
    Boolean(navigator.credentials?.store) &&
    typeof w.PasswordCredential === "function"
  );
}

/**
 * Ask the browser's native password manager (Credential Management API) to remember
 * credentials securely. Plaintext passwords are never written to localStorage.
 */
export async function storeBrowserPasswordCredential(input: {
  identifier: string;
  password: string;
  name?: string | null;
}): Promise<boolean> {
  if (typeof window === "undefined") return false;
  try {
    const w = window as unknown as { PasswordCredential?: PasswordCredentialConstructorLike };
    if (
      typeof w.PasswordCredential === "function" &&
      typeof navigator !== "undefined" &&
      navigator.credentials?.store
    ) {
      const cred = new w.PasswordCredential({
        id: input.identifier.trim(),
        password: input.password,
        name: input.name?.trim() || input.identifier.trim(),
      });
      await navigator.credentials.store(cred);
      return true;
    }
  } catch {
    // Browsers in insecure/headless or embedded contexts may reject credential store silently
  }
  return false;
}

export const externalAuthRedirect = {
  assign(url: string): void {
    window.location.assign(url);
  },
};

export async function getBrowserPasswordCredential(): Promise<{
  identifier: string;
  password: string;
} | null> {
  if (typeof window === "undefined") return null;
  try {
    if (typeof navigator === "undefined" || !navigator.credentials?.get) return null;
    const cred = (await navigator.credentials.get({
      password: true,
      mediation: "optional",
    } as CredentialRequestOptions)) as { id?: string; password?: string } | null;
    if (cred && typeof cred.id === "string" && typeof cred.password === "string") {
      return { identifier: cred.id, password: cred.password };
    }
  } catch {
    // ignore unsupported or dismissed prompt
  }
  return null;
}
