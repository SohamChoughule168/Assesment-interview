"use client";

import React, { useEffect, useState } from "react";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SelectNative } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";

interface RosterOption {
  id: number;
  name: string;
  status: string;
  coveragePercent: number;
}

interface RosterDetailForReports {
  roster: RosterOption;
  dates: string[];
  entries: Array<{
    employeeId: number;
    date: string;
    status: string;
    assignedAllocations: Array<{ brandId: number; processId: number }>;
  }>;
  conflicts: Array<{
    id: number;
    date: string;
    severity: string;
    category: string;
    explanation: string;
  }>;
  coverageMatrix: Array<{
    brandId: number;
    brandName: string;
    processCode: string;
    days: Array<{ operating: boolean; required: number; covered: number }>;
  }>;
  meta: {
    employees: Array<{ id: number; employeeCode: string; name: string; role: string; podId: number }>;
    pods: Array<{ id: number; name: string }>;
    brands: Array<{ id: number; code: string; name: string; operatingCalendarType: string }>;
    processes: Array<{ id: number; code: string; name: string }>;
  };
}

const REPORT_TYPES = [
  { id: "roster", label: "Monthly Roster Export", desc: "Complete day-by-day employee shift & allocation matrix." },
  { id: "attendance", label: "Employee Attendance Summary", desc: "Working days, weekly offs, holidays, leaves & utilization %." },
  { id: "brand_coverage", label: "Brand Coverage Report", desc: "Required SLA slots vs. covered slots and gap days per brand." },
  { id: "process_staffing", label: "Process Staffing Report", desc: "Aggregate staffing compliance across CS, ACC, RET, NDR, OPS." },
  { id: "conflicts", label: "Conflict & Resolution Report", desc: "All flagged critical violations, gaps, and preference warnings." },
];

