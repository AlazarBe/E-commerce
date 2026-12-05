import {
  getOrderAnalyticsFinancials,
  parseOrderDate,
} from "./analyticsUtils.js";
import { isStaffRole } from "./rolePermissions.js";

/**
 * Normalizes an email address for reliable matching across users and orders.
 *
 * @param {string|null|undefined} email
 * @returns {string}
 */
export const normalizeEmail = (email) => {
  if (typeof email !== "string") return "";
  return email.trim().toLowerCase();
};

/**
 * Extracts the customer email associated with an order.
 * Prefers `order.userEmail` when non-empty after trimming, falling back to `order.customer.email`.
 *
 * @param {Object} order
 * @returns {string}
 */
export const getOrderCustomerEmail = (order) => {
  const primaryEmail = normalizeEmail(order?.userEmail);
  if (primaryEmail) return primaryEmail;
  return normalizeEmail(order?.customer?.email);
};

/**
 * Checks whether an order belongs to the given user based on normalized email matching.
 *
 * @param {Object|null} order
 * @param {Object|null} user
 * @returns {boolean}
 */
export const isOrderOwnedByUser = (order, user) => {
  if (!order || !user) return false;
  const userEmail = normalizeEmail(user?.email);
  const orderEmail = getOrderCustomerEmail(order);
  return Boolean(userEmail && orderEmail && userEmail === orderEmail);
};

/**
 * Computes order and spending statistics for a single customer's orders.
 * Excludes cancelled orders from active order counts, total spent, and AOV.
 *
 * @param {Array} customerOrders
 * @returns {{
 *   totalOrders: number,
 *   activeOrders: number,
 *   pendingOrders: number,
 *   processingOrders: number,
 *   shippedOrders: number,
 *   deliveredOrders: number,
 *   cancelledOrders: number,
 *   totalSpent: number,
 *   productSpent: number,
 *   totalShipping: number,
 *   totalDiscounts: number,
 *   averageOrderValue: number,
 *   totalUnitsPurchased: number
 * }}
 */
export const computeCustomerStats = (customerOrders = []) => {
  const safeOrders = Array.isArray(customerOrders) ? customerOrders : [];

  let activeOrders = 0;
  let pendingOrders = 0;
  let processingOrders = 0;
  let shippedOrders = 0;
  let deliveredOrders = 0;
  let cancelledOrders = 0;

  let totalSpent = 0;
  let productSpent = 0;
  let totalShipping = 0;
  let totalDiscounts = 0;
  let totalUnitsPurchased = 0;

  safeOrders.forEach((order) => {
    const fin = getOrderAnalyticsFinancials(order);

    if (fin.status === "Pending") pendingOrders += 1;
    else if (fin.status === "Processing") processingOrders += 1;
    else if (fin.status === "Shipped") shippedOrders += 1;
    else if (fin.status === "Delivered") deliveredOrders += 1;
    else if (fin.status === "Cancelled") cancelledOrders += 1;

    if (fin.isCancelled) {
      return;
    }

    activeOrders += 1;
    totalSpent += fin.orderTotal;
    productSpent += fin.productRevenue;
    totalShipping += fin.shippingFee;
    totalDiscounts += fin.discountAmount;
    totalUnitsPurchased += fin.unitsCount;
  });

  const averageOrderValue = activeOrders > 0 ? totalSpent / activeOrders : 0;

  return {
    totalOrders: safeOrders.length,
    activeOrders,
    pendingOrders,
    processingOrders,
    shippedOrders,
    deliveredOrders,
    cancelledOrders,
    totalSpent,
    productSpent,
    totalShipping,
    totalDiscounts,
    averageOrderValue,
    totalUnitsPurchased,
  };
};

const getOrderTimestamp = (order) => {
  const parsed = parseOrderDate(order?.date);
  return parsed ? parsed.getTime() : 0;
};

/**
 * Builds the unified customer directory by combining registered non-admin users
 * with any order-derived customer records, without duplicating records.
 *
 * @param {Array} users
 * @param {Array} orders
 * @returns {Array<Object>}
 */
