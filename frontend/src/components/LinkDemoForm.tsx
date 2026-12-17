import { useId, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { extractHttpUrl } from "../lib/browserImport";
import { saveWorkspaceSnapshot } from "../lib/workspaceStorage";
import { FindSizeIcon } from "./icons/FitCheckIcons";

export const SAMPLE_PRODUCT_URL = "https://sample.fitcheck.example/items/sample-tee-a";

export function validateProductUrl(
  rawValue: string
): { ok: true; url: string } | { ok: false; message: string } {
  const trimmed = extractHttpUrl(rawValue);
  if (!trimmed) {
    return { ok: false, message: "Paste a product link first, or try the two sample tees below." };
  }
  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }
  try {
    const parsed = new URL(candidate);
    if (!["http:", "https:"].includes(parsed.protocol) || !parsed.hostname.includes(".")) {
      return { ok: false, message: "Enter a full http:// or https:// shopping link." };
    }
    const host = parsed.hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1" || host.endsWith(".local")) {
      return {
        ok: false,
        message: "Local or private URLs are blocked. Use a public retailer link.",
      };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, message: "Could not read that link. Paste a valid product URL." };
  }
}

export interface LinkDemoFormProps {
  variant?: "hero" | "strip";
  onTrySamples?: () => void;
}

export function LinkDemoForm({ variant = "hero", onTrySamples }: LinkDemoFormProps) {
  const navigate = useNavigate();
  const inputId = useId();
  const errorId = useId();
  const [rawUrl, setRawUrl] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const checked = validateProductUrl(rawUrl);
    if (!checked.ok) {
      setError(checked.message);
      return;
    }
    setError(null);
    saveWorkspaceSnapshot({ url: checked.url });
    navigate(`/app?url=${encodeURIComponent(checked.url)}`, {
      state: { prefillUrl: checked.url },
    });
  };

  const handleTrySamples = () => {
    setError(null);
    if (onTrySamples) {
      onTrySamples();
      return;
    }
    navigate("/app?sample=sample-tee-a");
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="w-full">
      <label htmlFor={inputId} className="sr-only">
        Product link from an online shop
      </label>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
        <div className="relative flex-1">
          <input
            id={inputId}
            type="url"
            inputMode="url"
            value={rawUrl}
            onChange={(e) => {
              setRawUrl(e.target.value);
              if (error) setError(null);
            }}
            placeholder="Paste a link from a shopping site"
            aria-invalid={error ? "true" : "false"}
            aria-describedby={error ? errorId : undefined}
            className="h-[52px] w-full rounded-[12px] border border-[var(--field-border)] bg-[var(--surface)] px-4 text-[15px] text-[var(--ink)] placeholder:text-[var(--muted)] focus-visible:border-[var(--forest)] focus-visible:outline-none"
          />
        </div>

        <button
          type="submit"
          className="inline-flex h-[52px] shrink-0 cursor-pointer items-center justify-center gap-2 rounded-[14px] bg-[var(--forest)] px-6 text-[15px] font-semibold text-[var(--forest-ink)] transition-colors hover:bg-[var(--forest-hover)]"
        >
          <FindSizeIcon size={18} />
          <span>Find my size</span>
        </button>
      </div>

      {error && (
        <p
          id={errorId}
          role="alert"
          className="mt-2.5 rounded-[10px] bg-[var(--danger-bg)] px-3 py-2 text-[13px] font-medium text-[var(--danger-text)]"
        >
          {error}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[14px]">
        <button
          type="button"
          onClick={handleTrySamples}
          className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 font-semibold text-[var(--forest)] underline decoration-[var(--marigold)] decoration-2 underline-offset-4 hover:opacity-80"
        >
          <span>Try two sample tees</span>
          <span aria-hidden="true">→</span>
        </button>

        {variant === "hero" && (
          <button
            type="button"
            onClick={() => {
              setRawUrl(SAMPLE_PRODUCT_URL);
              setError(null);
            }}
            className="inline-flex min-h-[44px] cursor-pointer items-center text-[13px] font-medium text-[var(--muted)] underline underline-offset-2 hover:text-[var(--ink)]"
          >
            Fill SAMPLE link
          </button>
        )}

        <span className="text-[13px] text-[var(--muted)]">Works without sign-in.</span>
      </div>
    </form>
  );
}
