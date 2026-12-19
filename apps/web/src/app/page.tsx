import Image from "next/image";
import Link from "next/link";
import { ThemeToggle } from "@/components/admin/ThemeToggle";

const STEPS = [
  { icon: "/brand/glance-food.png", title: "Browse", text: "See surplus food from restaurants, bakeries and shops near you, at lower prices." },
  { icon: "/brand/glance-bag.png", title: "Reserve", text: "Reserve what you like in a few taps and pay when you pick it up." },
  { icon: "/brand/glance-box.png", title: "Pick up", text: "Show your pickup code at the shop. The shop confirms it and the food is yours." },
];

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-6 py-5">
        <Link href="/" className="flex items-center gap-3">
          <Image src="/brand/logo-mark.png" alt="" width={40} height={40} priority className="h-10 w-10 rounded-xl" />
          <span className="text-xl font-extrabold tracking-tight text-brand-fg">BiteGo</span>
        </Link>
        <div className="flex items-center gap-2">
          <Link href="/admin/login" className="rounded-xl border border-zinc-300 px-4 py-2 text-sm font-semibold hover:bg-brand-soft dark:border-zinc-700">
            Admin login
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto grid w-full max-w-6xl items-center gap-10 px-6 pb-16 pt-8 md:grid-cols-[1.1fr_0.9fr] md:pt-14">
          <div>
            <p className="inline-block rounded-full bg-brand-soft px-4 py-1.5 text-sm font-semibold text-brand-fg">Rescue surplus food near you</p>
            <h1 className="mt-5 text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">Good food shouldn&apos;t go to waste.</h1>
            <p className="mt-5 max-w-xl text-lg leading-8 text-zinc-600 dark:text-zinc-300">
              BiteGo connects people with local restaurants, bakeries and shops that have food left over at the end of the day. Less waste
              for them, lower prices for you.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#how-it-works" className="rounded-xl bg-brand px-6 py-3 text-base font-semibold text-white shadow-md hover:opacity-90">
                How it works
              </a>
              <Link href="/admin/login" className="rounded-xl border border-zinc-300 px-6 py-3 text-base font-semibold hover:bg-brand-soft dark:border-zinc-700">
                Admin login
              </Link>
            </div>
          </div>
          <div className="relative mx-auto flex aspect-square w-full max-w-sm items-center justify-center">
            <span aria-hidden="true" className="absolute inset-0 rounded-full bg-brand-soft" />
            <span aria-hidden="true" className="absolute right-6 top-8 h-5 w-5 rounded-full bg-amber-400" />
            <span aria-hidden="true" className="absolute bottom-10 left-4 h-8 w-8 rounded-full bg-brand/20" />
            <Image src="/brand/bowl.png" alt="A steaming bowl of food" width={401} height={411} priority className="relative h-3/4 w-3/4 object-contain" />
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="mx-auto w-full max-w-6xl px-6 pb-16">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">How it works</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            {STEPS.map((s, i) => (
              <div key={s.title} className="rounded-2xl border border-zinc-200 bg-surface p-6 shadow-sm dark:border-zinc-800">
                <Image src={s.icon} alt="" width={56} height={56} className="h-14 w-14" />
                <h3 className="mt-4 text-lg font-semibold">
                  {i + 1}. {s.title}
                </h3>
                <p className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-300">{s.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* For businesses */}
        <section className="mx-auto w-full max-w-6xl px-6 pb-20">
          <div
            className="rounded-3xl px-8 py-10 text-white sm:px-12"
            style={{ background: "linear-gradient(160deg, #E0661A 0%, #C64F00 55%, #8A3500 100%)" }}
          >
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Run a shop or restaurant?</h2>
            <p className="mt-3 max-w-2xl text-base leading-7 text-white/90">
              List your surplus food before it expires and reach customers nearby. Every new business is checked and approved by the BiteGo
              team before it goes live, so customers can trust what they see.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-zinc-200 py-6 text-center text-sm text-zinc-500 dark:border-zinc-800">
        © 2026 BiteGo · A university mini project
      </footer>
    </div>
  );
}
