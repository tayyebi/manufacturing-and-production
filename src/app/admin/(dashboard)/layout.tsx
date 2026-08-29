import Link from "next/link";
import { redirect } from "next/navigation";
import { signOutAction } from "@/app/admin/actions";
import { getCurrentAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { OrderStatus } from "@prisma/client";

// Every page in this group is behind this check; there is no other way in.
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/admin/login");

  const openCount = await prisma.order.count({
    where: {
      status: { notIn: [OrderStatus.COMPLETED, OrderStatus.CANCELLED] },
    },
  });

  const links = [
    { href: "/admin", label: "Orders", badge: openCount },
    { href: "/admin/materials", label: "Materials" },
    { href: "/admin/processes", label: "Processes" },
    { href: "/admin/settings", label: "Settings" },
  ];

  return (
    <div className="min-h-screen">
      <header style={{ borderBottom: "1px solid var(--color-line)" }}>
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <nav className="flex items-center gap-1">
            {links.map((link) => (
              <Link key={link.href} href={link.href} className="btn btn-ghost px-3">
                {link.label}
                {link.badge ? (
                  <span
                    className="tabular ml-1 rounded-full px-1.5 py-0.5 text-[10px]"
                    style={{ background: "var(--color-accent-soft)", color: "var(--color-accent)" }}
                  >
                    {link.badge}
                  </span>
                ) : null}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-3 text-sm">
            <span style={{ color: "var(--color-ink-muted)" }}>{admin.email}</span>
            <form action={signOutAction}>
              <button type="submit" className="btn btn-ghost px-2 py-1 text-xs">Sign out</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
