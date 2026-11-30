"use client";

import React, { useEffect, useState } from "react";
import {
  CalendarOff,
  Check,
  X,
  Plus,
  Trash2,
  CalendarDays,
  Clock,
  UserX,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, SelectNative } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate } from "@/lib/utils";
import { toast } from "sonner";

interface LeaveRow {
  id: number;
  employeeId: number;
  employeeName: string;
  employeeCode: string;
  startDate: string;
  endDate: string;
  leaveType: string;
  status: string;
  reason: string;
  approvedBy: string | null;
}

interface HolidayRow {
  id: number;
  date: string;
  name: string;
  region: string;
  isOptional: boolean;
}

interface CompOffRow {
  id: number;
  employeeId: number;
  employeeName: string;
  employeeCode: string;
  earnedDate: string;
  compOffDate: string;
  status: string;
  reason: string;
}

interface UnavailRow {
  id: number;
  employeeId: number;
  employeeName: string;
  employeeCode: string;
  date: string;
  status: string;
  reason: string;
}

interface EmpOption {
  id: number;
  employeeCode: string;
  name: string;
}

export default function LeavesHolidaysPage() {
  const [leaves, setLeaves] = useState<LeaveRow[]>([]);
  const [holidays, setHolidays] = useState<HolidayRow[]>([]);
  const [compOffs, setCompOffs] = useState<CompOffRow[]>([]);
  const [availability, setAvailability] = useState<UnavailRow[]>([]);
  const [employees, setEmployees] = useState<EmpOption[]>([]);

  const [newLeave, setNewLeave] = useState({
    employeeId: 0,
    startDate: "2026-12-21",
    endDate: "2026-12-21",
    leaveType: "CASUAL",
    reason: "",
  });

  const [newHoliday, setNewHoliday] = useState({
    date: "2026-12-31",
    name: "",
    region: "National",
  });

  const [newCompOff, setNewCompOff] = useState({
    employeeId: 0,
    earnedDate: "2026-12-06",
    compOffDate: "2026-12-17",
    reason: "",
  });

  const [newUnavail, setNewUnavail] = useState({
    employeeId: 0,
    date: "2026-12-16",
    reason: "",
  });

  async function loadAll() {
    try {
      const [lRes, hRes, aRes, eRes] = await Promise.all([
        fetch("/api/leaves"),
        fetch("/api/holidays"),
        fetch("/api/availability"),
        fetch("/api/employees"),
      ]);
      const [lData, hData, aData, eData] = await Promise.all([
        lRes.json(),
        hRes.json(),
        aRes.json(),
        eRes.json(),
      ]);
      setLeaves(lData);
      setHolidays(hData);
      setAvailability(aData.availability ?? []);
      setCompOffs(aData.compOffs ?? []);
      setEmployees(eData);
      if (eData.length > 0 && newLeave.employeeId === 0) {
        setNewLeave((p) => ({ ...p, employeeId: eData[0].id }));
        setNewCompOff((p) => ({ ...p, employeeId: eData[0].id }));
        setNewUnavail((p) => ({ ...p, employeeId: eData[0].id }));
      }
    } catch {
      toast.error("Failed to load leave & holiday data");
    }
  }

  useEffect(() => {
    void Promise.resolve().then(() => loadAll());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleCreateLeave() {
    try {
      const res = await fetch("/api/leaves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...newLeave, status: "PENDING" }),
      });
      if (!res.ok) throw new Error("Failed to submit leave request");
      toast.success("Leave request submitted");
      setNewLeave((p) => ({ ...p, reason: "" }));
      await loadAll();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function handleLeaveDecision(id: number, status: "APPROVED" | "REJECTED") {
    const res = await fetch("/api/leaves", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status, approvedBy: "Operations Manager" }),
    });
    if (res.ok) {
      toast.success(
        `Leave ${status.toLowerCase()}. Run Validate in Roster Planner to verify coverage impact.`
      );
      await loadAll();
    }
  }

  async function handleAddHoliday() {
    if (!newHoliday.name) return;
    const res = await fetch("/api/holidays", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newHoliday),
    });
    if (res.ok) {
      toast.success(`Added public holiday: ${newHoliday.name}`);
      setNewHoliday({ date: "2027-03-04", name: "", region: "National" });
      await loadAll();
    } else {
      toast.error("Failed to add holiday (date may already exist)");
    }
  }

  async function handleDeleteHoliday(id: number) {
    const res = await fetch(`/api/holidays?id=${id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Holiday removed");
      await loadAll();
    }
  }

  async function handleAddCompOff() {
    const res = await fetch("/api/comp-offs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...newCompOff, status: "APPROVED" }),
    });
    if (res.ok) {
      toast.success("Approved comp-off recorded");
      setNewCompOff((p) => ({ ...p, reason: "" }));
      await loadAll();
    }
  }

  async function handleMarkUnavailable() {
    const res = await fetch("/api/availability", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...newUnavail,
        status: "UNAVAILABLE",
        reason: newUnavail.reason || "Marked unavailable",
      }),
    });
    if (res.ok) {
      toast.warning(
        `Employee marked unavailable on ${newUnavail.date}. Revalidate active roster to see coverage impact.`
      );
      setNewUnavail((p) => ({ ...p, reason: "" }));
      await loadAll();
    }
  }

  async function handleClearUnavailable(employeeId: number, date: string) {
    const res = await fetch("/api/availability", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ employeeId, date, status: "AVAILABLE" }),
    });
    if (res.ok) {
      toast.success(`Restored availability on ${date}`);
      await loadAll();
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900">
          Leaves, Comp-Offs & Holiday Calendar
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Manage planned leave approvals, earned comp-offs, public holidays, and employee unavailability overrides.
        </p>
      </div>

      <Tabs defaultValue="leaves">
        <TabsList>
          <TabsTrigger value="leaves">
            <CalendarOff className="h-3.5 w-3.5" />
            Planned Leaves ({leaves.length})
          </TabsTrigger>
          <TabsTrigger value="holidays">
            <CalendarDays className="h-3.5 w-3.5" />
            Public Holidays ({holidays.length})
          </TabsTrigger>
          <TabsTrigger value="compoffs">
            <Clock className="h-3.5 w-3.5" />
            Comp-Offs ({compOffs.length})
          </TabsTrigger>
          <TabsTrigger value="availability">
            <UserX className="h-3.5 w-3.5" />
            Unavailability Overrides ({availability.length})
          </TabsTrigger>
        </TabsList>

        {/* Planned Leaves */}
        <TabsContent value="leaves" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Submit Leave Request</CardTitle>
              <CardDescription>
                Approved leaves block employees from shift allocation and trigger gap detection on live rosters.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
              <div className="space-y-1 lg:col-span-2">
                <Label>Employee</Label>
                <SelectNative
                  value={newLeave.employeeId}
                  onChange={(e) =>
                    setNewLeave({ ...newLeave, employeeId: Number(e.target.value) })
                  }
                >
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.employeeCode} — {e.name}
                    </option>
                  ))}
                </SelectNative>
              </div>
              <div className="space-y-1">
                <Label>Start Date</Label>
                <Input
                  type="date"
                  value={newLeave.startDate}
                  onChange={(e) =>
                    setNewLeave({ ...newLeave, startDate: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>End Date</Label>
                <Input
                  type="date"
                  value={newLeave.endDate}
                  onChange={(e) =>
                    setNewLeave({ ...newLeave, endDate: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>Type</Label>
                <SelectNative
                  value={newLeave.leaveType}
                  onChange={(e) =>
                    setNewLeave({ ...newLeave, leaveType: e.target.value })
                  }
                >
                  <option value="CASUAL">CASUAL</option>
                  <option value="SICK">SICK</option>
                  <option value="EARNED">EARNED</option>
                  <option value="EMERGENCY">EMERGENCY</option>
                </SelectNative>
              </div>
              <Button onClick={handleCreateLeave}>
                <Plus className="h-3.5 w-3.5" />
                Submit
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Dates</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Approval</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {leaves.map((l) => (
                    <TableRow key={l.id}>
                      <TableCell className="font-semibold">
                        {l.employeeName}{" "}
                        <span className="text-slate-400 font-mono text-[11px]">
                          ({l.employeeCode})
                        </span>
                      </TableCell>
                      <TableCell className="font-mono">
                        {formatDate(l.startDate)} → {formatDate(l.endDate)}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{l.leaveType}</Badge>
                      </TableCell>
                      <TableCell className="text-slate-500">{l.reason || "—"}</TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            l.status === "APPROVED"
                              ? "success"
                              : l.status === "REJECTED"
                                ? "destructive"
                                : "warning"
                          }
                        >
                          {l.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right space-x-1">
                        {l.status !== "APPROVED" && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                            onClick={() => handleLeaveDecision(l.id, "APPROVED")}
                          >
                            <Check className="h-3.5 w-3.5" />
                            Approve
                          </Button>
                        )}
                        {l.status !== "REJECTED" && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-rose-700 border-rose-200 hover:bg-rose-50"
                            onClick={() => handleLeaveDecision(l.id, "REJECTED")}
                          >
                            <X className="h-3.5 w-3.5" />
                            Reject
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Public Holidays */}
        <TabsContent value="holidays" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Add Public Holiday</CardTitle>
              <CardDescription>
                Holidays exclude EXCEPT_PUBLIC_HOLIDAYS and SUNDAYS_AND_HOLIDAYS_OFF brand rules, while 365_DAYS rules still schedule staff.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div className="space-y-1">
                <Label>Date</Label>
                <Input
                  type="date"
                  value={newHoliday.date}
                  onChange={(e) =>
                    setNewHoliday({ ...newHoliday, date: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>Holiday Name</Label>
                <Input
                  placeholder="e.g. Holi"
                  value={newHoliday.name}
                  onChange={(e) =>
                    setNewHoliday({ ...newHoliday, name: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>Region</Label>
                <Input
                  value={newHoliday.region}
                  onChange={(e) =>
                    setNewHoliday({ ...newHoliday, region: e.target.value })
                  }
                />
              </div>
              <Button onClick={handleAddHoliday}>
                <Plus className="h-3.5 w-3.5" />
                Add Holiday
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Holiday</TableHead>
                    <TableHead>Region</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {holidays.map((h) => (
                    <TableRow key={h.id}>
                      <TableCell className="font-mono">{formatDate(h.date)}</TableCell>
                      <TableCell className="font-semibold">{h.name}</TableCell>
                      <TableCell>
                        <Badge variant="info">{h.region}</Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-rose-600"
                          onClick={() => handleDeleteHoliday(h.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Comp-Offs */}
        <TabsContent value="compoffs" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Record Approved Comp-Off</CardTitle>
              <CardDescription>
                Grant compensatory time off for working on a Sunday or public holiday.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
              <div className="space-y-1">
                <Label>Employee</Label>
                <SelectNative
                  value={newCompOff.employeeId}
                  onChange={(e) =>
                    setNewCompOff({
                      ...newCompOff,
                      employeeId: Number(e.target.value),
                    })
                  }
                >
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </SelectNative>
              </div>
              <div className="space-y-1">
                <Label>Earned On</Label>
                <Input
                  type="date"
                  value={newCompOff.earnedDate}
                  onChange={(e) =>
                    setNewCompOff({ ...newCompOff, earnedDate: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>Comp-Off Date</Label>
                <Input
                  type="date"
                  value={newCompOff.compOffDate}
                  onChange={(e) =>
                    setNewCompOff({ ...newCompOff, compOffDate: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>Reason</Label>
                <Input
                  placeholder="Holiday coverage"
                  value={newCompOff.reason}
                  onChange={(e) =>
                    setNewCompOff({ ...newCompOff, reason: e.target.value })
                  }
                />
              </div>
              <Button onClick={handleAddCompOff}>Add Comp-Off</Button>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Earned Date</TableHead>
                    <TableHead>Comp-Off Date</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Reason</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {compOffs.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="font-semibold">{c.employeeName}</TableCell>
                      <TableCell className="font-mono">{formatDate(c.earnedDate)}</TableCell>
                      <TableCell className="font-mono">{formatDate(c.compOffDate)}</TableCell>
                      <TableCell>
                        <Badge variant="default">{c.status}</Badge>
                      </TableCell>
                      <TableCell className="text-slate-500">{c.reason || "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Unavailability Overrides */}
        <TabsContent value="availability" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Mark Employee Unavailable</CardTitle>
              <CardDescription>
                Record sudden sick days or unavailability overrides. Then run Validate in Roster Planner to see exact coverage gaps and backup recommendations.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div className="space-y-1">
                <Label>Employee</Label>
                <SelectNative
                  value={newUnavail.employeeId}
                  onChange={(e) =>
                    setNewUnavail({
                      ...newUnavail,
                      employeeId: Number(e.target.value),
                    })
                  }
                >
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.employeeCode} — {e.name}
                    </option>
                  ))}
                </SelectNative>
              </div>
              <div className="space-y-1">
                <Label>Date</Label>
                <Input
                  type="date"
                  value={newUnavail.date}
                  onChange={(e) =>
                    setNewUnavail({ ...newUnavail, date: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>Reason</Label>
                <Input
                  placeholder="e.g. Sudden emergency"
                  value={newUnavail.reason}
                  onChange={(e) =>
                    setNewUnavail({ ...newUnavail, reason: e.target.value })
                  }
                />
              </div>
              <Button variant="destructive" onClick={handleMarkUnavailable}>
                Mark Unavailable
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead className="text-right">Restore</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {availability.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center text-slate-400 py-8">
                        No active unavailability overrides.
                      </TableCell>
                    </TableRow>
                  ) : (
                    availability.map((a) => (
                      <TableRow key={a.id}>
                        <TableCell className="font-semibold">{a.employeeName}</TableCell>
                        <TableCell className="font-mono">{formatDate(a.date)}</TableCell>
                        <TableCell>
                          <Badge variant="destructive">{a.status}</Badge>
                        </TableCell>
                        <TableCell>{a.reason}</TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            onClick={() => handleClearUnavailable(a.employeeId, a.date)}
                          >
                            Restore Available
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
