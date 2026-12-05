import { useContext, useMemo, useState } from "react";
import {
  ADMIN_RESET_BUTTON_CLASSES,
  ADMIN_PRIMARY_BUTTON_CLASSES,
  ADMIN_SECONDARY_BUTTON_CLASSES,
} from "./adminButtonClasses";
import { StoreSettingsContext } from "../contexts/storeSettingsContext";
import {
  CURRENCY_PRESETS,
  DATE_FORMAT_OPTIONS,
  DEFAULT_STORE_SETTINGS,
  LOCALE_OPTIONS,
  formatStoreCurrency,
  formatStoreDate,
  validateStoreSettings,
} from "../utils/storeSettingsUtils";

const MAX_LOGO_FILE_BYTES = 500 * 1024;
const ADMIN_FORM_GRID_CLASSES =
  "grid grid-cols-1 gap-5 [&_.form-group]:flex [&_.form-group]:flex-col [&_.form-group]:gap-2 [&_.form-group_label]:text-[13px] [&_.form-group_label]:font-bold [&_.form-group_label]:text-gray-700 [&_.form-group_input]:box-border [&_.form-group_input]:w-full [&_.form-group_input]:rounded-[10px] [&_.form-group_input]:border-[1.5px] [&_.form-group_input]:border-gray-300 [&_.form-group_input]:bg-white [&_.form-group_input]:px-[14px] [&_.form-group_input]:py-[11px] [&_.form-group_input]:text-sm [&_.form-group_input]:text-gray-900 [&_.form-group_input]:transition-all [&_.form-group_input:hover]:border-gray-400 [&_.form-group_input:focus]:border-blue-600 [&_.form-group_input:focus]:outline-none [&_.form-group_input:focus]:shadow-[0_0_0_3px_rgba(37,99,235,0.15)] [&_.form-group_input:disabled]:cursor-not-allowed [&_.form-group_input:disabled]:bg-gray-100 [&_.form-group_input:disabled]:text-slate-600 [&_.form-group_select]:box-border [&_.form-group_select]:w-full [&_.form-group_select]:rounded-[10px] [&_.form-group_select]:border-[1.5px] [&_.form-group_select]:border-gray-300 [&_.form-group_select]:bg-white [&_.form-group_select]:px-[14px] [&_.form-group_select]:py-[11px] [&_.form-group_select]:text-sm [&_.form-group_select]:text-gray-900 [&_.form-group_select]:focus:border-blue-600 [&_.form-group_select]:focus:outline-none [&_.form-group_textarea]:box-border [&_.form-group_textarea]:w-full [&_.form-group_textarea]:resize-y [&_.form-group_textarea]:rounded-[10px] [&_.form-group_textarea]:border-[1.5px] [&_.form-group_textarea]:border-gray-300 [&_.form-group_textarea]:bg-white [&_.form-group_textarea]:px-[14px] [&_.form-group_textarea]:py-[11px] [&_.form-group_textarea]:text-sm [&_.form-group_textarea]:text-gray-900 [&_.form-group_textarea]:focus:border-blue-600 [&_.form-group_textarea]:focus:outline-none [&_.form-group_textarea]:focus:shadow-[0_0_0_3px_rgba(37,99,235,0.15)] [&_.form-group-full]:col-span-1 min-[901px]:grid-cols-2 min-[901px]:[&_.form-group-full]:col-span-2";

