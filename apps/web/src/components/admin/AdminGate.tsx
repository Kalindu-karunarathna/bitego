"use client";

import type { MeResponse } from "@bitego/shared";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { AdminApiError, adminFetch } from "@/lib/admin-api";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { ThemeToggle } from "./ThemeToggle";

// Wraps every /admin page. Only a signed-in ADMIN sees the pages; everyone else goes to the login page.
// (The real protection is on the server: every /api/v1/admin route checks the role again.)

type Gate = { state: "checking" } | { state: "ok"; me: MeResponse } | { state: "denied"; message: string };

const NAV = [
  { href: "/admin/analytics", label: "Analytics", icon: "M3 3v18h18M7 15v3M12 9v9M17 5v13" },
  { href: "/admin/businesses", label: "Businesses", icon: "M3 9l1-5h16l1 5M4 9v11h16V9M9 20v-6h6v6" },
  { href: "/admin/users", label: "Users", icon: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" },
  { href: "/admin/reservations", label: "Reservations", icon: "M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM16 2v4M8 2v4M3 10h18" },
  { href: "/admin/reports", label: "Reports", icon: "M4 22V4M4 4h13l-2 4 2 4H4" },
  { href: "/admin/categories", label: "Categories", icon: "M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z" },
  { href: "/admin/audit-log", label: "Audit log", icon: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" },
];

function NavIcon({ d }: { d: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      <path d={d} />
    </svg>
  );
}

export function AdminGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [gate, setGate] = useState<Gate>({ state: "checking" });
  const isLogin = pathname === "/admin/login";

  useEffect(() => {
    if (isLogin) return;
    let cancelled = false;
    (async () => {
      try {
        const me = await adminFetch<MeResponse>("/auth/me");
        if (cancelled) return;
        if (me.role !== "ADMIN") return setGate({ state: "denied", message: "This account is not an admin." });
        setGate({ state: "ok", me });
      } catch (e) {
        if (cancelled) return;
        if (e instanceof AdminApiError && e.code === "UNAUTHENTICATED") return router.replace("/admin/login");
        setGate({ state: "denied", message: e instanceof Error ? e.message : "Could not check your account" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isLogin, pathname, router]);

  async function signOut() {
    await supabaseBrowser().auth.signOut();
    router.replace("/admin/login");
  }

  if (isLogin) return <>{children}</>;

  if (gate.state === "checking") {
    return (
      <div className="relative flex flex-1 items-center justify-center text-sm text-zinc-500">
        <ThemeToggle className="absolute right-4 top-4" />
        Loading…
      </div>
    );
  }

  if (gate.state === "denied") {
    return (
      <div className="relative flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
        <ThemeToggle className="absolute right-4 top-4" />
        <p className="text-lg font-semibold">Access denied</p>
        <p className="text-sm text-zinc-500">{gate.message}</p>
        <button onClick={signOut} className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium dark:border-zinc-700">
          Log out
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <aside className="flex flex-col gap-3 border-b border-zinc-200 bg-surface p-4 md:sticky md:top-0 md:h-screen md:w-64 md:shrink-0 md:gap-6 md:border-b-0 md:border-r dark:border-zinc-800">
        <div className="flex items-center gap-3">
          <Image src="/brand/logo-mark.png" alt="BiteGo logo" width={40} height={40} priority className="h-10 w-10 rounded-xl" />
          <div className="min-w-0 flex-1">
            <p className="text-lg font-bold leading-tight text-brand-fg">BiteGo</p>
            <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">Admin console</p>
          </div>
          <span className="md:hidden">
            <ThemeToggle />
          </span>
        </div>
        <nav className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 md:flex-col md:overflow-visible md:pb-0">
          {NAV.map((n) => {
            const active = pathname.startsWith(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active ? "page" : undefined}
                className={`flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${active ? "bg-brand text-white shadow-sm" : "text-zinc-700 hover:bg-brand-soft hover:text-brand-fg dark:text-zinc-300"}`}
              >
                <NavIcon d={n.icon} />
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-2 md:mt-auto md:flex-col md:items-stretch">
          <p className="hidden truncate rounded-lg bg-brand-soft px-3 py-2 text-xs text-zinc-600 md:block dark:text-zinc-300" title={gate.me.email}>
            {gate.me.email}
          </p>
          <div className="flex items-center gap-2">
            <button onClick={signOut} className="flex-1 rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium dark:border-zinc-700">
              Log out
            </button>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-8">
        <div className="mb-2 hidden items-center justify-end gap-2 md:flex">
          <span className="text-xs text-zinc-500">{gate.me.fullName}</span>
          <ThemeToggle />
        </div>
        {children}
      </main>
    </div>
  );
}
