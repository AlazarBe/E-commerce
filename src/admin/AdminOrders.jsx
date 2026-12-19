import { useContext, useMemo, useState } from "react";
import {
  ADMIN_CLEAR_FILTERS_BUTTON_CLASSES,
  ADMIN_SECONDARY_BUTTON_CLASSES,
} from "./adminButtonClasses";
import { Link } from "react-router-dom";
import { OrderContext } from "../contexts/orderContext";
import { AuthContext } from "../contexts/authContext";
import { StoreSettingsContext } from "../contexts/storeSettingsContext";
import {
  getAvailableOrderStatusTransitions,
  getKnownOrderStatus,
  isAllowedOrderStatusTransition,
} from "../utils/orderStatusUtils";
import { hasPermission, PERMISSIONS } from "../utils/rolePermissions";
import {
  isValidOrderMoney,
  normalizeOrderItems,
} from "../utils/orderItemUtils";
import { formatCurrency, getInvoiceNumber } from "../utils/invoiceUtils";
import { formatStoreDate } from "../utils/storeSettingsUtils";

const getDisplayStatus = (order) =>
  getKnownOrderStatus(order.status) ||
  (typeof order.status === "string" && order.status.trim()) ||
  "Unknown";

function AdminOrders() {
  const { orders = [], updateOrderStatus, cancelOrder } = useContext(OrderContext);
  const authContext = useContext(AuthContext);
  const user = authContext?.user;
  const { settings } = useContext(StoreSettingsContext);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [orderFeedback, setOrderFeedback] = useState(null);
  const canManageOrders =
    authContext === undefined
      ? true
      : hasPermission(user, PERMISSIONS.MANAGE_ORDERS);

  const statuses = useMemo(
    () => [...new Set(orders.map(getDisplayStatus))].sort(),
    [orders]
  );

  const filteredOrders = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return orders.filter((order) => {
      const customerName =
        order.customer?.fullName || order.customer?.name || "";
      const customerEmail = order.userEmail || order.customer?.email || "";
      const items = normalizeOrderItems(order.items).items
        .filter((entry) => entry.valid)
        .map((entry) => entry.item.name || "")
        .join(" ");
      const matchesSearch =
        !query ||
        [order.id, customerName, customerEmail, items]
          .join(" ")
          .toLowerCase()
          .includes(query);
      const matchesStatus =
        statusFilter === "all" ||
        getDisplayStatus(order).toLowerCase() === statusFilter.toLowerCase();
      return matchesSearch && matchesStatus;
    });
  }, [orders, searchQuery, statusFilter]);

  const hasActiveFilters = searchQuery.trim() !== "" || statusFilter !== "all";

  const clearFilters = () => {
    setSearchQuery("");
    setStatusFilter("all");
  };

  return (
    <div className="admin-orders w-full min-w-0 max-w-full overflow-x-hidden">
      <div className="admin-products-header mb-7 flex flex-wrap items-start justify-between gap-5 max-[768px]:flex-col max-[768px]:items-stretch">
        <div className="header-text-group min-w-0 flex-1">
          <h1 className="m-0 mb-1.5 text-[28px] font-extrabold tracking-[-0.02em] text-gray-900">Manage Orders</h1>
          <p className="m-0 text-sm text-gray-500">Review customer purchases, track order status, and access invoices.</p>
        </div>
        <div className="orders-total-summary flex items-baseline gap-1.5 whitespace-nowrap rounded-[10px] border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-blue-800" aria-live="polite">
          <strong className="text-lg">{filteredOrders.length}</strong>
          <span className="text-xs font-semibold">
            of {orders.length} {orders.length === 1 ? "order" : "orders"}
          </span>
        </div>
      </div>

      {orderFeedback && (
        <div
          role={orderFeedback.type === "error" ? "alert" : "status"}
          className={`mb-4 rounded-xl border px-4 py-3 text-sm font-semibold ${orderFeedback.type === "error"
            ? "border-red-200 bg-red-50 text-red-700"
            : "border-emerald-200 bg-emerald-50 text-emerald-700"
            }`}
        >
          {orderFeedback.message}
        </div>
      )}

      <section className="products-table-card w-full min-w-0 max-w-full overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-[0_4px_20px_-2px_rgba(0,0,0,0.04)] transition-colors hover:border-gray-300" aria-label="Order management">
        <div className="products-table-header flex flex-col gap-[18px] border-b border-slate-100 px-7 py-[22px] max-[768px]:px-5 max-[768px]:py-[18px]">
          <div className="table-title-wrap flex flex-wrap items-center justify-between gap-3">
            <h2 className="m-0 text-lg font-extrabold tracking-[-0.02em] text-gray-900">All Orders</h2>
            <span className="table-count-badge rounded-full border border-gray-200 bg-gray-100 px-3 py-[5px] text-xs font-semibold text-gray-600">
              Showing {filteredOrders.length} of {orders.length}
            </span>
          </div>

          <div className="products-toolbar flex flex-wrap items-center gap-3 max-[768px]:flex-col max-[768px]:items-stretch">
            <div className="toolbar-search-wrap relative flex min-w-[220px] flex-1 items-center max-[768px]:w-full max-[768px]:min-w-0">
              <span className="search-icon pointer-events-none absolute left-3 text-sm text-slate-500" aria-hidden="true">
                🔍
              </span>
              <input
                type="search"
                className="toolbar-search-input w-full rounded-[10px] border-[1.5px] border-gray-200 bg-gray-50 py-[9px] pr-[34px] pl-9 text-[13px] text-gray-900 transition-all focus:border-blue-600 focus:bg-white focus:outline-none focus:shadow-[0_0_0_3px_rgba(37,99,235,0.12)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-500"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search order, customer, or product..."
                aria-label="Search orders"
              />
            </div>
            <div className="toolbar-filter-group flex items-center max-[768px]:w-full">
              <select
                className="toolbar-select cursor-pointer rounded-[10px] border-[1.5px] border-gray-200 bg-gray-50 px-[14px] py-[9px] text-[13px] font-semibold text-gray-700 transition-all hover:border-slate-300 hover:bg-white focus:border-blue-600 focus:bg-white focus:outline-none focus:shadow-[0_0_0_3px_rgba(37,99,235,0.12)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-500 max-[768px]:w-full"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                aria-label="Filter orders by status"
              >
                <option value="all">All statuses</option>
                {statuses.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </div>
            {hasActiveFilters && (
              <button
                type="button"
                className={`clear-filters-btn ${ADMIN_CLEAR_FILTERS_BUTTON_CLASSES}`}
                onClick={clearFilters}
              >
                Clear filters
              </button>
            )}
          </div>
        </div>

        {orders.length === 0 ? (
          <div className="admin-empty-products px-6 py-[60px] text-center">
            <span className="admin-empty-icon mb-[14px] inline-block text-[42px]" aria-hidden="true">
              📦
            </span>
            <h3 className="m-0 mb-1.5 text-[17px] font-bold text-gray-900">No orders yet</h3>
            <p className="mx-auto mb-4 mt-0 max-w-[440px] text-sm leading-6 text-gray-500">New customer orders will appear here.</p>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="admin-empty-products px-6 py-[60px] text-center">
            <span className="admin-empty-icon mb-[14px] inline-block text-[42px]" aria-hidden="true">
              🔍
            </span>
            <h3 className="m-0 mb-1.5 text-[17px] font-bold text-gray-900">No matching orders</h3>
            <p className="mx-auto mb-4 mt-0 max-w-[440px] text-sm leading-6 text-gray-500">Try changing your search or status filter.</p>
            <button
              type="button"
              className={`admin-btn-secondary ${ADMIN_SECONDARY_BUTTON_CLASSES} empty-reset-btn mt-1`}
              onClick={clearFilters}
            >
              Clear filters
            </button>
          </div>
        ) : (
          <div className="products-table-wrapper orders-table-wrapper [-webkit-overflow-scrolling:touch] w-full min-w-0 max-w-full [contain:layout] overflow-x-auto [&_table]:w-full [&_table]:border-collapse [&_table]:text-left [&_thead_th]:whitespace-nowrap [&_thead_th]:border-b [&_thead_th]:border-slate-200 [&_thead_th]:bg-slate-50 [&_thead_th]:px-[22px] [&_thead_th]:py-[14px] [&_thead_th]:text-[11px] [&_thead_th]:font-bold [&_thead_th]:uppercase [&_thead_th]:tracking-[0.05em] [&_thead_th]:text-slate-500 [&_tbody_td]:border-b [&_tbody_td]:border-slate-100 [&_tbody_td]:px-[22px] [&_tbody_td]:py-4 [&_tbody_td]:align-middle [&_tbody_td]:text-sm [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-slate-50 max-[768px]:[&_thead_th]:px-[14px] max-[768px]:[&_tbody_td]:px-[14px] max-[768px]:[&_thead_th]:py-3 max-[768px]:[&_tbody_td]:py-3">
            <table className="orders-table min-w-[980px]">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Date</th>
                  <th>Items</th>
                  <th>Total</th>
                  <th>Status &amp; actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredOrders.map((order) => {
                  const orderItems = normalizeOrderItems(order.items);
                  const currentStatus = getDisplayStatus(order);
                  const nextStatuses = getAvailableOrderStatusTransitions(
                    order.status
                  );
                  const invoiceNumber = getInvoiceNumber(
                    order,
                    settings.invoicePrefix
                  );
                  const customerName =
                    order.customer?.fullName ||
                    order.customer?.name ||
                    "Customer unavailable";
                  const customerEmail =
                    order.userEmail || order.customer?.email || "Email unavailable";
                  const validItems = orderItems.items.filter(
                    (entry) => entry.valid
                  );

                  return (
                    <tr key={order.id}>
                      <td>
                        <div className="admin-order-cell flex flex-col items-start gap-[5px]">
                          <span className="admin-order-id inline-flex items-center rounded-md border border-slate-200 bg-slate-100 px-2 py-1 font-mono text-xs font-bold tracking-[0.02em] text-slate-800">#{order.id}</span>
                          <span className="admin-order-invoice-number text-xs text-slate-500">
                            {invoiceNumber}
                          </span>
                          {orderItems.items.length > 0 && (
                            <details className="admin-order-details mt-[5px] text-xs text-blue-700">
                              <summary className="w-fit cursor-pointer font-bold">View items</summary>
                              <ul className="mt-2 grid min-w-[230px] max-w-[380px] list-disc gap-1.5 rounded-lg border border-slate-200 bg-slate-50 py-2.5 pr-3 pl-7 text-xs leading-[1.45] text-slate-700 whitespace-normal">
                                {orderItems.items.map((entry) => {
                                  if (!entry.valid) {
                                    return (
                                      <li key={entry.key}>
                                        Item details unavailable
                                      </li>
                                    );
                                  }
                                  const item = entry.item;
                                  const variant = item.selectedVariant || item;
                                  const variantDescription = [
                                    variant.size && `Size: ${variant.size}`,
                                    variant.color && `Color: ${variant.color}`,
                                    variant.id &&
                                    variant.id !== item.id &&
                                    `Variant: ${variant.id}`,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ");
                                  const quantity = item.quantity || 1;
                                  const itemTotal = Number(item.price) * quantity;

                                  return (
                                    <li key={entry.key}>
                                      <strong>{item.name}</strong> × {quantity}
                                      {variantDescription && (
                                        <span> — {variantDescription}</span>
                                      )}
                                      <span>
                                        {" "}
                                        —{" "}
                                        {isValidOrderMoney(itemTotal)
                                          ? formatCurrency(itemTotal, settings)
                                          : "Price unavailable"}
                                      </span>
                                    </li>
                                  );
                                })}
                              </ul>
                            </details>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="admin-order-customer flex flex-col items-start gap-[5px]">
                          <strong className="text-sm font-bold text-gray-900">{customerName}</strong>
                          <span className="text-xs text-slate-500">{customerEmail}</span>
                        </div>
                      </td>
                      <td>
                        {formatStoreDate(
                          order.date || order.createdAt,
                          settings,
                          "Date unavailable"
                        )}
                      </td>
                      <td>
                        {orderItems.items.length}{" "}
                        {orderItems.items.length === 1 ? "line" : "lines"}
                        {validItems.length > 0 && (
                          <span className="admin-order-item-count mt-1 block text-xs text-slate-500">
                            {validItems.reduce(
                              (total, entry) =>
                                total + (Number(entry.item.quantity) || 1),
                              0
                            )}{" "}
                            units
                          </span>
                        )}
                      </td>
                      <td>
                        <strong className="admin-order-total whitespace-nowrap text-sm font-extrabold text-gray-900">
                          {isValidOrderMoney(order.total)
                            ? formatCurrency(Number(order.total), settings)
                            : "Total unavailable"}
                        </strong>
                      </td>
                      <td>
                        <div className="admin-order-status-actions flex flex-col items-start gap-2">
                          <span
                            className={`status-badge ${currentStatus.toLowerCase()}`}
                          >
                            <span
                              className="status-badge-dot"
                              aria-hidden="true"
                            />
                            {currentStatus}
                          </span>
                          {currentStatus === "Cancelled" ? (
                            <span className="admin-order-cancelled text-xs font-bold text-red-700">
                              Cancelled
                            </span>
                          ) : canManageOrders && nextStatuses.length > 0 ? (
                            <label className="admin-order-status-control">
                              <span className="sr-only">
                                Change status for order {order.id}
                              </span>
                              <select
                                className="max-w-[180px] min-h-[34px] rounded-md border border-slate-300 bg-white px-[9px] py-1.5 text-xs text-slate-700 focus-visible:outline-2 focus-visible:outline-blue-500"
                                value={currentStatus}
                                onChange={(event) => {
                                  const changed = updateOrderStatus(order.id, event.target.value);
                                  if (!changed) {
                                    setOrderFeedback({
                                      type: "error",
                                      message: "Order status could not be updated.",
                                    });
                                  } else {
                                    setOrderFeedback({
                                      type: "success",
                                      message: `Order ${invoiceNumber} moved to ${event.target.value}.`,
                                    });
                                  }
                                }}
                              >
                                <option value={currentStatus}>
                                  {currentStatus}
                                </option>
                                {nextStatuses.map((status) => (
                                  <option key={status} value={status}>
                                    Move to {status}
                                  </option>
                                ))}
                              </select>
                            </label>
                          ) : null}
                          {canManageOrders &&
                            isAllowedOrderStatusTransition(currentStatus, "Cancelled") && (
                              <button
                                type="button"
                                className="inline-flex min-h-[34px] items-center rounded-lg border border-rose-200 bg-rose-50 px-[11px] py-[7px] text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-600 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
                                onClick={() => {
                                  if (
                                    typeof window !== "undefined" &&
                                    typeof window.confirm === "function" &&
                                    !window.confirm(
                                      `Cancel order ${invoiceNumber} and restore its stock?`
                                    )
                                  ) {
                                    return;
                                  }
                                  const result = cancelOrder(order.id);
                                  if (result?.success) {
                                    setOrderFeedback({
                                      type: "success",
                                      message: `Order ${invoiceNumber} was cancelled and stock was restored.`,
                                    });
                                  } else {
                                    setOrderFeedback({
                                      type: "error",
                                      message:
                                        result?.reason ||
                                        "Order could not be cancelled.",
                                    });
                                  }
                                }}
                              >
                                Cancel Order
                              </button>
                            )}
                          <Link
                            to={`/admin/orders/${order.id}/invoice`}
                            className="admin-order-invoice-btn inline-flex min-h-[34px] items-center rounded-lg bg-blue-600 px-[11px] py-[7px] text-xs font-semibold text-white no-underline transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                          >
                            View invoice
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export default AdminOrders;
