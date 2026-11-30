"use client";

import React, { useEffect, useState, useMemo } from "react";
import { Plus, Search, Pencil, Trash2, Link2, CalendarX2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, SelectNative } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { shortDayName } from "@/lib/utils";
import { toast } from "sonner";

interface EmployeeRow {
  id: number;
  employeeCode: string;
  name: string;
  email: string;
  role: string;
  podId: number;
  podName: string;
  podCode: string;
  weeklyOffCount: number;
  maxConsecutiveDays: number;
  preferredWeeklyOffDays: number[];
  shiftPreference: "MORNING" | "GENERAL" | "EVENING" | "FULL_DAY";
  isActive: boolean;
  assignments: Array<{
    id: number;
    brandId: number;
    processId: number;
    assignmentRole: string;
    isPrimaryBrandOwner: boolean;
  }>;
  unavailability: Array<{ id: number; date: string; status: string; reason: string }>;
  leaves: Array<{ id: number; startDate: string; endDate: string; status: string; leaveType: string }>;
}

interface PodOption {
  id: number;
  code: string;
  name: string;
}

interface BrandOption {
  id: number;
  code: string;
  name: string;
}

interface ProcessOption {
  id: number;
  code: string;
  name: string;
}

export default function EmployeesPage() {
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [pods, setPods] = useState<PodOption[]>([]);
  const [brands, setBrands] = useState<BrandOption[]>([]);
  const [processes, setProcesses] = useState<ProcessOption[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [podFilter, setPodFilter] = useState("ALL");

  // Add/Edit Dialog
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formState, setFormState] = useState({
    employeeCode: "",
    name: "",
    email: "",
    role: "CX Specialist",
    podId: 1,
    weeklyOffCount: 1,
    maxConsecutiveDays: 6,
    preferredOffDay: 0,
    shiftPreference: "GENERAL" as "MORNING" | "GENERAL" | "EVENING" | "FULL_DAY",
  });

  // Assignments & Availability Drawer Dialog
  const [manageEmp, setManageEmp] = useState<EmployeeRow | null>(null);
  const [newAssign, setNewAssign] = useState({
    brandId: 0,
    processId: 0,
    assignmentRole: "PRIMARY" as "PRIMARY" | "SHARED" | "BACKUP",
    isPrimaryBrandOwner: false,
  });
  const [newUnavail, setNewUnavail] = useState({
    date: "2026-12-16",
    reason: "",
  });

  async function loadAll() {
    setLoading(true);
    try {
      const [eRes, pRes, bRes, prRes] = await Promise.all([
        fetch("/api/employees"),
        fetch("/api/pods"),
        fetch("/api/brands"),
        fetch("/api/processes"),
      ]);
      const [eData, pData, bData, prData] = await Promise.all([
        eRes.json(),
        pRes.json(),
        bRes.json(),
        prRes.json(),
      ]);
      setEmployees(eData);
      setPods(pData);
      setBrands(bData);
      setProcesses(prData);
      if (manageEmp) {
        const refreshed = eData.find((x: EmployeeRow) => x.id === manageEmp.id) ?? null;
        setManageEmp(refreshed);
      }
      if (bData.length > 0 && newAssign.brandId === 0) {
        setNewAssign((prev) => ({
          ...prev,
          brandId: bData[0].id,
          processId: prData[0]?.id ?? 0,
        }));
      }
    } catch {
      toast.error("Failed to load employee directory");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void Promise.resolve().then(() => loadAll());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const brandMap = useMemo(() => new Map(brands.map((b) => [b.id, b])), [brands]);
  const procMap = useMemo(
    () => new Map(processes.map((p) => [p.id, p])),
    [processes]
  );

  const filtered = useMemo(() => {
    return employees.filter((e) => {
      if (podFilter !== "ALL" && String(e.podId) !== podFilter) return false;
      if (
        search &&
        !e.name.toLowerCase().includes(search.toLowerCase()) &&
        !e.employeeCode.toLowerCase().includes(search.toLowerCase()) &&
        !e.role.toLowerCase().includes(search.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [employees, podFilter, search]);

  function openCreate() {
    setEditingId(null);
    setFormState({
      employeeCode: `EMP-${Math.floor(500 + Math.random() * 400)}`,
      name: "",
      email: "",
      role: "CX Specialist",
      podId: pods[0]?.id ?? 1,
      weeklyOffCount: 1,
      maxConsecutiveDays: 6,
      preferredOffDay: 0,
      shiftPreference: "GENERAL",
    });
    setFormOpen(true);
  }

  function openEdit(emp: EmployeeRow) {
    setEditingId(emp.id);
    setFormState({
      employeeCode: emp.employeeCode,
      name: emp.name,
      email: emp.email,
      role: emp.role,
      podId: emp.podId,
      weeklyOffCount: emp.weeklyOffCount,
      maxConsecutiveDays: emp.maxConsecutiveDays,
      preferredOffDay: emp.preferredWeeklyOffDays[0] ?? 0,
      shiftPreference: emp.shiftPreference,
    });
    setFormOpen(true);
  }

  async function handleSaveEmployee() {
    try {
      const payload = {
        ...formState,
        preferredWeeklyOffDays: [formState.preferredOffDay],
      };
      const res = await fetch(
        editingId ? `/api/employees/${editingId}` : "/api/employees",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      if (!res.ok) throw new Error("Failed to save employee");
      toast.success(editingId ? "Employee updated" : "Employee created");
      setFormOpen(false);
      await loadAll();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function handleDeleteEmployee(emp: EmployeeRow) {
    if (!confirm(`Delete ${emp.name}?`)) return;
    try {
      const res = await fetch(`/api/employees/${emp.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete employee");
      toast.success(`Removed ${emp.name}`);
      await loadAll();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function handleAddAssignment() {
    if (!manageEmp) return;
    try {
      const res = await fetch("/api/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: manageEmp.id,
          brandId: newAssign.brandId,
          processId: newAssign.processId,
          assignmentRole: newAssign.assignmentRole,
          isPrimaryBrandOwner: newAssign.isPrimaryBrandOwner,
        }),
      });
      if (!res.ok) throw new Error("Assignment already exists or invalid");
      toast.success("Brand/process assignment added");
      await loadAll();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function handleDeleteAssignment(assignId: number) {
    try {
      const res = await fetch(`/api/assignments?id=${assignId}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to remove assignment");
      toast.success("Assignment removed");
      await loadAll();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function handleMarkUnavailable() {
    if (!manageEmp) return;
    try {
      const res = await fetch("/api/availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: manageEmp.id,
          date: newUnavail.date,
          status: "UNAVAILABLE",
          reason: newUnavail.reason || "Marked unavailable",
        }),
      });
      if (!res.ok) throw new Error("Failed to save availability");
      toast.warning(`Marked ${manageEmp.name} unavailable on ${newUnavail.date}`);
      await loadAll();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function handleClearUnavailable(date: string) {
    if (!manageEmp) return;
    await fetch("/api/availability", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        employeeId: manageEmp.id,
        date,
        status: "AVAILABLE",
      }),
    });
    toast.success(`Restored availability on ${date}`);
    await loadAll();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Employee Directory & Allocations
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage 30+ CX specialists, pod assignments, weekly-off rules, availability overrides, and brand-process allocations.
          </p>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-3.5 w-3.5" />
          Add Employee
        </Button>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-2.5" />
            <Input
              placeholder="Search by name, employee code, or role..."
              className="pl-8 h-9 text-xs"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <SelectNative
            className="sm:w-64 h-9 text-xs"
            value={podFilter}
            onChange={(e) => setPodFilter(e.target.value)}
          >
            <option value="ALL">All Pods ({employees.length})</option>
            {pods.map((p) => (
              <option key={p.id} value={String(p.id)}>
                {p.name}
              </option>
            ))}
          </SelectNative>
        </CardContent>
      </Card>

      {/* Directory Table */}
      <Card>
        <CardHeader>
          <CardTitle>Workforce Roster Profiles ({filtered.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6 space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Employee</TableHead>
                  <TableHead>Pod</TableHead>
                  <TableHead>Shift / Off Pref</TableHead>
                  <TableHead>Brand & Process Allocations</TableHead>
                  <TableHead>Unavailability / Leaves</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((emp) => (
                  <TableRow key={emp.id}>
                    <TableCell>
                      <div className="font-semibold text-slate-900">{emp.name}</div>
                      <div className="text-[11px] text-slate-500">
                        <span className="font-mono">{emp.employeeCode}</span> • {emp.role}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{emp.podCode}</Badge>
                    </TableCell>
                    <TableCell>
                      <div className="text-xs font-medium">{emp.shiftPreference}</div>
                      <div className="text-[11px] text-slate-500">
                        Pref Off:{" "}
                        {(emp.preferredWeeklyOffDays ?? [0])
                          .map((d) => shortDayName(d))
                          .join(", ")}{" "}
                        • Max {emp.maxConsecutiveDays}d
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1 max-w-md">
                        {emp.assignments.length === 0 ? (
                          <span className="text-[11px] text-slate-400">No assignments</span>
                        ) : (
                          emp.assignments.map((a) => (
                            <Badge
                              key={a.id}
                              variant={
                                a.assignmentRole === "PRIMARY"
                                  ? "default"
                                  : a.assignmentRole === "SHARED"
                                    ? "info"
                                    : "secondary"
                              }
                              className="text-[10px]"
                            >
                              {brandMap.get(a.brandId)?.code}:
                              {procMap.get(a.processId)?.code} ({a.assignmentRole[0]})
                            </Badge>
                          ))
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {emp.unavailability.map((u) => (
                          <Badge key={u.id} variant="destructive" className="text-[10px]">
                            Unavail {u.date}
                          </Badge>
                        ))}
                        {emp.leaves
                          .filter((l) => l.status === "APPROVED")
                          .map((l) => (
                            <Badge key={l.id} variant="warning" className="text-[10px]">
                              {l.leaveType} {l.startDate}
                            </Badge>
                          ))}
                        {emp.unavailability.length === 0 &&
                          emp.leaves.filter((l) => l.status === "APPROVED").length === 0 && (
                            <span className="text-[11px] text-slate-400">Clear</span>
                          )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right space-x-1 whitespace-nowrap">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-xs"
                        onClick={() => setManageEmp(emp)}
                      >
                        <Link2 className="h-3 w-3" />
                        Allocations
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7"
                        onClick={() => openEdit(emp)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-rose-600"
                        onClick={() => handleDeleteEmployee(emp)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Add/Edit Employee Modal */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingId ? "Edit Employee Profile" : "Add New Employee"}
            </DialogTitle>
            <DialogDescription>
              Configure pod membership, weekly-off rules, and shift preferences.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-1">
            {!editingId && (
              <div className="space-y-1">
                <Label>Employee Code</Label>
                <Input
                  value={formState.employeeCode}
                  onChange={(e) =>
                    setFormState({ ...formState, employeeCode: e.target.value })
                  }
                />
              </div>
            )}
            <div className="space-y-1">
              <Label>Full Name</Label>
              <Input
                value={formState.name}
                onChange={(e) => setFormState({ ...formState, name: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Email</Label>
              <Input
                type="email"
                value={formState.email}
                onChange={(e) => setFormState({ ...formState, email: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Role</Label>
              <Input
                value={formState.role}
                onChange={(e) => setFormState({ ...formState, role: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Operational Pod</Label>
              <SelectNative
                value={formState.podId}
                onChange={(e) =>
                  setFormState({ ...formState, podId: Number(e.target.value) })
                }
              >
                {pods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </SelectNative>
            </div>
            <div className="space-y-1">
              <Label>Preferred Weekly Off</Label>
              <SelectNative
                value={formState.preferredOffDay}
                onChange={(e) =>
                  setFormState({
                    ...formState,
                    preferredOffDay: Number(e.target.value),
                  })
                }
              >
                {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                  <option key={d} value={d}>
                    {shortDayName(d)}
                  </option>
                ))}
              </SelectNative>
            </div>
            <div className="space-y-1">
              <Label>Shift Preference</Label>
              <SelectNative
                value={formState.shiftPreference}
                onChange={(e) =>
                  setFormState({
                    ...formState,
                    shiftPreference: e.target.value as typeof formState.shiftPreference,
                  })
                }
              >
                <option value="GENERAL">GENERAL</option>
                <option value="MORNING">MORNING</option>
                <option value="EVENING">EVENING</option>
                <option value="FULL_DAY">FULL_DAY</option>
              </SelectNative>
            </div>
            <div className="space-y-1">
              <Label>Max Consecutive Working Days</Label>
              <Input
                type="number"
                min={1}
                max={14}
                value={formState.maxConsecutiveDays}
                onChange={(e) =>
                  setFormState({
                    ...formState,
                    maxConsecutiveDays: Number(e.target.value),
                  })
                }
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveEmployee}>Save Employee</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Manage Allocations & Availability Modal */}
      <Dialog open={Boolean(manageEmp)} onOpenChange={(o) => !o && setManageEmp(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {manageEmp?.name} ({manageEmp?.employeeCode}) — Allocations & Availability
            </DialogTitle>
            <DialogDescription>
              Dynamically assign or remove brands & processes, or mark unavailability dates.
            </DialogDescription>
          </DialogHeader>
          {manageEmp && (
            <div className="space-y-5">
              {/* Current Assignments */}
              <div className="space-y-2">
                <Label>Current Brand & Process Assignments</Label>
                <div className="flex flex-wrap gap-2">
                  {manageEmp.assignments.map((a) => (
                    <span
                      key={a.id}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs"
                    >
                      <span className="font-semibold">
                        {brandMap.get(a.brandId)?.name}
                      </span>
                      <span className="text-indigo-600 font-mono">
                        {procMap.get(a.processId)?.code}
                      </span>
                      <Badge variant="outline" className="text-[10px]">
                        {a.assignmentRole}
                      </Badge>
                      <button
                        type="button"
                        onClick={() => handleDeleteAssignment(a.id)}
                        className="text-rose-500 hover:text-rose-700 ml-1 cursor-pointer"
                        title="Remove assignment"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-2">
                  <SelectNative
                    className="h-8 text-xs"
                    value={newAssign.brandId}
                    onChange={(e) =>
                      setNewAssign({ ...newAssign, brandId: Number(e.target.value) })
                    }
                  >
                    {brands.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </SelectNative>
                  <SelectNative
                    className="h-8 text-xs"
                    value={newAssign.processId}
                    onChange={(e) =>
                      setNewAssign({ ...newAssign, processId: Number(e.target.value) })
                    }
                  >
                    {processes.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </SelectNative>
                  <SelectNative
                    className="h-8 text-xs"
                    value={newAssign.assignmentRole}
                    onChange={(e) =>
                      setNewAssign({
                        ...newAssign,
                        assignmentRole: e.target.value as "PRIMARY" | "SHARED" | "BACKUP",
                      })
                    }
                  >
                    <option value="PRIMARY">PRIMARY</option>
                    <option value="SHARED">SHARED</option>
                    <option value="BACKUP">BACKUP</option>
                  </SelectNative>
                  <Button size="sm" className="h-8" onClick={handleAddAssignment}>
                    Assign
                  </Button>
                </div>
              </div>

              {/* Availability Overrides */}
              <div className="border-t border-slate-200 pt-4 space-y-2">
                <Label>Date Unavailability Overrides</Label>
                <div className="flex flex-wrap gap-2">
                  {manageEmp.unavailability.length === 0 ? (
                    <span className="text-xs text-slate-400">
                      No unavailability overrides recorded.
                    </span>
                  ) : (
                    manageEmp.unavailability.map((u) => (
                      <span
                        key={u.id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs text-rose-800"
                      >
                        <CalendarX2 className="h-3.5 w-3.5" />
                        <span className="font-mono">{u.date}</span>
                        <span>({u.reason || "Unavailable"})</span>
                        <button
                          type="button"
                          onClick={() => handleClearUnavailable(u.date)}
                          className="ml-1 font-bold hover:text-rose-950 cursor-pointer"
                        >
                          ×
                        </button>
                      </span>
                    ))
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
                  <Input
                    type="date"
                    className="h-8 text-xs"
                    value={newUnavail.date}
                    onChange={(e) =>
                      setNewUnavail({ ...newUnavail, date: e.target.value })
                    }
                  />
                  <Input
                    placeholder="Reason (e.g. Medical leave)"
                    className="h-8 text-xs"
                    value={newUnavail.reason}
                    onChange={(e) =>
                      setNewUnavail({ ...newUnavail, reason: e.target.value })
                    }
                  />
                  <Button
                    size="sm"
                    variant="destructive"
                    className="h-8"
                    onClick={handleMarkUnavailable}
                  >
                    Mark Unavailable
                  </Button>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
