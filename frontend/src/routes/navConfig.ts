import type { LucideIcon } from "lucide-react";
import { LayoutDashboard, Ambulance, Stethoscope, Microscope } from "lucide-react";
import type { Role } from "@/types";

export interface NavItem {
  path: string;
  label: string;
  icon: LucideIcon;
}

/**
 * 직군별 네비게이션·기본 진입 경로. 각 직군은 자신의 부서 화면만 본다(접근 분리).
 * 배열 첫 항목이 로그인 직후 기본 경로.
 */
export const ROLE_NAV: Record<Role, NavItem[]> = {
  admin: [{ path: "/admin", label: "관리자", icon: LayoutDashboard }],
  emergency: [{ path: "/emergency", label: "응급의학과", icon: Ambulance }],
  nephrology: [{ path: "/nephrology", label: "신장내과", icon: Stethoscope }],
  pathology: [{ path: "/pathology", label: "병리과", icon: Microscope }],
};

/** 직군 기본 진입 경로. */
export function homePathFor(role: Role): string {
  return ROLE_NAV[role][0].path;
}
