import { useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  ADMIN_ACTION_BUTTON_CLASSES,
  ADMIN_ACTION_VIEW_CLASSES,
  ADMIN_CLEAR_FILTERS_BUTTON_CLASSES,
  ADMIN_CLEAR_SEARCH_BUTTON_CLASSES,
  ADMIN_CLOSE_BUTTON_CLASSES,
  ADMIN_SECONDARY_BUTTON_CLASSES,
} from "./adminButtonClasses";
import { StoreSettingsContext } from "../contexts/storeSettingsContext";
import {
  ACTIVITY_ENTITY_TYPES,
  ACTIVITY_LOG_UPDATED_EVENT,
  filterActivityLogs,
  formatActivityTimestamp,
  getActionLabel,
  getActivityFilterOptions,
  getEntityTypeLabel,
  loadActivityLogs,
} from "../utils/activityLogUtils";

const PAGE_SIZE = 15;

const getRoleBadgeClass = (role) => {
  if (!role || role === "system") return "role-badge role-customer";
  return `role-badge role-${String(role).replace(/_/g, "-")}`;
};

const getEntityBadgeClass = (entityType) => {
  const base =
    "activity-entity-pill inline-flex items-center whitespace-nowrap rounded-full border px-[9px] py-[3px] text-[11.5px] font-bold";
  switch (entityType) {
    case ACTIVITY_ENTITY_TYPES.PRODUCT:
      return `${base} entity-product border-blue-200 bg-blue-50 text-blue-700`;
    case ACTIVITY_ENTITY_TYPES.INVENTORY:
      return `${base} entity-inventory border-amber-200 bg-amber-50 text-amber-700`;
    case ACTIVITY_ENTITY_TYPES.ORDER:
      return `${base} entity-order border-emerald-200 bg-emerald-50 text-emerald-700`;
    case ACTIVITY_ENTITY_TYPES.STAFF:
      return `${base} entity-staff border-indigo-200 bg-indigo-50 text-indigo-700`;
    case ACTIVITY_ENTITY_TYPES.SETTINGS:
      return `${base} entity-settings border-violet-200 bg-violet-50 text-violet-700`;
    case ACTIVITY_ENTITY_TYPES.AUTHENTICATION:
      return `${base} entity-auth border-slate-300 bg-slate-50 text-slate-600`;
    default:
      return `${base} border-slate-200 bg-slate-100 text-slate-700`;
  }
};

