import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

const rootEl = document.getElementById("root")!;
const prerenderedPath = rootEl.getAttribute("data-prerendered");
const matchesRoute =
  (prerenderedPath === "/" && window.location.pathname === "/") ||
  (prerenderedPath === "/signin" && window.location.pathname === "/signin");

if (matchesRoute && rootEl.firstElementChild) {
  hydrateRoot(
    rootEl,
    <StrictMode>
      <App />
    </StrictMode>
  );
} else {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
