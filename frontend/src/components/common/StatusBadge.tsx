import { Badge, type BadgeProps } from "@/components/ui/badge";

type Tone = NonNullable<BadgeProps["tone"]>;

/**
 * 상태 배지 — 라벨 + 의미 색상(tone)을 한 번에. 도메인 상태값을
 * tone 으로 매핑하는 헬퍼와 함께 사용한다(협진 상태/위험도/승인 등).
 */
export function StatusBadge({ label, tone, dot }: { label: string; tone: Tone; dot?: boolean }) {
  return (
    <Badge tone={tone}>
      {dot && <span className="size-1.5 rounded-full bg-current" />}
      {label}
    </Badge>
  );
}
