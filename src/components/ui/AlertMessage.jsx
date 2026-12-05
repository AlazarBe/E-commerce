const alertClasses = {
  success: "ds-status-success",
  warning: "ds-status-warning",
  error: "ds-status-error",
  info: "ds-status-info",
};

function AlertMessage({ variant = "info", role, className = "", children, ...props }) {
  const isError = variant === "error";
  return (
    <div
      {...props}
      className={`alert-message ${alertClasses[variant] || alertClasses.info} ${className}`.trim()}
      role={role || (isError ? "alert" : "status")}
      aria-live={isError ? "assertive" : "polite"}
    >
      {children}
    </div>
  );
}

export default AlertMessage;
