import { Suspense, lazy, type ComponentType } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "./lib/theme";

export const loadFrontPage = () => import("./pages/FrontPage");
export const loadSignInPage = () => import("./pages/SignInPage");

const LazyFrontPage = lazy(loadFrontPage);
const LazySignInPage = lazy(loadSignInPage);
const AppRoutesWithQuery = lazy(() => import("./pages/LazyQueryRoutes"));

function RouteFallback() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--paper)] text-[var(--muted)]">
      Loading FitCheck AI...
    </div>
  );
}

export interface AppRoutesProps {
  resolvedFront?: ComponentType;
  resolvedSignIn?: ComponentType;
}

export function AppRoutes({
  resolvedFront: FrontComp,
  resolvedSignIn: SignInComp,
}: AppRoutesProps = {}) {
  const frontElement = FrontComp ? (
    <FrontComp />
  ) : (
    <Suspense fallback={<RouteFallback />}>
      <LazyFrontPage />
    </Suspense>
  );

  const signInElement = SignInComp ? (
    <SignInComp />
  ) : (
    <Suspense fallback={<RouteFallback />}>
      <LazySignInPage />
    </Suspense>
  );

  return (
    <Routes>
      <Route path="/" element={frontElement} />
      <Route path="/signin" element={signInElement} />
      <Route path="/login" element={signInElement} />
      <Route
        path="/*"
        element={
          <Suspense fallback={<RouteFallback />}>
            <AppRoutesWithQuery />
          </Suspense>
        }
      />
    </Routes>
  );
}

export function App(props: AppRoutesProps) {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <AppRoutes {...props} />
      </BrowserRouter>
    </ThemeProvider>
  );
}

export default App;
