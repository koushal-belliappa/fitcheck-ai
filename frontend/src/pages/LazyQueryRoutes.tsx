import { lazy } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Route, Routes } from "react-router-dom";

const AppHomePage = lazy(() => import("./AppHomePage"));
const BrandSheetPage = lazy(() => import("./BrandSheetPage"));
const LegalPage = lazy(() => import("./LegalPage"));
const NotFoundPage = lazy(() => import("./NotFoundPage"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
    },
  },
});

export default function LazyQueryRoutes() {
  return (
    <QueryClientProvider client={queryClient}>
      <Routes>
        <Route path="/check" element={<AppHomePage />} />
        <Route path="/brand" element={<BrandSheetPage />} />
        <Route path="/terms" element={<LegalPage kind="terms" />} />
        <Route path="/privacy" element={<LegalPage kind="privacy" />} />
        <Route path="/forgot-password" element={<LegalPage kind="forgot" />} />
        <Route path="/create-account" element={<LegalPage kind="signup" />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </QueryClientProvider>
  );
}
