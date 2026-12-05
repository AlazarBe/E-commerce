const variantClasses = {
  primary: "ds-button-primary",
  secondary: "ds-button-secondary",
  outline:
    "inline-flex h-12 items-center justify-center rounded-md border border-primary bg-transparent px-5 text-sm font-black text-primary transition duration-200 hover:bg-information-soft disabled:cursor-not-allowed disabled:opacity-50",
  ghost:
    "inline-flex h-12 items-center justify-center rounded-md px-5 text-sm font-black text-text-secondary transition duration-200 hover:bg-slate-100 hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-50",
  danger: "ds-button-danger",
  success:
    "inline-flex h-12 items-center justify-center rounded-md bg-success px-5 text-sm font-black text-white transition duration-200 hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50",
};

const sizeClasses = {
  sm: "h-9 px-3 text-xs",
  md: "",
  lg: "h-14 px-6 text-base",
};

function Button({
  variant = "primary",
  size = "md",
  loading = false,
  disabled = false,
  type = "button",
  className = "",
  children,
  ...props
}) {
  const buttonClassName = [
    variantClasses[variant] || variantClasses.primary,
    sizeClasses[size] || sizeClasses.md,
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      {...props}
      type={type}
      className={buttonClassName}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
    >
      {loading && (
        <span
          aria-hidden="true"
          className="mr-2 inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent"
        />
      )}
      {children}
    </button>
  );
}

export default Button;
