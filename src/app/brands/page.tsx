"use client";

import React, { useEffect, useState } from "react";
import { Plus, Settings2, Building2, Trash2 } from "lucide-react";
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

interface BrandRow {
  id: number;
  code: string;
  name: string;
  category: string;
  tier: "ENTERPRISE" | "GROWTH" | "STANDARD";
  operatingCalendarType:
    | "365_DAYS"
    | "EXCEPT_PUBLIC_HOLIDAYS"
    | "SUNDAYS_AND_HOLIDAYS_OFF"
    | "CUSTOM";
  staffingModel: "SINGLE_RESOURCE" | "MULTI_RESOURCE";
  assignedEmployeeCount: number;
  rules: Array<{
    id: number;
    processId: number;
    processName: string;
    processCode: string;
    operatingCalendarType:
      | "365_DAYS"
      | "EXCEPT_PUBLIC_HOLIDAYS"
      | "SUNDAYS_AND_HOLIDAYS_OFF"
      | "CUSTOM";
    minStaffRequired: number;
    shiftWindow: "MORNING" | "GENERAL" | "EVENING" | "FULL_DAY";
  }>;
  assignments: Array<{
    id: number;
    employeeId: number;
    employeeName: string;
    employeeCode: string;
    processId: number;
    processCode: string;
    assignmentRole: string;
  }>;
}

interface ProcessItem {
  id: number;
  code: string;
  name: string;
}

