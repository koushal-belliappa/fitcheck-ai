import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import { AppRoutes } from "./App";
import { ThemeProvider } from "./lib/theme";
import FrontPage from "./pages/FrontPage";
import SignInPage from "./pages/SignInPage";

export function renderLandingHtml(): string {
  return renderToString(
    <StrictMode>
      <ThemeProvider>
        <StaticRouter location="/">
          <AppRoutes resolvedFront={FrontPage} resolvedSignIn={SignInPage} />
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
          <AppRoutes resolvedFront={FrontPage} resolvedSignIn={SignInPage} />
        </StaticRouter>
      </ThemeProvider>
    </StrictMode>
  );
}
