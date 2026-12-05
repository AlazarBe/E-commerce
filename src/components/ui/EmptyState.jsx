function EmptyState({ icon, title, description, action, className = "", ...props }) {
  return (
    <section className={`ds-empty-state ${className}`.trim()} {...props}>
      {icon && <div className="ds-empty-state-icon" aria-hidden="true">{icon}</div>}
      <h2 className="ds-subsection-title">{title}</h2>
      {description && <p className="ds-secondary">{description}</p>}
      {action && <div className="ds-empty-state-action">{action}</div>}
    </section>
  );
}

export default EmptyState;
