"use client";

import React, { useEffect, useState } from "react";
import { Plus, Boxes, UserCheck, ArrowRight } from "lucide-react";
import Link from "next/link";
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

interface PodRow {
  id: number;
  code: string;
  name: string;
  description: string;
  memberCount: number;
  leads: Array<{ id: number; employeeId: number; name: string; employeeCode: string }>;
  members: Array<{ id: number; employeeCode: string; name: string; role: string }>;
  brandsManaged: Array<{ id: number; code: string; name: string }>;
}

interface EmpOption {
  id: number;
  employeeCode: string;
  name: string;
}

export default function PodsPage() {
  const [pods, setPods] = useState<PodRow[]>([]);
  const [employees, setEmployees] = useState<EmpOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [newPod, setNewPod] = useState({
    code: "",
    name: "",
    description: "",
    leadEmployeeId: 0,
  });

  const [leadEditPod, setLeadEditPod] = useState<PodRow | null>(null);
  const [selectedLeadId, setSelectedLeadId] = useState<number>(0);

  async function loadAll() {
    setLoading(true);
    try {
      const [pRes, eRes] = await Promise.all([
        fetch("/api/pods"),
        fetch("/api/employees"),
      ]);
      const [pData, eData] = await Promise.all([pRes.json(), eRes.json()]);
      setPods(pData);
      setEmployees(eData);
      if (eData.length > 0 && newPod.leadEmployeeId === 0) {
        setNewPod((prev) => ({ ...prev, leadEmployeeId: eData[0].id }));
      }
    } catch {
      toast.error("Failed to load operational pods");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void Promise.resolve().then(() => loadAll());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleCreatePod() {
    try {
      const res = await fetch("/api/pods", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: newPod.code,
          name: newPod.name,
          description: newPod.description,
          leadEmployeeId: newPod.leadEmployeeId || undefined,
        }),
      });
      if (!res.ok) throw new Error("Failed to create pod");
      toast.success(`Created ${newPod.name}`);
      setCreateOpen(false);
      setNewPod({ code: "", name: "", description: "", leadEmployeeId: employees[0]?.id ?? 0 });
      await loadAll();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function handleUpdateLead() {
    if (!leadEditPod) return;
    try {
      const res = await fetch(`/api/pods/${leadEditPod.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadEmployeeId: selectedLeadId }),
      });
      if (!res.ok) throw new Error("Failed to update pod lead");
      toast.success(`Updated pod lead for ${leadEditPod.name}`);
      setLeadEditPod(null);
      await loadAll();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Operational Pods & Pod Leads
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Organize CX teams into autonomous operational pods with designated Pod Leads and cross-brand backup pools.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/roster">
              Pod-Wise Roster
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Add Pod
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Skeleton className="h-60" />
          <Skeleton className="h-60" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {pods.map((pod) => (
            <Card key={pod.id}>
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="rounded-lg bg-sky-50 p-2 text-sky-600">
                      <Boxes className="h-4 w-4" />
                    </div>
                    <div>
                      <CardTitle className="text-sm">{pod.name}</CardTitle>
                      <CardDescription>{pod.description}</CardDescription>
                    </div>
                  </div>
                  <Badge variant="outline" className="font-mono">
                    {pod.code}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between rounded-lg border border-indigo-100 bg-indigo-50/50 px-3 py-2">
                  <div className="text-xs">
                    <span className="text-slate-500">Pod Lead: </span>
                    <span className="font-semibold text-indigo-900">
                      {pod.leads[0]
                        ? `${pod.leads[0].name} (${pod.leads[0].employeeCode})`
                        : "Unassigned"}
                    </span>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs text-indigo-700"
                    onClick={() => {
                      setLeadEditPod(pod);
                      setSelectedLeadId(
                        pod.leads[0]?.employeeId ?? pod.members[0]?.id ?? employees[0]?.id ?? 0
                      );
                    }}
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    Change Lead
                  </Button>
                </div>

                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Managed D2C Brands ({pod.brandsManaged.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {pod.brandsManaged.map((b) => (
                      <Badge key={b.id} variant="secondary">
                        {b.name}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Pod Members ({pod.members.length})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto">
                    {pod.members.map((m) => (
                      <div
                        key={m.id}
                        className="rounded border border-slate-100 bg-slate-50 px-2.5 py-1.5 text-xs flex items-center justify-between"
                      >
                        <span className="font-medium text-slate-800 truncate">
                          {m.name}
                        </span>
                        <span className="text-[10px] text-slate-500 truncate ml-2">
                          {m.role}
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

      {/* Create Pod Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Operational Pod</DialogTitle>
            <DialogDescription>
              Add a new pod and assign an initial Pod Lead.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <Label>Pod Code</Label>
              <Input
                placeholder="e.g. POD-EPSILON"
                value={newPod.code}
                onChange={(e) =>
                  setNewPod({ ...newPod, code: e.target.value.toUpperCase() })
                }
              />
            </div>
            <div className="space-y-1">
              <Label>Pod Name</Label>
              <Input
                placeholder="e.g. Pod Epsilon — Luxury D2C"
                value={newPod.name}
                onChange={(e) => setNewPod({ ...newPod, name: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Description</Label>
              <Input
                value={newPod.description}
                onChange={(e) =>
                  setNewPod({ ...newPod, description: e.target.value })
                }
              />
            </div>
            <div className="space-y-1">
              <Label>Pod Lead</Label>
              <SelectNative
                value={newPod.leadEmployeeId}
                onChange={(e) =>
                  setNewPod({ ...newPod, leadEmployeeId: Number(e.target.value) })
                }
              >
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name} ({e.employeeCode})
                  </option>
                ))}
              </SelectNative>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreatePod}>Create Pod</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Change Lead Modal */}
      <Dialog open={Boolean(leadEditPod)} onOpenChange={(o) => !o && setLeadEditPod(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign Pod Lead — {leadEditPod?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 py-1">
            <Label>Select Pod Lead</Label>
            <SelectNative
              value={selectedLeadId}
              onChange={(e) => setSelectedLeadId(Number(e.target.value))}
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} ({e.employeeCode})
                </option>
              ))}
            </SelectNative>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLeadEditPod(null)}>
              Cancel
            </Button>
            <Button onClick={handleUpdateLead}>Save Pod Lead</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
