import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { prefersReducedMotion } from "./webgl";

export type Theme = "light" | "dark";

export interface ThemeTransitionOrigin {
  x?: number;
  y?: number;
  element?: HTMLElement | null;
}

interface ThemeContextValue {
  theme: Theme;
  toggleTheme: (origin?: ThemeTransitionOrigin | HTMLElement | null) => void;
  setTheme: (next: Theme) => void;
}

const STORAGE_KEY = "fitcheck-theme";

const ThemeContext = createContext<ThemeContextValue | null>(null);

function resolveInitialTheme(): Theme {
  if (typeof window === "undefined") {
    return "light";
  }
  const attr = document.documentElement.dataset.theme;
  if (attr === "dark" || attr === "light") {
    return attr;
  }
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "dark" || saved === "light") {
      return saved;
    }
  } catch {
    // Ignore storage access failures in restricted environments.
  }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyThemeToRoot(next: Theme): void {
  const root = document.documentElement;
  root.dataset.theme = next;
  root.classList.toggle("dark", next === "dark");
  root.style.colorScheme = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Ignore storage write errors.
  }
}

function resolveOriginCoordinates(origin?: ThemeTransitionOrigin | HTMLElement | null): {
  x: number;
  y: number;
} {
  if (typeof window === "undefined") {
    return { x: 0, y: 0 };
  }
  if (origin && "getBoundingClientRect" in origin) {
    const rect = origin.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    }
  } else if (origin && (typeof origin.x === "number" || typeof origin.y === "number")) {
    if (origin.element) {
      const rect = origin.element.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      }
    }
    if (typeof origin.x === "number" && typeof origin.y === "number") {
      return { x: origin.x, y: origin.y };
    }
  }
  return { x: Math.max(0, window.innerWidth - 52), y: 34 };
}

type DocumentWithViewTransition = Document & {
  startViewTransition?: (updateCallback: () => void) => {
    ready: Promise<void>;
    finished: Promise<void>;
  };
};

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(resolveInitialTheme);

  useEffect(() => {
    applyThemeToRoot(theme);
  }, [theme]);

  const setTheme = useCallback((next: Theme) => {
    applyThemeToRoot(next);
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(
    (origin?: ThemeTransitionOrigin | HTMLElement | null) => {
      const next: Theme = theme === "dark" ? "light" : "dark";
      const root = document.documentElement;
      const reduced = prefersReducedMotion();

      if (reduced) {
        applyThemeToRoot(next);
        setThemeState(next);
        return;
      }

      const doc = document as DocumentWithViewTransition;
      if (typeof doc.startViewTransition === "function" && typeof root.animate === "function") {
        const { x: cx, y: cy } = resolveOriginCoordinates(origin);
        root.dataset.inkTransition = "active";
        root.classList.add("theme-switching");

        let transition;
        try {
          transition = doc.startViewTransition(() => {
            applyThemeToRoot(next);
            flushSync(() => {
              setThemeState(next);
            });
          });
        } catch {
          delete root.dataset.inkTransition;
          root.classList.remove("theme-switching");
          applyThemeToRoot(next);
          setThemeState(next);
          return;
        }

        const cleanup = () => {
          delete root.dataset.inkTransition;
          root.classList.remove("theme-switching");
        };

        transition.ready
          .then(() => {
            const maxR = Math.hypot(
              Math.max(cx, window.innerWidth - cx),
              Math.max(cy, window.innerHeight - cy)
            );
            // Expand 3.2x max radius so the solid core of the organic blotch covers every corner by 750ms
            const endSize = Math.max(320, Math.ceil(maxR * 3.2));
            const midSize = Math.round(endSize * 0.44);

            const anim = root.animate(
              [
                {
                  maskSize: "18px 18px",
                  maskPosition: `${Math.round(cx - 9)}px ${Math.round(cy - 9)}px`,
                },
                {
                  maskSize: `${midSize}px ${midSize}px`,
                  maskPosition: `${Math.round(cx - midSize / 2)}px ${Math.round(cy - midSize / 2)}px`,
                  offset: 0.45,
                },
                {
                  maskSize: `${endSize}px ${endSize}px`,
                  maskPosition: `${Math.round(cx - endSize / 2)}px ${Math.round(cy - endSize / 2)}px`,
                },
              ],
              {
                duration: 750,
                easing: "cubic-bezier(0.22, 0.85, 0.25, 1)",
                fill: "forwards",
                pseudoElement: "::view-transition-new(root)",
              }
            );
            return anim.finished;
          })
          .catch(() => {
            // Gracefully settle when browser skips pseudo-element animation
          })
          .finally(() => {
            void transition.finished.finally(cleanup);
          });
        return;
      }

      // Compatibility short crossfade fallback when View Transitions are unavailable
      root.classList.add("theme-crossfade");
      applyThemeToRoot(next);
      setThemeState(next);
      window.setTimeout(() => {
        root.classList.remove("theme-crossfade");
      }, 240);
    },
    [theme]
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      setTheme,
      toggleTheme,
    }),
    [setTheme, theme, toggleTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used within ThemeProvider");
  }
  return ctx;
}
