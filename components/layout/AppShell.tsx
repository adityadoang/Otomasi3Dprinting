"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  Info,
  LayoutDashboard,
  Package,
  Play,
  SlidersHorizontal,
  Spool,
} from "lucide-react";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { LlmSettingsDialog } from "@/components/settings/LlmSettingsDialog";
import { Logo } from "@/components/shared/Logo";
import { cn } from "@/lib/utils";

const SELLER_NAV = [
  { href: "/dashboard", label: "Dasbor", icon: LayoutDashboard },
  { href: "/orders", label: "Pesanan", icon: Package },
  { href: "/schedule", label: "Jadwal Mesin", icon: CalendarDays },
  { href: "/inventory", label: "Stok Filamen", icon: Spool },
  { href: "/settings", label: "Pengaturan Harga", icon: SlidersHorizontal },
  { href: "/demo", label: "Demo", icon: Play },
  { href: "/about", label: "Tentang", icon: Info },
];

// Halaman ini punya tata letak penuh sendiri.
const BARE_PAGES = ["/login", "/register"];

export type ShellUser = { name: string; role: "SELLER" | "BUYER" };

function Initials({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neutral-200 text-xs font-semibold"
    >
      {name
        .split(/\s+/)
        .slice(0, 2)
        .map((word) => word[0]?.toUpperCase())
        .join("")}
    </span>
  );
}

function SellerNav({ pending }: { pending: number }) {
  const pathname = usePathname();
  const navRef = useRef<HTMLElement>(null);

  // Di ponsel menunya digeser, jadi menu aktif dibawa ke tengah.
  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>("[aria-current]");
    if (nav && active) {
      const gap =
        active.getBoundingClientRect().left - nav.getBoundingClientRect().left;
      nav.scrollLeft += gap - (nav.clientWidth - active.clientWidth) / 2;
    }
  }, [pathname]);

  return (
    <nav
      ref={navRef}
      aria-label="Menu penjual"
      className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible"
    >
      {SELLER_NAV.map(({ href, label, icon: Icon }) => {
        const active = pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-11 shrink-0 items-center gap-3 rounded-full pr-4 pl-3 text-sm font-medium transition-colors",
              active
                ? "bg-ink text-white"
                : "text-neutral-600 hover:bg-neutral-100 hover:text-ink"
            )}
          >
            <Icon className="h-[18px] w-[18px]" strokeWidth={1.5} aria-hidden />
            <span className="flex-1 whitespace-nowrap">{label}</span>
            {href === "/orders" && pending > 0 && (
              <span className="text-xs tabular-nums">
                {pending}
                <span className="sr-only"> menunggu persetujuan</span>
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

function SellerShell({
  name,
  pending,
  children,
}: {
  name: string;
  pending: number;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen lg:flex">
      <aside className="z-30 bg-white px-4 py-3 max-lg:sticky max-lg:top-0 max-lg:border-b lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-62 lg:shrink-0 lg:flex-col lg:gap-8 lg:py-7">
        <div className="flex items-center justify-between lg:pl-3">
          <Link href="/dashboard" aria-label="PrintFlow, ke dasbor">
            <Logo />
          </Link>
          <div className="flex items-center gap-1 lg:hidden">
            <LlmSettingsDialog />
            <LogoutButton name={name} />
          </div>
        </div>
        <div className="max-lg:mt-2">
          <SellerNav pending={pending} />
        </div>
        <div className="mt-auto space-y-4 max-lg:hidden">
          <LlmSettingsDialog />
          <div className="flex items-center gap-3 border-t pt-4 pl-2">
            <Initials name={name} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{name}</p>
              <p className="text-xs text-ink-soft">Penjual</p>
            </div>
            <LogoutButton name={name} />
          </div>
        </div>
      </aside>
      <main className="mx-auto w-full max-w-[1400px] min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-7">
        {children}
      </main>
    </div>
  );
}

function PublicShell({
  user,
  children,
}: {
  user: ShellUser | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const link =
    "flex h-10 items-center rounded-full px-3 text-sm font-medium text-neutral-600 transition-colors hover:text-ink";
  const pill =
    "flex h-10 items-center rounded-full bg-ink px-4 text-sm font-medium whitespace-nowrap text-white transition-colors hover:bg-neutral-700 sm:px-5";
  return (
    <div className="min-h-screen overflow-x-clip">
      <header className="relative z-10 mx-auto flex h-20 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link href="/" aria-label="PrintFlow, ke beranda">
          <Logo />
        </Link>
        {pathname === "/" && (
          <nav aria-label="Bagian halaman" className="hidden gap-5 md:flex">
            <a href="#cara-kerja" className={link}>
              Cara kerja
            </a>
            <a href="#harga" className={link}>
              Harga
            </a>
            <a href="#bahan" className={link}>
              Bahan
            </a>
          </nav>
        )}
        <div className="flex items-center gap-1 sm:gap-3">
          {!user && (
            <Link href="/login" className={link}>
              Masuk
            </Link>
          )}
          {user?.role === "SELLER" ? (
            <Link href="/dashboard" className={pill}>
              Dasbor
            </Link>
          ) : (
            <>
              {user && (
                <Link
                  href="/orders"
                  className={cn(link, pathname === "/orders" && "text-ink")}
                >
                  Pesanan<span className="max-sm:hidden">&nbsp;saya</span>
                </Link>
              )}
              {pathname !== "/orders/new" && (
                <Link href="/orders/new" className={pill}>
                  Pesan<span className="max-sm:sr-only">&nbsp;cetakan</span>
                </Link>
              )}
            </>
          )}
          {user && (
            <>
              <span className="max-sm:hidden" title={user.name}>
                <Initials name={user.name} />
              </span>
              <LogoutButton name={user.name} />
            </>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 pt-2 pb-12 sm:px-6">
        {children}
      </main>
    </div>
  );
}

export function AppShell({
  user,
  pendingApprovals,
  children,
}: {
  user: ShellUser | null;
  pendingApprovals: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  if (BARE_PAGES.includes(pathname)) {
    return <main>{children}</main>;
  }
  if (user?.role === "SELLER" && pathname !== "/") {
    return (
      <SellerShell name={user.name} pending={pendingApprovals}>
        {children}
      </SellerShell>
    );
  }
  return <PublicShell user={user}>{children}</PublicShell>;
}
