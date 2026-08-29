import Link from "next/link";

export function SiteHeader({ shopName }: { shopName: string }) {
  return (
    <header
      className="sticky top-0 z-40 backdrop-blur"
      style={{
        borderBottom: "1px solid var(--color-line)",
        backgroundColor: "color-mix(in srgb, var(--color-canvas) 85%, transparent)",
      }}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <BuildMark />
          <span className="text-[15px] font-semibold tracking-tight">{shopName}</span>
        </Link>
        <nav className="flex items-center gap-1">
          <Link href="/track" className="btn btn-ghost">Track an order</Link>
          <Link href="/order" className="btn btn-primary">Get a price</Link>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter({ shopName }: { shopName: string }) {
  return (
    <footer style={{ borderTop: "1px solid var(--color-line)" }} className="mt-20">
      <div
        className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6"
        style={{ color: "var(--color-ink-muted)" }}
      >
        <span>
          &copy; {new Date().getFullYear()} {shopName}
        </span>
        <Link href="/admin" className="hover:underline w-fit">Staff sign-in</Link>
      </div>
    </footer>
  );
}

/** A layer-stack mark: three offset slabs, which is what the shop actually does. */
function BuildMark() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
      <path d="M2 15.5 11 20l9-4.5" stroke="var(--color-accent)" strokeWidth="1.6"
            strokeLinecap="round" strokeLinejoin="round" />
      <path d="M2 11 11 15.5 20 11" stroke="var(--color-accent)" strokeWidth="1.6"
            strokeLinecap="round" strokeLinejoin="round" opacity="0.6" />
      <path d="M11 2 20 6.5 11 11 2 6.5 11 2Z" stroke="currentColor" strokeWidth="1.6"
            strokeLinejoin="round" />
    </svg>
  );
}
