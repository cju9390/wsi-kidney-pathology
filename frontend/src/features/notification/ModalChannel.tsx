import { useNavigate } from "react-router-dom";
import { AlertOctagon } from "lucide-react";
import { useNotificationStore } from "@/store/notificationStore";
import { useAuthStore } from "@/store/authStore";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

/**
 * CRITICAL 채널 — 즉시 의사결정이 필요한 위급 모달.
 * 닫기 불가(배경 클릭/ESC/X 차단), 확인 또는 바로가기만 가능. 부서 대상 큐의 맨 앞 1건을 띄운다.
 */
export function ModalChannel() {
  const dept = useAuthStore((s) => s.user?.role);
  const current = useNotificationStore((s) => s.modalQueue.find((n) => n.department === dept) ?? null);
  const dismiss = useNotificationStore((s) => s.dismissModal);
  const markRead = useNotificationStore((s) => s.markRead);
  const navigate = useNavigate();
  if (!current) return null;

  function close() {
    if (current) markRead(current.id);
    dismiss();
  }

  return (
    <Dialog open onOpenChange={() => {}}>
      <DialogContent hideClose onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()} className="max-w-md">
        <DialogHeader>
          <div className="mb-1 flex size-11 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <AlertOctagon className="size-6" />
          </div>
          <DialogTitle>{current.title}</DialogTitle>
          <DialogDescription>{current.message}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          {current.link && (
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                navigate(current.link!);
                close();
              }}
            >
              바로가기
            </Button>
          )}
          <Button variant={current.link ? "outline" : "destructive"} size="sm" onClick={close}>
            확인
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