export const buildCustomerDirectory = (users = [], orders = []) => {
  const safeUsers = Array.isArray(users) ? users : [];
  const safeOrders = Array.isArray(orders) ? orders : [];

  const adminEmails = new Set();
  const customerMap = new Map();

  safeUsers.forEach((u) => {
    const email = normalizeEmail(u?.email);
    if (!email) return;
    if (isStaffRole(u?.role)) {
      adminEmails.add(email);
      return;
    }

    if (!customerMap.has(email)) {
      customerMap.set(email, {
        id: u?.id != null ? String(u.id) : email,
        email,
        name: typeof u?.name === "string" ? u.name.trim() : "",
        phone: typeof u?.phone === "string" ? u.phone.trim() : "",
        registrationDate: u?.createdAt || u?.registeredAt || u?.registrationDate || null,
        explicitStatus: typeof u?.status === "string" ? u.status.trim() : "",
        isRegistered: true,
        orders: [],
      });
    }
  });

  safeOrders.forEach((order) => {
    const email = getOrderCustomerEmail(order);
    if (!email || adminEmails.has(email)) return;

    if (!customerMap.has(email)) {
      customerMap.set(email, {
        id: email,
        email,
        name: "",
        phone: "",
        registrationDate: null,
        explicitStatus: "",
        isRegistered: false,
        orders: [],
      });
    }

    customerMap.get(email).orders.push(order);
  });

  return Array.from(customerMap.values()).map((entry) => {
    const sortedOrders = [...entry.orders].sort(
      (a, b) => getOrderTimestamp(b) - getOrderTimestamp(a)
    );

    const latestOrderWithName = sortedOrders.find(
      (o) => (o?.customer?.fullName || o?.customer?.name || "").trim().length > 0
    );
    const latestOrderWithPhone = sortedOrders.find(
      (o) => (o?.customer?.phone || "").trim().length > 0
    );
    const latestOrderWithAddress = sortedOrders.find(
      (o) =>
        (o?.customer?.address || "").trim().length > 0 ||
        (o?.customer?.city || "").trim().length > 0
    );

    const resolvedName =
      entry.name ||
      (
        latestOrderWithName?.customer?.fullName ||
        latestOrderWithName?.customer?.name ||
        ""
      ).trim() ||
      "Guest Customer";

    const resolvedPhone =
      entry.phone || (latestOrderWithPhone?.customer?.phone || "").trim() || "";

    const stats = computeCustomerStats(sortedOrders);

    let status = entry.explicitStatus;
    if (!status) {
      if (entry.isRegistered) {
        status = stats.activeOrders > 0 ? "Active" : "Registered";
      } else {
        status = "Guest";
      }
    }

    const lastOrderDate = sortedOrders.length > 0 ? sortedOrders[0].date || null : null;

    return {
      id: entry.id,
      name: resolvedName,
      email: entry.email,
      phone: resolvedPhone,
      city: (latestOrderWithAddress?.customer?.city || "").trim(),
      address: (latestOrderWithAddress?.customer?.address || "").trim(),
      registrationDate: entry.registrationDate,
      isRegistered: entry.isRegistered,
      status,
      lastOrderDate,
      orders: sortedOrders,
      ...stats,
    };
  });
};

/**
 * Finds a single customer from the unified directory by URL identifier (email or id).
 *
 * @param {Array} users
 * @param {Array} orders
 * @param {string} identifier
 * @returns {Object|null}
 */
export const getCustomerByIdentifier = (users = [], orders = [], identifier = "") => {
  if (!identifier) return null;
  let decoded = String(identifier);
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // Keep original identifier if not valid URI component
  }
  const normalizedTarget = decoded.trim().toLowerCase();
  const directory = buildCustomerDirectory(users, orders);

  return (
    directory.find(
      (c) =>
        c.email.toLowerCase() === normalizedTarget ||
        String(c.id).toLowerCase() === normalizedTarget
    ) || null
  );
};

/**
 * Filters and sorts customer records for the Admin Customers table.
 *
 * @param {Array} customers
 * @param {{
 *   searchQuery?: string,
 *   orderFilter?: "all"|"0"|"1+"|"2+"|"5+",
 *   spendingFilter?: "all"|"0"|"under5000"|"5000to20000"|"20000+",
 *   sortBy?: "newest"|"highest-spent"|"most-orders"|"name-asc"
 * }} [options]
 * @returns {Array}
 */
export const filterAndSortCustomers = (
  customers = [],
  {
    searchQuery = "",
    orderFilter = "all",
    spendingFilter = "all",
    sortBy = "newest",
  } = {}
) => {
  const safeCustomers = Array.isArray(customers) ? customers : [];
  const q = searchQuery.trim().toLowerCase();

  const filtered = safeCustomers.filter((customer) => {
    if (q) {
      const nameMatch = (customer.name || "").toLowerCase().includes(q);
      const emailMatch = (customer.email || "").toLowerCase().includes(q);
      if (!nameMatch && !emailMatch) return false;
    }

    if (orderFilter === "0" && customer.totalOrders !== 0) return false;
    if (orderFilter === "1+" && customer.totalOrders < 1) return false;
    if (orderFilter === "2+" && customer.totalOrders < 2) return false;
    if (orderFilter === "5+" && customer.totalOrders < 5) return false;

    if (spendingFilter === "0" && customer.totalSpent !== 0) return false;
    if (
      spendingFilter === "under5000" &&
      !(customer.totalSpent > 0 && customer.totalSpent < 5000)
    ) {
      return false;
    }
    if (
      spendingFilter === "5000to20000" &&
      !(customer.totalSpent >= 5000 && customer.totalSpent < 20000)
    ) {
      return false;
    }
    if (spendingFilter === "20000+" && customer.totalSpent < 20000) return false;

    return true;
  });

  return [...filtered].sort((a, b) => {
    if (sortBy === "highest-spent") {
      if (b.totalSpent !== a.totalSpent) return b.totalSpent - a.totalSpent;
      if (b.totalOrders !== a.totalOrders) return b.totalOrders - a.totalOrders;
      return a.name.localeCompare(b.name);
    }

    if (sortBy === "most-orders") {
      if (b.totalOrders !== a.totalOrders) return b.totalOrders - a.totalOrders;
      if (b.totalSpent !== a.totalSpent) return b.totalSpent - a.totalSpent;
      return a.name.localeCompare(b.name);
    }

    if (sortBy === "name-asc") {
      return a.name.localeCompare(b.name);
    }

    // "newest": newest registration date first, falling back to last order date then name
    const regA = parseOrderDate(a.registrationDate)?.getTime() || 0;
    const regB = parseOrderDate(b.registrationDate)?.getTime() || 0;
    if (regB !== regA) return regB - regA;

    const lastA = parseOrderDate(a.lastOrderDate)?.getTime() || 0;
    const lastB = parseOrderDate(b.lastOrderDate)?.getTime() || 0;
    if (lastB !== lastA) return lastB - lastA;

    return a.name.localeCompare(b.name);
  });
};
