import { create } from "zustand";
import { persist } from "zustand/middleware";

type Theme = "light" | "dark";

interface UiState {
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (t: Theme) => void;
}

/** UI 환경설정(다크모드) 전역 상태 — localStorage 영속.
 *  CHYM-AKI 는 다크모드로 통일 — 기본 테마는 dark(토글로 일시 전환 가능). */
export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      theme: "dark",
      toggleTheme: () => set((s) => ({ theme: s.theme === "light" ? "dark" : "light" })),
      setTheme: (theme) => set({ theme }),
    }),
    // 키 변경(v2)으로 과거에 저장된 light 설정을 무효화 → dark 기본값으로 재초기화.
    { name: "chym-ui-v2" },
  ),
);

/** <html> 에 .dark 클래스를 동기화한다. main 에서 구독. */
export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  if (theme === "dark") root.classList.add("dark");
  else root.classList.remove("dark");
}
