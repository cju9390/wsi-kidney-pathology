import { useEffect, useMemo, useState } from "react";
import { LayoutDashboard, Users, UserCheck, LogIn, ShieldCheck, Check, X } from "lucide-react";
import type { Account, ApprovalStatus, Role } from "@/types";
import { ROLE_LABEL, APPROVAL_LABEL } from "@/types";
import { authService } from "@/services/authService";
import { useNotificationStore } from "@/store/notificationStore";
import { approvalTone } from "@/lib/statusTone";
import { formatDateTime } from "@/lib/format";
import { PageHeader } from "@/components/common/PageHeader";
import { StatCard } from "@/components/common/StatCard";
import { DataTable, type Column } from "@/components/common/DataTable";
import { StatusBadge } from "@/components/common/StatusBadge";
import { SearchInput } from "@/components/common/SearchInput";
import { ConfirmModal } from "@/components/common/ConfirmModal";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";

type Filter = "all" | ApprovalStatus;

/** 관리자 콘솔 — KPI · 직원 계정 승인/권한 관리. */
export function AdminDashboard() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [confirm, setConfirm] = useState<{ id: string; action: ApprovalStatus } | null>(null);
  const notify = useNotificationStore((s) => s.notify);

  useEffect(() => {
    authService.listAccounts().then((a) => {
      setAccounts(a);
      setLoading(false);
    });
  }, []);

  const kpi = useMemo(() => {
    const total = accounts.length;
    const pending = accounts.filter((a) => a.approval === "pending").length;
    const today = accounts.filter((a) => a.lastLoginAt?.startsWith("2026-06-14")).length;
    return { total, pending, today };
  }, [accounts]);

  const filtered = useMemo(
    () =>
      accounts.filter(
        (a) =>
          (filter === "all" || a.approval === filter) &&
          (a.name.includes(query) || a.username.includes(query) || a.department.includes(query)),
      ),
    [accounts, filter, query],
  );

  function setApproval(id: string, approval: ApprovalStatus) {
    setAccounts((prev) => prev.map((a) => (a.id === id ? { ...a, approval } : a)));
    const acc = accounts.find((a) => a.id === id);
    notify({ severity: "INFO", department: "admin", title: "계정 처리", message: `${acc?.name} 계정을 ${APPROVAL_LABEL[approval]} 처리했습니다.` });
  }

  function changeRole(id: string, role: Role) {
    setAccounts((prev) => prev.map((a) => (a.id === id ? { ...a, role } : a)));
    notify({ severity: "INFO", department: "admin", title: "권한 변경", message: "사용자 권한을 변경했습니다." });
  }

  const columns: Column<Account>[] = [
    { key: "name", header: "이름", render: (a) => <span className="font-medium">{a.name}</span> },
    { key: "username", header: "아이디", render: (a) => <span className="text-muted-foreground">{a.username}</span> },
    {
      key: "role",
      header: "직군",
      render: (a) => (
        <Select value={a.role} onChange={(e) => changeRole(a.id, e.target.value as Role)} className="h-7 w-28 text-xs">
          {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </Select>
      ),
    },
    { key: "department", header: "소속" },
    {
      key: "approval",
      header: "상태",
      render: (a) => <StatusBadge label={APPROVAL_LABEL[a.approval]} tone={approvalTone[a.approval]} dot />,
    },
    {
      key: "createdAt",
      header: "가입일",
      render: (a) => <span className="text-xs text-muted-foreground">{formatDateTime(a.createdAt)}</span>,
    },
    {
      key: "actions",
      header: "처리",
      align: "right",
      render: (a) =>
        a.approval === "pending" ? (
          <div className="flex justify-end gap-1">
            <Button size="sm" variant="success" onClick={() => setConfirm({ id: a.id, action: "approved" })}>
              <Check className="size-3.5" /> 승인
            </Button>
            <Button size="sm" variant="outline" onClick={() => setConfirm({ id: a.id, action: "rejected" })}>
              <X className="size-3.5" /> 거부
            </Button>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
  ];

  if (loading) return <LoadingSpinner label="계정 불러오는 중" />;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader icon={LayoutDashboard} title="관리자 콘솔" subtitle="직원 계정 승인 · 권한 관리 · 시스템 현황" />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="전체 사용자" value={kpi.total} unit="명" icon={Users} tone="accent" />
        <StatCard label="승인 대기" value={kpi.pending} unit="건" icon={UserCheck} tone="warning" hint="처리 필요" />
        <StatCard label="오늘 로그인" value={kpi.today} unit="명" icon={LogIn} tone="primary" />
        <StatCard label="시스템 상태" value="정상" icon={ShieldCheck} tone="success" hint="가동률 99.9%" />
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>직원 관리</CardTitle>
          <div className="flex items-center gap-2">
            <Select value={filter} onChange={(e) => setFilter(e.target.value as Filter)} className="h-8 w-32 text-xs">
              <option value="all">전체 상태</option>
              <option value="pending">승인 대기</option>
              <option value="approved">승인됨</option>
              <option value="rejected">거부됨</option>
            </Select>
            <SearchInput value={query} onChange={setQuery} placeholder="이름·아이디·소속" className="w-52" />
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <DataTable
            columns={columns}
            data={filtered}
            rowKey={(a) => a.id}
            rowTone={(a) => (a.approval === "pending" ? "warning" : null)}
            emptyTitle="해당 조건의 계정이 없습니다"
          />
        </CardContent>
      </Card>

      <ConfirmModal
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.action === "approved" ? "계정 승인" : "계정 거부"}
        description={
          confirm?.action === "approved"
            ? "해당 계정의 로그인을 허용합니다. 계속하시겠습니까?"
            : "해당 가입 요청을 거부합니다. 계속하시겠습니까?"
        }
        confirmLabel={confirm?.action === "approved" ? "승인" : "거부"}
        tone={confirm?.action === "approved" ? "success" : "destructive"}
        onConfirm={() => confirm && setApproval(confirm.id, confirm.action)}
      />
    </div>
  );
}
