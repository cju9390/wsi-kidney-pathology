import { useState } from "react";
import { Sparkles, Loader2 } from "lucide-react";
import type { Patient, SoapDraft } from "@/types";
import { patientService } from "@/services/patientService";
import { useNotificationStore } from "@/store/notificationStore";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { EmptyState } from "@/components/common/EmptyState";

const SECTIONS: { key: keyof SoapDraft; label: string }[] = [
  { key: "subjective", label: "S · 주관적 소견" },
  { key: "objective", label: "O · 객관적 소견" },
  { key: "assessment", label: "A · 평가" },
  { key: "plan", label: "P · 계획" },
];

/**
 * AI 진료 초안 — 환자 대화 내용 입력 → SOAP 초안 생성(Mock).
 * 실제 AI 연동은 patientService.generateDraft 내부 교체로 대응(현재 규칙 기반 더미).
 */
export function SoapDraftPanel({ patient }: { patient: Patient }) {
  const [conversation, setConversation] = useState("");
  const [draft, setDraft] = useState<SoapDraft | null>(null);
  const [loading, setLoading] = useState(false);
  const notify = useNotificationStore((s) => s.notify);

  async function generate() {
    setLoading(true);
    const result = await patientService.generateDraft(patient, conversation);
    setDraft(result);
    setLoading(false);
    notify({ severity: "INFO", department: "nephrology", title: "SOAP 초안 생성", message: `${patient.name} 환자의 AI 진료 초안을 생성했습니다.` });
  }

  return (
    <div className="flex flex-col gap-3">
      <Textarea
        value={conversation}
        onChange={(e) => setConversation(e.target.value)}
        placeholder="환자와의 대화 내용을 입력하세요. (예: 어제부터 소변량이 줄고 부종이 생겼습니다…)"
        className="min-h-20"
      />
      <div className="flex items-center gap-2">
        <Button onClick={generate} disabled={loading || !conversation.trim()} className="self-start">
          {loading ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
          AI 진료 초안 생성
        </Button>
        {!conversation.trim() && <span className="text-[11px] text-muted-foreground">대화 내용을 입력해야 초안을 생성할 수 있습니다.</span>}
      </div>

      {draft ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {SECTIONS.map((s) => (
            <div key={s.key} className="rounded-lg border border-border bg-muted/30 p-3">
              <p className="mb-1 text-[11px] font-semibold text-primary">{s.label}</p>
              <p className="text-xs leading-relaxed text-foreground">{draft[s.key]}</p>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Sparkles}
          title="아직 생성된 초안이 없습니다"
          description="대화 내용을 입력하고 'AI 진료 초안 생성'을 누르면 SOAP 형식 초안이 표시됩니다."
        />
      )}
    </div>
  );
}