export default function ReportsPage() {
  const [rosters, setRosters] = useState<RosterOption[]>([]);
  const [selectedRosterId, setSelectedRosterId] = useState<number | null>(null);
  const [detail, setDetail] = useState<RosterDetailForReports | null>(null);
  const [loading, setLoading] = useState(true);

  async function loadDetail(id: number) {
    setLoading(true);
    try {
      const res = await fetch(`/api/rosters/${id}`);
      setDetail(await res.json());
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
          loadDetail(list[0].id);
        } else {
          setLoading(false);
        }
      });
  }, []);

  function downloadExport(type: string, format: "csv" | "xlsx") {
    if (!selectedRosterId) return;
    window.open(
      `/api/rosters/${selectedRosterId}/export?type=${type}&format=${format}`,
      "_blank"
    );
  }

  const podMap = new Map(detail?.meta.pods.map((p) => [p.id, p.name]) ?? []);

  const attendanceSummary =
    detail?.meta.employees.map((emp) => {
      const empEntries = detail.entries.filter((e) => e.employeeId === emp.id);
      const working = empEntries.filter((e) => e.status === "WORKING").length;
      const offs = empEntries.filter((e) => e.status === "WEEKLY_OFF").length;
      const holidays = empEntries.filter((e) => e.status === "HOLIDAY").length;
      const leaves = empEntries.filter(
        (e) => e.status === "LEAVE" || e.status === "COMP_OFF"
      ).length;
      return {
        ...emp,
        podName: podMap.get(emp.podId) ?? "",
        working,
        offs,
        holidays,
        leaves,
        utilization:
          detail.dates.length > 0
            ? Math.round((working / detail.dates.length) * 1000) / 10
            : 0,
      };
    }) ?? [];

  const brandSummary =
    detail?.meta.brands.map((brand) => {
      const rules = detail.coverageMatrix.filter((r) => r.brandId === brand.id);
      let req = 0;
      let cov = 0;
      for (const r of rules) {
        for (const d of r.days) {
          if (!d.operating) continue;
          req += d.required;
          cov += Math.min(d.required, d.covered);
        }
      }
      return {
        ...brand,
        rulesCount: rules.length,
        req,
        cov,
        pct: req > 0 ? Math.round((cov / req) * 1000) / 10 : 100,
      };
    }) ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Reports & Exports
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Download operational roster reports in CSV or Excel (.xlsx) and inspect live attendance & SLA coverage summaries.
          </p>
        </div>
        <SelectNative
          className="h-9 text-xs w-56"
          value={selectedRosterId ?? ""}
          onChange={(e) => {
            const id = Number(e.target.value);
            setSelectedRosterId(id);
            loadDetail(id);
          }}
        >
          {rosters.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </SelectNative>
      </div>

      {/* Export Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {REPORT_TYPES.map((rep) => (
          <Card key={rep.id}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">{rep.label}</CardTitle>
              <CardDescription>{rep.desc}</CardDescription>
            </CardHeader>
            <CardContent className="flex gap-2 pt-2">
              <Button
                size="sm"
                variant="outline"
                className="flex-1 text-xs"
                onClick={() => downloadExport(rep.id, "csv")}
                disabled={!selectedRosterId}
              >
                <FileText className="h-3.5 w-3.5" />
                Export CSV
              </Button>
              <Button
                size="sm"
                className="flex-1 text-xs"
                onClick={() => downloadExport(rep.id, "xlsx")}
                disabled={!selectedRosterId}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Export Excel (.xlsx)
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Interactive Report Previews */}
      {loading ? (
        <Skeleton className="h-72 w-full" />
      ) : (
        detail && (
          <Tabs defaultValue="attendance">
            <TabsList>
              <TabsTrigger value="attendance">Employee Attendance</TabsTrigger>
              <TabsTrigger value="brand">Brand Coverage</TabsTrigger>
              <TabsTrigger value="conflicts">
                Conflict Report ({detail.conflicts.length})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="attendance">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle>Employee Attendance Summary</CardTitle>
                    <CardDescription>
                      Monthly distribution of working days, weekly offs, holidays, and leaves.
                    </CardDescription>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => downloadExport("attendance", "xlsx")}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download XLSX
                  </Button>
                </CardHeader>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Employee</TableHead>
                        <TableHead>Pod</TableHead>
                        <TableHead>Working</TableHead>
                        <TableHead>Weekly Off</TableHead>
                        <TableHead>Holidays</TableHead>
                        <TableHead>Leaves/CO</TableHead>
                        <TableHead>Utilization</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {attendanceSummary.map((row) => (
                        <TableRow key={row.id}>
                          <TableCell className="font-semibold">
                            {row.name}{" "}
                            <span className="text-[11px] font-mono text-slate-400">
                              ({row.employeeCode})
                            </span>
                          </TableCell>
                          <TableCell className="text-slate-500">{row.podName}</TableCell>
                          <TableCell className="font-mono font-semibold text-emerald-700">
                            {row.working}d
                          </TableCell>
                          <TableCell className="font-mono">{row.offs}d</TableCell>
                          <TableCell className="font-mono">{row.holidays}d</TableCell>
                          <TableCell className="font-mono">{row.leaves}d</TableCell>
                          <TableCell>
                            <Badge variant="outline" className="font-mono">
                              {row.utilization}%
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="brand">
              <Card>
                <CardHeader>
                  <CardTitle>Brand Coverage Summary</CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Brand</TableHead>
                        <TableHead>Operating Calendar</TableHead>
                        <TableHead>Processes</TableHead>
                        <TableHead>Covered / Required Slots</TableHead>
                        <TableHead>Coverage %</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {brandSummary.map((b) => (
                        <TableRow key={b.id}>
                          <TableCell className="font-semibold">
                            {b.name}{" "}
                            <span className="font-mono text-slate-400">({b.code})</span>
                          </TableCell>
                          <TableCell className="text-xs text-slate-600">
                            {b.operatingCalendarType.replaceAll("_", " ")}
                          </TableCell>
                          <TableCell className="font-mono">{b.rulesCount}</TableCell>
                          <TableCell className="font-mono">
                            {b.cov} / {b.req}
                          </TableCell>
                          <TableCell>
                            <Badge variant={b.pct === 100 ? "success" : "destructive"}>
                              {b.pct}%
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="conflicts">
              <Card>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Severity</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead>Explanation</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {detail.conflicts.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={4} className="text-center py-8 text-slate-400">
                            Zero conflicts in this roster.
                          </TableCell>
                        </TableRow>
                      ) : (
                        detail.conflicts.map((c) => (
                          <TableRow key={c.id}>
                            <TableCell className="font-mono">{c.date}</TableCell>
                            <TableCell>
                              <Badge
                                variant={
                                  c.severity === "CRITICAL" ? "destructive" : "warning"
                                }
                              >
                                {c.severity}
                              </Badge>
                            </TableCell>
                            <TableCell className="font-mono text-xs">{c.category}</TableCell>
                            <TableCell className="text-xs">{c.explanation}</TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        )
      )}
    </div>
  );
}
