"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { ThemeToggle } from "@/components/admin/ThemeToggle";
import { supabaseBrowser } from "@/lib/supabase-browser";

const PERKS = [
  "Approve and review businesses",
  "Watch reservations and food rescued",
  "Handle reports and keep BiteGo safe",
];

export default function AdminLogin() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const { error } = await supabaseBrowser().auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        setError(error.code === "invalid_credentials" ? "Wrong email or password" : error.message);
        return;
      }
      router.replace("/admin/businesses");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not log in");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative grid flex-1 lg:grid-cols-[1.05fr_1fr]">
      <ThemeToggle className="absolute right-4 top-4 z-10 bg-surface" />
      {/* Brand panel */}
      <section
        className="relative flex flex-col justify-between overflow-hidden px-6 pb-14 pt-8 text-white lg:px-14 lg:py-14"
        style={{ background: "linear-gradient(160deg, #E0661A 0%, #C64F00 55%, #8A3500 100%)" }}
      >
        <span aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-white/10" />
        <span aria-hidden="true" className="pointer-events-none absolute -bottom-28 -left-16 h-72 w-72 rounded-full bg-black/10" />
        <span aria-hidden="true" className="pointer-events-none absolute right-10 top-1/2 hidden h-6 w-6 rounded-full bg-amber-400/90 lg:block" />

        <div className="relative flex items-center gap-3">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white shadow-lg">
            <Image src="/brand/logo-mark.png" alt="BiteGo logo" width={44} height={44} priority className="h-11 w-11" />
          </span>
          <div>
            <p className="text-3xl font-extrabold leading-none tracking-tight">BiteGo</p>
            <p className="mt-1 text-sm font-medium text-white/80">Rescue surplus food near you.</p>
          </div>
        </div>

        <div className="relative mt-10 hidden lg:block">
          <h2 className="max-w-md text-4xl font-extrabold leading-tight tracking-tight">Less waste. Lower prices. One dashboard.</h2>
          <ul className="mt-8 flex flex-col gap-3">
            {PERKS.map((p) => (
              <li key={p} className="flex items-center gap-3 text-base text-white/90">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/20">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                </span>
                {p}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative hidden text-sm text-white/70 lg:block">BiteGo admin console · for platform administrators only</p>
      </section>

      {/* Form */}
      <section className="relative flex items-start justify-center px-6 pb-10 lg:items-center lg:py-10">
        <form
          onSubmit={submit}
          className="-mt-8 flex w-full max-w-sm flex-col gap-5 rounded-3xl border border-zinc-200 bg-surface p-7 shadow-xl lg:mt-0 lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none dark:border-zinc-800"
        >
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Welcome back</h1>
            <p className="mt-1 text-sm text-zinc-500">Log in to manage BiteGo.</p>
          </div>

          <Field label="Email" icon="M4 6h16v12H4zM4 7l8 6 8-6">
            <input
              type="email"
              required
              autoComplete="email"
              placeholder="admin@bitego.lk"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full min-w-0 rounded-xl border bg-transparent py-3 pl-11 pr-3 text-sm"
            />
          </Field>
          <Field label="Password" icon="M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3">
            <input
              type="password"
              required
              autoComplete="current-password"
              placeholder="Your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full min-w-0 rounded-xl border bg-transparent py-3 pl-11 pr-3 text-sm"
            />
          </Field>

          {error ? (
            <p role="alert" className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-700 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300">
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-brand px-4 py-3 text-base font-semibold text-white shadow-md disabled:opacity-60"
          >
            {busy ? "Logging in…" : "Log in →"}
          </button>
        </form>
      </section>
    </div>
  );
}

function Field({ label, icon, children }: { label: string; icon: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium">
      {label}
      <span className="relative block">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400"
        >
          <path d={icon} />
        </svg>
        {children}
      </span>
    </label>
  );
}
