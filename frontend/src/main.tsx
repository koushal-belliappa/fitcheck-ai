import { StrictMode, type ComponentType } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import App, { loadFrontPage, loadSignInPage } from "./App";
import "./index.css";

async function bootstrap() {
  const rootEl = document.getElementById("root")!;
  const prerenderedPath = rootEl.getAttribute("data-prerendered");
  const pathname = window.location.pathname;
  const matchesRoute =
    (prerenderedPath === "/" && pathname === "/") ||
    (prerenderedPath === "/signin" && pathname === "/signin");

  if (matchesRoute && rootEl.firstElementChild) {
    let resolvedFront: ComponentType | undefined;
    let resolvedSignIn: ComponentType | undefined;

    if (prerenderedPath === "/") {
      resolvedFront = (await loadFrontPage()).default;
    } else if (prerenderedPath === "/signin") {
      resolvedSignIn = (await loadSignInPage()).default;
    }

    hydrateRoot(
      rootEl,
      <StrictMode>
        <App resolvedFront={resolvedFront} resolvedSignIn={resolvedSignIn} />
      </StrictMode>
    );
    (window as Window & { __FITCHECK_HYDRATED__?: boolean }).__FITCHECK_HYDRATED__ = true;
    return;
  }

  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
  (window as Window & { __FITCHECK_HYDRATED__?: boolean }).__FITCHECK_HYDRATED__ = true;
}

void bootstrap();
