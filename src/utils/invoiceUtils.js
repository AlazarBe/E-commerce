import {
  DEFAULT_STORE_SETTINGS,
  formatStoreAddress,
  formatStoreCurrency,
} from "./storeSettingsUtils.js";
import { hasPermission, PERMISSIONS } from "./rolePermissions.js";
import { isOrderOwnedByUser } from "./customerUtils.js";
import {
  isValidOrderMoney,
  normalizeOrderItems,
} from "./orderItemUtils.js";

export const STORE_INFO = {
  name: DEFAULT_STORE_SETTINGS.storeName,
  tagline: DEFAULT_STORE_SETTINGS.storeDescription,
  address: formatStoreAddress(DEFAULT_STORE_SETTINGS),
  email: DEFAULT_STORE_SETTINGS.storeEmail,
  phone: DEFAULT_STORE_SETTINGS.storePhone,
  currency: DEFAULT_STORE_SETTINGS.currencySymbol,
};

/**
 * Builds invoice-ready store info object from dynamic store settings.
 *
 * @param {Object} [settings]
 * @returns {{
 *   name: string,
 *   tagline: string,
 *   logo: string,
 *   address: string,
 *   email: string,
 *   phone: string,
 *   currency: string,
 *   invoicePrefix: string,
 *   invoiceFooter: string,
 *   showStoreInfoOnInvoice: boolean,
 *   taxPercentage: number
 * }}
 */
export const buildInvoiceStoreInfo = (settings = DEFAULT_STORE_SETTINGS) => {
  const s = settings || DEFAULT_STORE_SETTINGS;
  return {
    name: s.storeName || STORE_INFO.name,
    tagline: s.storeDescription || "",
    logo: s.storeLogo || "",
    address: formatStoreAddress(s) || STORE_INFO.address,
    email: s.storeEmail || STORE_INFO.email,
    phone: s.storePhone || STORE_INFO.phone,
    currency: s.currencySymbol || STORE_INFO.currency,
    invoicePrefix: (s.invoicePrefix || "INV").trim().toUpperCase(),
    invoiceFooter: s.invoiceFooter || "",
    showStoreInfoOnInvoice:
      s.showStoreInfoOnInvoice === undefined ? true : Boolean(s.showStoreInfoOnInvoice),
    taxPercentage: Number(s.taxPercentage) || 0,
  };
};

/**
 * Computes a deterministic 8-character uppercase hex hash for stable invoice IDs.
 *
 * @param {string} input
 * @returns {string}
 */
const hashOrderId = (input) => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).toUpperCase().padStart(8, "0");
};

/**
 * Formats an order date into YYYYMMDD for deterministic invoice numbering.
 *
 * @param {string|undefined} dateString
 * @returns {string}
 */
