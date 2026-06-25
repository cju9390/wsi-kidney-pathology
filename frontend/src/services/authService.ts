import type { Account, Role, SessionUser } from "@/types";
import { toSessionUser } from "@/types";
import { mockUsers } from "@/mock/users";
import { delay, fail } from "./http";

/** 가입 입력. */
export interface SignUpInput {
  username: string;
  password: string;
  name: string;
  role: Role;
  department: string;
}

/**
 * 인증 서비스 (Facade). 로그인/가입 — 내부적으로 in-memory 계정 배열을 사용.
 * 백엔드 연동 시: 각 메서드를 fetch('/api/auth/...') 로 교체.
 */
class AuthService {
  private accounts: Account[] = [...mockUsers];

  /** 로그인 — 승인된 계정만 통과. 실패 시 reject. */
  async login(username: string, password: string): Promise<SessionUser> {
    const acc = this.accounts.find((a) => a.username === username && a.password === password);
    if (!acc) return fail("아이디 또는 비밀번호가 올바르지 않습니다.");
    if (acc.approval === "pending") return fail("관리자 승인 대기 중인 계정입니다.");
    if (acc.approval === "rejected") return fail("승인이 거부된 계정입니다.");
    return delay(toSessionUser(acc));
  }

  /** 가입 — 승인 대기 상태로 계정 생성. */
  async signUp(input: SignUpInput): Promise<void> {
    if (this.accounts.some((a) => a.username === input.username)) {
      return fail("이미 사용 중인 아이디입니다.");
    }
    this.accounts.push({
      id: `u-${Date.now()}`,
      ...input,
      approval: "pending",
      createdAt: new Date().toISOString(),
      lastLoginAt: null,
    });
    return delay(undefined);
  }

  /** 전체 계정 조회(관리자). */
  async listAccounts(): Promise<Account[]> {
    return delay([...this.accounts]);
  }
}

export const authService = new AuthService();
