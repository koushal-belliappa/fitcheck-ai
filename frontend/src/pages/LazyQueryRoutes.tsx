import { Suspense, lazy } from "react";
import { Navigate, Route, Routes } from "react-router-dom";

const AppHomePage = lazy(() => import("./AppHomePage"));
const PersonalToolsPage = lazy(() => import("./PersonalToolsPage"));
const SettingsPage = lazy(() => import("./SettingsPage"));
const PublicSharePage = lazy(() => import("./PublicSharePage"));
const BrandSheetPage = lazy(() => import("./BrandSheetPage"));
const LegalPage = lazy(() => import("./LegalPage"));
const NotFoundPage = lazy(() => import("./NotFoundPage"));

export default function LazyQueryRoutes() {
  return (
    <Suspense fallback={null}>
      <Routes>
        <Route path="/app" element={<AppHomePage />} />
        <Route path="/check" element={<AppHomePage />} />
        <Route path="/tools" element={<PersonalToolsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/share/:token" element={<PublicSharePage />} />
        <Route path="/brand" element={<BrandSheetPage />} />
        <Route path="/terms" element={<LegalPage kind="terms" />} />
        <Route path="/privacy" element={<LegalPage kind="privacy" />} />
        <Route path="/privacy-policy" element={<LegalPage kind="privacy" />} />
        <Route path="/contact" element={<LegalPage kind="contact" />} />
        <Route path="/forgot-password" element={<Navigate to="/signin?mode=forgot" replace />} />
        <Route path="/create-account" element={<Navigate to="/signin?mode=register" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}
