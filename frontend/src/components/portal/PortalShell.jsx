"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { logoutUser } from "@/lib/auth";
import TrafficLogo from "@/components/auth/TrafficLogo";
const navigationItems = [
  {
    label: "Overview",
    href: "/citizen/dashboard",
    icon: "grid",
  },
  {
    label: "Community Reports",
    href: "/citizen/reports",
    icon: "map",
  },
  {
    label: "Submit a Report",
    href: "/citizen/reports/new",
    icon: "plus",
  },
  {
    label: "Saved Places",
    href: "/citizen/saved-places",
    icon: "bookmark",
  },
  {
    label: "My Reports",
    href: "/citizen/my-reports",
    icon: "file-text",
  }
];
function NavIcon({ name }) {
  const common = {
    width: 20,
    height: 20,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
  };
  switch (name) {
    case "grid":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
      );
    case "map":
      return (
        <svg {...common}>
          <path d="M3 6.5L8.5 4L15.5 6.5L21 4V17.5L15.5 20L8.5 17.5L3 20V6.5Z" />
          <path d="M8.5 4V17.5M15.5 6.5V20" />
          <path d="M12 10.5C12 8.8 13.2 7.5 14.7 7.5S17.4 8.8 17.4 10.5C17.4 12.5 14.7 15 14.7 15S12 12.5 12 10.5Z" />
        </svg>
      );
    case "plus":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8V16M8 12H16" />
        </svg>
      );
    case "bookmark":
      return (
        <svg {...common}>
          <path d="M6 4.5C6 3.7 6.7 3 7.5 3H16.5C17.3 3 18 3.7 18 4.5V21L12 17.5L6 21V4.5Z" />
        </svg>
      );
    case "file-text":
      return (
        <svg {...common}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <path d="M14 2v6h6" />
          <path d="M8 13h8M8 17h8" />
        </svg>
      );
    default:
      return null;
  }
}
function MenuButton({ onClick, label, expanded }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-expanded={expanded}
      className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-primary transition hover:bg-background lg:hidden"
    >
      <svg
        width="21"
        height="21"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        aria-hidden="true"
      >
        {expanded ? (
          <path d="M18 6L6 18M6 6L18 18" />
        ) : (
          <path d="M4 6H20M4 12H20M4 18H20" />
        )}
      </svg>
    </button>
  );
}
export default function PortalShell({ children }) {
  const pathname = usePathname() || "";
  const [mobileOpen, setMobileOpen] = useState(false);
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const activeItem = navigationItems.find((item) => {
    if (pathname === item.href) {
      return true;
    }
    if (
      item.href === "/citizen/reports" &&
      pathname.startsWith("/citizen/reports/") &&
      pathname !== "/citizen/reports/new"
    ) {
      return true;
    }
    return false;
  });
  async function handleLogout() {
    setLoggingOut(true);
    setLogoutError("");
    try {
      await logoutUser();
      router.replace("/login");
      router.refresh();
    } catch (error) {
      setLogoutError(
        error.message || "Unable to log out. Please try again."
      );
      setLoggingOut(false);
    }
  }
  function closeMobileMenu() {
    setMobileOpen(false);
  }
  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* MOBILE SIDEBAR BACKDROP */}
      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={closeMobileMenu}
          className="fixed inset-0 z-40 bg-primary/40 lg:hidden"
        />
      )}
      {/* SIDEBAR */}
      <aside
        aria-label="Citizen portal navigation"
        className={`fixed inset-y-0 left-0 z-50 flex w-[272px] flex-col border-r border-border bg-surface transition-transform duration-300 lg:static lg:z-auto lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* BRAND */}
        <div className="flex min-h-[88px] items-center justify-between border-b border-border px-6">
          <Link href="/citizen/dashboard" onClick={closeMobileMenu}>
            <TrafficLogo />
          </Link>
          <button
            type="button"
            onClick={closeMobileMenu}
            aria-label="Close sidebar"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-background lg:hidden"
          >
            <span className="text-xl" aria-hidden="true">
              ×
            </span>
          </button>
        </div>
        {/* WORKSPACE LABEL */}
        <div className="px-6 pb-2 pt-7">
          <p className="text-[10px] font-bold tracking-[0.2em] text-muted">
            CITIZEN WORKSPACE
          </p>
        </div>
        {/* NAVIGATION */}
        <nav className="flex-1 space-y-1 px-4 py-3">
          {navigationItems.map((item) => {
            const isActive =
              activeItem?.href === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={closeMobileMenu}
                aria-current={isActive ? "page" : undefined}
                className={`group flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold transition ${
                  isActive
                    ? "bg-orange-50 text-accent"
                    : "text-muted hover:bg-background hover:text-primary"
                }`}
              >
                <NavIcon name={item.icon} />
                <span>{item.label}</span>
                {isActive && (
                  <span className="ml-auto h-1.5 w-1.5 rounded-full bg-accent" />
                )}
              </Link>
            );
          })}
        </nav>
        {/* SIDEBAR FOOTER */}
        <div className="border-t border-border p-5">
          <div className="rounded-2xl bg-[#17283d] p-4 text-white">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#f26b38]" />
              <p className="text-[10px] font-bold tracking-wider text-slate-300">
                MOVE WITH CLARITY
              </p>
            </div>
            <p className="mt-3 text-sm font-semibold">
              Every observation matters.
            </p>
            <p className="mt-2 text-xs leading-5 text-slate-400">
              Community reports help improve local road awareness.
            </p>
          </div>
        </div>
      </aside>
      {/* MAIN APPLICATION AREA */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* TOP NAVIGATION */}
        <header className="sticky top-0 z-30 flex min-h-[76px] items-center justify-between border-b border-border bg-surface px-5 sm:px-7 lg:px-10">
          <div className="flex items-center gap-4">
            <MenuButton
              onClick={() => setMobileOpen(!mobileOpen)}
              label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
              expanded={mobileOpen}
            />
            <div>
              <p className="text-sm font-bold text-primary">
                {activeItem?.label || "Citizen Portal"}
              </p>
              <p className="mt-0.5 text-xs text-muted">
                Community traffic awareness
              </p>
            </div>
          </div>
          {/* ACCOUNT AREA */}
          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2 rounded-full border border-border px-3 py-2 sm:flex">
              <span className="h-2 w-2 rounded-full bg-success" />
              <span className="text-[10px] font-semibold text-muted">
                CITIZEN PORTAL
              </span>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-orange-50 text-sm font-bold text-accent">
              C
            </div>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="rounded-xl border border-border px-4 py-2.5 text-sm font-semibold text-foreground transition hover:bg-background disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loggingOut ? "Logging out..." : "Logout"}
            </button>
          </div>
        </header>
        {logoutError && (
          <div
            role="alert"
            className="border-b border-red-200 bg-red-50 px-5 py-3 text-sm text-red-700 sm:px-7 lg:px-10"
          >
            {logoutError}
          </div>
        )}
        {/* PAGE CONTENT */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-5 py-7 sm:px-7 lg:px-10 lg:py-9">
          {children}
        </main>
        {/* FOOTER */}
        <footer className="border-t border-border px-5 py-5 sm:px-7 lg:px-10">
          <p className="text-xs leading-6 text-muted">
            TrafficSense community reports are observations and
            do not represent verified live traffic information.
          </p>
        </footer>
      </div>
    </div>
  );
}
