import { useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { NotificationOutlet } from "@/features/notification/NotificationOutlet";
import { useNotificationStore } from "@/store/notificationStore";
import { useAuthStore } from "@/store/authStore";
import { seedNotifications } from "@/mock/notifications";

/** 경로 → 상단바 제목. */
const TITLE: Record<string, string> = {
  "/admin": "관리자 콘솔",
  "/emergency": "응급의학과 · 병상 관제",
  "/nephrology": "신장내과 · 진료",
  "/pathology": "병리과 · 판독",
};

/**
 * 인증 후 앱 셸 — 상단 알림 배너(전폭) + (사이드바 · 상단바 · 콘텐츠) + 전역 알림 채널.
 * 마운트 시 알림 히스토리를 시드하고 Observer(이벤트 구독 + 부서 라이브 시뮬)를 시작한다.
 */
export function AppLayout() {
  const { pathname } = useLocation();
  const role = useAuthStore((s) => s.user?.role);
  const seed = useNotificationStore((s) => s.seed);
  const startObserver = useNotificationStore((s) => s.startObserver);

  useEffect(() => {
    if (!role) return;
    seed(seedNotifications);
    const stop = startObserver(role);
    return stop;
  }, [role, seed, startObserver]);

  const title = Object.entries(TITLE).find(([p]) => pathname.startsWith(p))?.[1] ?? "CHYM";

  return (
    <div className="flex h-full flex-col">
      {/* 알림 채널: Banner 는 흐름 상 최상단 전폭, Toast/Drawer/Modal 은 오버레이(포지션 고정) */}
      <NotificationOutlet />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar title={title} />
          <main className="flex-1 overflow-y-auto bg-background p-4">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
