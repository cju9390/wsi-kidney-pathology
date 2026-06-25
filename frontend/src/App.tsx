import { useEffect } from "react";
import { RouterProvider } from "react-router-dom";
import { router } from "@/routes";
import { useUiStore, applyTheme } from "@/store/uiStore";

/**
 * 앱 루트 — 라우터 + 테마 동기화.
 * 알림 채널(Toast/Banner/Drawer/Modal)은 라우터 컨텍스트가 필요하므로 AppLayout 의
 * NotificationOutlet 에서 렌더한다(useNavigate 사용).
 */
export function App() {
  const theme = useUiStore((s) => s.theme);
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  return <RouterProvider router={router} />;
}
