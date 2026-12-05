const variantClasses = {
  success: "ds-status-success",
  warning: "ds-status-warning",
  error: "ds-status-error",
  info: "ds-status-info",
  neutral: "inline-flex items-center rounded-full border border-border bg-slate-50 px-2.5 py-1 text-xs font-bold text-text-secondary",
};

function StatusBadge({ variant = "neutral", className = "", children, ...props }) {
  return (
    <span
      {...props}
      className={`${variantClasses[variant] || variantClasses.neutral} ${className}`.trim()}
    >
      {children}
    </span>
  );
}

export default StatusBadge;
