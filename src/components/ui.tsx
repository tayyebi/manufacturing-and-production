import type { ReactNode } from "react";

type Tone = "neutral" | "positive" | "caution" | "danger" | "accent";

const TONE_STYLES: Record<Tone, { background: string; color: string }> = {
  neutral: { background: "var(--color-surface)", color: "var(--color-ink-muted)" },
  positive: { background: "var(--color-positive-soft)", color: "var(--color-positive)" },
  caution: { background: "var(--color-caution-soft)", color: "var(--color-caution)" },
  danger: { background: "var(--color-danger-soft)", color: "var(--color-danger)" },
  accent: { background: "var(--color-accent-soft)", color: "var(--color-accent)" },
};

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className="chip" style={TONE_STYLES[tone]}>{children}</span>;
}

export function Notice({
  tone = "neutral",
  title,
  children,
}: {
  tone?: Tone;
  title?: string;
  children: ReactNode;
}) {
  const style = TONE_STYLES[tone];
  return (
    <div
      className="rounded-md px-3.5 py-3 text-sm"
      style={{
        backgroundColor: style.background,
        color: style.color,
        border: `1px solid color-mix(in srgb, ${style.color} 22%, transparent)`,
      }}
    >
      {title && <p className="font-semibold mb-0.5">{title}</p>}
      <div style={{ color: "var(--color-ink)" }}>{children}</div>
    </div>
  );
}

export function Muted({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <span className={className} style={{ color: "var(--color-ink-muted)" }}>
      {children}
    </span>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div
      className="rounded-lg px-6 py-14 text-center"
      style={{ border: "1px dashed var(--color-line-strong)" }}
    >
      <p className="font-medium">{title}</p>
      {children && (
        <div className="mt-1.5 text-sm" style={{ color: "var(--color-ink-muted)" }}>
          {children}
        </div>
      )}
    </div>
  );
}