export default function BrandsPage() {
  const [brands, setBrands] = useState<BrandRow[]>([]);
  const [processes, setProcesses] = useState<ProcessItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [newBrand, setNewBrand] = useState({
    code: "",
    name: "",
    category: "D2C Lifestyle",
    tier: "GROWTH" as "ENTERPRISE" | "GROWTH" | "STANDARD",
    operatingCalendarType: "SUNDAYS_AND_HOLIDAYS_OFF" as BrandRow["operatingCalendarType"],
  });

  const [ruleBrand, setRuleBrand] = useState<BrandRow | null>(null);
  const [ruleForm, setRuleForm] = useState({
    processId: 0,
    operatingCalendarType: "SUNDAYS_AND_HOLIDAYS_OFF" as BrandRow["operatingCalendarType"],
    minStaffRequired: 1,
    shiftWindow: "GENERAL" as "MORNING" | "GENERAL" | "EVENING" | "FULL_DAY",
  });

  async function loadAll() {
    setLoading(true);
    try {
      const [bRes, pRes] = await Promise.all([
        fetch("/api/brands"),
        fetch("/api/processes"),
      ]);
      const [bData, pData] = await Promise.all([bRes.json(), pRes.json()]);
      setBrands(bData);
      setProcesses(pData);
      if (pData.length > 0 && ruleForm.processId === 0) {
        setRuleForm((prev) => ({ ...prev, processId: pData[0].id }));
      }
      if (ruleBrand) {
        setRuleBrand(bData.find((x: BrandRow) => x.id === ruleBrand.id) ?? null);
      }
    } catch {
      toast.error("Failed to load brands");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void Promise.resolve().then(() => loadAll());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleCreateBrand() {
    try {
      const res = await fetch("/api/brands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...newBrand,
          rules: processes.slice(0, 1).map((p) => ({
            processId: p.id,
            operatingCalendarType: newBrand.operatingCalendarType,
            minStaffRequired: 1,
            shiftWindow: "GENERAL",
          })),
        }),
      });
      if (!res.ok) throw new Error("Failed to create brand");
      toast.success(`Added brand ${newBrand.name}`);
      setCreateOpen(false);
      setNewBrand({
        code: "",
        name: "",
        category: "D2C Lifestyle",
        tier: "GROWTH",
        operatingCalendarType: "SUNDAYS_AND_HOLIDAYS_OFF",
      });
      await loadAll();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function handleSaveRule() {
    if (!ruleBrand) return;
    try {
      const res = await fetch(`/api/brands/${ruleBrand.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updateRule: ruleForm }),
      });
      if (!res.ok) throw new Error("Failed to update process rule");
      toast.success("Brand process schedule rule updated");
      await loadAll();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function handleDeleteBrand(brand: BrandRow) {
    if (!confirm(`Delete ${brand.name}?`)) return;
    const res = await fetch(`/api/brands/${brand.id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success(`Deleted ${brand.name}`);
      await loadAll();
    }
  }

  const singleCount = brands.filter(
    (b) => b.staffingModel === "SINGLE_RESOURCE"
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Brand Directory & Operating Rules
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {brands.length} D2C brands ({singleCount} single-resource,{" "}
            {brands.length - singleCount} multi-resource) with independent process operating calendars & minimum staffing rules.
          </p>
        </div>
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="h-3.5 w-3.5" />
          Add Brand
        </Button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-52" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {brands.map((brand) => (
            <Card key={brand.id} className="flex flex-col justify-between">
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="rounded-lg bg-slate-100 p-2 text-slate-700">
                      <Building2 className="h-4 w-4" />
                    </div>
                    <div>
                      <CardTitle className="text-sm">{brand.name}</CardTitle>
                      <CardDescription>
                        <span className="font-mono">{brand.code}</span> • {brand.category}
                      </CardDescription>
                    </div>
                  </div>
                  <Badge
                    variant={
                      brand.staffingModel === "SINGLE_RESOURCE"
                        ? "secondary"
                        : "default"
                    }
                  >
                    {brand.staffingModel === "SINGLE_RESOURCE"
                      ? "1 Resource"
                      : `${brand.assignedEmployeeCount} Resources`}
                  </Badge>
                </div>
              </CardHeader>

              <CardContent className="space-y-3">
                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Process Schedules & Min Coverage
                  </div>
                  {brand.rules.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between rounded-md border border-slate-100 bg-slate-50 px-2.5 py-1.5 text-xs"
                    >
                      <span className="font-medium text-slate-800">
                        <span className="font-mono text-indigo-600">
                          {r.processCode}
                        </span>{" "}
                        • {r.shiftWindow}
                      </span>
                      <span className="text-[11px] text-slate-600">
                        {r.operatingCalendarType.replaceAll("_", " ")} (Min{" "}
                        {r.minStaffRequired})
                      </span>
                    </div>
                  ))}
                </div>

                <div className="space-y-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Assigned Staff
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {brand.assignments.length === 0 ? (
                      <span className="text-xs text-rose-600">Unassigned</span>
                    ) : (
                      brand.assignments.map((a) => (
                        <Badge key={a.id} variant="outline" className="text-[10px]">
                          {a.employeeName} ({a.processCode} • {a.assignmentRole[0]})
                        </Badge>
                      ))
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => setRuleBrand(brand)}
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                    Configure Rules
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 text-rose-600"
                    onClick={() => handleDeleteBrand(brand)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Create Brand Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add New D2C Brand</DialogTitle>
            <DialogDescription>
              Create a new client account with its default operating calendar.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Brand Code</Label>
                <Input
                  placeholder="e.g. NOVA"
                  value={newBrand.code}
                  onChange={(e) =>
                    setNewBrand({ ...newBrand, code: e.target.value.toUpperCase() })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>Tier</Label>
                <SelectNative
                  value={newBrand.tier}
                  onChange={(e) =>
                    setNewBrand({
                      ...newBrand,
                      tier: e.target.value as BrandRow["tier"],
                    })
                  }
                >
                  <option value="ENTERPRISE">ENTERPRISE</option>
                  <option value="GROWTH">GROWTH</option>
                  <option value="STANDARD">STANDARD</option>
                </SelectNative>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Brand Name</Label>
              <Input
                placeholder="e.g. Nova Beauty"
                value={newBrand.name}
                onChange={(e) => setNewBrand({ ...newBrand, name: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Category</Label>
              <Input
                value={newBrand.category}
                onChange={(e) =>
                  setNewBrand({ ...newBrand, category: e.target.value })
                }
              />
            </div>
            <div className="space-y-1">
              <Label>Default Operating Calendar</Label>
              <SelectNative
                value={newBrand.operatingCalendarType}
                onChange={(e) =>
                  setNewBrand({
                    ...newBrand,
                    operatingCalendarType: e.target.value as BrandRow["operatingCalendarType"],
                  })
                }
              >
                <option value="365_DAYS">365_DAYS (All days incl. Sundays & Holidays)</option>
                <option value="EXCEPT_PUBLIC_HOLIDAYS">EXCEPT_PUBLIC_HOLIDAYS</option>
                <option value="SUNDAYS_AND_HOLIDAYS_OFF">SUNDAYS_AND_HOLIDAYS_OFF</option>
                <option value="CUSTOM">CUSTOM</option>
              </SelectNative>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreateBrand}>Create Brand</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Configure Brand-Process Rule Modal */}
      <Dialog open={Boolean(ruleBrand)} onOpenChange={(o) => !o && setRuleBrand(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Configure Process Rules — {ruleBrand?.name}
            </DialogTitle>
            <DialogDescription>
              Set an independent operating calendar, minimum staffing requirement, and shift window per process.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <Label>Process</Label>
              <SelectNative
                value={ruleForm.processId}
                onChange={(e) =>
                  setRuleForm({ ...ruleForm, processId: Number(e.target.value) })
                }
              >
                {processes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.code})
                  </option>
                ))}
              </SelectNative>
            </div>
            <div className="space-y-1">
              <Label>Operating Calendar</Label>
              <SelectNative
                value={ruleForm.operatingCalendarType}
                onChange={(e) =>
                  setRuleForm({
                    ...ruleForm,
                    operatingCalendarType: e.target.value as BrandRow["operatingCalendarType"],
                  })
                }
              >
                <option value="365_DAYS">365 Days (All Sundays & Holidays)</option>
                <option value="EXCEPT_PUBLIC_HOLIDAYS">Every Day Except Public Holidays</option>
                <option value="SUNDAYS_AND_HOLIDAYS_OFF">Sundays & Public Holidays Off</option>
                <option value="CUSTOM">Custom Operating Days</option>
              </SelectNative>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Min Staff Required</Label>
                <Input
                  type="number"
                  min={1}
                  max={20}
                  value={ruleForm.minStaffRequired}
                  onChange={(e) =>
                    setRuleForm({
                      ...ruleForm,
                      minStaffRequired: Number(e.target.value),
                    })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>Shift Window</Label>
                <SelectNative
                  value={ruleForm.shiftWindow}
                  onChange={(e) =>
                    setRuleForm({
                      ...ruleForm,
                      shiftWindow: e.target.value as typeof ruleForm.shiftWindow,
                    })
                  }
                >
                  <option value="GENERAL">GENERAL</option>
                  <option value="MORNING">MORNING</option>
                  <option value="EVENING">EVENING</option>
                  <option value="FULL_DAY">FULL_DAY</option>
                </SelectNative>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRuleBrand(null)}>
              Close
            </Button>
            <Button onClick={handleSaveRule}>Save Process Rule</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
