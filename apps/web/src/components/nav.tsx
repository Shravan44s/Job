"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, Briefcase, CalendarDays, CheckSquare, KanbanSquare, LayoutDashboard, PenLine, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";

export const NAV = [
  { href: "/dashboard", label: "Home", icon: LayoutDashboard },
  { href: "/jobs", label: "Jobs", icon: Briefcase },
  { href: "/review", label: "Review", icon: CheckSquare },
  { href: "/applications", label: "Pipeline", icon: KanbanSquare },
  { href: "/writing", label: "Writing", icon: PenLine },
  { href: "/profile", label: "Profile", icon: UserRound },
] as const;

/** Extra destinations shown in the sidebar only; on mobile they're linked from the Pipeline page. */
export const NAV_MORE = [
  { href: "/interviews", label: "Interviews", icon: CalendarDays },
  { href: "/insights", label: "Insights", icon: BarChart3 },
] as const;

function useActive() {
  const path = usePathname();
  return (href: string) => path === href || path.startsWith(`${href}/`);
}

export function SidebarNav({ reviewCount }: { reviewCount: number }) {
  const isActive = useActive();
  return (
    <nav className="space-y-1" aria-label="Main">
      {[...NAV, ...NAV_MORE].map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={isActive(href) ? "page" : undefined}
          className={cn(
            "flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition",
            isActive(href) ? "bg-fg/6 font-medium text-fg" : "text-muted hover:bg-fg/5 hover:text-fg",
          )}
        >
          <Icon className="size-4" aria-hidden />
          {label}
          {href === "/review" && reviewCount > 0 && (
            <span className="ml-auto rounded-full bg-brand-solid px-2 text-xs font-medium text-on-brand">{reviewCount}</span>
          )}
        </Link>
      ))}
    </nav>
  );
}

export function BottomNav({ reviewCount }: { reviewCount: number }) {
  const isActive = useActive();
  return (
    <nav aria-label="Main" className="glass safe-bottom fixed inset-x-0 bottom-0 z-40 border-x-0 border-b-0 md:hidden">
      <ul className="grid" style={{ gridTemplateColumns: `repeat(${NAV.length}, minmax(0, 1fr))` }}>
        {NAV.map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={isActive(href) ? "page" : undefined}
              className={cn(
                "relative flex flex-col items-center gap-1 py-2.5 text-[11px]",
                isActive(href) ? "text-fg" : "text-muted",
              )}
            >
              <Icon className="size-5" aria-hidden />
              {label}
              {href === "/review" && reviewCount > 0 && (
                <span className="absolute right-[22%] top-1.5 grid min-w-4 place-items-center rounded-full bg-brand-solid px-1 text-[10px] font-medium text-on-brand">
                  {reviewCount}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
