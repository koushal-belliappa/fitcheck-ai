import { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "./lib/theme";
import SignInPage from "./pages/SignInPage";

const AppRoutesWithQuery = lazy(() => import("./pages/LazyQueryRoutes"));

function RouteFallback() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--paper)] text-[var(--muted)]">
      Loading FitCheck AI...
    </div>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Navigate to="/signin" replace />} />
          <Route path="/signin" element={<SignInPage />} />
          <Route
            path="/*"
            element={
              <Suspense fallback={<RouteFallback />}>
                <AppRoutesWithQuery />
              </Suspense>
            }
          />
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  );
}

export default App;
