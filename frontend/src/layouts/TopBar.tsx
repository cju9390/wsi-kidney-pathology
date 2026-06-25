import { Bell, User } from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import { useNotificationStore } from "@/store/notificationStore";
import { ROLE_LABEL } from "@/types";

/** 상단바 — 현재 화면 제목 + 알림 벨(미읽음 배지) + 로그인 사용자. */
export function TopBar({ title }: { title: string }) {
  const user = useAuthStore((s) => s.user);
  const setDrawerOpen = useNotificationStore((s) => s.setDrawerOpen);
  const unread = useNotificationStore((s) => s.items.filter((n) => !n.read && n.department === user?.role).length);

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-card px-5">
      <div className="flex items-center gap-2">
        <span className="size-2 rounded-full bg-primary" />
        <h1 className="text-sm font-semibold text-foreground">
          {user ? `${user.name}님 환영합니다` : "CHYM"}
          <span className="ml-2 font-normal text-muted-foreground">· {title}</span>
        </h1>
      </div>
      <div className="flex items-center gap-3">
        <button
          onClick={() => setDrawerOpen(true)}
          className="relative flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          title="알림"
        >
          <Bell className="size-[18px]" />
          {unread > 0 && (
            <span className="absolute right-1 top-1 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[9px] font-bold text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>
        {user && (
          <div className="flex items-center gap-2">
            <div className="text-right">
              <p className="text-xs font-semibold text-foreground">{user.name}</p>
              <p className="text-[10px] text-muted-foreground">{ROLE_LABEL[user.role]}</p>
            </div>
            <div className="flex size-8 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
              <User className="size-4" />
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
