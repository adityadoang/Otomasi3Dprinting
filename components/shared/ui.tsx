import { cn } from "@/lib/utils";

export const pillPrimary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-ink px-5 text-sm font-medium text-white transition-colors hover:bg-neutral-700 disabled:cursor-not-allowed disabled:bg-neutral-400";
export const pillOutline =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-neutral-300 bg-white px-5 text-sm font-medium text-ink transition-colors hover:bg-neutral-100 disabled:cursor-not-allowed disabled:text-neutral-400";

export function Panel({
  className,
  ...props
}: React.ComponentProps<"section">) {
  return (
    <section
      className={cn("rounded-[20px] bg-white p-5 sm:p-6", className)}
      {...props}
    />
  );
}

export function PanelTitle({
  children,
  aside,
}: {
  children: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <h2 className="font-semibold">{children}</h2>
      {aside && <div className="text-xs text-ink-soft">{aside}</div>}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  crumb,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  crumb?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0">
        {crumb && <p className="mb-1 text-xs text-ink-soft">{crumb}</p>}
        <h1 className="text-2xl font-semibold tracking-tight break-words sm:text-[28px]">
          {title}
        </h1>
        {description && (
          <p className="mt-1 text-sm text-neutral-600">{description}</p>
        )}
      </div>
      {children && (
        <div className="flex flex-wrap items-center gap-2">{children}</div>
      )}
    </div>
  );
}

export function Row({
  label,
  children,
  strong,
}: {
  label: string;
  children: React.ReactNode;
  strong?: boolean;
}) {
  return (
    <div className="flex flex-wrap justify-between gap-x-6 gap-y-1 py-1.5 text-sm">
      <dt className={strong ? "font-semibold" : "text-neutral-600"}>{label}</dt>
      <dd className="font-medium tabular-nums">{children}</dd>
    </div>
  );
}

export function Fact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-soft">{label}</dt>
      <dd className="mt-1 text-sm font-medium break-words">{children}</dd>
    </div>
  );
}

export function FormError({ message }: { message: string | null }) {
  return message ? (
    <p
      role="alert"
      className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
    >
      {message}
    </p>
  ) : null;
}

export function ColorDot({
  hex,
  className,
}: {
  hex: string | null;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block h-3 w-3 shrink-0 rounded-full border border-black/15",
        className
      )}
      style={{ backgroundColor: hex ?? "#d4d4d4" }}
    />
  );
}
