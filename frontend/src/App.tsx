import { Navigate, Route, Routes } from "react-router-dom";
import { MainApp } from "./pages/MainApp";
import { SharePage } from "./pages/SharePage";

export function App() {
  return (
    <Routes>
      <Route path="/" element={<MainApp />} />
      <Route path="/s/:token" element={<SharePage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
