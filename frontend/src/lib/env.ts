export type ApiMode = "live" | "mock";

const rawApiMode = (import.meta.env.VITE_API_MODE as string | undefined)?.trim().toLowerCase();

export const clientEnv = {
  apiMode: (rawApiMode === "mock" ? "mock" : "live") as ApiMode,
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL as string | undefined) || "",
  enableGoogleSignIn: import.meta.env.VITE_ENABLE_GOOGLE_SIGNIN === "true",
  enableMagicLink: import.meta.env.VITE_ENABLE_MAGIC_LINK === "true",
};
