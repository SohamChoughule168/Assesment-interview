"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Users,
  Building2,
  Workflow,
  Boxes,
  ShieldCheck,
  AlertTriangle,
  CalendarOff,
  ArrowRight,
  CalendarPlus,
  Clock,
  CheckCircle2,
  Activity,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/utils";
import { toast } from "sonner";

interface DashboardData {
  kpis: {
    totalEmployees: number;
    totalBrands: number;
    activeProcesses: number;
    operationalPods: number;
    latestRosterCoverage: number | null;
    latestRosterStatus: string;
    latestRosterName: string | null;
    latestRosterId: number | null;
    latestRosterSoftScore: number | null;
    openConflictsCount: number;
    criticalConflictsCount: number;
    employeesOnLeaveCount: number;
    pendingLeaveRequestsCount: number;
  };
  podBreakdown: Array<{ id: number; name: string; code: string; employeeCount: number }>;
  brandStaffing: Array<{
    id: number;
    name: string;
    code: string;
    tier: string;
    calendar: string;
    assignedCount: number;
  }>;
  dailyCoverage: Array<{ date: string; required: number; covered: number; percent: number }>;
  conflictBreakdown: Array<{ category: string; count: number }>;
  approvedLeaves: Array<{
    id: number;
    employeeName: string;
    startDate: string;
    endDate: string;
    leaveType: string;
  }>;
  upcomingHolidays: Array<{ id: number; date: string; name: string; region: string }>;
  recentChanges: Array<{
    id: number;
    action: string;
    actor: string;
    summary: string;
    createdAt: string;
  }>;
  rosters: Array<{
    id: number;
    name: string;
    status: string;
    coveragePercent: number;
    criticalConflicts: number;
  }>;
}

