import { Navigate, Route, Routes } from "react-router-dom";
import { MainApp } from "../pages/MainApp";
import { LoginPage } from "../pages/LoginPage";
import { SharePage } from "../pages/SharePage";
import { CollaborationPage } from "../pages/CollaborationPage";
import { RequireAuth } from "../components/ui/RequireAuth";

/** 应用根组件，根据当前路径渲染登录页或主应用。 */
export function App() {
  return (
    <Routes>
      <Route
        path="/"
        element={
          <RequireAuth>
            <MainApp />
          </RequireAuth>
        }
      />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/s/:token" element={<SharePage />} />
      <Route
        path="/j/:token"
        element={
          <RequireAuth>
            <CollaborationPage />
          </RequireAuth>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
