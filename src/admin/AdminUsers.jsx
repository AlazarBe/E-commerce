import { useContext, useMemo, useState } from "react";
import {
  ADMIN_ACTION_BUTTON_CLASSES,
  ADMIN_ACTION_DELETE_CLASSES,
  ADMIN_ACTION_VIEW_CLASSES,
  ADMIN_CLEAR_FILTERS_BUTTON_CLASSES,
  ADMIN_CLEAR_SEARCH_BUTTON_CLASSES,
  ADMIN_CLOSE_BUTTON_CLASSES,
  ADMIN_PRIMARY_BUTTON_CLASSES,
  ADMIN_SECONDARY_BUTTON_CLASSES,
  ADMIN_TOGGLE_BUTTON_CLASSES,
} from "./adminButtonClasses";
import { AuthContext } from "../contexts/authContext";
import { StoreSettingsContext } from "../contexts/storeSettingsContext";
import {
  getRoleLabel,
  ROLE_DESCRIPTIONS,
  ROLES,
  STAFF_ROLES,
} from "../utils/rolePermissions";

import {
  canChangeStaffRole,
  canDeleteStaffUser,
  canToggleStaffStatus,
  canUpdateStaffUser,
  filterStaffUsers,
  normalizeUserEmail,
  validateStaffInput,
} from "../utils/userManagementUtils";
import { formatStoreDate } from "../utils/storeSettingsUtils";

const ADMIN_FORM_GRID_CLASSES =
  "grid grid-cols-1 gap-5 [&_.form-group]:flex [&_.form-group]:flex-col [&_.form-group]:gap-2 [&_.form-group_label]:text-[13px] [&_.form-group_label]:font-bold [&_.form-group_label]:text-gray-700 [&_.form-group_input]:box-border [&_.form-group_input]:w-full [&_.form-group_input]:rounded-[10px] [&_.form-group_input]:border-[1.5px] [&_.form-group_input]:border-gray-300 [&_.form-group_input]:bg-white [&_.form-group_input]:px-[14px] [&_.form-group_input]:py-[11px] [&_.form-group_input]:text-sm [&_.form-group_input]:text-gray-900 [&_.form-group_input]:transition-all [&_.form-group_input:hover]:border-gray-400 [&_.form-group_input:focus]:border-blue-600 [&_.form-group_input:focus]:outline-none [&_.form-group_input:focus]:shadow-[0_0_0_3px_rgba(37,99,235,0.15)] [&_.form-group_input:disabled]:cursor-not-allowed [&_.form-group_input:disabled]:bg-gray-100 [&_.form-group_select]:box-border [&_.form-group_select]:w-full [&_.form-group_select]:rounded-[10px] [&_.form-group_select]:border-[1.5px] [&_.form-group_select]:border-gray-300 [&_.form-group_select]:bg-white [&_.form-group_select]:px-[14px] [&_.form-group_select]:py-[11px] [&_.form-group_select]:text-sm [&_.form-group_select]:text-gray-900 [&_.form-group_select]:focus:border-blue-600 [&_.form-group_select]:focus:outline-none [&_.form-group-full]:col-span-1 [&_.input-prefix]:pointer-events-none [&_.input-prefix]:absolute [&_.input-prefix]:left-3 [&_.input-prefix]:text-[13px] [&_.input-prefix]:font-bold [&_.input-prefix]:text-gray-500 [&_.input-with-affix]:relative [&_.input-with-affix]:flex [&_.input-with-affix]:items-center [&_.input-with-affix_input]:pl-[50px] min-[901px]:grid-cols-2 min-[901px]:[&_.form-group-full]:col-span-2";

const EMPTY_FORM = {
  name: "",
  email: "",
  role: ROLES.MANAGER,
  password: "",
};