export default function ExecutiveDashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  async function loadDashboard() {
    setLoading(true);
    try {
      const res = await fetch("/api/dashboard");
      if (!res.ok) throw new Error("Failed to load dashboard");
      setData(await res.json());
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void Promise.resolve().then(() => loadDashboard());
  }, []);

  async function handleQuickGenerate() {
    setGenerating(true);
    try {
      const res = await fetch("/api/rosters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month: 12, year: 2026 }),
      });
      if (!res.ok) throw new Error("Roster generation failed");
      const out = await res.json();
      toast.success(
        `Generated ${out.roster.name} — ${out.roster.coveragePercent}% coverage, ${out.criticalConflicts} critical conflicts.`
      );
      await loadDashboard();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setGenerating(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <Skeleton className="h-9 w-72" />
          <Skeleton className="h-9 w-48" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Skeleton className="h-80 lg:col-span-2" />
          <Skeleton className="h-80" />
        </div>
      </div>
    );
  }

  if (!data) return null;

  const { kpis } = data;
  const singleResourceBrands = data.brandStaffing.filter((b) => b.assignedCount <= 1).length;
  const multiResourceBrands = data.brandStaffing.filter((b) => b.assignedCount > 1).length;

  const chartCoverage = data.dailyCoverage.map((d) => ({
    day: d.date.slice(8),
    date: d.date,
    percent: d.percent,
    covered: d.covered,
    required: d.required,
  }));

  const podChartData = data.podBreakdown.map((p) => ({
    name: p.code,
    fullName: p.name,
    employees: p.employeeCount,
  }));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Executive Operations Overview
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time workforce coverage, client SLA readiness, and constraint validation across D2C pods.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/roster">
              Open Roster Planner
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
          <Button size="sm" onClick={handleQuickGenerate} disabled={generating}>
            <CalendarPlus className="h-3.5 w-3.5" />
            {generating ? "Generating..." : "Regenerate Dec 2026 Roster"}
          </Button>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4 flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">Active Workforce</p>
              <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {kpis.totalEmployees}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                Across {kpis.operationalPods} operational pods
              </p>
            </div>
            <div className="rounded-lg bg-indigo-50 p-2 text-indigo-600">
              <Users className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">D2C Client Brands</p>
              <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {kpis.totalBrands}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                {singleResourceBrands} single-resource • {multiResourceBrands} multi-resource
              </p>
            </div>
            <div className="rounded-lg bg-sky-50 p-2 text-sky-600">
              <Building2 className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">Monthly Coverage</p>
              <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {kpis.latestRosterCoverage !== null ? `${kpis.latestRosterCoverage}%` : "—"}
              </p>
              <div className="mt-1 flex items-center gap-1.5">
                <Badge
                  variant={
                    kpis.latestRosterStatus === "PUBLISHED" ||
                    kpis.latestRosterStatus === "VALIDATED"
                      ? "success"
                      : "destructive"
                  }
                >
                  {kpis.latestRosterStatus}
                </Badge>
                <span className="text-[11px] text-slate-500 truncate">
                  {kpis.latestRosterName}
                </span>
              </div>
            </div>
            <div className="rounded-lg bg-emerald-50 p-2 text-emerald-600">
              <ShieldCheck className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">Scheduling Conflicts</p>
              <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {kpis.criticalConflictsCount}
                <span className="text-xs font-normal text-slate-400 ml-1">
                  critical / {kpis.openConflictsCount} total
                </span>
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                <Link href="/conflicts" className="text-indigo-600 hover:underline font-medium">
                  Inspect conflict center →
                </Link>
              </p>
            </div>
            <div
              className={`rounded-lg p-2 ${
                kpis.criticalConflictsCount > 0
                  ? "bg-rose-50 text-rose-600"
                  : "bg-emerald-50 text-emerald-600"
              }`}
            >
              <AlertTriangle className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Secondary Operational Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-white">
          <CardContent className="p-3.5 flex items-center gap-3">
            <Workflow className="h-4 w-4 text-indigo-500 shrink-0" />
            <div>
              <div className="text-[11px] text-slate-500">Active Processes</div>
              <div className="text-sm font-semibold text-slate-900 tabular-nums">
                {kpis.activeProcesses} (CS, ACC, RET, NDR, OPS)
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white">
          <CardContent className="p-3.5 flex items-center gap-3">
            <Boxes className="h-4 w-4 text-sky-500 shrink-0" />
            <div>
              <div className="text-[11px] text-slate-500">Operational Pods</div>
              <div className="text-sm font-semibold text-slate-900 tabular-nums">
                {kpis.operationalPods} Pods with Leads
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white">
          <CardContent className="p-3.5 flex items-center gap-3">
            <CalendarOff className="h-4 w-4 text-amber-500 shrink-0" />
            <div>
              <div className="text-[11px] text-slate-500">Approved / Pending Leaves</div>
              <div className="text-sm font-semibold text-slate-900 tabular-nums">
                {kpis.employeesOnLeaveCount} Approved • {kpis.pendingLeaveRequestsCount} Pending
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white">
          <CardContent className="p-3.5 flex items-center gap-3">
            <Activity className="h-4 w-4 text-emerald-500 shrink-0" />
            <div>
              <div className="text-[11px] text-slate-500">Soft Constraint Score</div>
              <div className="text-sm font-semibold text-slate-900 tabular-nums">
                {kpis.latestRosterSoftScore ?? "—"} / 100
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Daily Brand & Process Coverage (%)</CardTitle>
            <CardDescription>
              Required client SLA slots covered across every day of the active roster month.
            </CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {chartCoverage.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartCoverage}>
                  <defs>
                    <linearGradient id="covGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#4f46e5" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    unit="%"
                  />
                  <Tooltip
                    formatter={(value: unknown, _name: unknown, item: { payload?: { covered?: number; required?: number } }) => [
                      `${value}% (${item?.payload?.covered ?? 0}/${item?.payload?.required ?? 0} slots)`,
                      "Coverage",
                    ]}
                    labelFormatter={(label) => `Day ${label}`}
                  />
                  <Area
                    type="monotone"
                    dataKey="percent"
                    stroke="#4f46e5"
                    strokeWidth={2}
                    fill="url(#covGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                No roster coverage data available yet.
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Workforce by Operational Pod</CardTitle>
            <CardDescription>
              Active employee headcount across the 4 operational pods.
            </CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={podChartData} layout="vertical" margin={{ left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" tick={{ fontSize: 11, fill: "#64748b" }} />
                <YAxis
                  dataKey="name"
                  type="category"
                  tick={{ fontSize: 11, fill: "#334155" }}
                  width={82}
                />
                <Tooltip />
                <Bar dataKey="employees" fill="#0ea5e9" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Bottom Operational Feeds */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Upcoming Holidays */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Upcoming Public Holidays</CardTitle>
              <CardDescription>Excluded from non-365 operating calendars.</CardDescription>
            </div>
            <Link href="/leaves-holidays" className="text-xs text-indigo-600 hover:underline">
              Manage
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.upcomingHolidays.length === 0 ? (
              <p className="text-xs text-slate-400">No holidays configured.</p>
            ) : (
              data.upcomingHolidays.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-800">{h.name}</div>
                    <div className="text-[11px] text-slate-500">{h.region}</div>
                  </div>
                  <Badge variant="info" className="font-mono">
                    {formatDate(h.date)}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Employees on Leave */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Approved Leaves</CardTitle>
              <CardDescription>Automatically blocked from shift assignment.</CardDescription>
            </div>
            <Link href="/leaves-holidays" className="text-xs text-indigo-600 hover:underline">
              View All
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.approvedLeaves.length === 0 ? (
              <p className="text-xs text-slate-400">No approved leaves on record.</p>
            ) : (
              data.approvedLeaves.map((l) => (
                <div
                  key={l.id}
                  className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-800">
                      {l.employeeName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {formatDate(l.startDate)} → {formatDate(l.endDate)}
                    </div>
                  </div>
                  <Badge variant="warning">{l.leaveType}</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Recent Audit Changes */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Roster Audit Trail</CardTitle>
              <CardDescription>Tracked schedule generations & overrides.</CardDescription>
            </div>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.recentChanges.length === 0 ? (
              <p className="text-xs text-slate-400">No roster activity logged yet.</p>
            ) : (
              data.recentChanges.slice(0, 5).map((log) => (
                <div
                  key={log.id}
                  className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <Badge variant="secondary" className="text-[10px]">
                      {log.action}
                    </Badge>
                    <span className="flex items-center gap-1 text-[10px] text-slate-400">
                      <Clock className="h-3 w-3" />
                      {new Date(log.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-700 leading-snug">{log.summary}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
