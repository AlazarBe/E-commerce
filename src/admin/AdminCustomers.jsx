import { useContext, useMemo, useState } from "react";
import {
  ADMIN_ACTION_BUTTON_CLASSES,
  ADMIN_ACTION_DELETE_CLASSES,
  ADMIN_ACTION_VIEW_CLASSES,
  ADMIN_CLEAR_FILTERS_BUTTON_CLASSES,
  ADMIN_CLEAR_SEARCH_BUTTON_CLASSES,
  ADMIN_SECONDARY_BUTTON_CLASSES,
} from "./adminButtonClasses";
import { Link } from "react-router-dom";
import { AuthContext } from "../contexts/authContext";
import { OrderContext } from "../contexts/orderContext";
import { ReviewContext } from "../contexts/reviewContext";
import { QuestionContext } from "../contexts/questionContext";
import { StoreSettingsContext } from "../contexts/storeSettingsContext";
import {
  buildCustomerDirectory,
  canPermanentlyDeleteCustomer,
  CUSTOMER_LIFECYCLE_STATES,
  filterAndSortCustomers,
} from "../utils/customerUtils";
import { hasPermission, PERMISSIONS } from "../utils/rolePermissions";
import { formatCurrency } from "../utils/invoiceUtils";
import {
  formatStoreDate,
  normalizeStoreSettings,
} from "../utils/storeSettingsUtils";

