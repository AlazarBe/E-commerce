import { useContext, useMemo } from "react";
import {
  ADMIN_PRIMARY_BUTTON_CLASSES,
} from "./adminButtonClasses";
import { Link, useParams } from "react-router-dom";
import { AuthContext } from "../contexts/authContext";
import { OrderContext } from "../contexts/orderContext";
import { StoreSettingsContext } from "../contexts/storeSettingsContext";
import { getCustomerByIdentifier } from "../utils/customerUtils";
import { getOrderAnalyticsFinancials } from "../utils/analyticsUtils";
import { formatCurrency } from "../utils/invoiceUtils";
import { formatStoreDate } from "../utils/storeSettingsUtils";

const CUSTOMER_KPI_CARD_CLASSES =
  "flex flex-col gap-[5px] rounded-xl px-[18px] py-4";
const CUSTOMER_KPI_LABEL_CLASSES =
  "text-[11.5px] font-bold uppercase tracking-[0.04em] text-slate-500";
const CUSTOMER_KPI_VALUE_CLASSES =
  "text-[22px] font-extrabold leading-[1.2] text-slate-900";
const CUSTOMER_KPI_NOTE_CLASSES = "text-[11.5px] text-slate-500";

const getInitials = (name) => {
  if (!name) return "CU";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

function AdminCustomerDetails() {
  const { customerId } = useParams();
  const { users = [] } = useContext(AuthContext);
  const { orders = [] } = useContext(OrderContext);
  const { settings } = useContext(StoreSettingsContext);

  const customer = useMemo(
    () => getCustomerByIdentifier(users, orders, customerId),
    [users, orders, customerId]
  );

  if (!customer) {
    return (
      <div className="admin-customer-details w-full min-w-0">
        <div className="customer-not-found-card rounded-2xl border border-gray-200 bg-white px-6 py-14 text-center shadow-[0_4px_20px_-2px_rgba(0,0,0,0.04)]">
          <span className="admin-empty-icon mb-[14px] inline-block text-[42px]" aria-hidden="true">
            🔍
          </span>
          <h2 className="m-0 mb-2 text-gray-900">Customer Not Found</h2>
          <p className="mx-auto mb-5 mt-0 max-w-[420px] text-sm text-gray-500">
            We could not find a customer matching this profile identifier.
          </p>
          <Link to="/admin/customers" className={`admin-btn-primary ${ADMIN_PRIMARY_BUTTON_CLASSES}`}>
            ← Back to Customers
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-customer-details w-full min-w-0">
      <div className="customer-details-breadcrumb mb-[18px]">
        <Link to="/admin/customers" className="customer-back-link inline-flex items-center gap-1.5 rounded-[9px] border border-slate-200 bg-white px-3.5 py-2 text-[13px] font-semibold text-slate-700 no-underline transition-all hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">
          ← Back to Customer Management
        </Link>
      </div>

      {/* Customer Profile Card */}
      <section className="customer-profile-card mb-6 rounded-2xl border border-gray-200 bg-white px-5 py-5 shadow-[0_4px_20px_-2px_rgba(0,0,0,0.04)] min-[641px]:px-7 min-[641px]:py-[26px]" aria-labelledby="customer-profile-name">
        <div className="customer-profile-header mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-5">
          <div className="customer-profile-identity flex items-center gap-4">
            <div className="customer-profile-avatar flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-blue-200 bg-gradient-to-br from-blue-100 to-indigo-100 text-lg font-extrabold text-blue-800" aria-hidden="true">
              {getInitials(customer.name)}
            </div>
            <div>
              <div className="customer-profile-title-row flex flex-wrap items-center gap-3">
                <h1 className="m-0 text-2xl font-extrabold text-gray-900" id="customer-profile-name">{customer.name}</h1>
                <span
                  className={`customer-status-badge status-${customer.status
                    .toLowerCase()
                    .replace(/\s+/g, "-")}`}
                >
                  <span className="status-badge-dot" aria-hidden="true"></span>
                  {customer.status}
                </span>
              </div>
              <p className="customer-profile-subtitle mt-1 mb-0 text-sm text-gray-500">{customer.email}</p>
            </div>
          </div>
        </div>

        <div className="customer-info-grid grid grid-cols-1 gap-4 min-[641px]:grid-cols-2 min-[1025px]:grid-cols-4">
          <div className="customer-info-item flex flex-col gap-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-[14px]">
            <span className="customer-info-label text-[11px] font-bold uppercase tracking-[0.04em] text-slate-500">Full Name</span>
            <strong className="customer-info-value break-words text-sm font-bold text-slate-900">{customer.name}</strong>
          </div>

          <div className="customer-info-item flex flex-col gap-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-[14px]">
            <span className="customer-info-label text-[11px] font-bold uppercase tracking-[0.04em] text-slate-500">Email Address</span>
            <strong className="customer-info-value break-words text-sm font-bold text-slate-900">{customer.email}</strong>
          </div>

          <div className="customer-info-item flex flex-col gap-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-[14px]">
            <span className="customer-info-label text-[11px] font-bold uppercase tracking-[0.04em] text-slate-500">Phone Number</span>
            <strong className="customer-info-value break-words text-sm font-bold text-slate-900">
              {customer.phone || "Not provided"}
            </strong>
          </div>

          <div className="customer-info-item flex flex-col gap-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-[14px]">
            <span className="customer-info-label text-[11px] font-bold uppercase tracking-[0.04em] text-slate-500">Registration Date</span>
            <strong className="customer-info-value break-words text-sm font-bold text-slate-900">
              {formatStoreDate(customer.registrationDate, settings, "Not recorded")}
            </strong>
          </div>

          {(customer.city || customer.address) && (
            <div className="customer-info-item customer-info-wide col-span-1 flex flex-col gap-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-[14px] min-[641px]:col-span-2">
              <span className="customer-info-label text-[11px] font-bold uppercase tracking-[0.04em] text-slate-500">Latest Delivery Location</span>
              <strong className="customer-info-value break-words text-sm font-bold text-slate-900">
                {[customer.address, customer.city].filter(Boolean).join(", ")}
              </strong>
            </div>
          )}
        </div>
      </section>

      {/* Customer Statistics */}
      <section className="customer-stats-section mb-6 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-[0_4px_20px_-2px_rgba(0,0,0,0.04)]" aria-labelledby="customer-stats-heading">
        <div className="customer-section-header border-b border-slate-100 px-5 py-5 min-[769px]:px-[26px]">
          <div>
            <h2 className="m-0 mb-1 text-lg font-extrabold text-gray-900" id="customer-stats-heading">Customer Statistics</h2>
            <p className="m-0 text-[13px] text-gray-500">
              Cancelled orders are excluded from active order counts, total amount spent, and average order value.
            </p>
          </div>
        </div>

        <div className="sales-kpi-grid customer-kpi-grid grid grid-cols-1 gap-4 p-5 min-[641px]:grid-cols-2 min-[1025px]:grid-cols-3">
          <div className={`sales-kpi-card ${CUSTOMER_KPI_CARD_CLASSES} border-slate-200 bg-slate-50`}>
            <span className={CUSTOMER_KPI_LABEL_CLASSES}>Total Orders</span>
            <strong className={CUSTOMER_KPI_VALUE_CLASSES}>{customer.totalOrders}</strong>
            <span className={CUSTOMER_KPI_NOTE_CLASSES}>All placed orders</span>
          </div>

          <div className={`sales-kpi-card ${CUSTOMER_KPI_CARD_CLASSES} border-slate-200 bg-slate-50`}>
            <span className={CUSTOMER_KPI_LABEL_CLASSES}>Active Orders</span>
            <strong className={CUSTOMER_KPI_VALUE_CLASSES}>{customer.activeOrders}</strong>
            <span className={CUSTOMER_KPI_NOTE_CLASSES}>Pending, processing, shipped &amp; delivered</span>
          </div>

          <div className={`sales-kpi-card kpi-completed ${CUSTOMER_KPI_CARD_CLASSES} border-emerald-200 bg-emerald-50`}>
            <span className={CUSTOMER_KPI_LABEL_CLASSES}>Delivered Orders</span>
            <strong className={CUSTOMER_KPI_VALUE_CLASSES}>{customer.deliveredOrders}</strong>
            <span className={CUSTOMER_KPI_NOTE_CLASSES}>Completed deliveries</span>
          </div>

          <div className={`sales-kpi-card kpi-cancelled ${CUSTOMER_KPI_CARD_CLASSES} border-rose-200 bg-rose-50`}>
            <span className={CUSTOMER_KPI_LABEL_CLASSES}>Cancelled Orders</span>
            <strong className={CUSTOMER_KPI_VALUE_CLASSES}>{customer.cancelledOrders}</strong>
            <span className={CUSTOMER_KPI_NOTE_CLASSES}>Excluded from spending</span>
          </div>

          <div className={`sales-kpi-card kpi-primary ${CUSTOMER_KPI_CARD_CLASSES} border-blue-200 bg-blue-50`}>
            <span className={CUSTOMER_KPI_LABEL_CLASSES}>Total Amount Spent</span>
            <strong className={CUSTOMER_KPI_VALUE_CLASSES}>{formatCurrency(customer.totalSpent, settings)}</strong>
            <span className={CUSTOMER_KPI_NOTE_CLASSES}>
              Product spend: {formatCurrency(customer.productSpent, settings)} • Shipping:{" "}
              {formatCurrency(customer.totalShipping, settings)}
            </span>
          </div>

          <div className={`sales-kpi-card ${CUSTOMER_KPI_CARD_CLASSES} border-slate-200 bg-slate-50`}>
            <span className={CUSTOMER_KPI_LABEL_CLASSES}>Average Order Value</span>
            <strong className={CUSTOMER_KPI_VALUE_CLASSES}>
              {formatCurrency(customer.averageOrderValue, settings)}
            </strong>
            <span className={CUSTOMER_KPI_NOTE_CLASSES}>Total spent per active order</span>
          </div>
        </div>
      </section>

      {/* Customer Order History */}
      <section className="recent-orders customer-orders-history mt-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_4px_20px_-2px_rgba(0,0,0,0.04)] transition-colors hover:border-slate-300" aria-labelledby="customer-orders-heading">
        <div className="recent-orders-header flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-7 py-[22px] max-[768px]:flex-col max-[768px]:items-start max-[768px]:px-5 max-[768px]:py-[18px]">
          <div className="recent-orders-title-wrap">
            <h2 className="m-0 mb-1 text-lg font-extrabold tracking-[-0.02em] text-gray-900" id="customer-orders-heading">Customer Order History</h2>
            <p className="recent-orders-subtitle m-0 text-[13px] text-gray-500">
              All orders placed by {customer.name}
            </p>
          </div>

          <div className="recent-orders-actions flex items-center gap-3 max-[768px]:w-full max-[768px]:justify-between">
            <span className="recent-orders-badge inline-flex items-center rounded-full border border-gray-200 bg-gray-100 px-3 py-1.5 text-xs font-semibold text-gray-600">
              {customer.orders.length}{" "}
              {customer.orders.length === 1 ? "order" : "orders"}
            </span>
          </div>
        </div>

        {customer.orders.length === 0 ? (
          <div className="admin-empty-orders px-6 py-14 text-center">
            <span className="admin-empty-icon mb-[14px] inline-block text-[42px]" aria-hidden="true">
              📦
            </span>
            <h3 className="m-0 mb-1.5 text-[17px] font-bold text-gray-900">No orders placed yet</h3>
            <p className="mx-auto my-0 max-w-[420px] text-sm text-gray-500">
              This customer has registered an account but has not placed any orders yet.
            </p>
          </div>
        ) : (
          <div className="orders-table-wrapper [-webkit-overflow-scrolling:touch] w-full max-w-full overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left [&_thead_th]:whitespace-nowrap [&_thead_th]:border-b [&_thead_th]:border-gray-200 [&_thead_th]:bg-gray-50 [&_thead_th]:px-6 [&_thead_th]:py-[14px] [&_thead_th]:text-[11px] [&_thead_th]:font-bold [&_thead_th]:uppercase [&_thead_th]:tracking-[0.08em] [&_thead_th]:text-gray-500 [&_tbody_td]:border-b [&_tbody_td]:border-gray-100 [&_tbody_td]:px-6 [&_tbody_td]:py-[18px] [&_tbody_td]:align-middle [&_tbody_td]:text-sm [&_tbody_td]:text-gray-800 [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-slate-50 max-[768px]:[&_thead_th]:px-4 max-[768px]:[&_tbody_td]:px-4 max-[768px]:[&_thead_th]:py-[14px] max-[768px]:[&_tbody_td]:py-[14px]">
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Order Date</th>
                  <th>Status</th>
                  <th>Products</th>
                  <th>Order Total</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {customer.orders.map((order) => {
                  const fin = getOrderAnalyticsFinancials(order);
                  const shortId = order.id
                    ? String(order.id).slice(0, 8).toUpperCase()
                    : "N/A";

                  return (
                    <tr className="[&:last-child_td]:border-b-0" key={order.id}>
                      <td>
                        <span className="admin-order-id inline-flex items-center rounded-md border border-slate-200 bg-slate-100 px-2 py-1 font-mono text-xs font-bold tracking-[0.02em] text-slate-800" title={order.id}>
                          #{shortId}
                        </span>
                      </td>

                      <td>
                        <time className="admin-order-date whitespace-nowrap text-[13px] font-medium text-gray-600">
                          {formatStoreDate(order.date, settings, "N/A")}
                        </time>
                      </td>

                      <td>
                        <span className={`status-badge ${fin.status.toLowerCase()}`}>
                          <span className="status-badge-dot" aria-hidden="true"></span>
                          {fin.status}
                        </span>
                      </td>

                      <td>
                        <span className="admin-items-count inline-flex items-center rounded-md bg-gray-100 px-2 py-[3px] text-xs font-semibold text-gray-600">
                          {fin.unitsCount}{" "}
                          {fin.unitsCount === 1 ? "item" : "items"}
                        </span>
                      </td>

                      <td>
                        <div className="customer-order-total-cell flex flex-col gap-0.5">
                          <span className="admin-order-total whitespace-nowrap text-sm font-extrabold text-gray-900">
                            {formatCurrency(fin.orderTotal, settings)}
                          </span>
                          {fin.isCancelled && (
                            <span className="customer-excluded-note text-[11px] font-semibold text-rose-700">
                              Excluded from spending
                            </span>
                          )}
                        </div>
                      </td>

                      <td>
                        <div className="customer-order-actions flex flex-wrap items-center gap-2">
                          <Link
                            to={`/orders/${order.id}`}
                            className="admin-order-action-link inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 no-underline transition-all hover:translate-x-0.5 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                          >
                            View Order Details →
                          </Link>
                          <Link
                            to={`/admin/orders/${order.id}/invoice`}
                            className="admin-order-action-link customer-invoice-link inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-blue-100 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 no-underline transition-all hover:translate-x-0.5 hover:border-blue-600 hover:bg-blue-600 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                          >
                            View Invoice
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

export default AdminCustomerDetails;
