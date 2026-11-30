"use client";

import React, { useEffect, useState } from "react";
import { Plus, Workflow, Trash2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, SelectNative } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";

interface ProcessRow {
  id: number;
  code: string;
  name: string;
  description: string;
  defaultCalendarType: string;
  defaultMinStaff: number;
  priority: number;
  brandCount: number;
  resourceCount: number;
  brandRules: Array<{
    id: number;
    brandName: string;
    brandCode: string;
    operatingCalendarType: string;
    minStaffRequired: number;
    shiftWindow: string;
  }>;
  assignments: Array<{
    id: number;
    employeeName: string;
    brandName: string;
    assignmentRole: string;
  }>;
}

export default function ProcessesPage() {
  const [processes, setProcesses] = useState<ProcessRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    code: "",
    name: "",
    description: "",
    defaultCalendarType: "SUNDAYS_AND_HOLIDAYS_OFF",
    defaultMinStaff: 1,
    priority: 5,
  });

  async function loadProcesses() {
    setLoading(true);
    try {
      const res = await fetch("/api/processes");
      setProcesses(await res.json());
    } catch {
      toast.error("Failed to load processes");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void Promise.resolve().then(() => loadProcesses());
  }, []);

  async function handleCreate() {
    try {
      const res = await fetch("/api/processes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!res.ok) throw new Error("Failed to add process");
      toast.success(`Created process ${form.name}`);
      setCreateOpen(false);
      setForm({
        code: "",
        name: "",
        description: "",
        defaultCalendarType: "SUNDAYS_AND_HOLIDAYS_OFF",
        defaultMinStaff: 1,
        priority: 5,
      });
      await loadProcesses();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function handleDelete(proc: ProcessRow) {
    if (!confirm(`Delete process ${proc.name}?`)) return;
    const res = await fetch(`/api/processes/${proc.id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success(`Deleted ${proc.name}`);
      await loadProcesses();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Operational Processes
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure operational workflows (CS, ACC, Retention, NDR, Escalations), default operating days, and minimum staffing SLAs.
          </p>
        </div>
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="h-3.5 w-3.5" />
          Add Process
        </Button>
      </div>

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-44 w-full" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {processes.map((proc) => (
            <Card key={proc.id}>
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="rounded-lg bg-indigo-50 p-2 text-indigo-600">
                      <Workflow className="h-4 w-4" />
                    </div>
                    <div>
                      <CardTitle className="text-sm">
                        {proc.name}{" "}
                        <span className="font-mono text-indigo-600">
                          ({proc.code})
                        </span>
                      </CardTitle>
                      <CardDescription>{proc.description}</CardDescription>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="outline">Priority {proc.priority}</Badge>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 text-rose-600"
                      onClick={() => handleDelete(proc)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-2 text-xs">
                  <Badge variant="secondary">
                    Default: {proc.defaultCalendarType.replaceAll("_", " ")}
                  </Badge>
                  <Badge variant="info">{proc.brandCount} Brands</Badge>
                  <Badge variant="success">{proc.resourceCount} Qualified Staff</Badge>
                </div>

                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Brand-Specific Schedules
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto">
                    {proc.brandRules.map((r) => (
                      <div
                        key={r.id}
                        className="rounded border border-slate-100 bg-slate-50 px-2.5 py-1.5 text-[11px] flex justify-between"
                      >
                        <span className="font-medium text-slate-800 truncate">
                          {r.brandName}
                        </span>
                        <span className="text-slate-500 font-mono shrink-0 ml-2">
                          Min {r.minStaffRequired} •{" "}
                          {r.operatingCalendarType === "365_DAYS"
                            ? "365d"
                            : r.operatingCalendarType === "EXCEPT_PUBLIC_HOLIDAYS"
                              ? "Ex-Hol"
                              : "Sun+Hol Off"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Operational Process</DialogTitle>
            <DialogDescription>
              Define a new workflow that can be assigned to any brand and employee.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Code</Label>
                <Input
                  placeholder="e.g. QA"
                  value={form.code}
                  onChange={(e) =>
                    setForm({ ...form, code: e.target.value.toUpperCase() })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>Priority (1-10)</Label>
                <Input
                  type="number"
                  min={1}
                  max={10}
                  value={form.priority}
                  onChange={(e) =>
                    setForm({ ...form, priority: Number(e.target.value) })
                  }
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Process Name</Label>
              <Input
                placeholder="e.g. Quality Assurance"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Description</Label>
              <Input
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Default Operating Calendar</Label>
              <SelectNative
                value={form.defaultCalendarType}
                onChange={(e) =>
                  setForm({ ...form, defaultCalendarType: e.target.value })
                }
              >
                <option value="365_DAYS">365 Days</option>
                <option value="EXCEPT_PUBLIC_HOLIDAYS">Except Public Holidays</option>
                <option value="SUNDAYS_AND_HOLIDAYS_OFF">Sundays & Holidays Off</option>
              </SelectNative>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreate}>Create Process</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
