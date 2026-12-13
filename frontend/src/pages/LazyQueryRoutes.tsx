import { Navigate, Route, Routes } from "react-router-dom";
import AppHomePage from "./AppHomePage";
import BrandSheetPage from "./BrandSheetPage";
import LegalPage from "./LegalPage";
import NotFoundPage from "./NotFoundPage";
import PersonalToolsPage from "./PersonalToolsPage";
import PublicSharePage from "./PublicSharePage";

export default function LazyQueryRoutes() {
  return (
    <Routes>
      <Route path="/app" element={<AppHomePage />} />
      <Route path="/check" element={<AppHomePage />} />
      <Route path="/tools" element={<PersonalToolsPage />} />
      <Route path="/share/:token" element={<PublicSharePage />} />
      <Route path="/brand" element={<BrandSheetPage />} />
      <Route path="/terms" element={<LegalPage kind="terms" />} />
      <Route path="/privacy" element={<LegalPage kind="privacy" />} />
      <Route path="/contact" element={<LegalPage kind="contact" />} />
      <Route path="/forgot-password" element={<Navigate to="/signin?mode=forgot" replace />} />
      <Route path="/create-account" element={<Navigate to="/signin?mode=register" replace />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
