"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  CalendarRange,
  AlertTriangle,
  Users,
  Building2,
  Workflow,
  Boxes,
  CalendarOff,
  FileSpreadsheet,
  Menu,
  X,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";

const NAV_ITEMS = [
  { href: "/", label: "Executive Dashboard", icon: LayoutDashboard },
  { href: "/roster", label: "Roster Planner", icon: CalendarRange },
  { href: "/conflicts", label: "Conflict Center", icon: AlertTriangle },
  { href: "/employees", label: "Employees", icon: Users },
  { href: "/brands", label: "Brands & Rules", icon: Building2 },
  { href: "/processes", label: "Processes", icon: Workflow },
  { href: "/pods", label: "Operational Pods", icon: Boxes },
  { href: "/leaves-holidays", label: "Leaves & Holidays", icon: CalendarOff },
  { href: "/reports", label: "Reports & Exports", icon: FileSpreadsheet },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [conflictBadge, setConflictBadge] = useState<number | null>(null);

  useEffect(() => {
    fetch("/api/dashboard")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.kpis) {
          setConflictBadge(data.kpis.criticalConflictsCount ?? 0);
        }
      })
      .catch(() => {});
  }, [pathname]);

  async function handleResetDemo() {
    setResetting(true);
    try {
      const res = await fetch("/api/seed", { method: "POST" });
      if (!res.ok) throw new Error("Failed to reset demo data");
      toast.success("Demo dataset reset & December 2026 roster regenerated.");
      setResetOpen(false);
      window.location.reload();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setResetting(false);
    }
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      <div className="flex h-14 items-center gap-2.5 border-b border-slate-200 px-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs">
          <ShieldCheck className="h-4 w-4" />
        </div>
        <div className="leading-tight">
          <div className="text-sm font-bold tracking-tight text-slate-900">
            RosterOps
          </div>
          <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
            CX Ops Engine
          </div>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {NAV_ITEMS.map((item) => {
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "flex items-center justify-between rounded-lg px-3 py-2 text-[13px] font-medium transition-colors",
                active
                  ? "bg-indigo-50 text-indigo-700"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              )}
            >
              <span className="flex items-center gap-2.5">
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0",
                    active ? "text-indigo-600" : "text-slate-400"
                  )}
                />
                {item.label}
              </span>
              {item.href === "/conflicts" &&
                conflictBadge !== null &&
                conflictBadge > 0 && (
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1.5 text-[10px] font-semibold text-white tabular-nums">
                    {conflictBadge}
                  </span>
                )}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 p-3 space-y-2">
        <div className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500 border border-slate-200/70">
          <div className="font-semibold text-slate-700">Constraint Solver</div>
          <div>Deterministic Hard + Soft Engine</div>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="w-full justify-start text-xs text-slate-600"
          onClick={() => setResetOpen(true)}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Demo Dataset
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-64 max-w-[80vw] h-full">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-3.5 rounded-md p-1 text-slate-500 hover:bg-slate-100"
              aria-label="Close navigation"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-1 flex-col lg:pl-64 min-w-0">
        {/* Mobile Top Bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur-sm lg:hidden">
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-sm font-bold text-slate-900">RosterOps</span>
          </div>
          {conflictBadge !== null && conflictBadge > 0 && (
            <Link
              href="/conflicts"
              className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 border border-rose-200"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              {conflictBadge} Critical
            </Link>
          )}
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Reset Demo Dialog */}
      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset Demonstration Dataset?</DialogTitle>
            <DialogDescription>
              This restores the 34 employees, 15 brands (80% single-resource), 5
              processes, 4 pods, holidays, and generates a clean December 2026
              roster.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setResetOpen(false)}
              disabled={resetting}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleResetDemo}
              disabled={resetting}
            >
              {resetting ? "Resetting..." : "Reset & Regenerate"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