const getInitials = (name) => {
  if (!name) return "CU";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

function AdminCustomers() {
  const {
    user: currentUser,
    users = [],
    customerLifecycle,
    deactivateCustomer,
    reactivateCustomer,
    archiveCustomer,
    restoreCustomer,
    deleteCustomer,
  } = useContext(AuthContext);
  const { orders = [] } = useContext(OrderContext);
  const { allReviews = [] } = useContext(ReviewContext) || {};
  const { questions = [] } = useContext(QuestionContext) || {};
  const storeSettingsContext = useContext(StoreSettingsContext);
  const settings = normalizeStoreSettings(storeSettingsContext?.settings);
  const currencySymbol = settings.currencySymbol;
  const canManageCustomers = hasPermission(
    currentUser,
    PERMISSIONS.MANAGE_CUSTOMERS
  );
  const canDeleteCustomers = hasPermission(
    currentUser,
    PERMISSIONS.DELETE_CUSTOMERS
  );

  const amountWithoutSymbol = (amount) => {
    const formatted = formatCurrency(amount, settings);
    return settings.currencyPosition === "before"
      ? formatted.slice(currencySymbol.length)
      : formatted.slice(0, -currencySymbol.length).trimEnd();
  };
  const formatSpendingRange = (minimum, maximum) => {
    const formattedMinimum = amountWithoutSymbol(minimum);
    const formattedMaximum = amountWithoutSymbol(maximum);
    return settings.currencyPosition === "before"
      ? `${currencySymbol}${formattedMinimum} – ${currencySymbol}${formattedMaximum}`
      : `${formattedMinimum} – ${formattedMaximum} ${currencySymbol}`;
  };
  const formatSpendingThreshold = (minimum) => {
    const formattedMinimum = amountWithoutSymbol(minimum);
    return settings.currencyPosition === "before"
      ? `${currencySymbol}${formattedMinimum}+`
      : `${formattedMinimum}+ ${currencySymbol}`;
  };

  const [searchQuery, setSearchQuery] = useState("");
  const [lifecycleFilter, setLifecycleFilter] = useState(
    CUSTOMER_LIFECYCLE_STATES.ACTIVE
  );
  const [orderFilter, setOrderFilter] = useState("all");
  const [spendingFilter, setSpendingFilter] = useState("all");
  const [sortBy, setSortBy] = useState("newest");
  const [feedback, setFeedback] = useState(null);

  const directory = useMemo(
    () => buildCustomerDirectory(users, orders, customerLifecycle),
    [users, orders, customerLifecycle]
  );

  const filteredCustomers = useMemo(
    () =>
      filterAndSortCustomers(directory, {
        searchQuery,
        lifecycleFilter,
        orderFilter,
        spendingFilter,
        sortBy,
      }),
    [directory, searchQuery, lifecycleFilter, orderFilter, spendingFilter, sortBy]
  );

  const summary = useMemo(() => {
    const totalCustomers = directory.length;
    const registeredCustomers = directory.filter((c) => c.isRegistered).length;
    const activeBuyers = directory.filter((c) => c.activeOrders > 0).length;
    const totalSpending = directory.reduce((sum, c) => sum + c.totalSpent, 0);
    const activeCount = directory.filter(
      (c) => c.lifecycleStatus === CUSTOMER_LIFECYCLE_STATES.ACTIVE
    ).length;
    const deactivatedCount = directory.filter(
      (c) => c.lifecycleStatus === CUSTOMER_LIFECYCLE_STATES.DEACTIVATED
    ).length;
    const archivedCount = directory.filter(
      (c) => c.lifecycleStatus === CUSTOMER_LIFECYCLE_STATES.ARCHIVED
    ).length;
    return {
      totalCustomers,
      registeredCustomers,
      activeBuyers,
      totalSpending,
      activeCount,
      deactivatedCount,
      archivedCount,
    };
  }, [directory]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    lifecycleFilter !== CUSTOMER_LIFECYCLE_STATES.ACTIVE ||
    orderFilter !== "all" ||
    spendingFilter !== "all" ||
    sortBy !== "newest";

  const handleClearFilters = () => {
    setSearchQuery("");
    setLifecycleFilter(CUSTOMER_LIFECYCLE_STATES.ACTIVE);
    setOrderFilter("all");
    setSpendingFilter("all");
    setSortBy("newest");
  };

  const handleLifecycleAction = (customer, action) => {
    const labelMap = {
      deactivate: `Deactivate ${customer.name}? They will no longer be able to sign in or place new orders, while historical records remain intact.`,
      reactivate: `Reactivate ${customer.name}? They will regain storefront sign-in and checkout access.`,
      archive: `Archive ${customer.name}? They will be hidden from the default active customer list while preserving all historical orders and invoices.`,
      restore: `Restore ${customer.name} to the active customer list?`,
    };
    if (
      typeof window !== "undefined" &&
      typeof window.confirm === "function" &&
      !window.confirm(labelMap[action])
    ) {
      return;
    }

    const handlers = {
      deactivate: deactivateCustomer,
      reactivate: reactivateCustomer,
      archive: archiveCustomer,
      restore: restoreCustomer,
    };
    const result = handlers[action]?.(customer.email);
    setFeedback({
      type: result?.success ? "success" : "error",
      message: result?.message || "Customer lifecycle action failed.",
    });
  };

  const handleDeleteCustomer = (customer) => {
    const guard = canPermanentlyDeleteCustomer(customer, orders, {
      reviews: allReviews,
      questions,
    });
    if (!guard.allowed) {
      setFeedback({
        type: "error",
        message: guard.reason,
      });
      return;
    }

    if (
      typeof window !== "undefined" &&
      typeof window.confirm === "function" &&
      !window.confirm(
        `Permanently delete ${customer.name} (${customer.email})? This action cannot be undone.`
      )
    ) {
      return;
    }

    const result = deleteCustomer(customer.email, {
      orders,
      reviews: allReviews,
      questions,
    });
    setFeedback({
      type: result?.success ? "success" : "error",
      message: result?.message || "Could not permanently delete customer.",
    });
  };

  return (
    <div className="admin-customers w-full min-w-0">
      <div className="admin-products-header mb-7 flex flex-wrap items-start justify-between gap-5 max-[768px]:flex-col max-[768px]:items-stretch">
        <div className="header-text-group min-w-0 flex-1">
          <h1 className="m-0 mb-1.5 text-[28px] font-extrabold tracking-[-0.02em] text-gray-900">Customer Management</h1>
          <p className="m-0 text-sm text-gray-500">
            View registered customers, order activity, and total spending across your store.
          </p>
        </div>
      </div>

      {/* Customer Summary Stats */}
      <div className="mb-8 grid grid-cols-1 gap-3.5 min-[481px]:grid-cols-2 min-[769px]:gap-5 min-[1025px]:grid-cols-4">
        <div className="flex items-center gap-4 rounded-xl border border-gray-200 bg-white px-[22px] py-5 shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)]">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-xl font-extrabold text-blue-600" aria-hidden="true">
            👥
          </div>
          <div>
            <h3 className="m-0 mb-1 text-[13px] font-semibold uppercase tracking-[0.03em] text-gray-500">Total Customers</h3>
            <h2 className="m-0 text-[26px] font-extrabold text-gray-900">{summary.totalCustomers}</h2>
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-gray-200 bg-white px-[22px] py-5 shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)]">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-xl font-extrabold text-emerald-600" aria-hidden="true">
            ✓
          </div>
          <div>
            <h3 className="m-0 mb-1 text-[13px] font-semibold uppercase tracking-[0.03em] text-gray-500">Registered Accounts</h3>
            <h2 className="m-0 text-[26px] font-extrabold text-gray-900">{summary.registeredCustomers}</h2>
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-gray-200 bg-white px-[22px] py-5 shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)]">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-xl font-extrabold text-amber-600" aria-hidden="true">
            🛍
          </div>
          <div>
            <h3 className="m-0 mb-1 text-[13px] font-semibold uppercase tracking-[0.03em] text-gray-500">Active Buyers</h3>
            <h2 className="m-0 text-[26px] font-extrabold text-gray-900">{summary.activeBuyers}</h2>
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-gray-200 bg-white px-[22px] py-5 shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)]">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-xl font-extrabold text-blue-600" aria-hidden="true">
            💳
          </div>
          <div>
            <h3 className="m-0 mb-1 text-[13px] font-semibold uppercase tracking-[0.03em] text-gray-500">Total Spent</h3>
            <h2 className="m-0 text-[26px] font-extrabold text-gray-900">{formatCurrency(summary.totalSpending, settings)}</h2>
          </div>
        </div>
      </div>

      {/* Customers Directory Card */}
      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`mb-5 rounded-xl border px-4 py-3 text-sm font-semibold ${
            feedback.type === "error"
              ? "border-red-200 bg-red-50 text-red-700"
              : "border-emerald-200 bg-emerald-50 text-emerald-700"
          }`}
        >
          {feedback.message}
        </div>
      )}

      <div className="products-table-card overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-[0_4px_20px_-2px_rgba(0,0,0,0.04)] transition-colors hover:border-gray-300">
        <div className="products-table-header flex flex-col gap-[18px] border-b border-slate-100 px-7 py-[22px] max-[768px]:px-5 max-[768px]:py-[18px]">
          <div className="table-title-wrap flex flex-wrap items-center justify-between gap-3">
            <h2 className="m-0 text-lg font-extrabold tracking-[-0.02em] text-gray-900">Customer Directory</h2>
            <div className="flex flex-wrap items-center gap-2">
              {[
                { key: CUSTOMER_LIFECYCLE_STATES.ACTIVE, label: `Active (${summary.activeCount})` },
                { key: CUSTOMER_LIFECYCLE_STATES.DEACTIVATED, label: `Deactivated (${summary.deactivatedCount})` },
                { key: CUSTOMER_LIFECYCLE_STATES.ARCHIVED, label: `Archived (${summary.archivedCount})` },
                { key: "all", label: `All (${summary.totalCustomers})` },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  aria-pressed={lifecycleFilter === tab.key}
                  onClick={() => setLifecycleFilter(tab.key)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                    lifecycleFilter === tab.key
                      ? "border-blue-600 bg-blue-600 text-white"
                      : "border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:text-blue-700"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
              <span className="table-count-badge rounded-full border border-gray-200 bg-gray-100 px-3 py-[5px] text-xs font-semibold text-gray-600">
                Showing {filteredCustomers.length} of {directory.length}
              </span>
            </div>
          </div>

          <div className="products-toolbar flex flex-wrap items-center gap-3 max-[768px]:flex-col max-[768px]:items-stretch">
            <div className="toolbar-search-wrap relative flex min-w-[220px] flex-1 items-center max-[768px]:w-full max-[768px]:min-w-0">
              <span className="search-icon pointer-events-none absolute left-3 text-sm text-slate-500" aria-hidden="true">
                🔍
              </span>
              <input
                type="text"
                className="toolbar-search-input w-full rounded-[10px] border-[1.5px] border-gray-200 bg-gray-50 py-[9px] pr-[34px] pl-9 text-[13px] text-gray-900 transition-all focus:border-blue-600 focus:bg-white focus:outline-none focus:shadow-[0_0_0_3px_rgba(37,99,235,0.12)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-500"
                placeholder="Search by customer name, email, or phone..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search customers by name, email, or phone"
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
                value={orderFilter}
                onChange={(e) => setOrderFilter(e.target.value)}
                aria-label="Filter by total orders"
              >
                <option value="all">All Orders</option>
                <option value="0">0 Orders</option>
                <option value="1+">1+ Orders</option>
                <option value="2+">2+ Orders</option>
                <option value="5+">5+ Orders</option>
              </select>
            </div>

            <div className="toolbar-filter-group flex items-center max-[768px]:w-full">
              <select
                className="toolbar-select cursor-pointer rounded-[10px] border-[1.5px] border-gray-200 bg-gray-50 px-[14px] py-[9px] text-[13px] font-semibold text-gray-700 transition-all hover:border-slate-300 hover:bg-white focus:border-blue-600 focus:bg-white focus:outline-none focus:shadow-[0_0_0_3px_rgba(37,99,235,0.12)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-500 max-[768px]:w-full"
                value={spendingFilter}
                onChange={(e) => setSpendingFilter(e.target.value)}
                aria-label="Filter by total spending"
              >
                <option value="all">All Spending</option>
                <option value="0">{formatCurrency(0, settings)}</option>
                <option value="under5000">
                  {formatSpendingRange(1, 4999)}
                </option>
                <option value="5000to20000">
                  {formatSpendingRange(5000, 19999)}
                </option>
                <option value="20000+">
                  {formatSpendingThreshold(20000)}
                </option>
              </select>
            </div>

            <div className="toolbar-filter-group flex items-center max-[768px]:w-full">
              <select
                className="toolbar-select cursor-pointer rounded-[10px] border-[1.5px] border-gray-200 bg-gray-50 px-[14px] py-[9px] text-[13px] font-semibold text-gray-700 transition-all hover:border-slate-300 hover:bg-white focus:border-blue-600 focus:bg-white focus:outline-none focus:shadow-[0_0_0_3px_rgba(37,99,235,0.12)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-500 max-[768px]:w-full"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Sort customers"
              >
                <option value="newest">Sort: Newest Registration</option>
                <option value="highest-spent">Sort: Highest Spending</option>
                <option value="most-orders">Sort: Most Orders</option>
                <option value="name-asc">Sort: Name (A–Z)</option>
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

        {directory.length === 0 ? (
          <div className="admin-empty-products px-6 py-[60px] text-center">
            <span className="admin-empty-icon mb-[14px] inline-block text-[42px]" aria-hidden="true">
              👥
            </span>
            <h3 className="m-0 mb-1.5 text-[17px] font-bold text-gray-900">No customers found yet</h3>
            <p className="mx-auto mb-4 mt-0 max-w-[440px] text-sm leading-6 text-gray-500">
              Customers will appear here once they register an account or place an order in your store.
            </p>
          </div>
        ) : filteredCustomers.length === 0 ? (
          <div className="admin-empty-products px-6 py-[60px] text-center">
            <span className="admin-empty-icon mb-[14px] inline-block text-[42px]" aria-hidden="true">
              🔍
            </span>
            <h3 className="m-0 mb-1.5 text-[17px] font-bold text-gray-900">No matching customers</h3>
            <p className="mx-auto mb-4 mt-0 max-w-[440px] text-sm leading-6 text-gray-500">
              Try adjusting your search query or filter selections to see customer records.
            </p>
            <button
              type="button"
              className={`admin-btn-secondary ${ADMIN_SECONDARY_BUTTON_CLASSES} empty-reset-btn mt-1`}
              onClick={handleClearFilters}
            >
              Clear All Filters
            </button>
          </div>
        ) : (
          <div className="products-table-wrapper w-full max-w-full overflow-x-auto [&_table]:w-full [&_table]:border-collapse [&_table]:text-left [&_thead_th]:whitespace-nowrap [&_thead_th]:border-b [&_thead_th]:border-slate-200 [&_thead_th]:bg-slate-50 [&_thead_th]:px-[22px] [&_thead_th]:py-[14px] [&_thead_th]:text-[11px] [&_thead_th]:font-bold [&_thead_th]:uppercase [&_thead_th]:tracking-[0.05em] [&_thead_th]:text-slate-500 [&_tbody_td]:border-b [&_tbody_td]:border-slate-100 [&_tbody_td]:px-[22px] [&_tbody_td]:py-4 [&_tbody_td]:align-middle [&_tbody_td]:text-sm [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-slate-50 max-[768px]:[&_thead_th]:px-[14px] max-[768px]:[&_tbody_td]:px-[14px] max-[768px]:[&_thead_th]:py-3 max-[768px]:[&_tbody_td]:py-3">
            <table>
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Email Address</th>
                  <th>Phone Number</th>
                  <th>Registered</th>
                  <th>Total Orders</th>
                  <th>Total Spent</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredCustomers.map((customer) => (
                  <tr key={customer.email}>
                    <td>
                      <div className="admin-customer-cell flex items-center gap-3">
                        <div className="admin-customer-avatar flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-blue-200 bg-gradient-to-br from-indigo-100 to-blue-100 text-xs font-bold text-blue-800" aria-hidden="true">
                          {getInitials(customer.name)}
                        </div>
                        <div className="admin-customer-meta flex min-w-0 flex-col">
                          <span className="admin-customer-name text-sm font-bold leading-[1.3] text-gray-900">{customer.name}</span>
                          {customer.city && (
                            <span className="admin-customer-sub mt-px text-xs text-gray-500">{customer.city}</span>
                          )}
                        </div>
                      </div>
                    </td>

                    <td>
                      <span className="customer-email-cell text-[13.5px] font-medium text-slate-700">{customer.email}</span>
                    </td>

                    <td>
                      <span className={customer.phone ? "customer-phone-cell whitespace-nowrap text-[13.5px] font-medium text-slate-800" : "customer-muted-cell text-[12.5px] italic text-slate-500"}>
                        {customer.phone || "Not provided"}
                      </span>
                    </td>

                    <td>
                      <span
                        className={
                          customer.registrationDate
                            ? "admin-order-date"
                            : "customer-muted-cell text-[12.5px] italic text-slate-500"
                        }
                      >
                        {formatStoreDate(customer.registrationDate, settings, "Not recorded")}
                      </span>
                    </td>

                    <td>
                      <div className="customer-orders-cell flex flex-col items-start gap-[3px]">
                        <span className="admin-items-count inline-flex items-center rounded-md bg-gray-100 px-2 py-[3px] text-xs font-semibold text-gray-600">
                          {customer.totalOrders}{" "}
                          {customer.totalOrders === 1 ? "order" : "orders"}
                        </span>
                        {customer.cancelledOrders > 0 && (
                          <span className="customer-cancelled-sub text-[11px] text-slate-500">
                            {customer.activeOrders} active • {customer.cancelledOrders} cancelled
                          </span>
                        )}
                      </div>
                    </td>

                    <td>
                      <span className="admin-order-total whitespace-nowrap text-sm font-extrabold text-gray-900">
                        {formatCurrency(customer.totalSpent, settings)}
                      </span>
                    </td>

                    <td>
                      <span
                        className={`customer-status-badge status-${customer.status
                          .toLowerCase()
                          .replace(/\s+/g, "-")}`}
                      >
                        <span className="status-badge-dot" aria-hidden="true"></span>
                        {customer.status}
                      </span>
                    </td>

                    <td>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link
                          to={`/admin/customers/${encodeURIComponent(customer.email)}`}
                          className={`admin-action-btn view-btn ${ADMIN_ACTION_BUTTON_CLASSES} ${ADMIN_ACTION_VIEW_CLASSES}`}
                        >
                          View Details →
                        </Link>
                        {canManageCustomers &&
                          customer.lifecycleStatus === CUSTOMER_LIFECYCLE_STATES.ACTIVE && (
                            <button
                              type="button"
                              className={`admin-action-btn ${ADMIN_ACTION_BUTTON_CLASSES} border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100`}
                              onClick={() => handleLifecycleAction(customer, "deactivate")}
                            >
                              Deactivate
                            </button>
                          )}
                        {canManageCustomers &&
                          customer.lifecycleStatus === CUSTOMER_LIFECYCLE_STATES.DEACTIVATED && (
                            <button
                              type="button"
                              className={`admin-action-btn ${ADMIN_ACTION_BUTTON_CLASSES} border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100`}
                              onClick={() => handleLifecycleAction(customer, "reactivate")}
                            >
                              Reactivate
                            </button>
                          )}
                        {canManageCustomers &&
                          customer.lifecycleStatus !== CUSTOMER_LIFECYCLE_STATES.ARCHIVED && (
                            <button
                              type="button"
                              className={`admin-action-btn ${ADMIN_ACTION_BUTTON_CLASSES} border-slate-200 bg-white text-slate-700 hover:bg-slate-100`}
                              onClick={() => handleLifecycleAction(customer, "archive")}
                            >
                              Archive
                            </button>
                          )}
                        {canManageCustomers &&
                          customer.lifecycleStatus === CUSTOMER_LIFECYCLE_STATES.ARCHIVED && (
                            <button
                              type="button"
                              className={`admin-action-btn ${ADMIN_ACTION_BUTTON_CLASSES} border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100`}
                              onClick={() => handleLifecycleAction(customer, "restore")}
                            >
                              Restore
                            </button>
                          )}
                        {canDeleteCustomers && (
                          <button
                            type="button"
                            className={`admin-action-btn ${ADMIN_ACTION_BUTTON_CLASSES} ${ADMIN_ACTION_DELETE_CLASSES}`}
                            onClick={() => handleDeleteCustomer(customer)}
                            title={
                              canPermanentlyDeleteCustomer(customer, orders, {
                                reviews: allReviews,
                                questions,
                              }).reason || "Permanently delete customer"
                            }
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default AdminCustomers;
