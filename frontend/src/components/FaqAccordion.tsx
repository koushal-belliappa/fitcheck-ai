import { useState, type KeyboardEvent } from "react";

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export const FAQ_ITEMS: FaqItem[] = [
  {
    id: "shops",
    question: "Which shops work?",
    answer:
      "You can test immediately on our two labelled SAMPLE tees or paste any online shopping URL. When an external retailer omits machine-readable size data, you can scan a chart screenshot or enter the chart rows directly.",
  },
  {
    id: "no-chart",
    question: "What if there is no size chart?",
    answer:
      "FitCheck AI never guesses from thin air. If a chart is missing or unclear, it stays in intake mode so you can upload a screenshot, confirm units and laid-flat vs circumference basis, or enter your own rows.",
  },
  {
    id: "accuracy",
    question: "How accurate is it?",
    answer:
      "Your size comes from deterministic geometry matching the product chart against your chest measurement and ease preference. Every result displays High, Medium, or Low confidence alongside its exact chart and review sources.",
  },
  {
    id: "photo",
    question: "What happens to my photo?",
    answer:
      "Virtual try-on is always optional. Photos in live mode require explicit versioned consent, are stripped of EXIF metadata, are never used for model training, and are deleted automatically within 1 hour.",
  },
  {
    id: "guarantee",
    question: "Is the try-on a size guarantee?",
    answer:
      "No. Visual preview. Your size recommendation comes from the chart. The preview illustrates silhouette and outfit pairing; garment fit math drives the recommended size.",
  },
  {
    id: "pricing",
    question: "What can guests use vs signed-in accounts?",
    answer:
      "Guests can inspect charts, calculate sizes, and run try-on previews immediately. Creating a free account unlocks saved profiles, brand size memory, wishlist persistence, fit outcome tracking, and revocable share links.",
  },
];

export function FaqAccordion() {
  const [openId, setOpenId] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      const next = FAQ_ITEMS[(index + 1) % FAQ_ITEMS.length];
      if (next) document.getElementById(`faq-trigger-${next.id}`)?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      const prev = FAQ_ITEMS[(index - 1 + FAQ_ITEMS.length) % FAQ_ITEMS.length];
      if (prev) document.getElementById(`faq-trigger-${prev.id}`)?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      document.getElementById(`faq-trigger-${FAQ_ITEMS[0]?.id}`)?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      document.getElementById(`faq-trigger-${FAQ_ITEMS[FAQ_ITEMS.length - 1]?.id}`)?.focus();
    }
  };

  return (
    <div className="divide-y divide-[var(--line)] rounded-[16px] border border-[var(--line)] bg-[var(--surface)] shadow-[var(--card-shadow)]">
      {FAQ_ITEMS.map((item, idx) => {
        const isOpen = openId === item.id;
        const triggerId = `faq-trigger-${item.id}`;
        const panelId = `faq-panel-${item.id}`;

        return (
          <div key={item.id} className="px-5 sm:px-6">
            <h3 className="text-[17px] font-semibold text-[var(--ink)]">
              <button
                id={triggerId}
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpenId(isOpen ? null : item.id)}
                onKeyDown={(e) => handleKeyDown(e, idx)}
                className="flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-4 py-3 text-left"
              >
                <span>{item.question}</span>
                <span
                  aria-hidden="true"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-[var(--mist)] text-[16px] font-bold text-[var(--ink)]"
                >
                  {isOpen ? "−" : "+"}
                </span>
              </button>
            </h3>
            <div
              id={panelId}
              role="region"
              aria-labelledby={triggerId}
              hidden={!isOpen}
              className="pb-5 text-[15px] leading-relaxed text-[var(--muted)]"
            >
              <p>{item.answer}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
