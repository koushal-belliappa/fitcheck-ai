import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AppShell } from "../components/AppShell";
import { v1Api } from "../lib/v1Api";

export type LegalPageKind = "terms" | "privacy" | "contact" | "forgot-password" | "create-account";

const COPY: Record<LegalPageKind, { title: string; subtitle: string; body: string[] }> = {
  privacy: {
    title: "Privacy & Data Rights",
    subtitle: "Purpose-limited garment sizing and automatic photo cleanup.",
    body: [
      "Size matching compares your numeric measurements against the garment chart and review signals. Your chest number is stored only inside profiles you choose to save.",
      "Optional virtual try-on strips EXIF metadata before processing, never uses photos for model training, and deletes temporary photos automatically upon completion or within 1 hour.",
      "Public share links publish only the brand, item title, recommended tag, and chart range — never photos, emails, or body measurements.",
    ],
  },
  terms: {
    title: "Terms of Use",
    subtitle: "Clear sizing guidance backed by chart evidence.",
    body: [
      "FitCheck AI provides deterministic size recommendations derived from brand charts, fit ease preferences, and review notes. Visual try-on previews illustrate outfit and silhouette pairing and are not a physical fit guarantee.",
      "Retailer pages are only imported at your explicit request and respect robots and size caps. Simulated items are always labelled SAMPLE.",
    ],
  },
  contact: {
    title: "Contact FitCheck AI",
    subtitle: "Questions about size engine accuracy, privacy requests, or retailer chart fixes.",
    body: [
      "Privacy exports, temporary photo deletions, and account deletions can be completed immediately inside your Privacy Center below without filing a support ticket.",
      "Project documentation and architecture specifications live alongside the repository source.",
    ],
  },
  "forgot-password": {
    title: "Reset Password",
    subtitle: "Single-use 6-digit password reset verification.",
    body: [
      "Request a single-use 6-digit code via your registered email address or phone number on the Sign in page to set a new password.",
    ],
  },
  "create-account": {
    title: "Create Account",
    subtitle: "Upgrade from Guest mode while keeping your active product and numbers.",
    body: [
      "Create an account directly on the Sign in screen by toggling the Create account tab so your current workspace is preserved automatically.",
    ],
  },
};

export default function LegalPage({ kind }: { kind: LegalPageKind }) {
  const doc = COPY[kind];
  const [authenticated, setAuthenticated] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exportedJson, setExportedJson] = useState<string | null>(null);

  useEffect(() => {
    if (kind !== "privacy") return;
    let cancelled = false;
    v1Api
      .getSession()
      .then((s) => {
        if (!cancelled) setAuthenticated(s.authenticated);
      })
      .catch(() => {
        if (!cancelled) setAuthenticated(false);
      });
    const unsub = v1Api.onSessionChange((next) => {
      if (!cancelled) setAuthenticated(next.authenticated);
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [kind]);

  const handleExport = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const payload = await v1Api.exportPrivacyData();
      const jsonText = JSON.stringify(payload, null, 2);
      setExportedJson(jsonText);
      const blob = new Blob([jsonText], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "fitcheck-privacy-export.json";
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg("Downloaded your account export JSON.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not export data.");
    }
  };

  const handleDeleteAccount = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await v1Api.deleteAccount();
      setAuthenticated(false);
      setExportedJson(null);
      setStatusMsg(
        "Your account, profiles, wishlist, shares, and temporary photos have been deleted."
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Sign in recently before permanently deleting your account."
      );
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="rounded-[18px] border border-[var(--line)] bg-[var(--surface)] p-6 shadow-[var(--card-shadow)] sm:p-8">
          <h1 className="font-display text-[38px] leading-tight font-bold text-[var(--ink)]">
            {doc.title}
          </h1>
          <p className="mt-2 text-[16px] text-[var(--muted)]">{doc.subtitle}</p>

          <div className="mt-5 space-y-4 text-[15px] leading-relaxed text-[var(--ink)]">
            {doc.body.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to="/app"
              className="inline-flex h-[48px] items-center rounded-[12px] bg-[var(--forest)] px-5 text-[14px] font-semibold text-[var(--forest-ink)]"
            >
              Open Workspace
            </Link>
            <Link
              to="/"
              className="inline-flex h-[48px] items-center rounded-[12px] border border-[var(--line)] bg-[var(--paper)] px-5 text-[14px] font-semibold text-[var(--ink)]"
            >
              Back to home
            </Link>
          </div>
        </div>

        {kind === "privacy" && (
          <section
            aria-labelledby="privacy-controls-heading"
            className="rounded-[18px] border border-[var(--line)] bg-[var(--surface)] p-6 shadow-[var(--card-shadow)] sm:p-8"
          >
            <h2 id="privacy-controls-heading" className="font-display text-[28px] font-bold">
              Account Data Controls
            </h2>

            {errorMsg && (
              <p
                role="alert"
                className="mt-3 rounded-[10px] bg-[var(--danger-bg)] px-3.5 py-2.5 text-[13px] font-semibold text-[var(--danger-text)]"
              >
                {errorMsg}
              </p>
            )}
            {statusMsg && (
              <p
                role="status"
                className="mt-3 rounded-[10px] bg-[var(--mist)] px-3.5 py-2.5 text-[13px] font-semibold text-[var(--forest)]"
              >
                {statusMsg}
              </p>
            )}

            {authenticated ? (
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleExport}
                  className="inline-flex h-[48px] cursor-pointer items-center rounded-[12px] border border-[var(--forest)] bg-[var(--surface)] px-5 text-[14px] font-semibold text-[var(--forest)] hover:bg-[var(--mist)]"
                >
                  Export my account JSON
                </button>
                <button
                  type="button"
                  onClick={handleDeleteAccount}
                  className="inline-flex h-[48px] cursor-pointer items-center rounded-[12px] border border-[var(--danger-text)] bg-[var(--danger-bg)] px-5 text-[14px] font-semibold text-[var(--danger-text)]"
                >
                  Permanently delete account
                </button>
              </div>
            ) : (
              <div className="mt-4 flex flex-wrap items-center gap-3 text-[14px] text-[var(--muted)]">
                <span>
                  Sign in to export your saved profiles/history JSON or delete an account.
                </span>
                <Link
                  to="/signin?next=%2Fprivacy"
                  className="font-semibold text-[var(--forest)] underline underline-offset-4"
                >
                  Sign in
                </Link>
              </div>
            )}

            {exportedJson && (
              <pre className="mt-4 max-h-60 overflow-auto rounded-[12px] border border-[var(--line)] bg-[var(--paper)] p-3 text-[12px]">
                {exportedJson}
              </pre>
            )}
          </section>
        )}
      </div>
    </AppShell>
  );
}
