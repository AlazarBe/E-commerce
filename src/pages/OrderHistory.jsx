import { useContext, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { OrderContext } from "../contexts/orderContext";
import { CartContext } from "../contexts/cartContext";
import { AuthContext } from "../contexts/authContext";
import { ProductContext } from "../contexts/productContext";
import { StoreSettingsContext } from "../contexts/storeSettingsContext";
import ProductImage from "../components/ProductImage";
import { formatStoreCurrency, formatStoreDate } from "../utils/storeSettingsUtils";
import { hasPermission, PERMISSIONS } from "../utils/rolePermissions";
import { isOrderOwnedByUser } from "../utils/customerUtils";
import { getOrderPaymentMeta } from "../utils/invoiceUtils";
import {
  isValidOrderMoney,
  normalizeOrderItems,
} from "../utils/orderItemUtils";
import {
  executeBuyAgainItem,
  executeBuyAgainOrder,
} from "../utils/buyAgainUtils";

const historyStyles = {
  page: "mx-auto min-h-[70vh] w-full max-w-[1080px] px-4 py-[30px] pb-[60px] text-slate-900 md:px-6 md:py-11 md:pb-20",
  header: "mb-6 flex flex-col items-start justify-between gap-4 border-b border-slate-200 pb-6 md:mb-9 md:flex-row md:items-end md:gap-6",
  eyebrow: "mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-blue-600",
  title: "text-[28px] font-extrabold leading-tight tracking-tight text-slate-950 md:text-[32px] lg:text-[38px] max-sm:text-[26px]",
  description: "mt-2 text-[15px] leading-relaxed text-slate-500",
  count: "inline-flex shrink-0 items-center rounded-full border border-blue-100 bg-blue-50 px-4 py-2 text-[13px] font-bold tracking-wide text-blue-800",
  empty: "mt-2 rounded-2xl border border-slate-200 bg-white px-4 py-[50px] text-center shadow-sm sm:px-6 md:py-[72px]",
  emptyIcon: "mb-5 inline-block text-[52px] leading-none",
  emptyTitle: "mb-2 text-2xl font-extrabold tracking-tight text-slate-950",
  emptyText: "mx-auto mb-7 max-w-[460px] text-[15px] leading-relaxed text-slate-500",
  primaryLink: "inline-flex items-center rounded-xl bg-blue-600 px-7 py-3 text-sm font-semibold text-white no-underline shadow-md shadow-blue-600/20 transition hover:-translate-y-px hover:bg-blue-700 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600",
  list: "flex flex-col gap-7",
  card: "overflow-hidden rounded-[18px] border border-slate-200 bg-white shadow-sm transition hover:border-slate-300 hover:shadow-md",
  cardHeader: "flex flex-col items-start justify-between gap-3.5 border-b border-slate-200 bg-slate-50 px-[18px] py-4 md:flex-row md:items-center md:gap-4 md:px-6 md:py-[18px]",
  headerMeta: "flex w-full flex-wrap items-center justify-between gap-5 md:w-auto md:justify-start md:gap-8",
  metaLabel: "mb-0.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500",
  orderId: "m-0 text-[15px] font-extrabold tracking-tight text-slate-950",
  date: "block text-sm font-semibold text-slate-700",
  total: "block text-base font-extrabold tracking-tight text-slate-950",
  headerStatus: "flex w-full items-center justify-between gap-3 md:w-auto",
  itemSummary: "rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-500",
  orderLink: "inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-blue-600 no-underline transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600",
  cardBody: "p-[18px] md:p-6",
  sectionHeading: "mb-3.5 text-xs font-bold uppercase tracking-wider text-slate-500",
  feedback: "mb-3 rounded-lg px-3.5 py-2.5 text-[13px] font-medium leading-relaxed",
  items: "flex flex-col gap-3",
  unavailable: "text-sm text-slate-500",
  item: "flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/50 p-3 transition hover:border-slate-200 hover:bg-slate-50 max-md:flex-wrap md:gap-[18px] md:px-4",
  image: "product-image-surface block h-[68px] w-[68px] shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white max-[480px]:h-14 max-[480px]:w-14",
  imageContent: "h-full w-full object-cover transition duration-300 group-hover:scale-105",
  itemDetails: "min-w-0 flex-1",
  itemName: "mb-1 block truncate text-[15px] font-semibold text-slate-800 no-underline transition hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600",
  category: "mb-1 inline-block text-[11px] font-bold uppercase tracking-wide text-slate-500",
  variant: "flex flex-wrap gap-1.5",
  quantity: "m-0 text-[13px] font-medium text-slate-500",
  itemRight: "flex shrink-0 flex-col items-end gap-2 max-md:w-full max-md:flex-row max-md:items-center max-md:justify-between max-md:border-t max-md:border-dashed max-md:border-slate-200 max-md:pt-2",
  lineTotal: "text-[15px] font-extrabold text-slate-950",
  buyAgain: "inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-blue-100 bg-white px-3 py-1.5 text-xs font-semibold text-blue-600 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600",
  secondaryButton: "inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 no-underline transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600",
  added: "border-emerald-200 bg-emerald-50 text-emerald-700 hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700",
  infoGrid: "mt-6 grid grid-cols-1 gap-4 border-t border-slate-100 pt-6 md:grid-cols-2 md:gap-5",
  infoCard: "rounded-2xl border border-slate-200 bg-slate-50 p-4 md:px-5 md:py-[18px]",
  infoHeader: "mb-3 flex items-center gap-2 border-b border-slate-200/70 pb-2.5",
  infoIcon: "text-base leading-none",
  infoTitle: "m-0 text-xs font-bold uppercase tracking-wider text-slate-600",
  infoContent: "text-[13px] leading-relaxed text-slate-700",
  customerName: "mb-1 font-bold text-slate-950",
  customerAddress: "mb-1 text-slate-600",
  contacts: "mt-2.5 flex flex-col gap-1 border-t border-dashed border-slate-200 pt-2 text-xs text-slate-500",
  emptyInfo: "m-0 text-slate-500 italic",
  breakdown: "flex flex-col gap-2",
  priceRow: "flex items-center justify-between text-[13px] text-slate-500",
  discount: "text-green-600",
  divider: "my-1 h-px bg-slate-200",
  grandTotal: "text-[15px] font-extrabold text-slate-950",
  footer: "flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/60 px-5 py-3.5",
  note: "text-xs font-medium text-slate-500",
  footerActions: "flex flex-wrap items-center gap-3",
  actionLink: "text-[13px] font-semibold text-blue-600 no-underline transition hover:text-blue-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600",
};

const getOrderStatusStyles = (status) => {
  const styles = {
    pending: "border-blue-200 bg-blue-50 text-blue-800",
    processing: "border-amber-200 bg-amber-50 text-amber-800",
    shipped: "border-indigo-200 bg-indigo-50 text-indigo-800",
    delivered: "border-emerald-200 bg-emerald-50 text-emerald-800",
    cancelled: "border-rose-200 bg-rose-50 text-rose-700",
  };
  const dots = {
    pending: "bg-blue-500 shadow-[0_0_0_2px_rgba(59,130,246,0.2)]",
    processing: "bg-amber-500 shadow-[0_0_0_2px_rgba(245,158,11,0.2)]",
    shipped: "bg-indigo-500 shadow-[0_0_0_2px_rgba(99,102,241,0.2)]",
    delivered: "bg-emerald-500 shadow-[0_0_0_2px_rgba(16,185,129,0.2)]",
    cancelled: "bg-rose-600 shadow-[0_0_0_2px_rgba(225,29,72,0.2)]",
  };
  const key = typeof status === "string" ? status.toLowerCase() : "";
  return {
    badge: styles[key] || styles.delivered,
    dot: dots[key] || dots.delivered,
  };
};

function OrderHistory() {
  const { orders } = useContext(OrderContext);
  const { cart, addToCart } = useContext(CartContext);
  const { user } = useContext(AuthContext);
  const { products } = useContext(ProductContext);
  const { settings } = useContext(StoreSettingsContext);
  const [readdedItemId, setReaddedItemId] = useState(null);
  const [buyAgainFeedback, setBuyAgainFeedback] = useState(null);
  const feedbackTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const userOrders = orders.filter(
    (order) =>
      isOrderOwnedByUser(order, user) || hasPermission(user, PERMISSIONS.VIEW_ORDERS)
  );

  const scheduleReaddedClear = () => {
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = setTimeout(() => {
      setReaddedItemId(null);
    }, 2000);
  };

  const handleBuyAgain = (item, orderId) => {
    const result = executeBuyAgainItem(item, products, cart, addToCart, 1);
    setBuyAgainFeedback({
      orderId,
      type: result.type,
      message: result.message,
    });
    if (result.success) {
      setReaddedItemId(`${orderId}:${result.itemKey}`);
      scheduleReaddedClear();
    } else {
      setReaddedItemId(null);
    }
  };

  const handleBuyAllAgain = (order) => {
    setReaddedItemId(null);
    const orderItems = normalizeOrderItems(order?.items).items
      .filter((entry) => entry.valid)
      .map((entry) => entry.item);
    const result = executeBuyAgainOrder(orderItems, products, cart, addToCart, {
      useOrderQuantities: true,
    });
    setBuyAgainFeedback({
      orderId: order.id,
      type: result.type,
      message: result.message,
    });
  };

  const formatDate = (dateString) => {
    return formatStoreDate(dateString, settings, "Recently placed");
  };

  return (
    <div className={historyStyles.page}>
      <header className={historyStyles.header}>
        <div>
          <p className={historyStyles.eyebrow}>Your Account</p>
          <h1 className={historyStyles.title}>My Orders</h1>
          <p className={historyStyles.description}>
            Review past orders, check delivery details, and reorder favorites.
          </p>
        </div>
        <span className={historyStyles.count}>
          {userOrders.length} {userOrders.length === 1 ? "order placed" : "orders placed"}
        </span>
      </header>

      {!userOrders || userOrders.length === 0 ? (
        <section className={historyStyles.empty} aria-labelledby="empty-orders-title">
          <div className={historyStyles.emptyIcon} aria-hidden="true">
            📦
          </div>
          <h2 id="empty-orders-title" className={historyStyles.emptyTitle}>No orders placed yet</h2>
          <p className={historyStyles.emptyText}>
            When you complete a purchase, your order history, delivery details,
            and receipts will be displayed right here.
          </p>
          <Link to="/products" className={historyStyles.primaryLink}>
            Explore Products
          </Link>
        </section>
      ) : (
        <div className={historyStyles.list}>
          {userOrders.map((order) => {
            const paymentMeta = getOrderPaymentMeta(order);
            const orderItems = normalizeOrderItems(order.items);
            const itemCount = orderItems.itemCount;

            const shortId = order.id != null
              ? String(order.id).slice(0, 8).toUpperCase()
              : "N/A";

            return (
              <article className={historyStyles.card} key={order.id}>
                <header className={historyStyles.cardHeader}>
                  <div className={historyStyles.headerMeta}>
                    <div>
                      <span className={historyStyles.metaLabel}>Order</span>
                      <h2 className={historyStyles.orderId}>#{shortId}</h2>
                    </div>
                    <div>
                      <span className={historyStyles.metaLabel}>Date Placed</span>
                      <time className={historyStyles.date}>
                        {formatDate(order.date)}
                      </time>
                    </div>
                    <div>
                      <span className={historyStyles.metaLabel}>Total Amount</span>
                      <span className={historyStyles.total}>
                        {isValidOrderMoney(order.total)
                          ? formatStoreCurrency(Number(order.total), settings)
                          : "Total unavailable"}
                      </span>
                    </div>
                  </div>

                  <div className={historyStyles.headerStatus}>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold capitalize ${getOrderStatusStyles(order.status).badge}`}
                    >
                      <span className={`inline-block h-[7px] w-[7px] rounded-full ${getOrderStatusStyles(order.status).dot}`}></span>
                      {order.status || "Pending"}
                    </span>
                    <span className={historyStyles.itemSummary}>
                      {itemCount == null
                        ? orderItems.hasUnavailableItems
                          ? "Item details unavailable"
                          : "Item count unavailable"
                        : `${itemCount} ${itemCount === 1 ? "item" : "items"}`}
                    </span>
                    <Link
                      to={`/orders/${order.id}`}
                      className={historyStyles.orderLink}
                      title="View order details"
                    >
                      Details →
                    </Link>
                  </div>
                </header>

                <div className={historyStyles.cardBody}>
                  <div>
                    <h3 className={historyStyles.sectionHeading}>Purchased Items</h3>
                    {buyAgainFeedback && buyAgainFeedback.orderId === order.id && (
                      <div
                        role={buyAgainFeedback.type === "error" ? "alert" : "status"}
                        className={`${historyStyles.feedback} ${
                          buyAgainFeedback.type === "error"
                            ? "border border-red-200 bg-red-50 text-red-700"
                            : buyAgainFeedback.type === "warning"
                              ? "border border-amber-200 bg-amber-50 text-amber-800"
                              : "border border-emerald-200 bg-emerald-50 text-emerald-800"
                        }`}
                      >
                        {buyAgainFeedback.message}
                      </div>
                    )}
                    <div className={historyStyles.items}>
                      {orderItems.items.map((entry) => {
                          if (!entry.valid) {
                            return (
                              <p className={historyStyles.unavailable} key={entry.key}>
                                Item details unavailable
                              </p>
                            );
                          }
                          const item = entry.item;
                          const itemRowKey = entry.key;
                          const scopedReaddKey = `${order.id}:${itemRowKey}`;
                          const hasVariantInfo =
                            item.selectedVariant || item.size || item.color;

                          return (
                            <div className={`group ${historyStyles.item}`} key={itemRowKey}>
                              {item.id != null ? (
                                <Link
                                  to={`/products/${item.id}`}
                                  className={historyStyles.image}
                                >
                                  <ProductImage
                                    src={item.image}
                                    alt={item.name}
                                    className={historyStyles.imageContent}
                                    loading="lazy"
                                  />
                                </Link>
                              ) : (
                                <div className={historyStyles.image}>
                                  <ProductImage
                                    src={item.image}
                                    alt={item.name}
                                    className={historyStyles.imageContent}
                                    loading="lazy"
                                  />
                                </div>
                              )}

                              <div className={historyStyles.itemDetails}>
                                {item.id != null ? (
                                  <Link
                                    to={`/products/${item.id}`}
                                    className={historyStyles.itemName}
                                  >
                                    {item.name}
                                  </Link>
                                ) : (
                                  <span className={historyStyles.itemName}>{item.name}</span>
                                )}
                                {item.category && (
                                  <span className={historyStyles.category}>
                                    {item.category}
                                  </span>
                                )}
                                {hasVariantInfo && (
                                  <div className={historyStyles.variant}>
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
                                <p className={historyStyles.quantity}>
                                  Qty: {item.quantity || 1} ×{" "}
                                  {formatStoreCurrency(item.price, settings)}
                                </p>
                              </div>

                              <div className={historyStyles.itemRight}>
                                <span className={historyStyles.lineTotal}>
                                  {formatStoreCurrency(item.price * item.quantity, settings)}
                                </span>
                                {item.id != null && <button
                                  type="button"
                                  className={`${historyStyles.buyAgain} ${
                                    readdedItemId === scopedReaddKey ? historyStyles.added : ""
                                  }`}
                                  onClick={() => handleBuyAgain(item, order.id)}
                                >
                                  {readdedItemId === scopedReaddKey ? (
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
                  </div>

                  <div className={historyStyles.infoGrid}>
                    <div className={historyStyles.infoCard}>
                      <div className={historyStyles.infoHeader}>
                        <span className={historyStyles.infoIcon} aria-hidden="true">
                          📍
                        </span>
                        <h4 className={historyStyles.infoTitle}>Delivery Address</h4>
                      </div>
                      {order.customer ? (
                        <div className={historyStyles.infoContent}>
                          <p className={historyStyles.customerName}>
                            {order.customer.fullName}
                          </p>
                          {order.customer.address && (
                            <p className={historyStyles.customerAddress}>
                              {order.customer.address}
                            </p>
                          )}
                          {order.customer.city && (
                            <p className={historyStyles.customerAddress}>
                              {order.customer.city}
                            </p>
                          )}
                          <div className={historyStyles.contacts}>
                            {order.customer.phone && (
                              <span>📞 {order.customer.phone}</span>
                            )}
                            {order.customer.email && (
                              <span>✉️ {order.customer.email}</span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <p className={historyStyles.emptyInfo}>No delivery info</p>
                      )}
                    </div>

                    <div className={historyStyles.infoCard}>
                      <div className={historyStyles.infoHeader}>
                        <span className={historyStyles.infoIcon} aria-hidden="true">
                          🧾
                        </span>
                        <h4 className={historyStyles.infoTitle}>Payment Summary</h4>
                      </div>
                      <div className={historyStyles.breakdown}>
                        <div className={historyStyles.priceRow}>
                          <span>Subtotal</span>
                          <span>
                            {isValidOrderMoney(order.subtotal)
                              ? formatStoreCurrency(Number(order.subtotal), settings)
                              : !orderItems.hasUnavailableItems &&
                                  isValidOrderMoney(order.total)
                                ? formatStoreCurrency(Number(order.total), settings)
                                : "Subtotal unavailable"}
                          </span>
                        </div>
                        <div className={historyStyles.priceRow}>
                          <span>Delivery Fee</span>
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
                          <div className={`${historyStyles.priceRow} ${historyStyles.discount}`}>
                            <span>
                              Discount{" "}
                              {order.couponCode ? `(${order.couponCode})` : ""}
                            </span>
                            <span>
                              -{formatStoreCurrency(Number(order.discountAmount), settings)}
                            </span>
                          </div>
                        )}
                        <div className={historyStyles.divider}></div>
                        <div className={`${historyStyles.priceRow} ${historyStyles.grandTotal}`}>
                          <span>Total Amount</span>
                          <span>
                            {isValidOrderMoney(order.total)
                              ? formatStoreCurrency(Number(order.total), settings)
                              : "Total unavailable"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <footer className={historyStyles.footer}>
                  <div>
                    <span className={historyStyles.note}>
                      Payment method: {paymentMeta.paymentMethod} ·{" "}
                      {paymentMeta.paymentStatusLabel}
                    </span>
                  </div>
                  <div className={historyStyles.footerActions}>
                    {orderItems.items.filter((entry) => entry.valid).length > 1 && (
                      <button
                        type="button"
                        className={historyStyles.buyAgain}
                        onClick={() => handleBuyAllAgain(order)}
                      >
                        Buy All Again
                      </button>
                    )}
                    <Link
                      to={`/orders/${order.id}/invoice`}
                      className={historyStyles.secondaryButton}
                    >
                      View Invoice
                    </Link>
                    <Link
                      to={`/orders/${order.id}`}
                      className={historyStyles.secondaryButton}
                    >
                      View Details →
                    </Link>
                    <Link to="/products" className={historyStyles.actionLink}>
                      Browse More Products
                    </Link>
                  </div>
                </footer>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default OrderHistory;
