import { useId } from "react";

function FormField({
  as = "input",
  type = "text",
  id,
  label,
  description,
  error,
  required = false,
  options = [],
  className = "",
  children,
  ...props
}) {
  const generatedId = useId();
  const controlId = id || generatedId;
  const descriptionId = description ? `${controlId}-description` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  const describedBy = [descriptionId, errorId].filter(Boolean).join(" ") || undefined;
  const controlClasses = `ds-form-control ${className}`.trim();

  if (type === "checkbox" || type === "radio") {
    return (
      <div className="form-field">
        <label className="form-field-choice" htmlFor={controlId}>
          <input
            {...props}
            id={controlId}
            type={type}
            className="form-field-check"
            required={required}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={describedBy}
          />
          <span>
            {label}
            {required && <span className="form-field-required"> *</span>}
          </span>
        </label>
        {description && <p id={descriptionId} className="form-field-description">{description}</p>}
        {error && <p id={errorId} className="form-field-error" role="alert">{error}</p>}
      </div>
    );
  }

  let control;
  const sharedProps = {
    ...props,
    id: controlId,
    className: controlClasses,
    required,
    "aria-invalid": Boolean(error) || undefined,
    "aria-describedby": describedBy,
  };

  if (as === "textarea") {
    control = <textarea {...sharedProps}>{children}</textarea>;
  } else if (as === "select") {
    control = (
      <select {...sharedProps}>
        {children ||
          options.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
      </select>
    );
  } else {
    control = <input {...sharedProps} type={type} />;
  }

  return (
    <div className="form-field">
      {label && (
        <label className="form-field-label" htmlFor={controlId}>
          {label}
          {required && <span className="form-field-required"> *</span>}
        </label>
      )}
      {control}
      {description && <p id={descriptionId} className="form-field-description">{description}</p>}
      {error && <p id={errorId} className="form-field-error" role="alert">{error}</p>}
    </div>
  );
}

export default FormField;
