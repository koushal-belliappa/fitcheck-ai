import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import { ThemeProvider } from "./lib/theme";
import FrontPage from "./pages/FrontPage";
import SignInPage from "./pages/SignInPage";

export function renderLandingHtml(): string {
  return renderToString(
    <StrictMode>
      <ThemeProvider>
        <StaticRouter location="/">
          <FrontPage />
        </StaticRouter>
      </ThemeProvider>
    </StrictMode>
  );
}

export function renderSignInHtml(): string {
  return renderToString(
    <StrictMode>
      <ThemeProvider>
        <StaticRouter location="/signin">
          <SignInPage />
        </StaticRouter>
      </ThemeProvider>
    </StrictMode>
  );
}
