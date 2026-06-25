/**
 * Mock 비동기 헬퍼.
 * 모든 서비스는 이 delay 를 거쳐 Promise 를 반환한다 → 실제 fetch 로 교체할 때
 * 서비스 시그니처를 그대로 두고 내부만 바꾸면 되도록(백엔드 연동 포인트) 설계했다.
 */
export function delay<T>(value: T, ms = 350): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), ms));
}

/** 의도적 실패 시뮬레이션(에러 처리 데모용). */
export function fail(message: string, ms = 350): Promise<never> {
  return new Promise((_, reject) => setTimeout(() => reject(new Error(message)), ms));
}