const formatInvoiceDateCode = (dateString) => {
  if (!dateString) return "00000000";
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return "00000000";
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}${month}${day}`;
};

/**
 * Returns a stable, unique invoice number for an order.
 * Uses the persisted `order.invoiceNumber` when present, or deterministically
 * derives one from `prefix`, `order.date`, and `order.id` for legacy/new orders.
 *
 * @param {Object} order
 * @param {string} [prefix]
 * @returns {string}
 */
export const getInvoiceNumber = (order, prefix = DEFAULT_STORE_SETTINGS.invoicePrefix) => {
  const cleanPrefix =
    typeof prefix === "string" && prefix.trim()
      ? prefix.trim().toUpperCase()
      : "INV";

  if (!order) return `${cleanPrefix}-00000000-00000000`;
  if (
    typeof order.invoiceNumber === "string" &&
    order.invoiceNumber.trim().length > 0
  ) {
    return order.invoiceNumber.trim();
  }
  const dateCode = formatInvoiceDateCode(order.date);
  const idCode = order.id != null ? hashOrderId(String(order.id)) : "00000000";
  return `${cleanPrefix}-${dateCode}-${idCode}`;
};

/**
 * Determines whether an order has verified payment confirmation data and
 * distinguishes an unpaid invoice from a confirmed payment receipt.
 *
 * @param {Object} order
 * @returns {{
 *   isPaid: boolean,
 *   documentType: "Invoice"|"Receipt",
 *   documentTitle: string,
 *   paymentStatusLabel: string,
 *   paymentMethod: string,
 *   notice: string
 * }}
 */
export const getOrderPaymentMeta = (order) => {
  const status = order?.status || "Pending";
  const isCancelled = status === "Cancelled";

  const hasConfirmedPayment =
    !isCancelled &&
    Boolean(
      order?.paymentStatus === "paid" ||
        order?.isPaid === true ||
        order?.paymentConfirmedAt ||
        (order?.payment?.confirmed && order?.payment?.transactionId)
    );

  const paymentMethod =
    typeof order?.paymentMethod === "string" && order.paymentMethod.trim()
      ? order.paymentMethod.trim()
      : "Not recorded";

  if (isCancelled) {
    return {
      isPaid: false,
      documentType: "Invoice",
      documentTitle: "Order Invoice (Cancelled)",
      paymentStatusLabel: "Cancelled — No Charge",
      paymentMethod,
      notice:
        "This order was cancelled. No payment was collected and this invoice is void.",
    };
  }

  if (hasConfirmedPayment) {
    return {
      isPaid: true,
      documentType: "Receipt",
      documentTitle: "Payment Receipt",
      paymentStatusLabel: "Paid (Confirmed)",
      paymentMethod,
      notice:
        "Payment has been confirmed for this order. Keep this receipt for your records.",
    };
  }

  return {
    isPaid: false,
    documentType: "Invoice",
    documentTitle: "Order Invoice",
    paymentStatusLabel: "Payment not confirmed",
    paymentMethod,
    notice: "No payment confirmation is recorded for this order.",
  };
};

/**
 * Normalizes order items and financial totals using stored order values
 * without altering checkout calculations.
 *
 * @param {Object} order
 * @returns {{
 *   items: Array,
 *   subtotal: number|null,
 *   shippingFee: number|null,
 *   discountAmount: number|null,
 *   couponCode: string|null,
 *   total: number|null
 * }}
 */
export const getOrderFinancials = (order) => {
  const normalizedItems = normalizeOrderItems(order?.items);
  const items = normalizedItems.items.map(({ valid, key, item }) => {
    if (!valid) return { valid: false, key };

    const unitPrice = item.price;
    const quantity = item.quantity;
    const size = item?.selectedVariant?.size || item?.size || null;
    const color = item?.selectedVariant?.color || item?.color || null;

    return {
      valid: true,
      key,
      id: item?.id,
      name: item.name,
      category: typeof item.category === "string" ? item.category : "",
      image: typeof item.image === "string" ? item.image : "",
      size,
      color,
      unitPrice,
      quantity,
      lineSubtotal: unitPrice * quantity,
    };
  });

  const canComputeFromItems =
    !normalizedItems.hasUnavailableItems &&
    items.length > 0 &&
    items.every((item) => item.valid);
  const computedItemsSubtotal = canComputeFromItems
    ? items.reduce((sum, item) => sum + item.lineSubtotal, 0)
    : null;
  const safeComputedItemsSubtotal =
    computedItemsSubtotal !== null && Number.isFinite(computedItemsSubtotal)
      ? computedItemsSubtotal
      : null;

  const hasStoredSubtotal = isValidOrderMoney(order?.subtotal);
  const subtotal = hasStoredSubtotal
    ? Number(order.subtotal)
    : safeComputedItemsSubtotal;

  const hasStoredShipping = isValidOrderMoney(order?.shippingFee);
  const shippingFee = hasStoredShipping
    ? Number(order.shippingFee)
    : normalizedItems.hasUnavailableItems
      ? null
      : 0;

  const hasStoredDiscount = isValidOrderMoney(order?.discountAmount);
  const discountAmount = hasStoredDiscount
    ? Number(order.discountAmount)
    : normalizedItems.hasUnavailableItems
      ? null
      : 0;

  const couponCode =
    typeof order?.couponCode === "string" && order.couponCode.trim()
      ? order.couponCode
      : null;

  const hasStoredTotal = isValidOrderMoney(order?.total);
  const total = hasStoredTotal
    ? Number(order.total)
    : subtotal !== null &&
        shippingFee !== null &&
        discountAmount !== null &&
        Number.isFinite(subtotal + shippingFee - discountAmount)
      ? Math.max(0, subtotal + shippingFee - discountAmount)
      : null;

  return {
    items,
    subtotal,
    shippingFee,
    discountAmount,
    couponCode,
    total,
  };
};

/**
 * Checks whether the current user is permitted to view an order's invoice.
 * Admins may view all orders; customers may only view their own orders.
 *
 * @param {Object|null} order
 * @param {Object|null} user
 * @returns {boolean}
 */
export const canAccessOrderInvoice = (order, user) => {
  if (!order || !user) return false;
  if (hasPermission(user, PERMISSIONS.VIEW_INVOICES)) return true;
  return isOrderOwnedByUser(order, user);
};

/**
 * Formats currency values cleanly without floating point noise, using configured store settings.
 *
 * @param {number} amount
 * @param {Object} [settings]
 * @returns {string}
 */
export const formatCurrency = (amount, settings = DEFAULT_STORE_SETTINGS) => {
  return formatStoreCurrency(amount, settings);
};