const getInitials = (name) => {
  if (!name) return "ST";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

function AdminUsers() {
  const {
    user: currentUser,
    users = [],
    staffUsers = [],
    createStaffUser,
    updateStaffUser,
    changeStaffRole,
    toggleStaffStatus,
    deleteStaffUser,
  } = useContext(AuthContext);
  const { settings } = useContext(StoreSettingsContext);

  const [showForm, setShowForm] = useState(false);
  const [editingEmail, setEditingEmail] = useState(null);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState({});
  const [feedback, setFeedback] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const filteredStaff = useMemo(
    () =>
      filterStaffUsers(staffUsers, {
        searchQuery,
        roleFilter,
        statusFilter,
      }),
    [staffUsers, searchQuery, roleFilter, statusFilter]
  );

  const summary = useMemo(() => {
    const total = staffUsers.length;
    const active = staffUsers.filter((s) => s.isActive).length;
    const superAdmins = staffUsers.filter(
      (s) => s.role === ROLES.SUPER_ADMIN && s.isActive
    ).length;
    const managersAndInventory = staffUsers.filter(
      (s) => s.role === ROLES.MANAGER || s.role === ROLES.INVENTORY_STAFF
    ).length;
    return { total, active, superAdmins, managersAndInventory };
  }, [staffUsers]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    roleFilter !== "all" ||
    statusFilter !== "all";

  const handleOpenCreate = () => {
    setEditingEmail(null);
    setFormData(EMPTY_FORM);
    setFormErrors({});
    setShowForm(true);
    setFeedback(null);
  };

  const handleOpenEdit = (staff) => {
    setEditingEmail(staff.email);
    setFormData({
      name: staff.name || "",
      email: staff.email || "",
      role: staff.role || ROLES.MANAGER,
      password: "",
    });
    setFormErrors({});
    setShowForm(true);
    setFeedback(null);
  };

  const handleCloseForm = () => {
    setShowForm(false);
    setEditingEmail(null);
    setFormData(EMPTY_FORM);
    setFormErrors({});
  };

  const handleFieldChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (formErrors[field]) {
      setFormErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSubmitForm = async (e) => {
    e.preventDefault();
    const isEdit = Boolean(editingEmail);
    const validation = validateStaffInput(formData, users, {
      isEdit,
      originalEmail: editingEmail || "",
    });

    if (!validation.valid) {
      setFormErrors(validation.errors);
      setFeedback({
        type: "error",
        message: "Please fix the highlighted validation errors.",
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const result = isEdit
        ? await updateStaffUser(editingEmail, formData)
        : await createStaffUser(formData);

      if (!result.success) {
        setFormErrors(result.errors || {});
        setFeedback({
          type: "error",
          message: result.message || "Operation failed.",
        });
        return;
      }

      setFeedback({
        type: "success",
        message: result.message,
      });
      handleCloseForm();
    } catch {
      setFeedback({
        type: "error",
        message: "Staff account could not be saved. Please try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRoleChange = (staff, nextRole) => {
    if (nextRole === staff.role) return;
    const guard = canChangeStaffRole(currentUser, staff, nextRole, staffUsers);
    if (!guard.allowed) {
      setFeedback({ type: "error", message: guard.reason });
      return;
    }

    const confirmed = window.confirm(
      `Change ${staff.name}'s role from ${getRoleLabel(staff.role)} to ${getRoleLabel(nextRole)}?`
    );
    if (!confirmed) return;

    const result = changeStaffRole(staff.email, nextRole);
    setFeedback({
      type: result.success ? "success" : "error",
      message: result.message,
    });
  };

  const handleToggleStatus = (staff) => {
    const guard = canToggleStaffStatus(currentUser, staff, staffUsers);
    if (!guard.allowed) {
      setFeedback({ type: "error", message: guard.reason });
      return;
    }

    const actionWord = staff.isActive ? "deactivate" : "activate";
    const confirmed = window.confirm(
      `Are you sure you want to ${actionWord} ${staff.name} (${staff.email})?`
    );
    if (!confirmed) return;

    const result = toggleStaffStatus(staff.email);
    setFeedback({
      type: result.success ? "success" : "error",
      message: result.message,
    });
  };

  const handleDeleteStaff = async (staff) => {
    const guard = canDeleteStaffUser(currentUser, staff, staffUsers);
    if (!guard.allowed) {
      setFeedback({ type: "error", message: guard.reason });
      return;
    }

    const confirmed = window.confirm(
      `Permanently delete staff account "${staff.name}" (${staff.email})? This cannot be undone.`
    );
    if (!confirmed) return;

    try {
      const result = await deleteStaffUser(staff.email);
      setFeedback({
        type: result.success ? "success" : "error",
        message: result.message,
      });
      if (result.success && editingEmail && normalizeUserEmail(editingEmail) === staff.email) {
        handleCloseForm();
      }
    } catch {
      setFeedback({
        type: "error",
        message: "Staff account could not be deleted. Please try again.",
      });
    }
  };

  const handleClearFilters = () => {
    setSearchQuery("");
    setRoleFilter("all");
    setStatusFilter("all");
  };

  const editingStaffTarget = editingEmail
    ? staffUsers.find((s) => s.email === normalizeUserEmail(editingEmail))
    : null;

  return (
    <div className="admin-users w-full min-w-0">
      <div className="admin-products-header mb-7 flex flex-wrap items-start justify-between gap-5 max-[768px]:flex-col max-[768px]:items-stretch">
        <div className="header-text-group min-w-0 flex-1">
          <h1 className="m-0 mb-1.5 text-[28px] font-extrabold tracking-[-0.02em] text-gray-900">Admin Users &amp; Roles</h1>
          <p className="m-0 text-sm text-gray-500">
            Create and manage staff accounts, role assignments, and account status.
          </p>
        </div>

        <div className="header-actions-group flex flex-wrap items-center gap-3 max-[768px]:w-full max-[768px]:justify-between">
          <button
            type="button"
            className={`admin-toggle-form-btn ${ADMIN_TOGGLE_BUTTON_CLASSES} ${showForm ? "bg-gray-600 border-gray-600 shadow-none hover:bg-gray-700 hover:border-gray-700" : ""}`}
            aria-expanded={showForm}
            onClick={showForm ? handleCloseForm : handleOpenCreate}
          >
            {showForm ? "Close Form" : "+ Add Staff Account"}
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

      {/* Staff Summary KPIs */}
      <div className="mb-8 grid grid-cols-1 gap-3.5 min-[481px]:grid-cols-2 min-[769px]:gap-5 min-[1025px]:grid-cols-4">
        <div className="flex items-center gap-4 rounded-xl border border-gray-200 bg-white px-[22px] py-5 shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)]">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-xl font-extrabold text-blue-600" aria-hidden="true">
            🛡️
          </div>
          <div>
            <h3 className="m-0 mb-1 text-[13px] font-semibold uppercase tracking-[0.03em] text-gray-500">Total Staff</h3>
            <h2 className="m-0 text-[26px] font-extrabold text-gray-900">{summary.total}</h2>
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-gray-200 bg-white px-[22px] py-5 shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)]">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-xl font-extrabold text-emerald-600" aria-hidden="true">
            ✓
          </div>
          <div>
            <h3 className="m-0 mb-1 text-[13px] font-semibold uppercase tracking-[0.03em] text-gray-500">Active Staff</h3>
            <h2 className="m-0 text-[26px] font-extrabold text-gray-900">{summary.active}</h2>
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-gray-200 bg-white px-[22px] py-5 shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)]">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-xl font-extrabold text-amber-600" aria-hidden="true">
            ★
          </div>
          <div>
            <h3 className="m-0 mb-1 text-[13px] font-semibold uppercase tracking-[0.03em] text-gray-500">Active Super Admins</h3>
            <h2 className="m-0 text-[26px] font-extrabold text-gray-900">{summary.superAdmins}</h2>
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-gray-200 bg-white px-[22px] py-5 shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)]">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-xl font-extrabold text-blue-600" aria-hidden="true">
            👥
          </div>
          <div>
            <h3 className="m-0 mb-1 text-[13px] font-semibold uppercase tracking-[0.03em] text-gray-500">Managers &amp; Inventory</h3>
            <h2 className="m-0 text-[26px] font-extrabold text-gray-900">{summary.managersAndInventory}</h2>
          </div>
        </div>
      </div>

      {/* Create / Edit Staff Form */}
      {showForm && (
        <div className="product-form-card mb-8 animate-[slideDownForm_0.25s_ease-out] rounded-2xl border border-gray-200 bg-white px-8 py-7 shadow-[0_4px_20px_-2px_rgba(0,0,0,0.05)] max-[768px]:px-5 max-[768px]:py-[22px]">
          <div className="product-form-header mb-6 flex items-start justify-between border-b border-slate-100 pb-[18px]">
            <div>
              <h2 className="m-0 mb-1 text-lg font-extrabold text-gray-900">
                {editingEmail ? "Edit Staff Account" : "Create Staff Account"}
              </h2>
              <p className="product-form-subtitle m-0 text-[13px] text-gray-500">
                {editingEmail
                  ? "Update staff details or change their assigned role."
                  : "New staff members can log in immediately using the standard login page."}
              </p>
            </div>
            <button
              type="button"
              className={`product-form-close-btn ${ADMIN_CLOSE_BUTTON_CLASSES}`}
              onClick={handleCloseForm}
              aria-label="Close staff form"
            >
              ✕
            </button>
          </div>

          <form onSubmit={handleSubmitForm} noValidate>
            <div className={`form-grid ${ADMIN_FORM_GRID_CLASSES}`}>
              <div className="form-group">
                <label htmlFor="staffName">
                  Full Name <span className="field-required ml-0.5 text-red-600">*</span>
                </label>
                <input
                  id="staffName"
                  type="text"
                  value={formData.name}
                  onChange={(e) => handleFieldChange("name", e.target.value)}
                  placeholder="e.g., Selamawit Abebe"
                />
                {formErrors.name && (
                  <span className="settings-field-error text-xs font-semibold text-red-600">{formErrors.name}</span>
                )}
              </div>

              <div className="form-group">
                <label htmlFor="staffEmail">
                  Email Address <span className="field-required ml-0.5 text-red-600">*</span>
                </label>
                <input
                  id="staffEmail"
                  type="email"
                  value={formData.email}
                  disabled={Boolean(editingStaffTarget?.isPrimaryAdmin)}
                  onChange={(e) => handleFieldChange("email", e.target.value)}
                  placeholder="staff@example.com"
                />
                {editingStaffTarget?.isPrimaryAdmin && (
                  <span className="settings-field-hint text-xs leading-[1.4] text-slate-500">
                    Primary admin email is protected and cannot be changed.
                  </span>
                )}
                {formErrors.email && (
                  <span className="settings-field-error text-xs font-semibold text-red-600">{formErrors.email}</span>
                )}
              </div>

              <div className="form-group">
                <label htmlFor="staffRole">
                  Assigned Role <span className="field-required ml-0.5 text-red-600">*</span>
                </label>
                <select
                  id="staffRole"
                  value={formData.role}
                  disabled={Boolean(
                    editingStaffTarget &&
                      (editingStaffTarget.isPrimaryAdmin ||
                        editingStaffTarget.email === normalizeUserEmail(currentUser?.email))
                  )}
                  onChange={(e) => handleFieldChange("role", e.target.value)}
                >
                  {STAFF_ROLES.map((roleKey) => (
                    <option key={roleKey} value={roleKey}>
                      {getRoleLabel(roleKey)}
                    </option>
                  ))}
                </select>
                <span className="settings-field-hint text-xs leading-[1.4] text-slate-500">
                  {ROLE_DESCRIPTIONS[formData.role]}
                </span>
                {formErrors.role && (
                  <span className="settings-field-error text-xs font-semibold text-red-600">{formErrors.role}</span>
                )}
              </div>

              <div className="form-group">
                <label htmlFor="staffPassword">
                  {editingEmail ? "New Password " : "Password "}
                  {editingEmail ? (
                    <span className="field-optional ml-1 text-xs font-normal text-slate-500">
                      (optional, leave blank to keep current)
                    </span>
                  ) : (
                    <span className="field-required ml-0.5 text-red-600">*</span>
                  )}
                </label>
                <input
                  id="staffPassword"
                  type="password"
                  value={formData.password}
                  onChange={(e) => handleFieldChange("password", e.target.value)}
                  placeholder="Minimum 8 characters"
                />
                {formErrors.password && (
                  <span className="settings-field-error text-xs font-semibold text-red-600">
                    {formErrors.password}
                  </span>
                )}
              </div>
            </div>

            <div className="product-form-actions mt-6 flex items-center justify-end gap-3 border-t border-slate-100 pt-5">
              <button
                type="button"
                className={`admin-btn-secondary ${ADMIN_SECONDARY_BUTTON_CLASSES}`}
                onClick={handleCloseForm}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`admin-btn-primary ${ADMIN_PRIMARY_BUTTON_CLASSES}`}
                disabled={isSubmitting}
              >
                {isSubmitting
                  ? "Saving..."
                  : editingEmail
                    ? "Save Changes"
                    : "Create Staff Account"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Staff Directory Table */}
      <div className="products-table-card overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-[0_4px_20px_-2px_rgba(0,0,0,0.04)] transition-colors hover:border-gray-300">
        <div className="products-table-header flex flex-col gap-[18px] border-b border-slate-100 px-7 py-[22px] max-[768px]:px-5 max-[768px]:py-[18px]">
          <div className="table-title-wrap flex flex-wrap items-center justify-between gap-3">
            <h2 className="m-0 text-lg font-extrabold tracking-[-0.02em] text-gray-900">Staff Accounts</h2>
            <span className="table-count-badge rounded-full border border-gray-200 bg-gray-100 px-3 py-[5px] text-xs font-semibold text-gray-600">
              Showing {filteredStaff.length} of {staffUsers.length}{" "}
              {staffUsers.length === 1 ? "account" : "accounts"}
            </span>
          </div>

          <div className="products-toolbar flex flex-wrap items-center gap-3 max-[768px]:flex-col max-[768px]:items-stretch">
            <div className="toolbar-search-wrap relative flex min-w-[220px] flex-1 items-center max-[768px]:w-full max-[768px]:min-w-0">
              <span className="search-icon pointer-events-none absolute left-3 text-sm text-slate-500" aria-hidden="true">
                🔍
              </span>
              <input
                type="text"
                className="toolbar-search-input w-full rounded-[10px] border-[1.5px] border-gray-200 bg-gray-50 py-[9px] pr-[34px] pl-9 text-[13px] text-gray-900 transition-all focus:border-blue-600 focus:bg-white focus:outline-none focus:shadow-[0_0_0_3px_rgba(37,99,235,0.12)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-500"
                placeholder="Search staff by name or email..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search staff by name or email"
              />
              {searchQuery && (
                <button
                  type="button"
                  className={`clear-search-btn ${ADMIN_CLEAR_SEARCH_BUTTON_CLASSES}`}
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                >
                  ✕
                </button>
              )}
            </div>

            <div className="toolbar-filter-group flex items-center max-[768px]:w-full">
              <select
                className="toolbar-select cursor-pointer rounded-[10px] border-[1.5px] border-gray-200 bg-gray-50 px-[14px] py-[9px] text-[13px] font-semibold text-gray-700 transition-all hover:border-slate-300 hover:bg-white focus:border-blue-600 focus:bg-white focus:outline-none focus:shadow-[0_0_0_3px_rgba(37,99,235,0.12)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-500 max-[768px]:w-full"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                aria-label="Filter by role"
              >
                <option value="all">All Roles</option>
                {STAFF_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {getRoleLabel(r)}
                  </option>
                ))}
              </select>
            </div>

            <div className="toolbar-filter-group flex items-center max-[768px]:w-full">
              <select
                className="toolbar-select cursor-pointer rounded-[10px] border-[1.5px] border-gray-200 bg-gray-50 px-[14px] py-[9px] text-[13px] font-semibold text-gray-700 transition-all hover:border-slate-300 hover:bg-white focus:border-blue-600 focus:bg-white focus:outline-none focus:shadow-[0_0_0_3px_rgba(37,99,235,0.12)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-500 max-[768px]:w-full"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by status"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                className={`clear-filters-btn ${ADMIN_CLEAR_FILTERS_BUTTON_CLASSES}`}
                onClick={handleClearFilters}
              >
                Clear Filters
              </button>
            )}
          </div>
        </div>

        {filteredStaff.length === 0 ? (
          <div className="admin-empty-products px-6 py-[60px] text-center">
            <span className="admin-empty-icon mb-[14px] inline-block text-[42px]" aria-hidden="true">
              🔍
            </span>
            <h3 className="m-0 mb-1.5 text-[17px] font-bold text-gray-900">No matching staff accounts</h3>
            <p className="mx-auto mb-4 mt-0 max-w-[440px] text-sm leading-6 text-gray-500">Adjust your search or role/status filters to view staff accounts.</p>
            {hasActiveFilters && (
              <button
                type="button"
                className={`admin-btn-secondary ${ADMIN_SECONDARY_BUTTON_CLASSES} empty-reset-btn mt-1`}
                onClick={handleClearFilters}
              >
                Clear All Filters
              </button>
            )}
          </div>
        ) : (
          <div className="products-table-wrapper w-full max-w-full overflow-x-auto [&_table]:w-full [&_table]:border-collapse [&_table]:text-left [&_thead_th]:whitespace-nowrap [&_thead_th]:border-b [&_thead_th]:border-slate-200 [&_thead_th]:bg-slate-50 [&_thead_th]:px-[22px] [&_thead_th]:py-[14px] [&_thead_th]:text-[11px] [&_thead_th]:font-bold [&_thead_th]:uppercase [&_thead_th]:tracking-[0.05em] [&_thead_th]:text-slate-500 [&_tbody_td]:border-b [&_tbody_td]:border-slate-100 [&_tbody_td]:px-[22px] [&_tbody_td]:py-4 [&_tbody_td]:align-middle [&_tbody_td]:text-sm [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-slate-50 max-[768px]:[&_thead_th]:px-[14px] max-[768px]:[&_tbody_td]:px-[14px] max-[768px]:[&_thead_th]:py-3 max-[768px]:[&_tbody_td]:py-3">
            <table>
              <thead>
                <tr>
                  <th>Staff Member</th>
                  <th>Email Address</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredStaff.map((staff) => {
                  const isSelf =
                    normalizeUserEmail(currentUser?.email) === staff.email;
                  const roleGuard = canChangeStaffRole(
                    currentUser,
                    staff,
                    staff.role === ROLES.SUPER_ADMIN
                      ? ROLES.MANAGER
                      : ROLES.SUPER_ADMIN,
                    staffUsers
                  );
                  const statusGuard = canToggleStaffStatus(
                    currentUser,
                    staff,
                    staffUsers
                  );
                  const deleteGuard = canDeleteStaffUser(
                    currentUser,
                    staff,
                    staffUsers
                  );
                  const editGuard = canUpdateStaffUser(
                    currentUser,
                    staff,
                    staffUsers
                  );

                  return (
                    <tr key={staff.email}>
                      <td>
                        <div className="admin-customer-cell flex items-center gap-3">
                          <div className="admin-customer-avatar flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-blue-200 bg-gradient-to-br from-indigo-100 to-blue-100 text-xs font-bold text-blue-800" aria-hidden="true">
                            {getInitials(staff.name)}
                          </div>
                          <div className="admin-customer-meta flex min-w-0 flex-col">
                            <span className="admin-customer-name text-sm font-bold leading-[1.3] text-gray-900">
                              {staff.name || "Staff Member"}
                            </span>
                            <div className="staff-meta-tags mt-[3px] flex flex-wrap gap-1.5">
                              {staff.isPrimaryAdmin && (
                                <span className="staff-tag-pill primary-tag inline-flex rounded-md border border-blue-200 bg-blue-50 px-[7px] py-0.5 text-[10.5px] font-bold text-blue-700">
                                  Primary Admin
                                </span>
                              )}
                              {isSelf && (
                                <span className="staff-tag-pill self-tag inline-flex rounded-md border border-slate-300 bg-slate-100 px-[7px] py-0.5 text-[10.5px] font-bold text-slate-700">
                                  You
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td>
                        <span className="customer-email-cell text-[13.5px] font-medium text-slate-700">{staff.email}</span>
                      </td>

                      <td>
                        <div className="staff-role-cell flex flex-col items-start gap-1.5">
                          <span
                            className={`role-badge role-${staff.role.replace("_", "-")}`}
                          >
                            {staff.roleLabel}
                          </span>
                          <select
                            className="staff-inline-role-select min-h-[32px] max-w-[150px] rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 focus-visible:outline-2 focus-visible:outline-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
                            value={staff.role}
                            disabled={!roleGuard.allowed}
                            title={
                              roleGuard.allowed
                                ? "Change staff role"
                                : roleGuard.reason
                            }
                            aria-label={`Change role for ${staff.name}`}
                            onChange={(e) =>
                              handleRoleChange(staff, e.target.value)
                            }
                          >
                            {STAFF_ROLES.map((roleKey) => (
                              <option key={roleKey} value={roleKey}>
                                {getRoleLabel(roleKey)}
                              </option>
                            ))}
                          </select>
                        </div>
                      </td>

                      <td>
                        <span
                          className={`customer-status-badge status-${
                            staff.isActive ? "active" : "inactive"
                          }`}
                        >
                          <span
                            className="status-badge-dot"
                            aria-hidden="true"
                          ></span>
                          {staff.status}
                        </span>
                      </td>

                      <td>
                        <span className="admin-order-date whitespace-nowrap text-[13px] font-medium text-gray-600">
                          {formatStoreDate(staff.createdAt, settings, "Initial Seed")}
                        </span>
                      </td>

                      <td>
                        <div className="product-actions-cell flex items-center gap-2 whitespace-nowrap">
                          <button
                            type="button"
                            className={`admin-action-btn view-btn ${ADMIN_ACTION_BUTTON_CLASSES} ${ADMIN_ACTION_VIEW_CLASSES}`}
                            disabled={!editGuard.allowed}
                            title={
                              editGuard.allowed
                                ? "Edit staff account"
                                : editGuard.reason
                            }
                            onClick={() => handleOpenEdit(staff)}
                          >
                            Edit
                          </button>

                          <button
                            type="button"
                            className={`admin-action-btn view-btn ${ADMIN_ACTION_BUTTON_CLASSES} ${ADMIN_ACTION_VIEW_CLASSES}`}
                            disabled={!statusGuard.allowed}
                            title={
                              statusGuard.allowed
                                ? staff.isActive
                                  ? "Deactivate staff account"
                                  : "Activate staff account"
                                : statusGuard.reason
                            }
                            onClick={() => handleToggleStatus(staff)}
                          >
                            {staff.isActive ? "Deactivate" : "Activate"}
                          </button>

                          <button
                            type="button"
                            className={`admin-action-btn delete-btn ${ADMIN_ACTION_BUTTON_CLASSES} ${ADMIN_ACTION_DELETE_CLASSES}`}
                            disabled={!deleteGuard.allowed}
                            title={
                              deleteGuard.allowed
                                ? "Delete staff account"
                                : deleteGuard.reason
                            }
                            onClick={() => handleDeleteStaff(staff)}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Role Permissions Reference Card */}
      <div className="settings-card staff-permissions-summary mt-6 rounded-2xl border border-gray-200 bg-white p-5 shadow-[0_4px_20px_-2px_rgba(0,0,0,0.04)] min-[641px]:px-7 min-[641px]:py-[26px]">
        <div className="settings-card-header mb-5 border-b border-slate-100 pb-4">
          <h2 className="m-0 mb-1 text-lg font-extrabold text-gray-900">Role Capabilities Overview</h2>
          <p className="m-0 text-[13px] text-gray-500">
            Permissions are enforced across sidebar navigation, route guards, and staff management actions.
          </p>
        </div>

        <div className="role-cards-grid grid grid-cols-1 gap-4 min-[901px]:grid-cols-2 min-[1200px]:grid-cols-3">
          {STAFF_ROLES.map((roleKey) => (
            <div key={roleKey} className="role-summary-item flex flex-col items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <span className={`role-badge role-${roleKey.replace("_", "-")}`}>
                {getRoleLabel(roleKey)}
              </span>
              <p className="m-0 text-[13px] leading-[1.5] text-slate-600">{ROLE_DESCRIPTIONS[roleKey]}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default AdminUsers;
