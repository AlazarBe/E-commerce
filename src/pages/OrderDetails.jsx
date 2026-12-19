import { useContext, useEffect, useRef, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { OrderContext } from "../contexts/orderContext";
import { CartContext } from "../contexts/cartContext";
import { AuthContext } from "../contexts/authContext";
import { ProductContext } from "../contexts/productContext";
import { StoreSettingsContext } from "../contexts/storeSettingsContext";
import ProductImage from "../components/ProductImage";
import { formatStoreCurrency, formatStoreDate } from "../utils/storeSettingsUtils";
import { hasPermission, PERMISSIONS } from "../utils/rolePermissions";
import { ORDER_STATUSES } from "../utils/analyticsUtils";
import {
  getAvailableOrderStatusTransitions,
  getKnownOrderStatus,
} from "../utils/orderStatusUtils";
import { isOrderOwnedByUser } from "../utils/customerUtils";
import {
  isValidOrderMoney,
  normalizeOrderItems,
} from "../utils/orderItemUtils";
import {
  executeBuyAgainItem,
  executeBuyAgainOrder,
} from "../utils/buyAgainUtils";
import "./OrderDetails.css";

const detailsStyles = {
  page: "mx-auto min-h-[70vh] w-full max-w-[1080px] px-4 py-[30px] pb-[60px] text-slate-900 md:px-6 md:py-10 md:pb-20 print:w-full print:p-0",
  notFound: "mt-5 rounded-2xl border border-slate-200 bg-white px-6 py-[72px] text-center shadow-sm",
  notFoundIcon: "mb-4 inline-block text-[50px]",
  notFoundTitle: "mb-2.5 text-2xl font-extrabold text-slate-950",
  notFoundText: "mx-auto mb-6 max-w-[440px] text-[15px] leading-relaxed text-slate-500",
  notFoundLink: "inline-flex items-center rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white no-underline transition hover:bg-blue-700",
  breadcrumb: "mb-6 flex items-center gap-2 text-[13px] text-slate-500",
  breadcrumbLink: "inline-flex items-center gap-1 font-semibold text-blue-600 no-underline transition hover:text-blue-700 hover:underline",
  separator: "text-slate-300",
  current: "font-semibold text-slate-950",
  hero: "mb-7 rounded-2xl border border-slate-200 bg-white p-[22px_18px] shadow-sm md:rounded-3xl md:p-8 print:border print:border-[#ddd] print:shadow-none",
  heroHeader: "flex flex-wrap items-start justify-between gap-5 border-b border-slate-100 pb-6",
  heroEyebrow: "mb-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-blue-600",
  heroTitle: "mb-1.5 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-[32px]",
  timestamp: "text-sm text-slate-500",
  heroActions: "flex flex-wrap items-center gap-3",
  statusPill: "inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-bold capitalize",
  dot: "inline-block h-[7px] w-[7px] rounded-full",
  printButton: "inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-[13px] font-semibold text-slate-600 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 print:hidden",
  invoiceButton: "inline-flex items-center gap-1.5 rounded-lg border border-blue-600 bg-blue-600 px-3.5 py-2 text-[13px] font-semibold text-white no-underline transition hover:border-blue-700 hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 print:hidden",
  cancelled: "mt-6 flex items-center gap-5 rounded-2xl border border-rose-200 bg-gradient-to-br from-rose-50 to-white p-5 shadow-sm",
  cancelledIcon: "flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-rose-200 bg-rose-100 text-lg font-extrabold text-rose-600",
  cancelledContent: "min-w-0 flex-1",
  cancelledTitle: "mb-1 text-base font-extrabold tracking-tight text-rose-800",
  cancelledText: "mb-2.5 text-sm leading-relaxed text-rose-900",
  cancelledNotes: "flex flex-wrap items-center gap-3",
  cancelledNote: "inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-white/85 px-2.5 py-1 text-xs font-semibold text-rose-800",
  noteBullet: "text-[11px] font-extrabold text-rose-600",
  cancelledLink: "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-rose-200 bg-white px-4 py-2.5 text-[13px] font-bold text-rose-600 no-underline shadow-sm transition hover:-translate-y-px hover:border-rose-600 hover:bg-rose-600 hover:text-white hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600",
  stepperWrap: "mt-7 px-2.5 pt-2.5",
  stepperTitle: "mb-5 text-xs font-bold uppercase tracking-wider text-slate-500",
  stepper: "relative flex items-start justify-between",
  progressTrack: "absolute left-5 right-5 top-[18px] z-0 h-[3px] bg-slate-200 md:left-[30px] md:right-[30px]",
  step: "relative z-10 flex w-[65px] flex-col items-center text-center md:w-20",
  stepIcon: "mb-2 flex h-9 w-9 items-center justify-center rounded-full border-2 text-sm font-bold transition",
  stepLabel: "text-[11px] leading-tight text-slate-500 md:text-xs",
  statusUpdate: "mt-7 flex w-full min-w-0 flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 max-sm:flex-col max-sm:items-stretch sm:px-5",
  statusLabelWrap: "flex items-center gap-3",
  statusIcon: "text-xl leading-none",
  statusHint: "mt-0.5 block text-xs text-slate-500",
  selectWrap: "flex min-w-0 flex-wrap items-center gap-2 max-sm:w-full",
  select: "min-w-40 cursor-pointer rounded-xl border-[1.5px] border-slate-300 bg-white px-4 py-2.5 text-[13px] font-semibold text-slate-950 outline-none transition hover:border-blue-600 focus-visible:border-blue-600 focus-visible:ring-4 focus-visible:ring-blue-100",
  cancelButton: "inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border-[1.5px] border-rose-200 bg-rose-50 px-4 py-2.5 text-[13px] font-bold text-rose-600 transition hover:-translate-y-px hover:border-rose-600 hover:bg-rose-600 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600",
  cancelError: "mt-2.5 w-full text-[13px] font-semibold text-rose-700",
  card: "mb-7 rounded-2xl border border-slate-200 bg-white px-4 py-5 shadow-sm md:rounded-3xl md:p-7 print:border print:border-[#ddd] print:shadow-none",
  cardTitleRow: "mb-5 flex items-center justify-between border-b border-slate-100 pb-4",
  cardTitle: "m-0 text-lg font-extrabold tracking-tight text-slate-950",
  cardActions: "flex flex-wrap items-center gap-2.5",
  cardCount: "rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-500",
  buyAgain: "inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-blue-100 bg-white px-3.5 py-2 text-xs font-semibold text-blue-600 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 print:hidden",
  feedback: "mb-3.5 rounded-lg px-3.5 py-2.5 text-[13px] font-medium leading-relaxed",
  items: "flex flex-col gap-3.5",
  unavailable: "text-sm text-slate-500",
  item: "flex items-center gap-3 rounded-2xl border border-slate-100 bg-slate-50 p-3.5 transition hover:border-slate-200 hover:bg-white hover:shadow-sm max-md:flex-wrap md:gap-[18px] md:px-4",
  image: "product-image-surface block h-[72px] w-[72px] shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white",
  imageContent: "h-full w-full object-cover transition duration-300 group-hover:scale-105",
  itemInfo: "min-w-0 flex-1",
  itemName: "mb-1 block truncate text-[15px] font-bold text-slate-950 no-underline transition hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600",
  category: "mb-1 inline-block text-[11px] font-bold uppercase tracking-wide text-slate-500",
  unitPrice: "m-0 text-[13px] text-slate-500",
  itemActions: "flex shrink-0 flex-col items-end gap-2 max-md:w-full max-md:flex-row max-md:items-center max-md:justify-between max-md:border-t max-md:border-dashed max-md:border-slate-200 max-md:pt-2.5",
  itemTotal: "text-base font-extrabold text-slate-950",
  detailsGrid: "mb-7 grid grid-cols-1 gap-5 sm:gap-6 md:grid-cols-2",
  panel: "rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:rounded-3xl md:p-[26px] print:border print:border-[#ddd] print:shadow-none",
  panelHeader: "mb-[18px] flex items-center gap-2.5 border-b border-slate-100 pb-3",
  panelIcon: "text-lg leading-none",
  panelTitle: "m-0 text-base font-extrabold tracking-tight text-slate-950",
  deliveryList: "flex flex-col gap-3.5 text-sm",
  deliveryItem: "flex flex-col gap-0.5",
  dataLabel: "text-[11px] font-bold uppercase tracking-wider text-slate-500",
  dataValue: "font-semibold text-slate-800",
  dataBox: "mt-2 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-[13px] text-slate-600",
  paymentList: "flex flex-col gap-3",
  paymentRow: "flex items-center justify-between text-sm text-slate-500",
  discount: "text-green-600",
  divider: "my-1 h-px bg-slate-200",
  grandTotal: "text-lg font-extrabold text-slate-950",
  support: "mb-7 mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-5",
  supportText: "flex items-center gap-3",
  supportIcon: "text-[22px] leading-none",
  supportTitle: "mb-0.5 text-sm font-bold text-slate-950",
  supportCopy: "text-[13px] text-slate-500",
  supportLink: "text-[13px] font-semibold text-blue-600 no-underline hover:underline",
  bottomNav: "flex flex-wrap items-center justify-between gap-4 pt-2.5",
  backLink: "inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-[13px] font-semibold text-slate-600 no-underline transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600",
  continueLink: "inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2.5 text-[13px] font-semibold text-white no-underline shadow-md shadow-blue-600/20 transition hover:-translate-y-px hover:bg-blue-700 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600",
};

const getStatusPalette = (status) => {
  const palettes = {
    pending: ["border-blue-200 bg-blue-50 text-blue-800", "bg-blue-500 shadow-[0_0_0_2px_rgba(59,130,246,0.2)]"],
    processing: ["border-amber-200 bg-amber-100 text-amber-800", "bg-amber-500 shadow-[0_0_0_2px_rgba(245,158,11,0.2)]"],
    shipped: ["border-indigo-200 bg-indigo-100 text-indigo-800", "bg-indigo-500 shadow-[0_0_0_2px_rgba(99,102,241,0.2)]"],
    delivered: ["border-emerald-200 bg-emerald-50 text-emerald-800", "bg-emerald-500 shadow-[0_0_0_2px_rgba(16,185,129,0.2)]"],
    cancelled: ["border-rose-200 bg-rose-50 text-rose-700", "bg-rose-600 shadow-[0_0_0_2px_rgba(225,29,72,0.2)]"],
  };
  const key = typeof status === "string" ? status.toLowerCase() : "";
  return palettes[key] || palettes.delivered;
};

function OrderDetails() {
  const { id } = useParams();
  const { user } = useContext(AuthContext);
  const { orders, updateOrderStatus, cancelOrder } = useContext(OrderContext);
  const { cart, addToCart } = useContext(CartContext);
  const { products } = useContext(ProductContext);
  const { settings } = useContext(StoreSettingsContext);
  const [readdedItemId, setReaddedItemId] = useState(null);
  const [buyAgainFeedback, setBuyAgainFeedback] = useState(null);
  const [cancelError, setCancelError] = useState(null);
  const feedbackTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const order = orders
    ? orders.find(
      (item) =>
        item &&
        item.id != null &&
        String(item.id) === String(id) &&
        (isOrderOwnedByUser(item, user) || hasPermission(user, PERMISSIONS.VIEW_ORDERS))
    )
    : null;

  if (!order) {
      return (
        <div className={`order-details-print-page ${detailsStyles.page}`}>
          <section className={detailsStyles.notFound}>
            <div className={detailsStyles.notFoundIcon} aria-hidden="true">
              🔍
            </div>
            <h1 className={detailsStyles.notFoundTitle}>Order Not Found</h1>
            <p className={detailsStyles.notFoundText}>
              We couldn't locate the order you're looking for. It may have been
              removed or the link might be incorrect.
            </p>
            <Link to="/orders" className={detailsStyles.notFoundLink}>
              ← Back to My Orders
            </Link>
          </section>
        </div>
      );
    }

  const orderStatuses = ORDER_STATUSES.filter((status) => status !== "Cancelled");
  const currentOrderStatus =
    getKnownOrderStatus(order.status) ||
    (typeof order.status === "string" ? order.status : "Unknown");
  const nextOrderStatuses = getAvailableOrderStatusTransitions(order.status);

  const statusIcons = ["✓", "⚡", "🚚", "📦"];

  const currentStatusIndex = Math.max(
    0,
    orderStatuses.indexOf(currentOrderStatus)
  );

  const canManageOrderStatus = hasPermission(user, PERMISSIONS.MANAGE_ORDERS);

  const handleBuyAgain = (item) => {
    const result = executeBuyAgainItem(item, products, cart, addToCart, 1);
    setBuyAgainFeedback({
      type: result.type,
      message: result.message,
    });
    if (result.success) {
      setReaddedItemId(result.itemKey);
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
      feedbackTimerRef.current = setTimeout(() => {
        setReaddedItemId(null);
      }, 2000);
    } else {
      setReaddedItemId(null);
    }
  };

  const handleBuyAllAgain = () => {
    setReaddedItemId(null);
    const validItems = orderItems.items
      .filter((entry) => entry.valid)
      .map((entry) => entry.item);
    const result = executeBuyAgainOrder(validItems, products, cart, addToCart, {
      useOrderQuantities: true,
    });
    setBuyAgainFeedback({
      type: result.type,
      message: result.message,
    });
  };
  const handleStatusChange = (e) => {
    if (
      !hasPermission(user, PERMISSIONS.MANAGE_ORDERS) ||
      currentOrderStatus === "Cancelled"
    ) {
      return;
    }
    if (typeof updateOrderStatus === "function") {
      updateOrderStatus(order.id, e.target.value);
    }
  };

  const formatDate = (dateString) => {
    return formatStoreDate(dateString, settings, "Recently placed");
  };

  const formatTime = (dateString) => {
    if (!dateString) return "";
    try {
      const date = new Date(dateString);
      return date.toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      });
    } catch {
      return "";
    }
  };

  const handleCancelOrder = () => {
    if (currentOrderStatus !== "Pending") {
      return;
    }
    const confirmCancel = window.confirm("Are you sure you want to cancel this order?");
    if (confirmCancel) {
      const cancellation = cancelOrder(order.id);
      if (!cancellation?.success) {
        setCancelError(
          cancellation?.reason || "The order could not be cancelled."
        );
        return;
      }
      setCancelError(null);
    }
  };

  const shortId = order.id != null ? String(order.id).slice(0, 8).toUpperCase() : "N/A";
  const orderItems = normalizeOrderItems(order.items);
  const itemCount = orderItems.itemCount;

  return (
    <div className={`order-details-print-page ${detailsStyles.page}`}>
      <nav className={`order-details-print-hide ${detailsStyles.breadcrumb}`} aria-label="Breadcrumb">
        <Link to="/orders" className={detailsStyles.breadcrumbLink}>← My Orders</Link>
        <span className={detailsStyles.separator} aria-hidden="true">
          /
        </span>
        <span className={detailsStyles.current}>Order #{shortId}</span>
      </nav>

      {/* Hero Card */}
      <section className={`${detailsStyles.hero} order-details-print-surface`}>
        <div className={detailsStyles.heroHeader}>
          <div>
            <p className={detailsStyles.heroEyebrow}>Order Receipt</p>
            <h1 className={detailsStyles.heroTitle}>Order #{shortId}</h1>
            <p className={detailsStyles.timestamp}>
              Placed on {formatDate(order.date)}
              {formatTime(order.date) ? ` at ${formatTime(order.date)}` : ""}
            </p>
          </div>

          <div className={detailsStyles.heroActions}>
            <span
              className={`${detailsStyles.statusPill} ${getStatusPalette(order.status)[0]}`}
            >
              <span className={`${detailsStyles.dot} ${getStatusPalette(order.status)[1]}`} aria-hidden="true"></span>
              {order.status || "Pending"}
            </span>

            <Link
              to={`/orders/${order.id}/invoice`}
              className={detailsStyles.invoiceButton}
            >
              View Invoice
            </Link>

            <button
              type="button"
              className={detailsStyles.printButton}
              onClick={() => window.print()}
              title="Print Receipt"
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polyline points="6 9 6 2 18 2 18 9" />
                <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                <rect x="6" y="14" width="12" height="8" />
              </svg>
              Print Receipt
            </button>
          </div>
        </div>

        {currentOrderStatus === "Cancelled" ? (
          <div className={`${detailsStyles.cancelled} max-md:flex-col max-md:items-start max-md:gap-3.5 max-md:p-[18px_20px]`}>
            <div className={detailsStyles.cancelledIcon} aria-hidden="true">
              ✕
            </div>
            <div className={detailsStyles.cancelledContent}>
              <h3 className={detailsStyles.cancelledTitle}>Order Cancelled</h3>
              <p className={detailsStyles.cancelledText}>
                This order was cancelled and will not be processed or delivered.
              </p>
              <div className={detailsStyles.cancelledNotes}>
                <span className={detailsStyles.cancelledNote}>
                  <span className={detailsStyles.noteBullet}>✓</span> No payment was charged
                </span>
                <span className={detailsStyles.cancelledNote}>
                  <span className={detailsStyles.noteBullet}>✓</span> Items released back to store
                </span>
              </div>
            </div>
            <Link to="/products" className={`${detailsStyles.cancelledLink} max-md:w-full max-md:justify-center`}>
              Browse Other Products →
            </Link>
          </div>
        ) : (
          <div className={detailsStyles.stepperWrap}>
            <p className={detailsStyles.stepperTitle}>Delivery Status</p>

            <div className={detailsStyles.stepper}>
              <div className={detailsStyles.progressTrack}>
                <div
                  className="h-full bg-emerald-500 transition-[width] duration-300"
                  style={{
                    width: `${(currentStatusIndex / (orderStatuses.length - 1)) * 100
                      }%`,
                  }}
                ></div>
              </div>

              {orderStatuses.map((status, index) => (
                <div
                  key={status}
                  className={detailsStyles.step}
                >
                  <div
                    className={`${detailsStyles.stepIcon} ${
                      index < currentStatusIndex
                        ? "border-emerald-500 bg-emerald-500 text-white shadow-[0_0_0_4px_rgba(16,185,129,0.15)]"
                        : index === currentStatusIndex
                          ? "border-blue-600 bg-blue-50 text-blue-600 shadow-[0_0_0_4px_rgba(37,99,235,0.15)]"
                          : "border-slate-300 bg-white text-slate-500"
                    }`}
                  >
                    {index < currentStatusIndex ? "✓" : statusIcons[index]}
                  </div>

                  <span className={`${detailsStyles.stepLabel} ${index < currentStatusIndex ? "font-bold text-slate-950" : index === currentStatusIndex ? "font-bold text-blue-600" : "font-semibold"}`}>{status}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {currentOrderStatus !== "Cancelled" && (
          <div className={detailsStyles.statusUpdate}>
            <div className={detailsStyles.statusLabelWrap}>
              <span className={detailsStyles.statusIcon} aria-hidden="true">
                ⚙️
              </span>
              <div>
                {canManageOrderStatus ? (
                  <>
                    <label className="block cursor-pointer text-[13px] font-bold text-slate-800" htmlFor="orderStatus">Order Status Tracking</label>
                    <span className={detailsStyles.statusHint}>
                      Update status milestone in real-time
                    </span>
                  </>
                ) : (
                  <>
                    <span className="block text-[13px] font-bold text-slate-800">
                      Order Status Tracking
                    </span>
                    <span className={detailsStyles.statusHint}>
                      Current status: {order.status || "Pending"} (managed by store staff)
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className={detailsStyles.selectWrap}>
              {canManageOrderStatus && nextOrderStatuses.length > 0 ? (
                <select
                  id="orderStatus"
                  className={detailsStyles.select}
                  value={currentOrderStatus}
                  onChange={handleStatusChange}
                >
                  <option value={currentOrderStatus}>{currentOrderStatus}</option>
                  {nextOrderStatuses.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              ) : (
                <span
                  className={`${detailsStyles.statusPill} ${getStatusPalette(currentOrderStatus)[0]}`}
                >
                  <span className={`${detailsStyles.dot} ${getStatusPalette(currentOrderStatus)[1]}`} aria-hidden="true"></span>
                  {currentOrderStatus}
                </span>
              )}

              {currentOrderStatus === "Pending" && (
                <button
                  type="button"
                  className={detailsStyles.cancelButton}
                  onClick={handleCancelOrder}
                  title="Cancel this order"
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <line x1="15" y1="9" x2="9" y2="15" />
                    <line x1="9" y1="9" x2="15" y2="15" />
                  </svg>
                  Cancel Order
                </button>
              )}
            </div>
            {cancelError && (
              <p className={detailsStyles.cancelError} role="alert">
                {cancelError}
              </p>
            )}
          </div>
        )}
      </section>

      {/* Purchased Products Card */}
      <section className={`${detailsStyles.card} order-details-print-surface`}>
        <div className={detailsStyles.cardTitleRow}>
          <h2 className={detailsStyles.cardTitle}>Purchased Products</h2>
          <div className={detailsStyles.cardActions}>
            <span className={detailsStyles.cardCount}>
              {itemCount == null
                ? orderItems.hasUnavailableItems
                  ? "Item details unavailable"
                  : "Item count unavailable"
                : `${itemCount} ${itemCount === 1 ? "item" : "items"}`}
            </span>
            {orderItems.items.filter((entry) => entry.valid).length > 1 && (
              <button
                type="button"
                className={detailsStyles.buyAgain}
                onClick={handleBuyAllAgain}
              >
                Buy All Again
              </button>
            )}
          </div>
        </div>

        {buyAgainFeedback && (
          <div
            className={`${detailsStyles.feedback} ${
              buyAgainFeedback.type === "error"
                ? "border border-red-200 bg-red-50 text-red-700"
                : buyAgainFeedback.type === "warning"
                  ? "border border-amber-200 bg-amber-50 text-amber-800"
                  : "border border-emerald-200 bg-emerald-50 text-emerald-800"
            }`}
            role={buyAgainFeedback.type === "error" ? "alert" : "status"}
          >
            {buyAgainFeedback.message}
          </div>
        )}

        <div className={detailsStyles.items}>
          {orderItems.items.map((entry) => {
              if (!entry.valid) {
                return (
                  <p className={detailsStyles.unavailable} key={entry.key}>
                    Item details unavailable
                  </p>
                );
              }
              const item = entry.item;
              const itemRowKey = entry.key;
              const hasVariantInfo =
                item.selectedVariant || item.size || item.color;

              return (
                <div className={`group ${detailsStyles.item}`} key={itemRowKey}>
                  {item.id != null ? (
                    <Link
                      to={`/products/${item.id}`}
                      className={detailsStyles.image}
                    >
                      <ProductImage className={detailsStyles.imageContent} src={item.image} alt={item.name} loading="lazy" />
                    </Link>
                  ) : (
                    <div className={detailsStyles.image}>
                      <ProductImage className={detailsStyles.imageContent} src={item.image} alt={item.name} loading="lazy" />
                    </div>
                  )}

                  <div className={detailsStyles.itemInfo}>
                    {item.id != null ? (
                      <Link
                        to={`/products/${item.id}`}
                        className={detailsStyles.itemName}
                      >
                        {item.name}
                      </Link>
                    ) : (
                      <span className={detailsStyles.itemName}>{item.name}</span>
                    )}
                    {item.category && (
                      <span className={detailsStyles.category}>
                        {item.category}
                      </span>
                    )}
                    {hasVariantInfo && (
                      <div className="flex flex-wrap gap-2">
                        {(item.selectedVariant?.size || item.size) && (
                          <span className="order-variant-pill">
                            Size: <strong>{item.selectedVariant?.size || item.size}</strong>
                          </span>
                        )}
                        {(item.selectedVariant?.color || item.color) && (
                          <span className="order-variant-pill">
                            Color: <strong>{item.selectedVariant?.color || item.color}</strong>
                          </span>
                        )}
                      </div>
                    )}
                    <p className={detailsStyles.unitPrice}>
                      Qty: {item.quantity || 1} ×{" "}
                      {formatStoreCurrency(item.price, settings)}
                    </p>
                  </div>

                  <div className={detailsStyles.itemActions}>
                    <span className={detailsStyles.itemTotal}>
                      {formatStoreCurrency(item.price * item.quantity, settings)}
                    </span>
                    {item.id != null && <button
                      type="button"
                      className={`${detailsStyles.buyAgain} ${
                        readdedItemId === itemRowKey
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700"
                          : ""
                      }`}
                      onClick={() => handleBuyAgain(item)}
                    >
                      {readdedItemId === itemRowKey ? (
                        <>
                          <span>✓</span> Added
                        </>
                      ) : (
                        <>
                          <svg
                            width="14"
                            height="14"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <circle cx="9" cy="21" r="1" />
                            <circle cx="20" cy="21" r="1" />
                            <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
                          </svg>
                          Buy Again
                        </>
                      )}
                    </button>}
                  </div>
                </div>
              );
            })}
        </div>
      </section>

      {/* Two Column Grid for Logistics & Financials */}
      <div className={detailsStyles.detailsGrid}>
        <section className={`${detailsStyles.panel} order-details-print-surface`}>
          <div className={detailsStyles.panelHeader}>
            <span className={detailsStyles.panelIcon} aria-hidden="true">
              📍
            </span>
            <h3 className={detailsStyles.panelTitle}>Delivery Information</h3>
          </div>

          {order.customer ? (
            <div className={detailsStyles.deliveryList}>
              <div className={detailsStyles.deliveryItem}>
                <span className={detailsStyles.dataLabel}>Recipient Name</span>
                <span className={detailsStyles.dataValue}>
                  {order.customer.fullName}
                </span>
              </div>

              {order.customer.address && (
                <div className={detailsStyles.deliveryItem}>
                  <span className={detailsStyles.dataLabel}>Shipping Address</span>
                  <span className={detailsStyles.dataValue}>
                    {order.customer.address}
                  </span>
                </div>
              )}

              {order.customer.city && (
                <div className={detailsStyles.deliveryItem}>
                  <span className={detailsStyles.dataLabel}>City</span>
                  <span className={detailsStyles.dataValue}>
                    {order.customer.city}
                  </span>
                </div>
              )}

              {order.customer.phone && (
                <div className={detailsStyles.deliveryItem}>
                  <span className={detailsStyles.dataLabel}>Phone Number</span>
                  <span className={detailsStyles.dataValue}>
                    {order.customer.phone}
                  </span>
                </div>
              )}

              {order.customer.email && (
                <div className={detailsStyles.deliveryItem}>
                  <span className={detailsStyles.dataLabel}>Email Address</span>
                  <span className={detailsStyles.dataValue}>
                    {order.customer.email}
                  </span>
                </div>
              )}

              <div className={detailsStyles.dataBox}>
                <span>🚚</span>
                <span>Standard Doorstep Delivery (2-3 Business Days)</span>
              </div>
            </div>
          ) : (
            <p className="text-sm italic text-slate-500">No delivery info available</p>
          )}
        </section>

        <section className={`${detailsStyles.panel} order-details-print-surface`}>
          <div className={detailsStyles.panelHeader}>
            <span className={detailsStyles.panelIcon} aria-hidden="true">
              🧾
            </span>
            <h3 className={detailsStyles.panelTitle}>Payment Summary</h3>
          </div>

          <div className={detailsStyles.paymentList}>
            <div className={detailsStyles.paymentRow}>
              <span>Subtotal</span>
              <span>
                {isValidOrderMoney(order.subtotal)
                  ? formatStoreCurrency(Number(order.subtotal), settings)
                  : !orderItems.hasUnavailableItems && isValidOrderMoney(order.total)
                    ? formatStoreCurrency(Number(order.total), settings)
                    : "Subtotal unavailable"}
              </span>
            </div>

            <div className={detailsStyles.paymentRow}>
              <span>Shipping Fee</span>
              <span>
                {!isValidOrderMoney(order.shippingFee)
                  ? orderItems.hasUnavailableItems
                    ? "Unavailable"
                    : "Free"
                  : Number(order.shippingFee) === 0
                    ? "Free"
                    : formatStoreCurrency(Number(order.shippingFee), settings)}
              </span>
            </div>

            {isValidOrderMoney(order.discountAmount) &&
              Number(order.discountAmount) > 0 && (
              <div className={`${detailsStyles.paymentRow} ${detailsStyles.discount}`}>
                <span>
                  Discount {order.couponCode ? `(${order.couponCode})` : ""}
                </span>
                <span>
                  -{formatStoreCurrency(Number(order.discountAmount), settings)}
                </span>
              </div>
            )}

            <div className={detailsStyles.divider}></div>

            <div className={`${detailsStyles.paymentRow} ${detailsStyles.grandTotal}`}>
              <span>Total Amount</span>
              <span>
                {isValidOrderMoney(order.total)
                  ? formatStoreCurrency(Number(order.total), settings)
                  : "Total unavailable"}
              </span>
            </div>

            <div className={detailsStyles.dataBox}>
              <span>💵</span>
              <span>Payment Method: Cash on Delivery (COD)</span>
            </div>
          </div>
        </section>
      </div>

      {/* Support Banner */}
      <aside className={`order-details-print-hide ${detailsStyles.support}`}>
        <div className={detailsStyles.supportText}>
          <span className={detailsStyles.supportIcon} aria-hidden="true">
            💬
          </span>
          <div>
            <h4 className={detailsStyles.supportTitle}>Need help with this order?</h4>
            <p className={detailsStyles.supportCopy}>
              Have questions regarding delivery, returns, or product details?
            </p>
          </div>
        </div>
        <Link to="/products" className={detailsStyles.supportLink}>
          Explore FAQs & Support →
        </Link>
      </aside>

      {/* Bottom Navigation */}
      <footer className={`order-details-print-hide ${detailsStyles.bottomNav} max-md:flex-col-reverse max-md:items-stretch`}>
        <Link to="/orders" className={`${detailsStyles.backLink} max-md:justify-center`}>
          ← Back to All Orders
        </Link>
        <Link to="/products" className={`${detailsStyles.continueLink} max-md:justify-center`}>
          Continue Shopping
        </Link>
      </footer>
    </div>
  );
}

export default OrderDetails;
