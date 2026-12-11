import Link from "next/link";
import { LogOut } from "lucide-react";
import { requireUser } from "@/lib/supabase/server";
import { BottomNav, SidebarNav } from "@/components/nav";
import { ThemeToggle } from "@/components/theme-toggle";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user } = await requireUser();
  const { count } = await supabase
    .from("applications")
    .select("id", { count: "exact", head: true })
    .eq("status", "queued");
  const reviewCount = count ?? 0;

  return (
    <div className="mx-auto flex min-h-dvh max-w-7xl">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col p-4 md:flex">
        <Link href="/dashboard" className="mb-8 flex items-center gap-2 px-3 pt-2 font-semibold">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" className="size-7" /> JobPilot
        </Link>
        <SidebarNav reviewCount={reviewCount} />
        <div className="mt-auto space-y-2 border-t border-border pt-4">
          <p className="truncate px-3 text-xs text-muted" title={user.email}>{user.email}</p>
          <div className="flex items-center gap-1 px-1">
            <ThemeToggle className="grid size-9 place-items-center rounded-xl text-muted hover:bg-fg/5" />
            <form action="/auth/signout" method="post">
              <button className="grid size-9 place-items-center rounded-xl text-muted hover:bg-fg/5" aria-label="Sign out">
                <LogOut className="size-4" aria-hidden />
              </button>
            </form>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="glass sticky top-0 z-30 flex h-14 items-center justify-between border-x-0 border-t-0 px-4 md:hidden">
          <Link href="/dashboard" className="flex items-center gap-2 font-semibold">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" className="size-6" /> JobPilot
          </Link>
          <div className="flex items-center">
            <ThemeToggle className="grid size-9 place-items-center rounded-xl text-muted" />
            <form action="/auth/signout" method="post">
              <button className="grid size-9 place-items-center rounded-xl text-muted" aria-label="Sign out">
                <LogOut className="size-4" aria-hidden />
              </button>
            </form>
          </div>
        </header>
        <main className="flex-1 px-4 pb-28 pt-6 md:px-8 md:pb-10 md:pt-10">{children}</main>
      </div>

      <BottomNav reviewCount={reviewCount} />
    </div>
  );
}
