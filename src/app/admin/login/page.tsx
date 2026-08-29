import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/admin/login-form";
import { getCurrentAdmin } from "@/lib/auth";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Staff sign-in", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await getCurrentAdmin()) redirect("/admin");
  const settings = await getSettings();

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-4 py-12">
      <h1 className="text-xl font-semibold tracking-tight">{settings.shopName}</h1>
      <p className="mt-1 mb-6 text-sm" style={{ color: "var(--color-ink-muted)" }}>
        Staff sign-in
      </p>
      <LoginForm />
    </main>
  );
}
