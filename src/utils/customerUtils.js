import {
  getOrderAnalyticsFinancials,
  parseOrderDate,
} from "./analyticsUtils.js";
import { isStaffRole } from "./rolePermissions.js";

export const CUSTOMER_LIFECYCLE_STORAGE_KEY = "customerLifecycle";

export const CUSTOMER_LIFECYCLE_STATES = {
  ACTIVE: "active",
  DEACTIVATED: "deactivated",
  ARCHIVED: "archived",
};

/**
 * Safely reads guest/external customer lifecycle overrides from Web Storage.
 *
 * @param {Storage|null} [storage]
 * @returns {Record<string, { lifecycleStatus: string, updatedAt?: string, previousStatus?: string }>}
 */
export const readCustomerLifecycleMap = (
  storage = typeof localStorage !== "undefined" ? localStorage : null
) => {
  if (!storage) return {};
  try {
    const raw = storage.getItem(CUSTOMER_LIFECYCLE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    return parsed;
  } catch {
    return {};
  }
};

export const writeCustomerLifecycleMap = (
  map,
  storage = typeof localStorage !== "undefined" ? localStorage : null
) => {
  if (!storage || !map || typeof map !== "object" || Array.isArray(map)) {
    return false;
  }
  try {
    storage.setItem(CUSTOMER_LIFECYCLE_STORAGE_KEY, JSON.stringify(map));
    return true;
  } catch {
    return false;
  }
};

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
export const buildCustomerDirectory = (
  users = [],
  orders = [],
  lifecycleMap = readCustomerLifecycleMap()
) => {
  const safeUsers = Array.isArray(users) ? users : [];
  const safeOrders = Array.isArray(orders) ? orders : [];
  const safeLifecycleMap =
    lifecycleMap && typeof lifecycleMap === "object" && !Array.isArray(lifecycleMap)
      ? lifecycleMap
      : {};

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
        isActiveFlag: u?.isActive !== false,
        isArchivedFlag: Boolean(u?.isArchived),
        archivedAt: u?.archivedAt || null,
        deactivatedAt: u?.deactivatedAt || null,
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
        isActiveFlag: true,
        isArchivedFlag: false,
        archivedAt: null,
        deactivatedAt: null,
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
    const override = safeLifecycleMap[entry.email];
    const normalizedExplicit = entry.explicitStatus.toLowerCase();

    let lifecycleStatus = CUSTOMER_LIFECYCLE_STATES.ACTIVE;
    if (
      entry.isArchivedFlag ||
      normalizedExplicit === "archived" ||
      override?.lifecycleStatus === CUSTOMER_LIFECYCLE_STATES.ARCHIVED
    ) {
      lifecycleStatus = CUSTOMER_LIFECYCLE_STATES.ARCHIVED;
    } else if (
      !entry.isActiveFlag ||
      normalizedExplicit === "inactive" ||
      normalizedExplicit === "deactivated" ||
      override?.lifecycleStatus === CUSTOMER_LIFECYCLE_STATES.DEACTIVATED
    ) {
      lifecycleStatus = CUSTOMER_LIFECYCLE_STATES.DEACTIVATED;
    }

    let status;
    if (lifecycleStatus === CUSTOMER_LIFECYCLE_STATES.ARCHIVED) {
      status = "Archived";
    } else if (lifecycleStatus === CUSTOMER_LIFECYCLE_STATES.DEACTIVATED) {
      status = "Deactivated";
    } else {
      status = entry.explicitStatus;
      if (
        !status ||
        normalizedExplicit === "active" ||
        normalizedExplicit === "inactive" ||
        normalizedExplicit === "deactivated" ||
        normalizedExplicit === "archived"
      ) {
        if (entry.isRegistered) {
          status = stats.activeOrders > 0 ? "Active" : "Registered";
        } else {
          status = "Guest";
        }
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
      lifecycleStatus,
      isActive: lifecycleStatus === CUSTOMER_LIFECYCLE_STATES.ACTIVE,
      isArchived: lifecycleStatus === CUSTOMER_LIFECYCLE_STATES.ARCHIVED,
      archivedAt: entry.archivedAt || override?.archivedAt || null,
      deactivatedAt: entry.deactivatedAt || override?.deactivatedAt || null,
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
    lifecycleFilter = "all",
    orderFilter = "all",
    spendingFilter = "all",
    sortBy = "newest",
  } = {}
) => {
  const safeCustomers = Array.isArray(customers) ? customers : [];
  const q = searchQuery.trim().toLowerCase();

  const filtered = safeCustomers.filter((customer) => {
    if (lifecycleFilter !== "all") {
      const state =
        customer.lifecycleStatus ||
        (customer.isArchived
          ? CUSTOMER_LIFECYCLE_STATES.ARCHIVED
          : customer.isActive === false
            ? CUSTOMER_LIFECYCLE_STATES.DEACTIVATED
            : CUSTOMER_LIFECYCLE_STATES.ACTIVE);
      if (state !== lifecycleFilter) return false;
    }

    if (q) {
      const nameMatch = (customer.name || "").toLowerCase().includes(q);
      const emailMatch = (customer.email || "").toLowerCase().includes(q);
      const phoneMatch = (customer.phone || "").toLowerCase().includes(q);
      if (!nameMatch && !emailMatch && !phoneMatch) return false;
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

/**
 * Evaluates whether a customer record can be permanently deleted without
 * leaving orphaned orders, invoices, payments, reviews, or questions.
 *
 * @param {Object|null|undefined} customer
 * @param {Array} [orders=[]]
 * @param {{ reviews?: Array, questions?: Array }} [related={}]
 * @returns {{ allowed: boolean, reason: string }}
 */
export const canPermanentlyDeleteCustomer = (
  customer,
  orders = [],
  { reviews = [], questions = [] } = {}
) => {
  if (!customer || typeof customer !== "object") {
    return {
      allowed: false,
      reason: "Customer record is missing or invalid.",
    };
  }

  const email = normalizeEmail(customer.email);
  if (!email) {
    return {
      allowed: false,
      reason: "Customer email could not be verified; permanent deletion is blocked.",
    };
  }

  if (!customer.isRegistered) {
    return {
      allowed: false,
      reason:
        "Guest customer records are derived from order history and cannot be permanently deleted. Archive the customer instead.",
    };
  }

  const safeOrders = Array.isArray(orders) ? orders : [];
  const matchingOrders = safeOrders.filter(
    (order) => getOrderCustomerEmail(order) === email
  );

  const hasPendingOrder = matchingOrders.some((order) => {
    const fin = getOrderAnalyticsFinancials(order);
    return fin.status === "Pending";
  });

  if (hasPendingOrder) {
    return {
      allowed: false,
      reason:
        "Cannot permanently delete a customer with pending orders. Deactivate or archive the customer instead.",
    };
  }

  if (matchingOrders.length > 0) {
    return {
      allowed: false,
      reason:
        "Cannot permanently delete a customer with existing order or transaction history. Archive or deactivate the customer instead.",
    };
  }

  const safeReviews = Array.isArray(reviews) ? reviews : [];
  const hasReviews = safeReviews.some(
    (review) =>
      normalizeEmail(review?.userEmail) === email ||
      (review?.userId != null &&
        customer.id != null &&
        String(review.userId) === String(customer.id))
  );

  const safeQuestions = Array.isArray(questions) ? questions : [];
  const hasQuestions = safeQuestions.some(
    (question) =>
      normalizeEmail(question?.userEmail) === email ||
      (question?.userId != null &&
        customer.id != null &&
        String(question.userId) === String(customer.id))
  );

  if (hasReviews || hasQuestions) {
    return {
      allowed: false,
      reason:
        "Cannot permanently delete a customer with existing product reviews or questions. Archive or deactivate the customer instead.",
    };
  }

  return { allowed: true, reason: "" };
};

/**
 * Checks whether a customer email or active session user is deactivated or archived
 * and therefore blocked from placing new orders.
 *
 * @param {string|null|undefined} email
 * @param {Array} [users=[]]
 * @param {Object} [lifecycleMap]
 * @returns {{ blocked: boolean, reason: string }}
 */
export const isCustomerBlockedFromCheckout = (
  email,
  users = [],
  lifecycleMap = readCustomerLifecycleMap()
) => {
  const normalized = normalizeEmail(email);
  const safeUsers = Array.isArray(users) ? users : [];

  if (normalized) {
    const matchedUser = safeUsers.find(
      (u) => normalizeEmail(u?.email) === normalized && !isStaffRole(u?.role)
    );
    if (matchedUser) {
      const explicit =
        typeof matchedUser.status === "string"
          ? matchedUser.status.trim().toLowerCase()
          : "";
      if (matchedUser.isArchived || explicit === "archived") {
        return {
          blocked: true,
          reason:
            "This customer account is archived and cannot place new orders.",
        };
      }
      if (
        matchedUser.isActive === false ||
        explicit === "inactive" ||
        explicit === "deactivated"
      ) {
        return {
          blocked: true,
          reason:
            "This customer account is deactivated and cannot place new orders.",
        };
      }
    }

    const override =
      lifecycleMap && typeof lifecycleMap === "object"
        ? lifecycleMap[normalized]
        : null;
    if (override?.lifecycleStatus === CUSTOMER_LIFECYCLE_STATES.ARCHIVED) {
      return {
        blocked: true,
        reason:
          "This customer record is archived and cannot place new orders.",
      };
    }
    if (override?.lifecycleStatus === CUSTOMER_LIFECYCLE_STATES.DEACTIVATED) {
      return {
        blocked: true,
        reason:
          "This customer account is deactivated and cannot place new orders.",
      };
    }
  }

  return { blocked: false, reason: "" };
};
