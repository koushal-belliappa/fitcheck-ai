export const clientEnv = {
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL as string | undefined) || "",
  enableGoogleSignIn: import.meta.env.VITE_ENABLE_GOOGLE_SIGNIN === "true",
  enableMagicLink: import.meta.env.VITE_ENABLE_MAGIC_LINK === "true",
};
