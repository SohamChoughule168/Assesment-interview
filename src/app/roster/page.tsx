"use client";

import React, { useEffect, useState, useMemo } from "react";
import {
  CalendarPlus,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Send,
  Search,
  Sparkles,
  History,
  UserCheck,
  ArrowRightLeft,
  ShieldAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input, SelectNative } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { monthName, shortDayName, getDayOfWeek } from "@/lib/utils";
import { toast } from "sonner";
import type {
  AllocationSlot,
  BackupRecommendationItem,
  RosterEntryStatus,
  ShiftWindow,
} from "@/db/schema";

interface RosterSummary {
  id: number;
  month: number;
  year: number;
  version: number;
  name: string;
  status: string;
  coveragePercent: number;
  totalConflicts: number;
  criticalConflicts: number;
  softScore: number;
}

interface RosterDetailPayload {
  roster: RosterSummary;
  dates: string[];
  holidays: Array<{ date: string; name: string }>;
  entries: Array<{
    id: number;
    employeeId: number;
    date: string;
    status: RosterEntryStatus;
    assignedAllocations: AllocationSlot[];
    isManualOverride: boolean;
    overrideReason: string;
    notes: string;
  }>;
  conflicts: Array<{
    id: number;
    severity: string;
    category: string;
    date: string;
    employeeId: number | null;
    brandId: number | null;
    processId: number | null;
    explanation: string;
    suggestedResolution: string;
    recommendedBackups: BackupRecommendationItem[];
    isResolved: boolean;
  }>;
  auditLogs: Array<{
    id: number;
    action: string;
    actor: string;
    summary: string;
    beforeState: Record<string, unknown> | null;
    afterState: Record<string, unknown> | null;
    createdAt: string;
  }>;
  coverageMatrix: Array<{
    ruleId: number;
    brandId: number;
    brandCode: string;
    brandName: string;
    processId: number;
    processCode: string;
    processName: string;
    operatingCalendarType: string;
    minStaffRequired: number;
    shiftWindow: ShiftWindow;
    days: Array<{
      date: string;
      operating: boolean;
      required: number;
      covered: number;
      staff: Array<{ employeeId: number; name: string }>;
    }>;
  }>;
  meta: {
    employees: Array<{
      id: number;
      employeeCode: string;
      name: string;
      role: string;
      podId: number;
      isActive: boolean;
    }>;
    brands: Array<{ id: number; code: string; name: string; operatingCalendarType: string }>;
    processes: Array<{ id: number; code: string; name: string }>;
    pods: Array<{ id: number; code: string; name: string }>;
    podLeads: Array<{ podId: number; employeeId: number }>;
  };
}

interface DiffSummary {
  beforeCoveragePercent: number;
  afterCoveragePercent: number;
  beforeCriticalConflicts: number;
  afterCriticalConflicts: number;
  diffs: Array<{
    employeeId: number;
    date: string;
    beforeStatus: string | null;
    afterStatus: string;
  }>;
}

const STATUS_STYLE: Record<
  RosterEntryStatus,
  { short: string; cls: string; label: string }
> = {
  WORKING: {
    short: "W",
    cls: "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100",
    label: "Working",
  },
  WEEKLY_OFF: {
    short: "WO",
    cls: "bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200",
    label: "Weekly Off",
  },
  HOLIDAY: {
    short: "H",
    cls: "bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100",
    label: "Holiday",
  },
  LEAVE: {
    short: "L",
    cls: "bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100",
    label: "Leave",
  },
  COMP_OFF: {
    short: "CO",
    cls: "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100",
    label: "Comp-Off",
  },
  UNAVAILABLE: {
    short: "U",
    cls: "bg-rose-50 text-rose-700 border-rose-300 hover:bg-rose-100",
    label: "Unavailable",
  },
};