function AdminSettings() {
  const { settings, updateSettings, resetSettings } = useContext(StoreSettingsContext);

  const [draft, setDraft] = useState(() => ({ ...settings }));
  const [errors, setErrors] = useState({});
  const [feedback, setFeedback] = useState(null);
  const [logoPreviewFailed, setLogoPreviewFailed] = useState(false);

  const hasUnsavedChanges = useMemo(() => {
    const keys = Object.keys(DEFAULT_STORE_SETTINGS);
    return keys.some((key) => String(draft[key] ?? "") !== String(settings[key] ?? ""));
  }, [draft, settings]);

  const previewCurrency = useMemo(
    () => formatStoreCurrency(1500, draft),
    [draft]
  );

  const previewDate = useMemo(
    () => formatStoreDate(new Date(), draft),
    [draft]
  );

  const handleFieldChange = (field, value) => {
    setDraft((prev) => ({ ...prev, [field]: value }));
    if (field === "storeLogo") {
      setLogoPreviewFailed(false);
    }
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (feedback) setFeedback(null);
  };

  const handleCurrencyPresetChange = (e) => {
    const code = e.target.value;
    const preset = CURRENCY_PRESETS.find((p) => p.code === code);
    if (preset) {
      setDraft((prev) => ({
        ...prev,
        currencyCode: preset.code,
        currencySymbol: preset.symbol,
        currencyPosition: preset.position,
      }));
    } else {
      handleFieldChange("currencyCode", code);
    }
    setFeedback(null);
  };

  const handleLogoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setErrors((prev) => ({
        ...prev,
        storeLogo: "Please choose a valid image file (PNG, JPG, SVG, or WebP).",
      }));
      return;
    }

    if (file.size > MAX_LOGO_FILE_BYTES) {
      setErrors((prev) => ({
        ...prev,
        storeLogo: "Logo image must be 500 KB or smaller to store safely.",
      }));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setLogoPreviewFailed(false);
        setDraft((prev) => ({ ...prev, storeLogo: reader.result }));
        setErrors((prev) => {
          const next = { ...prev };
          delete next.storeLogo;
          return next;
        });
        setFeedback(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = (e) => {
    e.preventDefault();
    const validation = validateStoreSettings(draft);
    if (!validation.valid) {
      setErrors(validation.errors);
      setFeedback({
        type: "error",
        message: "Please fix the validation errors before saving.",
      });
      return;
    }

    const result = updateSettings(draft);
    if (!result.success) {
      setErrors(result.errors || {});
      setFeedback({
        type: "error",
        message: result.message || "Could not save settings.",
      });
      return;
    }

    setDraft({ ...result.settings });
    setErrors({});
    setFeedback({
      type: "success",
      message: result.message || "Store settings saved successfully.",
    });
  };

  const handleDiscardChanges = () => {
    setDraft({ ...settings });
    setErrors({});
    setLogoPreviewFailed(false);
    setFeedback({
      type: "info",
      message: "Unsaved changes discarded.",
    });
  };

  const handleResetDefaults = () => {
    const confirmed = window.confirm(
      "Reset all store settings back to their default values? This will overwrite your current configuration."
    );
    if (!confirmed) return;

    const result = resetSettings();
    setDraft({ ...result.settings });
    setErrors({});
    setLogoPreviewFailed(false);
    setFeedback({
      type: "success",
      message: result.message || "Store settings reset to defaults.",
    });
  };

  const cleanPrefixPreview =
    (typeof draft.invoicePrefix === "string" && draft.invoicePrefix.trim().toUpperCase()) ||
    "INV";

  return (
    <div className="admin-settings w-full min-w-0">
      <div className="admin-products-header mb-7 flex flex-wrap items-start justify-between gap-5 max-[768px]:flex-col max-[768px]:items-stretch">
        <div className="header-text-group min-w-0 flex-1">
          <div className="settings-title-row flex flex-wrap items-center gap-3">
            <h1 className="m-0 mb-1.5 text-[28px] font-extrabold tracking-[-0.02em] text-gray-900">Store Settings</h1>
            {hasUnsavedChanges && (
              <span className="unsaved-changes-badge inline-flex items-center rounded-full border border-amber-200 bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">Unsaved changes</span>
            )}
          </div>
          <p className="m-0 text-sm text-gray-500">
            Configure your store identity, regional currency, shipping fees, and invoice preferences.
          </p>
        </div>

        <div className="header-actions-group flex flex-wrap items-center gap-3 max-[768px]:w-full max-[768px]:justify-between">
          {hasUnsavedChanges && (
            <button
              type="button"
              className={`admin-btn-secondary ${ADMIN_SECONDARY_BUTTON_CLASSES}`}
              onClick={handleDiscardChanges}
            >
              Discard Changes
            </button>
          )}
          <button
            type="button"
            className={`reset-demo-btn ${ADMIN_RESET_BUTTON_CLASSES}`}
            onClick={handleResetDefaults}
          >
            Reset to Defaults
          </button>
          <button
            type="submit"
            form="store-settings-form"
            className={`admin-btn-primary ${ADMIN_PRIMARY_BUTTON_CLASSES}`}
          >
            Save Settings
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`settings-feedback-banner settings-feedback-${feedback.type} mb-5 flex items-center justify-between gap-3 rounded-xl px-[18px] py-3 text-[13.5px] font-semibold ${
            feedback.type === "success"
              ? "border border-emerald-200 bg-emerald-50 text-emerald-800"
              : feedback.type === "error"
                ? "border border-red-200 bg-red-50 text-red-800"
                : "border border-blue-200 bg-blue-50 text-blue-800"
          }`}
          role="status"
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            className="settings-feedback-close cursor-pointer border-0 bg-transparent px-1.5 py-0.5 text-sm text-inherit focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss message"
          >
            ✕
          </button>
        </div>
      )}

      <form
        id="store-settings-form"
        className="settings-sections-stack flex flex-col gap-[22px]"
        onSubmit={handleSave}
        noValidate
      >
        {/* 1. General Store Information */}
        <section className="settings-card rounded-2xl border border-gray-200 bg-white p-5 shadow-[0_4px_20px_-2px_rgba(0,0,0,0.04)] min-[641px]:px-7 min-[641px]:py-[26px]" aria-labelledby="settings-general-heading">
          <div className="settings-card-header mb-5 border-b border-slate-100 pb-4">
            <h2 className="m-0 mb-1 text-lg font-extrabold text-gray-900" id="settings-general-heading">General Store Information</h2>
            <p className="m-0 text-[13px] text-gray-500">Displayed in the storefront navigation, footer, and customer documents.</p>
          </div>

          <div className={`form-grid ${ADMIN_FORM_GRID_CLASSES}`}>
            <div className="form-group">
              <label htmlFor="storeName">
                Store Name <span className="field-required ml-0.5 text-red-600">*</span>
              </label>
              <input
                className="h-[18px] w-[18px] cursor-pointer accent-blue-600"
                id="storeName"
                type="text"
                value={draft.storeName}
                onChange={(e) => handleFieldChange("storeName", e.target.value)}
                placeholder="e.g., My Store"
              />
              {errors.storeName && (
                <span className="settings-field-error text-xs font-semibold text-red-600">{errors.storeName}</span>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="storeEmail">
                Store Email <span className="field-required ml-0.5 text-red-600">*</span>
              </label>
              <input
                id="storeEmail"
                type="email"
                value={draft.storeEmail}
                onChange={(e) => handleFieldChange("storeEmail", e.target.value)}
                placeholder="support@mystore.local"
              />
              {errors.storeEmail && (
                <span className="settings-field-error text-xs font-semibold text-red-600">{errors.storeEmail}</span>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="storePhone">Store Phone Number</label>
              <input
                id="storePhone"
                type="tel"
                value={draft.storePhone}
                onChange={(e) => handleFieldChange("storePhone", e.target.value)}
                placeholder="+251 11 000 0000"
              />
            </div>

            <div className="form-group">
              <label htmlFor="storeDescription">Store Description / Tagline</label>
              <input
                id="storeDescription"
                type="text"
                value={draft.storeDescription}
                onChange={(e) =>
                  handleFieldChange("storeDescription", e.target.value)
                }
                placeholder="Quality Products & Everyday Essentials"
              />
            </div>

            <div className="form-group form-group-full">
              <label htmlFor="storeLogo">
                Store Logo <span className="field-optional ml-1 text-xs font-normal text-slate-500">(Image URL or upload ≤ 500 KB)</span>
              </label>
              <div className="settings-logo-controls flex flex-wrap items-center gap-2.5">
                <input
                  className="min-w-[220px] flex-1"
                  id="storeLogo"
                  type="url"
                  value={draft.storeLogo}
                  onChange={(e) => handleFieldChange("storeLogo", e.target.value)}
                  placeholder="https://example.com/logo.png"
                />
                <label className={`admin-btn-secondary settings-upload-btn m-0 ${ADMIN_SECONDARY_BUTTON_CLASSES}`}>
                  Upload Logo
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleLogoUpload}
                    hidden
                  />
                </label>
                {draft.storeLogo && (
                  <button
                    type="button"
                    className="analytics-reset-btn"
                    onClick={() => handleFieldChange("storeLogo", "")}
                  >
                    Remove Logo
                  </button>
                )}
              </div>
              {errors.storeLogo && (
                <span className="settings-field-error text-xs font-semibold text-red-600">{errors.storeLogo}</span>
              )}

              <div className="form-image-preview mt-[18px] flex items-center gap-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-[18px] py-[14px]">
                <span className="preview-label text-[13px] font-semibold text-gray-600">Logo Preview:</span>
                {draft.storeLogo && !logoPreviewFailed ? (
                  <div className="preview-thumb-box settings-logo-preview-box h-[72px] w-[72px] overflow-hidden rounded-lg border border-slate-200 bg-white p-1">
                    <img
                      className="h-full w-full object-contain"
                      src={draft.storeLogo}
                      alt={`${draft.storeName || "Store"} logo preview`}
                      onError={() => setLogoPreviewFailed(true)}
                    />
                  </div>
                ) : (
                  <span className="settings-logo-placeholder text-xs italic text-slate-500">
                    {logoPreviewFailed
                      ? "Could not load logo image from URL."
                      : "No logo configured (store name text will be shown)."}
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 2. Store Address */}
        <section className="settings-card rounded-2xl border border-gray-200 bg-white p-5 shadow-[0_4px_20px_-2px_rgba(0,0,0,0.04)] min-[641px]:px-7 min-[641px]:py-[26px]" aria-labelledby="settings-address-heading">
          <div className="settings-card-header mb-5 border-b border-slate-100 pb-4">
            <h2 className="m-0 mb-1 text-lg font-extrabold text-gray-900" id="settings-address-heading">Store Address</h2>
            <p className="m-0 text-[13px] text-gray-500">Used on printable invoices, receipts, and storefront contact details.</p>
          </div>

          <div className={`form-grid ${ADMIN_FORM_GRID_CLASSES}`}>
            <div className="form-group">
              <label htmlFor="country">Country</label>
              <input
                id="country"
                type="text"
                value={draft.country}
                onChange={(e) => handleFieldChange("country", e.target.value)}
                placeholder="Ethiopia"
              />
            </div>

            <div className="form-group">
              <label htmlFor="city">City</label>
              <input
                id="city"
                type="text"
                value={draft.city}
                onChange={(e) => handleFieldChange("city", e.target.value)}
                placeholder="Addis Ababa"
              />
            </div>

            <div className="form-group">
              <label htmlFor="streetAddress">Street / Address</label>
              <input
                id="streetAddress"
                type="text"
                value={draft.streetAddress}
                onChange={(e) => handleFieldChange("streetAddress", e.target.value)}
                placeholder="Bole Road"
              />
            </div>

            <div className="form-group">
              <label htmlFor="postalCode">
                Postal Code <span className="field-optional ml-1 text-xs font-normal text-slate-500">(optional)</span>
              </label>
              <input
                id="postalCode"
                type="text"
                value={draft.postalCode}
                onChange={(e) => handleFieldChange("postalCode", e.target.value)}
                placeholder="e.g., 1000"
              />
            </div>
          </div>
        </section>

        {/* 3. Regional & Currency Settings */}
        <section className="settings-card rounded-2xl border border-gray-200 bg-white p-5 shadow-[0_4px_20px_-2px_rgba(0,0,0,0.04)] min-[641px]:px-7 min-[641px]:py-[26px]" aria-labelledby="settings-regional-heading">
          <div className="settings-card-header mb-5 border-b border-slate-100 pb-4">
            <h2 className="m-0 mb-1 text-lg font-extrabold text-gray-900" id="settings-regional-heading">Regional &amp; Currency Settings</h2>
            <p className="m-0 text-[13px] text-gray-500">
              Controls how prices and dates are formatted across the store. Stored numerical product prices and historical orders are preserved.
            </p>
          </div>

          <div className={`form-grid ${ADMIN_FORM_GRID_CLASSES}`}>
            <div className="form-group">
              <label htmlFor="currencyCode">Currency</label>
              <select
                id="currencyCode"
                value={draft.currencyCode}
                onChange={handleCurrencyPresetChange}
              >
                {CURRENCY_PRESETS.map((preset) => (
                  <option key={preset.code} value={preset.code}>
                    {preset.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="currencySymbol">
                Currency Symbol / Label <span className="field-required ml-0.5 text-red-600">*</span>
              </label>
              <input
                id="currencySymbol"
                type="text"
                value={draft.currencySymbol}
                onChange={(e) =>
                  handleFieldChange("currencySymbol", e.target.value)
                }
                placeholder="Currency display label"
              />
              {errors.currencySymbol && (
                <span className="settings-field-error text-xs font-semibold text-red-600">
                  {errors.currencySymbol}
                </span>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="currencyPosition">Symbol Placement</label>
              <select
                id="currencyPosition"
                value={draft.currencyPosition}
                onChange={(e) =>
                  handleFieldChange("currencyPosition", e.target.value)
                }
              >
                <option value="after">
                  After amount (e.g., {formatStoreCurrency(1500, { ...draft, currencyPosition: "after" })})
                </option>
                <option value="before">
                  Before amount (e.g., {formatStoreCurrency(1500, { ...draft, currencyPosition: "before" })})
                </option>
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="locale">Locale</label>
              <select
                id="locale"
                value={draft.locale}
                onChange={(e) => handleFieldChange("locale", e.target.value)}
              >
                {LOCALE_OPTIONS.map((loc) => (
                  <option key={loc.value} value={loc.value}>
                    {loc.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="dateFormat">Date Format</label>
              <select
                id="dateFormat"
                value={draft.dateFormat}
                onChange={(e) => handleFieldChange("dateFormat", e.target.value)}
              >
                {DATE_FORMAT_OPTIONS.map((fmt) => (
                  <option key={fmt.value} value={fmt.value}>
                    {fmt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label>Live Format Preview</label>
              <div className="settings-preview-box flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-dashed border-slate-300 bg-slate-50 px-[14px] py-[11px] text-[13px] text-slate-600">
              <span>
                  Price:                   <strong className="text-slate-900">{previewCurrency}</strong>
                </span>
                <span>
                  Date:                   <strong className="text-slate-900">{previewDate}</strong>
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* 4. Order & Shipping Settings */}
        <section className="settings-card rounded-2xl border border-gray-200 bg-white p-5 shadow-[0_4px_20px_-2px_rgba(0,0,0,0.04)] min-[641px]:px-7 min-[641px]:py-[26px]" aria-labelledby="settings-shipping-heading">
          <div className="settings-card-header mb-5 border-b border-slate-100 pb-4">
            <h2 className="m-0 mb-1 text-lg font-extrabold text-gray-900" id="settings-shipping-heading">Order &amp; Shipping Settings</h2>
            <p className="m-0 text-[13px] text-gray-500">
              Applied to new cart &amp; checkout totals. Previously placed orders retain their saved shipping fees.
            </p>
          </div>

          <div className={`form-grid ${ADMIN_FORM_GRID_CLASSES}`}>
            <div className="form-group">
              <label htmlFor="defaultShippingFee">
                Default Shipping Fee ({draft.currencySymbol || DEFAULT_STORE_SETTINGS.currencySymbol}){" "}
                <span className="field-required ml-0.5 text-red-600">*</span>
              </label>
              <input
                id="defaultShippingFee"
                type="number"
                min="0"
                step="any"
                value={draft.defaultShippingFee}
                onChange={(e) =>
                  handleFieldChange("defaultShippingFee", e.target.value)
                }
              />
              {errors.defaultShippingFee && (
                <span className="settings-field-error text-xs font-semibold text-red-600">
                  {errors.defaultShippingFee}
                </span>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="minimumOrderAmount">
                Minimum Order Amount ({draft.currencySymbol || DEFAULT_STORE_SETTINGS.currencySymbol}){" "}
                <span className="field-optional ml-1 text-xs font-normal text-slate-500">(0 = no minimum)</span>
              </label>
              <input
                id="minimumOrderAmount"
                type="number"
                min="0"
                step="any"
                value={draft.minimumOrderAmount}
                onChange={(e) =>
                  handleFieldChange("minimumOrderAmount", e.target.value)
                }
              />
              {errors.minimumOrderAmount && (
                <span className="settings-field-error text-xs font-semibold text-red-600">
                  {errors.minimumOrderAmount}
                </span>
              )}
            </div>

            <div className="form-group">
              <label className="settings-checkbox-row inline-flex cursor-pointer flex-row items-center gap-2.5 pt-1" htmlFor="freeShippingEnabled">
                <input
                  className="h-[18px] w-[18px] cursor-pointer accent-blue-600"
                  id="freeShippingEnabled"
                  type="checkbox"
                  checked={Boolean(draft.freeShippingEnabled)}
                  onChange={(e) =>
                    handleFieldChange("freeShippingEnabled", e.target.checked)
                  }
                />
                <span>Enable Free Shipping Threshold</span>
              </label>
              <span className="settings-field-hint text-xs leading-[1.4] text-slate-500">
                Automatically waives shipping at checkout when the order subtotal meets or exceeds the threshold.
              </span>
            </div>

            <div className="form-group">
              <label htmlFor="freeShippingThreshold">
                Free Shipping Threshold ({draft.currencySymbol || DEFAULT_STORE_SETTINGS.currencySymbol}){" "}
                <span className="field-optional ml-1 text-xs font-normal text-slate-500">(optional)</span>
              </label>
              <input
                id="freeShippingThreshold"
                type="number"
                min="0"
                step="any"
                disabled={!draft.freeShippingEnabled}
                value={draft.freeShippingThreshold}
                onChange={(e) =>
                  handleFieldChange("freeShippingThreshold", e.target.value)
                }
              />
              {errors.freeShippingThreshold && (
                <span className="settings-field-error text-xs font-semibold text-red-600">
                  {errors.freeShippingThreshold}
                </span>
              )}
            </div>
          </div>
        </section>

        {/* 5. Invoice Settings */}
        <section className="settings-card rounded-2xl border border-gray-200 bg-white p-5 shadow-[0_4px_20px_-2px_rgba(0,0,0,0.04)] min-[641px]:px-7 min-[641px]:py-[26px]" aria-labelledby="settings-invoice-heading">
          <div className="settings-card-header mb-5 border-b border-slate-100 pb-4">
            <h2 className="m-0 mb-1 text-lg font-extrabold text-gray-900" id="settings-invoice-heading">Invoice Settings</h2>
            <p className="m-0 text-[13px] text-gray-500">
              Customize invoice numbering prefix, branding visibility, and footer notes on printable invoices.
            </p>
          </div>

          <div className={`form-grid ${ADMIN_FORM_GRID_CLASSES}`}>
            <div className="form-group">
              <label htmlFor="invoicePrefix">
                Invoice Prefix <span className="field-required ml-0.5 text-red-600">*</span>
              </label>
              <input
                id="invoicePrefix"
                type="text"
                maxLength={10}
                value={draft.invoicePrefix}
                onChange={(e) =>
                  handleFieldChange("invoicePrefix", e.target.value.toUpperCase())
                }
                placeholder="INV"
              />
              <span className="settings-field-hint text-xs leading-[1.4] text-slate-500">
                New invoice format preview:{" "}
                <code>{cleanPrefixPreview}-20261126-A1B2C3D4</code> (existing orders keep their saved numbers)
              </span>
              {errors.invoicePrefix && (
                <span className="settings-field-error text-xs font-semibold text-red-600">
                  {errors.invoicePrefix}
                </span>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="taxPercentage">
                Tax / VAT Percentage (%){" "}
                <span className="field-optional ml-1 text-xs font-normal text-slate-500">(optional, display reference)</span>
              </label>
              <input
                id="taxPercentage"
                type="number"
                min="0"
                max="100"
                step="any"
                value={draft.taxPercentage}
                onChange={(e) =>
                  handleFieldChange("taxPercentage", e.target.value)
                }
              />
              <span className="settings-field-hint text-xs leading-[1.4] text-slate-500">
                Stored for invoice reference only; checkout totals are not automatically taxed.
              </span>
              {errors.taxPercentage && (
                <span className="settings-field-error text-xs font-semibold text-red-600">
                  {errors.taxPercentage}
                </span>
              )}
            </div>

            <div className="form-group form-group-full">
              <label htmlFor="invoiceFooter">
                Invoice Footer Message <span className="field-optional ml-1 text-xs font-normal text-slate-500">(optional)</span>
              </label>
              <textarea
                className="w-full resize-y rounded-[10px] border-[1.5px] border-gray-300 bg-white px-[14px] py-[11px] text-sm text-gray-900 focus:border-blue-600 focus:outline-none focus:shadow-[0_0_0_3px_rgba(37,99,235,0.15)]"
                id="invoiceFooter"
                rows={3}
                value={draft.invoiceFooter}
                onChange={(e) =>
                  handleFieldChange("invoiceFooter", e.target.value)
                }
                placeholder={`Thank you for shopping with ${draft.storeName || "My Store"}.`}
              />
            </div>

            <div className="form-group form-group-full">
              <label
                className="settings-checkbox-row inline-flex cursor-pointer flex-row items-center gap-2.5 pt-1"
                htmlFor="showStoreInfoOnInvoice"
              >
                <input
                  id="showStoreInfoOnInvoice"
                  type="checkbox"
                  checked={Boolean(draft.showStoreInfoOnInvoice)}
                  onChange={(e) =>
                    handleFieldChange("showStoreInfoOnInvoice", e.target.checked)
                  }
                />
                <span>Display store address and contact details on invoices</span>
              </label>
            </div>
          </div>
        </section>

        {/* Bottom Actions */}
        <div className="settings-bottom-actions flex flex-wrap items-center justify-between gap-3.5 rounded-2xl border border-gray-200 bg-white px-6 py-[18px] shadow-[0_4px_20px_-2px_rgba(0,0,0,0.04)] max-[640px]:flex-col max-[640px]:items-stretch">
          <button
            type="button"
            className={`reset-demo-btn ${ADMIN_RESET_BUTTON_CLASSES}`}
            onClick={handleResetDefaults}
          >
            Reset to Defaults
          </button>
          <div className="settings-bottom-right flex flex-wrap items-center justify-end gap-3 max-[640px]:justify-end">
            {hasUnsavedChanges && (
              <button
                type="button"
                className={`admin-btn-secondary ${ADMIN_SECONDARY_BUTTON_CLASSES}`}
                onClick={handleDiscardChanges}
              >
                Discard Changes
              </button>
            )}
            <button type="submit" className={`admin-btn-primary ${ADMIN_PRIMARY_BUTTON_CLASSES}`}>
              Save Settings
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

export default AdminSettings;
