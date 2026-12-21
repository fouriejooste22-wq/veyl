"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Gauge, Route, Map as MapIcon, CloudSun, Building2, Plane, Calculator, FileText, AlertOctagon, Radar, BookOpen, Settings, PanelLeftClose, PanelLeftOpen, Menu, LogOut } from "lucide-react";
import { Logo } from "./Logo";
import { ActivePlanProvider, useActivePlan } from "./ActivePlan";
import { cx, fmtUtc, Badge } from "../ui";
import { api, useApi } from "@/lib/client";
import type { StatusDTO } from "@/lib/dto";

export const NAV = [
  { href: "/", label: "Flight Operations", icon: Gauge },
  { href: "/planner", label: "Flight Planner", icon: Route },
  { href: "/map", label: "Navigation Map", icon: MapIcon },
  { href: "/weather", label: "Weather Centre", icon: CloudSun },
  { href: "/airports", label: "Airports", icon: Building2 },
  { href: "/aircraft", label: "Aircraft", icon: Plane },
  { href: "/performance", label: "Performance", icon: Calculator },
  { href: "/briefing", label: "Flight Briefing", icon: FileText },
  { href: "/notams", label: "NOTAM Centre", icon: AlertOctagon },
  { href: "/tracking", label: "Flight Tracking", icon: Radar },
  { href: "/history", label: "Flight History", icon: BookOpen },
  { href: "/settings", label: "Settings", icon: Settings },
];

function UtcClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { setNow(new Date()); const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  if (!now) return <span className="mono w-[86px]">--:--:--Z</span>;
  const p = (n: number) => String(n).padStart(2, "0");
  return <span className="mono text-[13px] font-semibold text-ink">{p(now.getUTCHours())}:{p(now.getUTCMinutes())}:{p(now.getUTCSeconds())}<span className="text-cyan">Z</span></span>;
}

function TopBar({ onMenu }: { onMenu: () => void }) {
  const { plan } = useActivePlan();
  const { data } = useApi<StatusDTO>("/api/status");
  const airac = data?.nav.navdata?.cycle;
  return (
    <header className="no-print sticky top-0 z-20 flex h-12 items-center gap-3 border-b border-line bg-bg/85 px-3 backdrop-blur-md md:px-5">
      <button className="btn-ghost lg:hidden" onClick={onMenu} aria-label="Open navigation"><Menu className="size-5" /></button>
      {plan ? (
        <Link href="/planner" className="flex min-w-0 items-center gap-2 rounded-md border border-line bg-panel px-2.5 py-1 hover:border-cyan/40">
          <span className="size-1.5 rounded-full bg-cyan shadow-[0_0_8px_#22d3ee]" />
          <span className="mono truncate text-[12px] font-semibold">{plan.input.callsign || plan.input.flightNumber || "FLT"}</span>
          <span className="mono truncate text-[12px] text-ink-2">{plan.input.departure} → {plan.input.destination}</span>
          <span className="mono hidden text-[11px] text-ink-3 sm:inline">ETD {fmtUtc(plan.input.departureTimeUtc, false)}</span>
        </Link>
      ) : (
        <Link href="/planner" className="text-[12px] text-ink-3 hover:text-ink">No active flight — open the planner</Link>
      )}
      <div className="ml-auto flex items-center gap-2">
        <span className="hidden md:inline-flex">
          {data ? (airac ? <Badge tone="cyan" title={data.nav.navdata?.source ?? ""}>AIRAC {airac}</Badge> : <Badge tone="warn" title="No AIRAC navigation data imported">NO AIRAC DATA</Badge>) : null}
        </span>
        <span className="hidden text-[10px] font-semibold uppercase tracking-widest text-ink-3 sm:inline">UTC</span>
        <UtcClock />
      </div>
    </header>
  );
}

function Sidebar({ collapsed, setCollapsed, mobileOpen, close }: { collapsed: boolean; setCollapsed: (v: boolean) => void; mobileOpen: boolean; close: () => void }) {
  const path = usePathname();
  const logout = async () => { await api("/api/auth/logout", { method: "POST" }); window.location.href = "/login"; };
  return (
    <>
      {mobileOpen && <div className="fixed inset-0 z-30 bg-black/60 lg:hidden" onClick={close} />}
      <aside className={cx(
        "no-print fixed inset-y-0 left-0 z-40 flex flex-col border-r border-line bg-[linear-gradient(180deg,#0b1424,#070d18)] transition-[width,transform] duration-200",
        collapsed ? "w-[64px]" : "w-[228px]",
        mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
      )}>
        <div className={cx("flex h-14 items-center border-b border-line", collapsed ? "justify-center" : "px-4")}><Logo compact={collapsed} /></div>
        <nav className="flex-1 overflow-y-auto px-2 py-3">
          {NAV.map(({ href, label, icon: Icon }, i) => {
            const on = href === "/" ? path === "/" : path.startsWith(href);
            return (
              <Link key={href} href={href} onClick={close} title={collapsed ? label : undefined}
                className={cx("group mb-0.5 flex items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] transition",
                  on ? "bg-cyan/10 text-cyan shadow-[inset_2px_0_0_#22d3ee]" : "text-ink-2 hover:bg-white/[0.04] hover:text-ink",
                  collapsed && "justify-center")}>
                <Icon className="size-[18px] shrink-0" strokeWidth={1.7} />
                {!collapsed && <span className="truncate">{label}</span>}
                {!collapsed && <span className="mono ml-auto text-[9.5px] text-ink-3 opacity-0 group-hover:opacity-100">{String(i + 1).padStart(2, "0")}</span>}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-line p-2">
          <button onClick={logout} className={cx("btn-ghost w-full", collapsed && "justify-center")} title="Sign out"><LogOut className="size-4" />{!collapsed && "Sign out"}</button>
          <button onClick={() => setCollapsed(!collapsed)} className={cx("btn-ghost hidden w-full lg:flex", collapsed && "justify-center")} title={collapsed ? "Expand" : "Collapse"}>
            {collapsed ? <PanelLeftOpen className="size-4" /> : <><PanelLeftClose className="size-4" /> Collapse</>}
          </button>
          {!collapsed && <p className="px-2 pt-2 text-[9.5px] leading-snug text-ink-3">For flight simulation use only. Not for real-world navigation.</p>}
        </div>
      </aside>
    </>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => { setCollapsed(localStorage.getItem("aeronex.sidebar") === "1"); }, []);
  const setC = (v: boolean) => { setCollapsed(v); localStorage.setItem("aeronex.sidebar", v ? "1" : "0"); };
  return (
    <ActivePlanProvider>
      <Sidebar collapsed={collapsed} setCollapsed={setC} mobileOpen={mobileOpen} close={() => setMobileOpen(false)} />
      <div className={cx("min-h-screen transition-[padding] duration-200", collapsed ? "lg:pl-[64px]" : "lg:pl-[228px]")}>
        <TopBar onMenu={() => setMobileOpen(true)} />
        <main className="mx-auto w-full max-w-[1680px] p-3 md:p-5">{children}</main>
      </div>
    </ActivePlanProvider>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-[20px] font-semibold tracking-tight text-ink">{title}</h1>
        {subtitle && <p className="mt-0.5 text-[12.5px] text-ink-3">{subtitle}</p>}
      </div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