export default function RosterPlannerPage() {
  const [rosters, setRosters] = useState<RosterSummary[]>([]);
  const [selectedRosterId, setSelectedRosterId] = useState<number | null>(null);
  const [detail, setDetail] = useState<RosterDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [validating, setValidating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishConfirmOpen, setPublishConfirmOpen] = useState(false);

  const [genMonth, setGenMonth] = useState(12);
  const [genYear, setGenYear] = useState(2026);
  const [search, setSearch] = useState("");
  const [podFilter, setPodFilter] = useState("ALL");
  const [selectedEmpId, setSelectedEmpId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState("company");

  // Manual edit modal
  const [editCell, setEditCell] = useState<{
    employeeId: number;
    date: string;
    status: RosterEntryStatus;
    brandId: number | "";
    processId: number | "";
    reason: string;
  } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Before/After diff banner
  const [lastDiff, setLastDiff] = useState<DiffSummary | null>(null);

  async function loadRostersList(preferId?: number) {
    const res = await fetch("/api/rosters");
    if (!res.ok) return;
    const list: RosterSummary[] = await res.json();
    setRosters(list);
    const idToLoad = preferId ?? selectedRosterId ?? list[0]?.id ?? null;
    if (idToLoad) {
      setSelectedRosterId(idToLoad);
      await loadRosterDetail(idToLoad);
    } else {
      setLoading(false);
    }
  }

  async function loadRosterDetail(id: number) {
    setLoading(true);
    try {
      const res = await fetch(`/api/rosters/${id}`);
      if (!res.ok) throw new Error("Failed to load roster details");
      const payload: RosterDetailPayload = await res.json();
      setDetail(payload);
      if (!selectedEmpId && payload.meta.employees.length > 0) {
        setSelectedEmpId(payload.meta.employees[0].id);
      }
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void Promise.resolve().then(() => loadRostersList());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleGenerateRoster() {
    setGenerating(true);
    try {
      const res = await fetch("/api/rosters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month: genMonth, year: genYear }),
      });
      if (!res.ok) throw new Error("Failed to generate roster");
      const out = await res.json();
      setLastDiff(null);
      toast.success(
        `Generated ${out.roster.name} (${out.roster.coveragePercent}% coverage, ${out.criticalConflicts} critical conflicts)`
      );
      await loadRostersList(out.roster.id);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setGenerating(false);
    }
  }

  async function handleRevalidate() {
    if (!selectedRosterId) return;
    setValidating(true);
    try {
      const res = await fetch(`/api/rosters/${selectedRosterId}/validate`, {
        method: "POST",
      });
      if (!res.ok) throw new Error("Validation failed");
      const out = await res.json();
      toast.info(
        `Revalidated: ${out.roster.coveragePercent}% coverage, ${out.roster.criticalConflicts} critical conflict(s).`
      );
      await loadRosterDetail(selectedRosterId);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setValidating(false);
    }
  }

  async function handleRegenerateAffected() {
    if (!selectedRosterId || !detail) return;
    const conflictDates = Array.from(
      new Set(detail.conflicts.filter((c) => c.severity === "CRITICAL").map((c) => c.date))
    );
    try {
      const res = await fetch(
        `/api/rosters/${selectedRosterId}/regenerate-affected`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dates: conflictDates }),
        }
      );
      if (!res.ok) throw new Error("Localized regeneration failed");
      const out = await res.json();
      setLastDiff({
        beforeCoveragePercent: out.beforeCoveragePercent,
        afterCoveragePercent: out.afterCoveragePercent,
        beforeCriticalConflicts: out.beforeCriticalConflicts,
        afterCriticalConflicts: out.afterCriticalConflicts,
        diffs: out.diffs ?? [],
      });
      toast.success(
        `Localized update completed. Coverage: ${out.beforeCoveragePercent}% → ${out.afterCoveragePercent}%`
      );
      await loadRosterDetail(selectedRosterId);
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function handlePublish() {
    if (!selectedRosterId) return;
    setPublishing(true);
    try {
      const res = await fetch(`/api/rosters/${selectedRosterId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "PUBLISH" }),
      });
      const out = await res.json();
      if (!res.ok) {
        throw new Error(out.error || "Cannot publish invalid roster");
      }
      toast.success("Roster published successfully!");
      setPublishConfirmOpen(false);
      await loadRostersList(selectedRosterId);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setPublishing(false);
    }
  }

  async function handleSaveCellEdit() {
    if (!selectedRosterId || !editCell) return;
    setSavingEdit(true);
    try {
      const assignedAllocations: AllocationSlot[] | undefined =
        editCell.status === "WORKING" && editCell.brandId && editCell.processId
          ? [
              {
                brandId: Number(editCell.brandId),
                processId: Number(editCell.processId),
                shiftWindow: "GENERAL",
              },
            ]
          : undefined;

      const res = await fetch(`/api/rosters/${selectedRosterId}/reassign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "MANUAL_EDIT",
          employeeId: editCell.employeeId,
          date: editCell.date,
          status: editCell.status,
          assignedAllocations,
          reason: editCell.reason || "Manual edit via Roster Planner",
        }),
      });
      if (!res.ok) throw new Error("Failed to save schedule change");
      const out = await res.json();
      setLastDiff({
        beforeCoveragePercent: out.beforeCoveragePercent,
        afterCoveragePercent: out.afterCoveragePercent,
        beforeCriticalConflicts: out.beforeCriticalConflicts,
        afterCriticalConflicts: out.afterCriticalConflicts,
        diffs: out.diffs ?? [],
      });
      setEditCell(null);
      if (out.afterCriticalConflicts > 0) {
        toast.warning(
          `Schedule updated — ${out.afterCriticalConflicts} critical conflict(s) detected with backup recommendations.`
        );
      } else {
        toast.success("Schedule updated & validated with 0 critical conflicts.");
      }
      await loadRosterDetail(selectedRosterId);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleAssignBackup(params: {
    backupEmployeeId: number;
    date: string;
    brandId: number;
    processId: number;
  }) {
    if (!selectedRosterId) return;
    try {
      const res = await fetch(`/api/rosters/${selectedRosterId}/reassign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "ASSIGN_BACKUP",
          ...params,
          reason: "Reassigned recommended backup via Roster Planner",
        }),
      });
      if (!res.ok) throw new Error("Backup assignment failed");
      const out = await res.json();
      setLastDiff({
        beforeCoveragePercent: out.beforeCoveragePercent,
        afterCoveragePercent: out.afterCoveragePercent,
        beforeCriticalConflicts: out.beforeCriticalConflicts,
        afterCriticalConflicts: out.afterCriticalConflicts,
        diffs: out.diffs ?? [],
      });
      toast.success(
        `Backup assigned! Critical conflicts: ${out.beforeCriticalConflicts} → ${out.afterCriticalConflicts}`
      );
      await loadRosterDetail(selectedRosterId);
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function handleSimulateSingleResourceUnavailability() {
    if (!selectedRosterId || !detail) return;
    // Pick Neha Verma (EMP-202, Kaya Botanicals single-resource owner) on 2026-12-16 (Wednesday) or a working weekday
    const neha =
      detail.meta.employees.find((e) => e.employeeCode === "EMP-202") ??
      detail.meta.employees[0];
    const targetDate =
      detail.dates.find((d) => getDayOfWeek(d) === 3 && d >= `${detail.roster.year}-${String(detail.roster.month).padStart(2, "0")}-10`) ??
      detail.dates[10];

    try {
      const res = await fetch(`/api/rosters/${selectedRosterId}/reassign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "MANUAL_EDIT",
          employeeId: neha.id,
          date: targetDate,
          status: "UNAVAILABLE",
          reason: "Unavailability Simulation: Single-resource brand owner sick leave",
        }),
      });
      if (!res.ok) throw new Error("Simulation failed");
      const out = await res.json();
      setLastDiff({
        beforeCoveragePercent: out.beforeCoveragePercent,
        afterCoveragePercent: out.afterCoveragePercent,
        beforeCriticalConflicts: out.beforeCriticalConflicts,
        afterCriticalConflicts: out.afterCriticalConflicts,
        diffs: out.diffs ?? [],
      });
      toast.warning(
        `Marked ${neha.name} UNAVAILABLE on ${targetDate}. ${out.afterCriticalConflicts} coverage gap(s) flagged with recommended backups!`
      );
      await loadRosterDetail(selectedRosterId);
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  const empMap = useMemo(
    () => new Map(detail?.meta.employees.map((e) => [e.id, e]) ?? []),
    [detail]
  );
  const brandMap = useMemo(
    () => new Map(detail?.meta.brands.map((b) => [b.id, b]) ?? []),
    [detail]
  );
  const procMap = useMemo(
    () => new Map(detail?.meta.processes.map((p) => [p.id, p]) ?? []),
    [detail]
  );
  const podMap = useMemo(
    () => new Map(detail?.meta.pods.map((p) => [p.id, p]) ?? []),
    [detail]
  );

  const entryLookup = useMemo(() => {
    const map = new Map<string, RosterDetailPayload["entries"][number]>();
    for (const e of detail?.entries ?? []) {
      map.set(`${e.employeeId}:${e.date}`, e);
    }
    return map;
  }, [detail]);

  const filteredEmployees = useMemo(() => {
    if (!detail) return [];
    return detail.meta.employees.filter((e) => {
      if (!e.isActive) return false;
      if (podFilter !== "ALL" && String(e.podId) !== podFilter) return false;
      if (
        search &&
        !e.name.toLowerCase().includes(search.toLowerCase()) &&
        !e.employeeCode.toLowerCase().includes(search.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [detail, podFilter, search]);

  const criticalConflicts = useMemo(
    () => detail?.conflicts.filter((c) => c.severity === "CRITICAL") ?? [],
    [detail]
  );

  if (loading && !detail) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Controls Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Smart Roster Planner
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Generate, inspect across 5 stakeholder views, edit schedules with live validation, and publish verified monthly rosters.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SelectNative
            className="w-32 h-8 text-xs"
            value={genMonth}
            onChange={(e) => setGenMonth(Number(e.target.value))}
          >
            {Array.from({ length: 12 }).map((_, i) => (
              <option key={i + 1} value={i + 1}>
                {monthName(i + 1)}
              </option>
            ))}
          </SelectNative>
          <SelectNative
            className="w-24 h-8 text-xs"
            value={genYear}
            onChange={(e) => setGenYear(Number(e.target.value))}
          >
            <option value={2026}>2026</option>
            <option value={2027}>2027</option>
          </SelectNative>
          <Button size="sm" onClick={handleGenerateRoster} disabled={generating}>
            <CalendarPlus className="h-3.5 w-3.5" />
            {generating ? "Generating..." : "Generate Roster"}
          </Button>
        </div>
      </div>

      {/* Active Roster Toolbar */}
      {detail && (
        <Card>
          <CardContent className="p-4 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <Label className="text-[10px] uppercase tracking-wider text-slate-400">
                  Active Roster Version
                </Label>
                <SelectNative
                  className="mt-1 h-8 text-xs font-medium min-w-[210px]"
                  value={selectedRosterId ?? ""}
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    setSelectedRosterId(id);
                    loadRosterDetail(id);
                  }}
                >
                  {rosters.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.status})
                    </option>
                  ))}
                </SelectNative>
              </div>

              <div className="flex items-center gap-2 pt-4 sm:pt-3">
                <Badge
                  variant={
                    detail.roster.status === "PUBLISHED" ||
                    detail.roster.status === "VALIDATED"
                      ? "success"
                      : "destructive"
                  }
                >
                  {detail.roster.status}
                </Badge>
                <Badge variant="outline" className="font-mono tabular-nums">
                  Coverage: {detail.roster.coveragePercent}%
                </Badge>
                <Badge
                  variant={
                    detail.roster.criticalConflicts > 0 ? "destructive" : "success"
                  }
                  className="font-mono tabular-nums"
                >
                  {detail.roster.criticalConflicts} Critical
                </Badge>
                <Badge variant="secondary" className="font-mono tabular-nums">
                  Soft Score: {detail.roster.softScore}/100
                </Badge>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleSimulateSingleResourceUnavailability}
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                Simulate Unavailability
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleRevalidate}
                disabled={validating}
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${validating ? "animate-spin" : ""}`}
                />
                Validate
              </Button>
              {detail.roster.criticalConflicts > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleRegenerateAffected}
                >
                  <ArrowRightLeft className="h-3.5 w-3.5" />
                  Regenerate Affected
                </Button>
              )}
              <Button
                variant={
                  detail.roster.criticalConflicts > 0 ? "outline" : "success"
                }
                size="sm"
                disabled={publishing || detail.roster.status === "PUBLISHED"}
                onClick={() => setPublishConfirmOpen(true)}
              >
                <Send className="h-3.5 w-3.5" />
                {detail.roster.status === "PUBLISHED"
                  ? "Published"
                  : "Publish Roster"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Before & After Comparison Banner */}
      {lastDiff && (
        <Card className="border-indigo-200 bg-indigo-50/50">
          <CardContent className="p-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-indigo-900">
                <ArrowRightLeft className="h-4 w-4 text-indigo-600" />
                Before & After Schedule Impact
              </div>
              <div className="text-xs text-indigo-800 flex flex-wrap gap-4 tabular-nums">
                <span>
                  Coverage:{" "}
                  <strong>{lastDiff.beforeCoveragePercent}%</strong> →{" "}
                  <strong>{lastDiff.afterCoveragePercent}%</strong>
                </span>
                <span>
                  Critical Conflicts:{" "}
                  <strong>{lastDiff.beforeCriticalConflicts}</strong> →{" "}
                  <strong>{lastDiff.afterCriticalConflicts}</strong>
                </span>
                <span>
                  Modified Cells: <strong>{lastDiff.diffs.length}</strong>
                </span>
              </div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="text-xs"
              onClick={() => setLastDiff(null)}
            >
              Dismiss
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Live Critical Conflicts & Backup Recommendations Panel */}
      {criticalConflicts.length > 0 && (
        <Card className="border-rose-200 bg-rose-50/40">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-rose-800">
              <ShieldAlert className="h-4 w-4 text-rose-600" />
              {criticalConflicts.length} Unresolved Critical Conflict(s) — Publishing Blocked
            </CardTitle>
            <CardDescription className="text-rose-700">
              Assign a recommended qualified backup below or edit affected shifts to resolve coverage gaps.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 max-h-72 overflow-y-auto">
            {criticalConflicts.map((c) => (
              <div
                key={c.id}
                className="rounded-lg border border-rose-200 bg-white p-3 flex flex-col gap-2 md:flex-row md:items-center md:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="destructive">{c.category}</Badge>
                    <Badge variant="outline" className="font-mono">
                      {c.date}
                    </Badge>
                    {c.brandId && (
                      <Badge variant="secondary">
                        {brandMap.get(c.brandId)?.name}
                      </Badge>
                    )}
                    {c.processId && (
                      <Badge variant="info">
                        {procMap.get(c.processId)?.code}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-slate-800 font-medium">{c.explanation}</p>
                  <p className="text-[11px] text-slate-500">{c.suggestedResolution}</p>
                </div>

                {c.recommendedBackups.length > 0 && c.brandId && c.processId && (
                  <div className="flex flex-wrap gap-1.5 shrink-0">
                    {c.recommendedBackups.slice(0, 2).map((b) => (
                      <Button
                        key={b.employeeId}
                        size="sm"
                        variant="outline"
                        className="text-xs border-emerald-300 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100"
                        onClick={() =>
                          handleAssignBackup({
                            backupEmployeeId: b.employeeId,
                            date: c.date,
                            brandId: c.brandId!,
                            processId: c.processId!,
                          })
                        }
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        Assign {b.name} (Score {b.score})
                      </Button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* 5 Stakeholder Roster Views */}
      {detail && (
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <TabsList>
              <TabsTrigger value="company">Company-Wide</TabsTrigger>
              <TabsTrigger value="brand">Brand-Wise</TabsTrigger>
              <TabsTrigger value="process">Process-Wise</TabsTrigger>
              <TabsTrigger value="pod">Pod-Wise</TabsTrigger>
              <TabsTrigger value="employee">Employee-Wise</TabsTrigger>
              <TabsTrigger value="audit">
                <History className="h-3.5 w-3.5" />
                Audit Trail ({detail.auditLogs.length})
              </TabsTrigger>
            </TabsList>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <Input
                  placeholder="Search employee..."
                  className="pl-8 h-8 w-48 text-xs"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <SelectNative
                className="h-8 w-44 text-xs"
                value={podFilter}
                onChange={(e) => setPodFilter(e.target.value)}
              >
                <option value="ALL">All Operational Pods</option>
                {detail.meta.pods.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.name}
                  </option>
                ))}
              </SelectNative>
            </div>
          </div>

          {/* Legend */}
          <div className="flex flex-wrap items-center gap-2 mt-3 text-[11px] text-slate-600">
            <span className="font-medium text-slate-500">Legend (Click any cell to edit):</span>
            {(Object.keys(STATUS_STYLE) as RosterEntryStatus[]).map((st) => (
              <span
                key={st}
                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] ${STATUS_STYLE[st].cls}`}
              >
                <strong>{STATUS_STYLE[st].short}</strong> {STATUS_STYLE[st].label}
              </span>
            ))}
          </div>

          {/* 1. Company-Wide Grid */}
          <TabsContent value="company">
            <Card>
              <CardContent className="p-0 overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50">
                      <th className="sticky left-0 z-10 bg-slate-50 px-3 py-2 text-left font-semibold text-slate-600 min-w-[180px] border-r border-slate-200">
                        Employee
                      </th>
                      {detail.dates.map((d) => {
                        const dow = getDayOfWeek(d);
                        const isHoliday = detail.holidays.some((h) => h.date === d);
                        return (
                          <th
                            key={d}
                            className={`px-1 py-1.5 text-center font-mono text-[10px] min-w-[34px] ${
                              isHoliday
                                ? "bg-sky-50 text-sky-700"
                                : dow === 0
                                  ? "bg-slate-100 text-slate-500"
                                  : "text-slate-600"
                            }`}
                          >
                            <div>{d.slice(8)}</div>
                            <div className="text-[9px] font-sans font-normal">
                              {shortDayName(dow)}
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredEmployees.map((emp) => (
                      <tr key={emp.id} className="hover:bg-slate-50/70">
                        <td className="sticky left-0 z-10 bg-white px-3 py-1.5 border-r border-slate-200">
                          <div className="font-medium text-slate-900 truncate max-w-[165px]">
                            {emp.name}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {emp.employeeCode} • {podMap.get(emp.podId)?.code}
                          </div>
                        </td>
                        {detail.dates.map((d) => {
                          const entry = entryLookup.get(`${emp.id}:${d}`);
                          const st = entry?.status ?? "WORKING";
                          const cfg = STATUS_STYLE[st];
                          const slots = entry?.assignedAllocations ?? [];
                          const titleText =
                            slots.length > 0
                              ? slots
                                  .map(
                                    (s) =>
                                      `${brandMap.get(s.brandId)?.code}:${procMap.get(s.processId)?.code}`
                                  )
                                  .join(", ")
                              : entry?.notes || cfg.label;

                          return (
                            <td key={d} className="p-0.5 text-center">
                              <button
                                type="button"
                                title={`${emp.name} (${d}): ${titleText}`}
                                onClick={() =>
                                  setEditCell({
                                    employeeId: emp.id,
                                    date: d,
                                    status: st,
                                    brandId: slots[0]?.brandId ?? "",
                                    processId: slots[0]?.processId ?? "",
                                    reason: entry?.overrideReason || "",
                                  })
                                }
                                className={`w-7 h-7 rounded border text-[10px] font-mono font-semibold transition-all cursor-pointer relative ${cfg.cls} ${
                                  entry?.isManualOverride ? "ring-1 ring-indigo-500" : ""
                                }`}
                              >
                                {cfg.short}
                                {slots.length > 0 && st === "WORKING" && (
                                  <span className="block text-[8px] leading-none font-normal opacity-80">
                                    {slots.length}
                                  </span>
                                )}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>

          {/* 2. Brand-Wise Coverage Matrix */}
          <TabsContent value="brand">
            <Card>
              <CardHeader>
                <CardTitle>Brand & Process Daily SLA Coverage Matrix</CardTitle>
                <CardDescription>
                  Shows required vs. covered staffing on each brand operating day. Green = met, Rose = coverage gap, Grey = non-operating day.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50">
                      <th className="sticky left-0 z-10 bg-slate-50 px-3 py-2 text-left font-semibold text-slate-600 min-w-[230px] border-r border-slate-200">
                        Brand / Process Rule
                      </th>
                      {detail.dates.map((d) => (
                        <th
                          key={d}
                          className="px-1 py-1.5 text-center font-mono text-[10px] min-w-[32px] text-slate-600"
                        >
                          {d.slice(8)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detail.coverageMatrix.map((row) => (
                      <tr key={row.ruleId} className="hover:bg-slate-50/70">
                        <td className="sticky left-0 z-10 bg-white px-3 py-2 border-r border-slate-200">
                          <div className="font-semibold text-slate-900">
                            {row.brandName}{" "}
                            <span className="text-indigo-600 font-mono">
                              [{row.processCode}]
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {row.operatingCalendarType.replaceAll("_", " ")} • Min {row.minStaffRequired}
                          </div>
                        </td>
                        {row.days.map((day) => {
                          if (!day.operating) {
                            return (
                              <td key={day.date} className="p-0.5 text-center">
                                <span className="inline-flex w-7 h-7 items-center justify-center rounded bg-slate-100 text-[9px] text-slate-400">
                                  —
                                </span>
                              </td>
                            );
                          }
                          const met = day.covered >= day.required;
                          return (
                            <td key={day.date} className="p-0.5 text-center">
                              <span
                                title={`${row.brandName} (${row.processCode}) on ${day.date}: ${day.staff.map((s) => s.name).join(", ") || "UNCOVERED"}`}
                                className={`inline-flex w-7 h-7 items-center justify-center rounded border font-mono text-[10px] font-semibold ${
                                  met
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                    : "bg-rose-100 text-rose-800 border-rose-300"
                                }`}
                              >
                                {day.covered}/{day.required}
                              </span>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>

          {/* 3. Process-Wise View */}
          <TabsContent value="process" className="space-y-4">
            {detail.meta.processes.map((proc) => {
              const rules = detail.coverageMatrix.filter(
                (r) => r.processId === proc.id
              );
              return (
                <Card key={proc.id}>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <CardTitle>
                          {proc.name} ({proc.code})
                        </CardTitle>
                        <CardDescription>
                          {rules.length} active brand rule(s) using {proc.code}
                        </CardDescription>
                      </div>
                      <Badge variant="outline">
                        {rules.reduce(
                          (acc, r) =>
                            acc + r.days.filter((d) => d.operating && d.covered < d.required).length,
                          0
                        )}{" "}
                        gap-days
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {rules.map((r) => {
                      const opDays = r.days.filter((d) => d.operating);
                      const metDays = opDays.filter((d) => d.covered >= d.required).length;
                      return (
                        <div
                          key={r.ruleId}
                          className="rounded-lg border border-slate-200 p-3 flex items-center justify-between bg-slate-50/50"
                        >
                          <div>
                            <div className="text-xs font-semibold text-slate-900">
                              {r.brandName}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {r.operatingCalendarType.replaceAll("_", " ")} • Min {r.minStaffRequired}
                            </div>
                          </div>
                          <Badge
                            variant={metDays === opDays.length ? "success" : "destructive"}
                            className="font-mono"
                          >
                            {metDays}/{opDays.length}d
                          </Badge>
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              );
            })}
          </TabsContent>

          {/* 4. Pod-Wise View */}
          <TabsContent value="pod" className="space-y-4">
            {detail.meta.pods.map((pod) => {
              const members = detail.meta.employees.filter(
                (e) => e.podId === pod.id && e.isActive
              );
              const leadRel = detail.meta.podLeads.find((l) => l.podId === pod.id);
              const lead = leadRel ? empMap.get(leadRel.employeeId) : null;
              return (
                <Card key={pod.id}>
                  <CardHeader className="pb-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle>{pod.name}</CardTitle>
                        <CardDescription>
                          Pod Lead: {lead?.name ?? "Unassigned"} • {members.length} active members
                        </CardDescription>
                      </div>
                      <Badge variant="default">{pod.code}</Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {members.map((m) => {
                      const empEntries = detail.entries.filter(
                        (e) => e.employeeId === m.id
                      );
                      const working = empEntries.filter((e) => e.status === "WORKING").length;
                      const offs = empEntries.filter((e) => e.status === "WEEKLY_OFF").length;
                      const leaves = empEntries.filter(
                        (e) => e.status === "LEAVE" || e.status === "COMP_OFF"
                      ).length;
                      return (
                        <div
                          key={m.id}
                          className="rounded-lg border border-slate-200 p-3 flex items-center justify-between"
                        >
                          <div>
                            <div className="text-xs font-semibold text-slate-900">
                              {m.name}
                            </div>
                            <div className="text-[11px] text-slate-500">{m.role}</div>
                          </div>
                          <div className="text-right font-mono text-[11px]">
                            <div className="text-emerald-700 font-semibold">{working}W</div>
                            <div className="text-slate-400">
                              {offs}WO • {leaves}L
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              );
            })}
          </TabsContent>

          {/* 5. Employee-Wise Detailed Calendar View */}
          <TabsContent value="employee">
            <Card>
              <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <CardTitle>Individual Employee Schedule</CardTitle>
                  <CardDescription>
                    Inspect daily brand/process allocations, weekly offs, holidays, and approved leaves.
                  </CardDescription>
                </div>
                <SelectNative
                  className="w-64 h-9 text-xs"
                  value={selectedEmpId ?? ""}
                  onChange={(e) => setSelectedEmpId(Number(e.target.value))}
                >
                  {detail.meta.employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.employeeCode} — {e.name}
                    </option>
                  ))}
                </SelectNative>
              </CardHeader>
              <CardContent>
                {selectedEmpId && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
                    {detail.dates.map((d) => {
                      const entry = entryLookup.get(`${selectedEmpId}:${d}`);
                      const st = entry?.status ?? "WORKING";
                      const cfg = STATUS_STYLE[st];
                      const slots = entry?.assignedAllocations ?? [];
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() =>
                            setEditCell({
                              employeeId: selectedEmpId,
                              date: d,
                              status: st,
                              brandId: slots[0]?.brandId ?? "",
                              processId: slots[0]?.processId ?? "",
                              reason: entry?.overrideReason || "",
                            })
                          }
                          className={`rounded-lg border p-2.5 text-left transition-all cursor-pointer ${cfg.cls}`}
                        >
                          <div className="flex items-center justify-between text-[11px] font-mono font-semibold">
                            <span>
                              {d.slice(8)} {shortDayName(getDayOfWeek(d))}
                            </span>
                            <span>{cfg.short}</span>
                          </div>
                          <div className="mt-1.5 text-[10px] leading-tight min-h-[26px]">
                            {slots.length > 0 ? (
                              slots.map((s, idx) => (
                                <div key={idx} className="truncate font-medium">
                                  {brandMap.get(s.brandId)?.code}:
                                  {procMap.get(s.processId)?.code}
                                </div>
                              ))
                            ) : (
                              <span className="opacity-75">
                                {entry?.notes || cfg.label}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* 6. Audit Trail */}
          <TabsContent value="audit">
            <Card>
              <CardHeader>
                <CardTitle>Roster Change Audit Log</CardTitle>
                <CardDescription>
                  Immutable timeline of roster generations, manual overrides, backup reassignments, and publication checks.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {detail.auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-lg border border-slate-200 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Badge variant="secondary">{log.action}</Badge>
                        <span className="text-xs font-medium text-slate-700">
                          {log.actor}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">{log.summary}</p>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400 shrink-0">
                      {new Date(log.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}

      {/* Manual Cell Edit Dialog */}
      <Dialog open={Boolean(editCell)} onOpenChange={(o) => !o && setEditCell(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Edit Schedule — {editCell ? empMap.get(editCell.employeeId)?.name : ""} (
              {editCell?.date})
            </DialogTitle>
            <DialogDescription>
              Modifying an entry runs live constraint validation immediately without regenerating unaffected staff.
            </DialogDescription>
          </DialogHeader>
          {editCell && detail && (
            <div className="space-y-3 py-1">
              <div className="space-y-1">
                <Label>Schedule Status</Label>
                <SelectNative
                  value={editCell.status}
                  onChange={(e) =>
                    setEditCell({
                      ...editCell,
                      status: e.target.value as RosterEntryStatus,
                    })
                  }
                >
                  <option value="WORKING">WORKING</option>
                  <option value="UNAVAILABLE">UNAVAILABLE (Triggers live gap check)</option>
                  <option value="WEEKLY_OFF">WEEKLY_OFF</option>
                  <option value="LEAVE">LEAVE</option>
                  <option value="COMP_OFF">COMP_OFF</option>
                  <option value="HOLIDAY">HOLIDAY</option>
                </SelectNative>
              </div>

              {editCell.status === "WORKING" && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label>Brand</Label>
                    <SelectNative
                      value={editCell.brandId}
                      onChange={(e) =>
                        setEditCell({
                          ...editCell,
                          brandId: e.target.value ? Number(e.target.value) : "",
                        })
                      }
                    >
                      <option value="">Standby / Unassigned</option>
                      {detail.meta.brands.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </SelectNative>
                  </div>
                  <div className="space-y-1">
                    <Label>Process</Label>
                    <SelectNative
                      value={editCell.processId}
                      onChange={(e) =>
                        setEditCell({
                          ...editCell,
                          processId: e.target.value ? Number(e.target.value) : "",
                        })
                      }
                    >
                      <option value="">Select Process</option>
                      {detail.meta.processes.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.code})
                        </option>
                      ))}
                    </SelectNative>
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <Label>Reason / Audit Note</Label>
                <Input
                  placeholder="e.g. Medical leave, client surge backup..."
                  value={editCell.reason}
                  onChange={(e) =>
                    setEditCell({ ...editCell, reason: e.target.value })
                  }
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditCell(null)}>
              Cancel
            </Button>
            <Button onClick={handleSaveCellEdit} disabled={savingEdit}>
              {savingEdit ? "Validating..." : "Save & Live Validate"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Publish Confirmation Dialog */}
      <Dialog open={publishConfirmOpen} onOpenChange={setPublishConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Publish Monthly Roster?</DialogTitle>
            <DialogDescription>
              {detail && detail.roster.criticalConflicts > 0
                ? `Publishing is blocked because ${detail.roster.criticalConflicts} critical conflict(s) remain unresolved.`
                : "This locks the validated roster as PUBLISHED for operations teams and pod leads."}
            </DialogDescription>
          </DialogHeader>
          {detail && detail.roster.criticalConflicts > 0 ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
              Resolve all critical coverage or constraint conflicts before publishing.
            </div>
          ) : (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              All hard constraints verified ({detail?.roster.coveragePercent}% coverage, 0 critical conflicts).
            </div>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setPublishConfirmOpen(false)}
            >
              Close
            </Button>
            {detail && detail.roster.criticalConflicts === 0 && (
              <Button
                variant="success"
                onClick={handlePublish}
                disabled={publishing}
              >
                {publishing ? "Publishing..." : "Confirm Publish"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
