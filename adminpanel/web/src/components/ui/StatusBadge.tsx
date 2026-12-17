const VARIANT_CLASSES: Record<
  "default" | "secondary" | "destructive" | "outline" | "success" | "warning",
  string
> = {
  default: "bg-slate-900 text-white border-transparent",
  secondary: "bg-slate-100 text-slate-800 border-slate-200",
  destructive: "bg-red-100 text-red-700 border-red-200",
  outline: "bg-transparent text-slate-700 border-slate-300",
  success: "bg-emerald-100 text-emerald-700 border-emerald-200",
  warning: "bg-amber-100 text-amber-800 border-amber-200",
};

export function StatusBadge({ status }: { status: string }) {
  let variant: keyof typeof VARIANT_CLASSES = "default";

  switch (status.toUpperCase()) {
    case 'ACTIVE':
      variant = 'success';
      break;
    case 'SUSPENDED':
      variant = 'warning';
      break;
    case 'ARCHIVED':
    case 'INACTIVE':
      variant = 'secondary';
      break;
    case 'DELETED':
      variant = 'destructive';
      break;
  }

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-tight ${VARIANT_CLASSES[variant]}`}
    >
      {status}
    </span>
  );
}