function AdminActivityLogs() {
  const { settings } = useContext(StoreSettingsContext);
  const [logs, setLogs] = useState(() => loadActivityLogs());

  const [searchQuery, setSearchQuery] = useState("");
  const [actorFilter, setActorFilter] = useState("all");
  const [actionFilter, setActionFilter] = useState("all");
  const [entityTypeFilter, setEntityTypeFilter] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedLog, setSelectedLog] = useState(null);
  const activityDialogRef = useRef(null);

  useEffect(() => {
    const syncLogs = () => {
      setLogs(loadActivityLogs());
    };

    const handleStorage = (event) => {
      if (!event || event.key === "activityLogs" || event.key === null) {
        syncLogs();
      }
    };

    window.addEventListener("storage", handleStorage);
    window.addEventListener(ACTIVITY_LOG_UPDATED_EVENT, syncLogs);

    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener(ACTIVITY_LOG_UPDATED_EVENT, syncLogs);
    };
  }, []);

  useEffect(() => {
    if (!selectedLog) return undefined;
    const dialog = activityDialogRef.current;
    const previouslyFocusedElement = document.activeElement;
    const previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const getFocusableElements = () =>
      Array.from(
        dialog?.querySelectorAll("a[href], button, input, select, textarea, [tabindex]") ||
          []
      ).filter(
        (element) =>
          !element.disabled &&
          element.tabIndex >= 0 &&
          element.getClientRects().length > 0
      );

    dialog
      ?.querySelector('.activity-modal-card [aria-label="Close activity details"]')
      ?.focus({ preventScroll: true });

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setSelectedLog(null);
        return;
      }

      if (event.key === "Tab") {
        const focusableElements = getFocusableElements();
        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];

        if (!firstElement) {
          event.preventDefault();
          dialog?.focus();
        } else if (
          !dialog?.contains(document.activeElement) ||
          (event.shiftKey && document.activeElement === firstElement)
        ) {
          event.preventDefault();
          (event.shiftKey ? lastElement : firstElement).focus();
        } else if (!event.shiftKey && document.activeElement === lastElement) {
          event.preventDefault();
          firstElement.focus();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousBodyOverflow;
      if (
        previouslyFocusedElement instanceof HTMLElement &&
        previouslyFocusedElement.isConnected
      ) {
        previouslyFocusedElement.focus({ preventScroll: true });
      }
    };
  }, [selectedLog]);

  const filterOptions = useMemo(() => getActivityFilterOptions(logs), [logs]);

  const filteredLogs = useMemo(
    () =>
      filterActivityLogs(logs, {
        searchQuery,
        actorFilter,
        actionFilter,
        entityTypeFilter,
        startDate,
        endDate,
      }),
    [logs, searchQuery, actorFilter, actionFilter, entityTypeFilter, startDate, endDate]
  );

  const summary = useMemo(() => {
    const total = logs.length;
    const now = new Date();
    const todayCount = logs.filter((log) => {
      const d = new Date(log.timestamp);
      return (
        !isNaN(d.getTime()) &&
        d.getFullYear() === now.getFullYear() &&
        d.getMonth() === now.getMonth() &&
        d.getDate() === now.getDate()
      );
    }).length;
    const uniqueActors = new Set(
      logs.map((log) => log.actorEmail || log.actorName).filter(Boolean)
    ).size;
    const staffAndSettingsCount = logs.filter(
      (log) =>
        log.entityType === ACTIVITY_ENTITY_TYPES.STAFF ||
        log.entityType === ACTIVITY_ENTITY_TYPES.SETTINGS
    ).length;

    return { total, todayCount, uniqueActors, staffAndSettingsCount };
  }, [logs]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    actorFilter !== "all" ||
    actionFilter !== "all" ||
    entityTypeFilter !== "all" ||
    startDate !== "" ||
    endDate !== "";

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * PAGE_SIZE;
  const paginatedLogs = filteredLogs.slice(startIndex, startIndex + PAGE_SIZE);

  const clearFilters = () => {
    setSearchQuery("");
    setActorFilter("all");
    setActionFilter("all");
    setEntityTypeFilter("all");
    setStartDate("");
    setEndDate("");
    setCurrentPage(1);
  };

  const handleRefresh = () => {
    setLogs(loadActivityLogs());
  };

  return (
    <div className="admin-activity-logs w-full min-w-0">
      {/* Page Header */}
      <div className="admin-products-header mb-7 flex flex-wrap items-start justify-between gap-5 max-[768px]:flex-col max-[768px]:items-stretch">
        <div className="header-text-group min-w-0 flex-1">
          <h1 className="m-0 mb-1.5 text-[28px] font-extrabold tracking-[-0.02em] text-gray-900">Activity Logs</h1>
          <p className="m-0 text-sm text-gray-500">
            Review store audit trail records across products, inventory, orders, staff roles, settings, and sign-ins.
          </p>
        </div>

        <div className="header-actions-group flex flex-wrap items-center gap-3 max-[768px]:w-full max-[768px]:justify-between">
          <button
            type="button"
            className={`admin-btn-secondary ${ADMIN_SECONDARY_BUTTON_CLASSES}`}
            onClick={handleRefresh}
          >
            ↻ Refresh Logs
          </button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="mb-8 grid grid-cols-1 gap-3.5 min-[481px]:grid-cols-2 min-[769px]:gap-5 min-[1025px]:grid-cols-4">
        <div className="flex items-center gap-4 rounded-xl border border-gray-200 bg-white px-[22px] py-5 shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)]">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-xl font-extrabold text-blue-600" aria-hidden="true">
            📜
          </div>
          <div>
            <h3 className="m-0 mb-1 text-[13px] font-semibold uppercase tracking-[0.03em] text-gray-500">Total Logged Events</h3>
            <h2 className="m-0 text-[26px] font-extrabold text-gray-900">{summary.total}</h2>
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-gray-200 bg-white px-[22px] py-5 shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)]">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-xl font-extrabold text-emerald-600" aria-hidden="true">
            🕒
          </div>
          <div>
            <h3 className="m-0 mb-1 text-[13px] font-semibold uppercase tracking-[0.03em] text-gray-500">Today&apos;s Activity</h3>
            <h2 className="m-0 text-[26px] font-extrabold text-gray-900">{summary.todayCount}</h2>
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-gray-200 bg-white px-[22px] py-5 shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)]">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-xl font-extrabold text-amber-600" aria-hidden="true">
            👥
          </div>
          <div>
            <h3 className="m-0 mb-1 text-[13px] font-semibold uppercase tracking-[0.03em] text-gray-500">Active Actors</h3>
            <h2 className="m-0 text-[26px] font-extrabold text-gray-900">{summary.uniqueActors}</h2>
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-gray-200 bg-white px-[22px] py-5 shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)]">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-xl font-extrabold text-red-600" aria-hidden="true">
            🛡️
          </div>
          <div>
            <h3 className="m-0 mb-1 text-[13px] font-semibold uppercase tracking-[0.03em] text-gray-500">Admin &amp; Settings</h3>
            <h2 className="m-0 text-[26px] font-extrabold text-gray-900">{summary.staffAndSettingsCount}</h2>
          </div>
        </div>
      </div>

      {/* Activity Table Card */}
      <section className="products-table-card overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-[0_4px_20px_-2px_rgba(0,0,0,0.04)] transition-colors hover:border-gray-300">
        <div className="products-table-header activity-logs-header flex flex-col gap-[18px] border-b border-slate-100 px-7 py-[22px] max-[768px]:px-5 max-[768px]:py-[18px]">
          <div className="table-title-wrap flex flex-wrap items-center justify-between gap-3">
            <h2 className="m-0 text-lg font-extrabold tracking-[-0.02em] text-gray-900">Audit Trail History</h2>
            <span className="table-count-badge rounded-full border border-gray-200 bg-gray-100 px-3 py-[5px] text-xs font-semibold text-gray-600">
              Showing {filteredLogs.length} of {logs.length} events
            </span>
          </div>

          <div className="activity-filters-toolbar flex flex-wrap items-center gap-2.5">
            <div className="toolbar-search-wrap activity-search-wrap relative flex min-w-[220px] flex-[1_1_260px] items-center max-[768px]:w-full max-[768px]:min-w-0">
              <span className="search-icon pointer-events-none absolute left-3 text-sm text-slate-500" aria-hidden="true">
                🔍
              </span>
              <input
                type="text"
                className="toolbar-search-input w-full rounded-[10px] border-[1.5px] border-gray-200 bg-gray-50 py-[9px] pr-[34px] pl-9 text-[13px] text-gray-900 transition-all focus:border-blue-600 focus:bg-white focus:outline-none focus:shadow-[0_0_0_3px_rgba(37,99,235,0.12)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-500"
                placeholder="Search actor, description, entity, or reference..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                aria-label="Search activity logs"
              />
              {searchQuery && (
                <button
                  type="button"
                  className={`clear-search-btn ${ADMIN_CLEAR_SEARCH_BUTTON_CLASSES}`}
                  onClick={() => {
                    setSearchQuery("");
                    setCurrentPage(1);
                  }}
                  title="Clear search"
                >
                  ✕
                </button>
              )}
            </div>

            <div className="toolbar-filter-group flex items-center max-[768px]:w-full">
              <select
                className="toolbar-select cursor-pointer rounded-[10px] border-[1.5px] border-gray-200 bg-gray-50 px-[14px] py-[9px] text-[13px] font-semibold text-gray-700 transition-all hover:border-slate-300 hover:bg-white focus:border-blue-600 focus:bg-white focus:outline-none focus:shadow-[0_0_0_3px_rgba(37,99,235,0.12)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-500 max-[768px]:w-full"
                value={actorFilter}
                onChange={(e) => {
                  setActorFilter(e.target.value);
                  setCurrentPage(1);
                }}
                aria-label="Filter by Actor"
              >
                <option value="all">All Actors</option>
                {filterOptions.actors.map((actor) => (
                  <option key={actor.value} value={actor.value}>
                    {actor.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="toolbar-filter-group flex items-center max-[768px]:w-full">
              <select
                className="toolbar-select cursor-pointer rounded-[10px] border-[1.5px] border-gray-200 bg-gray-50 px-[14px] py-[9px] text-[13px] font-semibold text-gray-700 transition-all hover:border-slate-300 hover:bg-white focus:border-blue-600 focus:bg-white focus:outline-none focus:shadow-[0_0_0_3px_rgba(37,99,235,0.12)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-500 max-[768px]:w-full"
                value={entityTypeFilter}
                onChange={(e) => {
                  setEntityTypeFilter(e.target.value);
                  setCurrentPage(1);
                }}
                aria-label="Filter by Entity Type"
              >
                <option value="all">All Entity Types</option>
                {Object.values(ACTIVITY_ENTITY_TYPES).map((type) => (
                  <option key={type} value={type}>
                    {getEntityTypeLabel(type)}
                  </option>
                ))}
              </select>
            </div>

            <div className="toolbar-filter-group flex items-center max-[768px]:w-full">
              <select
                className="toolbar-select cursor-pointer rounded-[10px] border-[1.5px] border-gray-200 bg-gray-50 px-[14px] py-[9px] text-[13px] font-semibold text-gray-700 transition-all hover:border-slate-300 hover:bg-white focus:border-blue-600 focus:bg-white focus:outline-none focus:shadow-[0_0_0_3px_rgba(37,99,235,0.12)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-500 max-[768px]:w-full"
                value={actionFilter}
                onChange={(e) => {
                  setActionFilter(e.target.value);
                  setCurrentPage(1);
                }}
                aria-label="Filter by Action Type"
              >
                <option value="all">All Action Types</option>
                {filterOptions.actions.map((action) => (
                  <option key={action} value={action}>
                    {getActionLabel(action)}
                  </option>
                ))}
              </select>
            </div>

            <div className="activity-date-range flex flex-wrap items-center gap-2">
              <input
                type="date"
                className="toolbar-select activity-date-input min-w-[140px] cursor-pointer rounded-[10px] border-[1.5px] border-gray-200 bg-gray-50 px-[14px] py-[9px] text-[13px] font-semibold text-gray-700 transition-all hover:border-slate-300 hover:bg-white focus:border-blue-600 focus:bg-white focus:outline-none focus:shadow-[0_0_0_3px_rgba(37,99,235,0.12)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-500 max-[768px]:w-full"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setCurrentPage(1);
                }}
                aria-label="Start date"
                title="From date"
              />
              <span className="activity-date-sep text-[12.5px] font-semibold text-slate-500">to</span>
              <input
                type="date"
                className="toolbar-select activity-date-input min-w-[140px] cursor-pointer rounded-[10px] border-[1.5px] border-gray-200 bg-gray-50 px-[14px] py-[9px] text-[13px] font-semibold text-gray-700 transition-all hover:border-slate-300 hover:bg-white focus:border-blue-600 focus:bg-white focus:outline-none focus:shadow-[0_0_0_3px_rgba(37,99,235,0.12)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-500 max-[768px]:w-full"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setCurrentPage(1);
                }}
                aria-label="End date"
                title="To date"
              />
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                className={`clear-filters-btn ${ADMIN_CLEAR_FILTERS_BUTTON_CLASSES}`}
                onClick={clearFilters}
              >
                ✕ Clear Filters
              </button>
            )}
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="admin-empty-products px-6 py-[60px] text-center">
            <span className="admin-empty-icon mb-[14px] inline-block text-[42px]" aria-hidden="true">
              {logs.length === 0 ? "📋" : "🔍"}
            </span>
            <h3 className="m-0 mb-1.5 text-[17px] font-bold text-gray-900">
              {logs.length === 0
                ? "No activity recorded yet"
                : "No matching activity logs"}
            </h3>
            <p className="mx-auto mb-4 mt-0 max-w-[440px] text-sm leading-6 text-gray-500">
              {logs.length === 0
                ? "Key admin and store events such as product edits, inventory changes, order updates, staff actions, settings saves, and sign-ins will appear here automatically."
                : "No log entries match your current search or filter criteria."}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                className={`admin-btn-secondary ${ADMIN_SECONDARY_BUTTON_CLASSES} empty-reset-btn mt-1`}
                onClick={clearFilters}
              >
                Clear Filters
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="products-table-wrapper w-full max-w-full overflow-x-auto [&_table]:w-full [&_table]:border-collapse [&_table]:text-left [&_thead_th]:whitespace-nowrap [&_thead_th]:border-b [&_thead_th]:border-slate-200 [&_thead_th]:bg-slate-50 [&_thead_th]:px-[22px] [&_thead_th]:py-[14px] [&_thead_th]:text-[11px] [&_thead_th]:font-bold [&_thead_th]:uppercase [&_thead_th]:tracking-[0.05em] [&_thead_th]:text-slate-500 [&_tbody_td]:border-b [&_tbody_td]:border-slate-100 [&_tbody_td]:px-[22px] [&_tbody_td]:py-4 [&_tbody_td]:align-middle [&_tbody_td]:text-sm [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-slate-50 max-[768px]:[&_thead_th]:px-[14px] max-[768px]:[&_tbody_td]:px-[14px] max-[768px]:[&_thead_th]:py-3 max-[768px]:[&_tbody_td]:py-3">
              <table>
                <thead>
                  <tr>
                    <th>Date &amp; Time</th>
                    <th>Actor</th>
                    <th>Entity</th>
                    <th>Action &amp; Description</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedLogs.map((log) => {
                    const formatted = formatActivityTimestamp(log.timestamp, settings);
                    return (
                      <tr key={log.id} className="activity-log-row">
                        <td>
                          <div className="activity-time-cell flex flex-col gap-[3px] whitespace-nowrap">
                              <span className="activity-date-text text-[13px] font-bold text-slate-900">{formatted.date}</span>
                            {formatted.time && (
                              <span className="activity-time-sub text-[11.5px] text-slate-500">{formatted.time}</span>
                            )}
                          </div>
                        </td>

                        <td>
                          <div className="activity-actor-cell flex flex-col items-start gap-1">
                            <span className="activity-actor-name text-[13.5px] font-bold text-slate-900">{log.actorName}</span>
                            {log.actorEmail && (
                              <span className="activity-actor-email break-all text-xs text-slate-500">
                                {log.actorEmail}
                              </span>
                            )}
                            <span className={getRoleBadgeClass(log.actorRole)}>
                              {log.actorRoleLabel || "System"}
                            </span>
                          </div>
                        </td>

                        <td>
                          <div className="activity-entity-cell flex flex-col items-start gap-[5px]">
                            <span className={getEntityBadgeClass(log.entityType)}>
                              {getEntityTypeLabel(log.entityType)}
                            </span>
                            {log.entityName && (
                              <span className="activity-entity-ref break-words text-[12.5px] font-semibold text-slate-700">
                                {log.entityName}
                              </span>
                            )}
                          </div>
                        </td>

                        <td>
                          <div className="activity-desc-cell flex max-w-[420px] flex-col items-start gap-[5px]">
                            <span className="activity-action-badge inline-flex rounded-md border border-slate-300 bg-slate-50 px-2 py-[3px] text-[11.5px] font-bold text-slate-800">
                              {getActionLabel(log.action)}
                            </span>
                            <p className="activity-desc-text m-0 text-[13px] leading-[1.45] text-slate-700">{log.description}</p>
                          </div>
                        </td>

                        <td>
                          <button
                            type="button"
                            className={`admin-action-btn view-btn ${ADMIN_ACTION_BUTTON_CLASSES} ${ADMIN_ACTION_VIEW_CLASSES}`}
                            onClick={() => setSelectedLog(log)}
                          >
                            View Details
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="activity-pagination flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-6 py-4 max-[640px]:px-[18px] max-[640px]:py-[14px]">
                <span className="activity-pagination-info text-[13px] font-semibold text-slate-600">
                  Showing {startIndex + 1}–
                  {Math.min(startIndex + PAGE_SIZE, filteredLogs.length)} of{" "}
                  {filteredLogs.length} events (Page {safePage} of {totalPages})
                </span>
                <div className="activity-pagination-controls flex items-center gap-2.5">
                  <button
                    type="button"
                    className={`admin-btn-secondary ${ADMIN_SECONDARY_BUTTON_CLASSES} disabled:cursor-not-allowed disabled:opacity-50`}
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  >
                    ← Previous
                  </button>
                  <button
                    type="button"
                    className={`admin-btn-secondary ${ADMIN_SECONDARY_BUTTON_CLASSES} disabled:cursor-not-allowed disabled:opacity-50`}
                    disabled={safePage >= totalPages}
                    onClick={() =>
                      setCurrentPage((p) => Math.min(totalPages, p + 1))
                    }
                  >
                    Next →
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* Activity Detail Modal */}
      {selectedLog && (
        <div
          className="activity-modal-backdrop fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/55 p-5 backdrop-blur-[2px]"
          ref={activityDialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="activity-modal-title"
          tabIndex="-1"
        >
          <button
            type="button"
            className="activity-modal-dismiss absolute inset-0 h-full w-full border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-[-6px] focus-visible:outline-white"
            aria-label="Close activity details"
            tabIndex="-1"
            onClick={() => setSelectedLog(null)}
          />
          <div className="activity-modal-card relative z-[1] flex max-h-[88vh] w-full max-w-[680px] flex-col overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-[0_24px_48px_-12px_rgba(15,23,42,0.28)] max-[640px]:max-h-[92vh]">
            <div className="activity-modal-header flex items-start justify-between gap-4 border-b border-slate-100 px-6 pt-[22px] pb-4">
              <div>
                <h2 className="m-0 mb-1 text-xl font-extrabold text-slate-900" id="activity-modal-title">
                  {getActionLabel(selectedLog.action)}
                </h2>
                <p className="activity-modal-id m-0 font-mono text-xs text-slate-500">Event ID: {selectedLog.id}</p>
              </div>
              <button
                type="button"
                className={`product-form-close-btn ${ADMIN_CLOSE_BUTTON_CLASSES}`}
                onClick={() => setSelectedLog(null)}
                aria-label="Close activity details"
              >
                ✕
              </button>
            </div>

            <div className="activity-modal-body flex flex-col gap-5 px-6 py-5">
              <div className="activity-detail-grid grid grid-cols-2 gap-3 max-[640px]:grid-cols-1">
                <div className="customer-info-item flex flex-col gap-1 rounded-xl border border-slate-200 bg-slate-50 p-[14px]">
                  <span className="customer-info-label text-[11px] font-bold uppercase tracking-[0.04em] text-slate-500">Timestamp</span>
                  <span className="customer-info-value break-words text-sm font-bold text-slate-900">
                    {formatActivityTimestamp(selectedLog.timestamp, settings).date}{" "}
                    {formatActivityTimestamp(selectedLog.timestamp, settings).time}
                  </span>
                  <span className="activity-iso-sub break-all text-[11.5px] text-slate-500">{selectedLog.timestamp}</span>
                </div>

                <div className="customer-info-item flex flex-col gap-1 rounded-xl border border-slate-200 bg-slate-50 p-[14px]">
                  <span className="customer-info-label text-[11px] font-bold uppercase tracking-[0.04em] text-slate-500">Actor</span>
                  <span className="customer-info-value break-words text-sm font-bold text-slate-900">
                    {selectedLog.actorName}
                  </span>
                  {selectedLog.actorEmail && (
                    <span className="activity-iso-sub break-all text-[11.5px] text-slate-500">
                      {selectedLog.actorEmail}
                    </span>
                  )}
                  <span className="activity-iso-sub break-all text-[11.5px] text-slate-500">
                    Role at time: {selectedLog.actorRoleLabel || "System"}
                  </span>
                </div>

                <div className="customer-info-item flex flex-col gap-1 rounded-xl border border-slate-200 bg-slate-50 p-[14px]">
                  <span className="customer-info-label text-[11px] font-bold uppercase tracking-[0.04em] text-slate-500">Entity Type</span>
                  <span className="customer-info-value break-words text-sm font-bold text-slate-900">
                    {getEntityTypeLabel(selectedLog.entityType)}
                  </span>
                  {selectedLog.entityId && (
                    <span className="activity-iso-sub break-all text-[11.5px] text-slate-500">
                      Ref ID: {selectedLog.entityId}
                    </span>
                  )}
                </div>

                <div className="customer-info-item flex flex-col gap-1 rounded-xl border border-slate-200 bg-slate-50 p-[14px]">
                  <span className="customer-info-label text-[11px] font-bold uppercase tracking-[0.04em] text-slate-500">Entity Name / Ref</span>
                  <span className="customer-info-value break-words text-sm font-bold text-slate-900">
                    {selectedLog.entityName || "N/A"}
                  </span>
                </div>
              </div>

              <div className="activity-modal-section">
                <h3 className="m-0 mb-2 text-[13px] font-bold uppercase tracking-[0.04em] text-slate-600">Description</h3>
                <p className="activity-modal-description m-0 rounded-[10px] border border-slate-200 bg-slate-50 px-[14px] py-3 text-sm leading-[1.5] text-slate-900">
                  {selectedLog.description}
                </p>
              </div>

              <div className="activity-modal-section">
                <h3 className="m-0 mb-2 text-[13px] font-bold uppercase tracking-[0.04em] text-slate-600">Change Metadata</h3>
                {selectedLog.metadata &&
                Object.keys(selectedLog.metadata).length > 0 ? (
                  <pre className="activity-metadata-pre m-0 overflow-x-auto rounded-[10px] bg-slate-900 p-[14px] font-mono text-[12.5px] leading-[1.5] text-slate-200">
                    {JSON.stringify(selectedLog.metadata, null, 2)}
                  </pre>
                ) : (
                  <p className="activity-no-metadata m-0 text-[13px] italic text-slate-500">
                    No additional change metadata recorded for this event.
                  </p>
                )}
              </div>
            </div>

            <div className="activity-modal-footer flex justify-end border-t border-slate-100 px-6 pt-[14px] pb-5">
              <button
                type="button"
                className={`admin-btn-secondary ${ADMIN_SECONDARY_BUTTON_CLASSES}`}
                onClick={() => setSelectedLog(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminActivityLogs;
