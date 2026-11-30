"use client";

import React, { useEffect, useState, useMemo } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  UserCheck,
  ShieldAlert,
  Info,
  ArrowRight,
} from "lucide-react";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, SelectNative } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import type { BackupRecommendationItem } from "@/db/schema";

interface RosterOption {
  id: number;
  name: string;
  status: string;
  coveragePercent: number;
  criticalConflicts: number;
}

interface ConflictItem {
  id: number;
  severity: "CRITICAL" | "WARNING" | "INFO";
  category: string;
  date: string;
  employeeId: number | null;
  brandId: number | null;
  processId: number | null;
  explanation: string;
  suggestedResolution: string;
  recommendedBackups: BackupRecommendationItem[];
  isResolved: boolean;
}

export default function ConflictCenterPage() {
  const [rosters, setRosters] = useState<RosterOption[]>([]);
  const [selectedRosterId, setSelectedRosterId] = useState<number | null>(null);
  const [conflicts, setConflicts] = useState<ConflictItem[]>([]);
  const [meta, setMeta] = useState<{
    employees: Array<{ id: number; name: string }>;
    brands: Array<{ id: number; name: string }>;
    processes: Array<{ id: number; name: string; code: string }>;
  }>({ employees: [], brands: [], processes: [] });
  const [loading, setLoading] = useState(true);
  const [validating, setValidating] = useState(false);

  const [severityFilter, setSeverityFilter] = useState("ALL");
  const [brandFilter, setBrandFilter] = useState("ALL");
  const [processFilter, setProcessFilter] = useState("ALL");
  const [empFilter, setEmpFilter] = useState("ALL");
  const [dateFilter, setDateFilter] = useState("");

  async function loadRosterConflicts(id: number) {
    setLoading(true);
    try {
      const res = await fetch(`/api/rosters/${id}`);
      if (!res.ok) throw new Error("Failed to load conflicts");
      const data = await res.json();
      setConflicts(data.conflicts ?? []);
      setMeta({
        employees: data.meta?.employees ?? [],
        brands: data.meta?.brands ?? [],
        processes: data.meta?.processes ?? [],
      });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetch("/api/rosters")
      .then((r) => r.json())
      .then((list: RosterOption[]) => {
        setRosters(list);
        if (list.length > 0) {
          setSelectedRosterId(list[0].id);
          loadRosterConflicts(list[0].id);
        } else {
          setLoading(false);
        }
      })
      .catch(() => setLoading(false));
  }, []);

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
        `Revalidated: ${out.roster.criticalConflicts} critical conflict(s), ${out.roster.coveragePercent}% coverage.`
      );
      await loadRosterConflicts(selectedRosterId);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setValidating(false);
    }
  }

  async function handleAssignBackup(
    conflict: ConflictItem,
    backupEmployeeId: number
  ) {
    if (!selectedRosterId || !conflict.brandId || !conflict.processId) return;
    try {
      const res = await fetch(`/api/rosters/${selectedRosterId}/reassign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "ASSIGN_BACKUP",
          backupEmployeeId,
          date: conflict.date,
          brandId: conflict.brandId,
          processId: conflict.processId,
          reason: `Resolved ${conflict.category} via Conflict Center`,
        }),
      });
      if (!res.ok) throw new Error("Failed to assign backup");
      const out = await res.json();
      toast.success(
        `Backup assigned! Critical conflicts: ${out.beforeCriticalConflicts} → ${out.afterCriticalConflicts}`
      );
      await loadRosterConflicts(selectedRosterId);
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  const empMap = useMemo(
    () => new Map(meta.employees.map((e) => [e.id, e.name])),
    [meta.employees]
  );
  const brandMap = useMemo(
    () => new Map(meta.brands.map((b) => [b.id, b.name])),
    [meta.brands]
  );
  const procMap = useMemo(
    () => new Map(meta.processes.map((p) => [p.id, `${p.name} (${p.code})`])),
    [meta.processes]
  );

  const filtered = useMemo(() => {
    return conflicts.filter((c) => {
      if (severityFilter !== "ALL" && c.severity !== severityFilter) return false;
      if (brandFilter !== "ALL" && String(c.brandId) !== brandFilter) return false;
      if (processFilter !== "ALL" && String(c.processId) !== processFilter)
        return false;
      if (empFilter !== "ALL" && String(c.employeeId) !== empFilter) return false;
      if (dateFilter && !c.date.includes(dateFilter)) return false;
      return true;
    });
  }, [conflicts, severityFilter, brandFilter, processFilter, empFilter, dateFilter]);

  const criticalCount = conflicts.filter((c) => c.severity === "CRITICAL").length;
  const warningCount = conflicts.filter((c) => c.severity === "WARNING").length;
  const coverageGapCount = conflicts.filter(
    (c) =>
      c.category === "BRAND_NO_COVERAGE" ||
      c.category === "PROCESS_UNDERSTAFFED" ||
      c.category === "MULTI_BRAND_GAP"
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Conflict & Validation Center
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Inspect hard constraint violations, coverage gaps, preference warnings, and apply recommended backup resolutions.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SelectNative
            className="h-8 text-xs w-52"
            value={selectedRosterId ?? ""}
            onChange={(e) => {
              const id = Number(e.target.value);
              setSelectedRosterId(id);
              loadRosterConflicts(id);
            }}
          >
            {rosters.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </SelectNative>
          <Button
            size="sm"
            variant="outline"
            onClick={handleRevalidate}
            disabled={validating || !selectedRosterId}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${validating ? "animate-spin" : ""}`} />
            Revalidate
          </Button>
          <Button size="sm" asChild>
            <Link href="/roster">
              Roster Planner
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500">Critical Conflicts</div>
              <div className="text-2xl font-bold text-rose-700 mt-1 tabular-nums">
                {criticalCount}
              </div>
            </div>
            <ShieldAlert className="h-6 w-6 text-rose-500" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500">Coverage Gaps</div>
              <div className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
                {coverageGapCount}
              </div>
            </div>
            <AlertTriangle className="h-6 w-6 text-amber-500" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500">Soft Warnings</div>
              <div className="text-2xl font-bold text-slate-800 mt-1 tabular-nums">
                {warningCount}
              </div>
            </div>
            <Info className="h-6 w-6 text-sky-500" />
          </CardContent>
        </Card>
      </div>

      {/* Filter Bar */}
      <Card>
        <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <SelectNative
            className="h-8 text-xs"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
          >
            <option value="ALL">All Severities</option>
            <option value="CRITICAL">Critical Only</option>
            <option value="WARNING">Warnings Only</option>
          </SelectNative>
          <SelectNative
            className="h-8 text-xs"
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
          >
            <option value="ALL">All Brands</option>
            {meta.brands.map((b) => (
              <option key={b.id} value={String(b.id)}>
                {b.name}
              </option>
            ))}
          </SelectNative>
          <SelectNative
            className="h-8 text-xs"
            value={processFilter}
            onChange={(e) => setProcessFilter(e.target.value)}
          >
            <option value="ALL">All Processes</option>
            {meta.processes.map((p) => (
              <option key={p.id} value={String(p.id)}>
                {p.name}
              </option>
            ))}
          </SelectNative>
          <SelectNative
            className="h-8 text-xs"
            value={empFilter}
            onChange={(e) => setEmpFilter(e.target.value)}
          >
            <option value="ALL">All Employees</option>
            {meta.employees.map((e) => (
              <option key={e.id} value={String(e.id)}>
                {e.name}
              </option>
            ))}
          </SelectNative>
          <Input
            type="text"
            placeholder="Filter date (YYYY-MM-DD)"
            className="h-8 text-xs"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
          />
        </CardContent>
      </Card>

      {/* Conflicts List */}
      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center space-y-2">
            <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto" />
            <CardTitle>No Conflicts Match Current Filters</CardTitle>
            <CardDescription>
              All mandatory scheduling constraints and client SLA coverage rules are satisfied.
            </CardDescription>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((c) => (
            <Card
              key={c.id}
              className={
                c.severity === "CRITICAL"
                  ? "border-rose-200 bg-rose-50/20"
                  : "border-amber-200/80"
              }
            >
              <CardContent className="p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                      variant={
                        c.severity === "CRITICAL" ? "destructive" : "warning"
                      }
                    >
                      {c.severity}
                    </Badge>
                    <Badge variant="outline">{c.category}</Badge>
                    <Badge variant="secondary" className="font-mono">
                      {c.date}
                    </Badge>
                    {c.brandId && (
                      <Badge variant="default">{brandMap.get(c.brandId)}</Badge>
                    )}
                    {c.processId && (
                      <Badge variant="info">{procMap.get(c.processId)}</Badge>
                    )}
                    {c.employeeId && (
                      <Badge variant="outline">
                        Employee: {empMap.get(c.employeeId)}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-slate-900">
                    {c.explanation}
                  </p>
                  <p className="text-xs text-slate-600">{c.suggestedResolution}</p>
                </div>

                {c.recommendedBackups.length > 0 && c.brandId && c.processId && (
                  <div className="flex flex-col gap-1.5 shrink-0">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Recommended Backups
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {c.recommendedBackups.slice(0, 3).map((b) => (
                        <Button
                          key={b.employeeId}
                          size="sm"
                          variant="outline"
                          className="text-xs border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                          title={b.reason}
                          onClick={() => handleAssignBackup(c, b.employeeId)}
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          {b.name} ({b.score})
                        </Button>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
