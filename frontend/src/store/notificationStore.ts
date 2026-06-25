import { create } from "zustand";
import type { AppNotification, NotificationInput } from "@/types";
import { NotificationFactory } from "@/lib/notificationFactory";
import { eventBus, eventToNotification } from "@/features/notification/events";
import { notificationService } from "@/services/notificationService";
import type { Department } from "@/types";

interface NotificationState {
  /** 영속 알림 로그(INFO 토스트 제외 — 드로어 히스토리). */
  items: AppNotification[];
  /** INFO 활성 토스트(휘발성). */
  toasts: AppNotification[];
  /** WARNING 활성 배너. */
  banners: AppNotification[];
  /** CRITICAL 모달 큐. */
  modalQueue: AppNotification[];
  /** ACTION_REQUIRED 우측 드로어 열림 여부. */
  drawerOpen: boolean;

  /** Factory 로 생성 후 severity→채널로 라우팅한다(알림 흐름의 단일 진입점). */
  notify: (input: NotificationInput) => AppNotification;
  /** 초기 시드(부서별 히스토리). */
  seed: (inputs: NotificationInput[]) => void;
  /** Observer 시작 — 이벤트 버스 구독 + 부서별 라이브 시뮬. 해제 함수 반환. */
  startObserver: (dept: Department) => () => void;

  dismissToast: (id: string) => void;
  dismissBanner: (id: string) => void;
  dismissModal: () => void;
  setDrawerOpen: (open: boolean) => void;
  markRead: (id: string) => void;
  markAllRead: (dept: Department) => void;
}

/** severity 채널에 따라 상태 버킷으로 라우팅. */
function route(state: NotificationState, n: AppNotification): Partial<NotificationState> {
  const channel = NotificationFactory.channelOf(n.severity);
  // 토스트를 제외한 모든 알림은 드로어 히스토리에 적재
  const base = channel === "toast" ? {} : { items: [n, ...state.items] };
  switch (channel) {
    case "toast":
      return { ...base, toasts: [...state.toasts, n] };
    case "banner":
      return { ...base, banners: [n, ...state.banners] };
    case "drawer":
      return { ...base, drawerOpen: true }; // 드로어 자동 열림 + items 에 표시
    case "modal":
      return { ...base, modalQueue: [...state.modalQueue, n] };
  }
}

export const useNotificationStore = create<NotificationState>((set, get) => ({
  items: [],
  toasts: [],
  banners: [],
  modalQueue: [],
  drawerOpen: false,

  notify(input) {
    const n = NotificationFactory.create(input);
    set((state) => route(state, n));
    return n;
  },

  seed(inputs) {
    const created = inputs.map((i) => NotificationFactory.create(i));
    // 시드는 히스토리에만 적재(자동 팝업 없음)
    set({ items: created.filter((n) => n.severity !== "INFO") });
  },

  startObserver(dept) {
    const off = eventBus.subscribe((e) => get().notify(eventToNotification(e)));
    const stopSim = notificationService.simulate(dept);
    return () => {
      off();
      stopSim();
    };
  },

  dismissToast(id) {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },
  dismissBanner(id) {
    set((s) => ({ banners: s.banners.filter((b) => b.id !== id) }));
  },
  dismissModal() {
    set((s) => ({ modalQueue: s.modalQueue.slice(1) }));
  },
  setDrawerOpen(open) {
    set({ drawerOpen: open });
  },
  markRead(id) {
    set((s) => ({ items: s.items.map((n) => (n.id === id ? { ...n, read: true } : n)) }));
  },
  markAllRead(dept) {
    set((s) => ({ items: s.items.map((n) => (n.department === dept ? { ...n, read: true } : n)) }));
  },
}));
