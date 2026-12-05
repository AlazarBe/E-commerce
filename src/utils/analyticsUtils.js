import { getOrderFinancials } from "./invoiceUtils.js";
import { normalizeStoreSettings } from "./storeSettingsUtils.js";

export const ORDER_STATUSES = [
  "Pending",
  "Processing",
  "Shipped",
  "Delivered",
  "Cancelled",
];

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const AUTO_DAILY_MAX_DAYS = 45;

/**
 * Normalizes an order status into one of the project's canonical status labels.
 * Defaults missing/empty statuses to "Pending".
 *
 * @param {string|null|undefined} status
 * @returns {string}
 */
export const normalizeOrderStatus = (status) => {
  if (typeof status !== "string" || !status.trim()) {
    return "Pending";
  }
  const trimmed = status.trim();
  const matched = ORDER_STATUSES.find(
    (s) => s.toLowerCase() === trimmed.toLowerCase()
  );
  return matched || trimmed;
};

/**
 * Parses a "YYYY-MM-DD" string into a local Date at start-of-day (00:00:00.000),
 * or parses an ISO/date value into a valid Date. Returns null if invalid.
 *
 * @param {string|Date|number|null|undefined} value
 * @returns {Date|null}
 */
export const parseOrderDate = (value) => {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : new Date(value.getTime());
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (dateOnlyMatch) {
      const year = Number(dateOnlyMatch[1]);
      const month = Number(dateOnlyMatch[2]) - 1;
      const day = Number(dateOnlyMatch[3]);
      const parsed = new Date(year, month, day, 0, 0, 0, 0);
      if (
        parsed.getFullYear() === year &&
        parsed.getMonth() === month &&
        parsed.getDate() === day
      ) {
        return parsed;
      }
      return null;
    }
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

/**
 * Formats a Date into a local "YYYY-MM-DD" key.
 *
 * @param {Date} date
 * @returns {string}
 */
export const toLocalDateKey = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

/**
 * Formats a Date into a local "YYYY-MM" key.
 *
 * @param {Date} date
 * @returns {string}
 */
export const toLocalMonthKey = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
};

/**
 * Returns local start-of-day (00:00:00.000) for a Date.
 *
 * @param {Date} date
 * @returns {Date}
 */
export const startOfLocalDay = (date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);

/**
 * Returns local end-of-day (23:59:59.999) for a Date.
 *
 * @param {Date} date
 * @returns {Date}
 */
export const endOfLocalDay = (date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);

/**
 * Computes local date bounds for common reporting presets.
 * Week starts on Monday (ISO week convention).
 *
 * @param {"today"|"week"|"month"|"last7"|"last30"|"all"} preset
 * @param {Date} [referenceDate]
 * @returns {{ start: Date|null, end: Date|null, startKey: string, endKey: string }}
 */
export const getDatePresetBounds = (preset, referenceDate = new Date()) => {
  const ref = parseOrderDate(referenceDate) || new Date();

  if (preset === "today") {
    const start = startOfLocalDay(ref);
    const end = endOfLocalDay(ref);
    return {
      start,
      end,
      startKey: toLocalDateKey(start),
      endKey: toLocalDateKey(end),
    };
  }

  if (preset === "week") {
    const day = ref.getDay();
    const diffToMonday = day === 0 ? 6 : day - 1;
    const monday = new Date(
      ref.getFullYear(),
      ref.getMonth(),
      ref.getDate() - diffToMonday,
      0,
      0,
      0,
      0
    );
    const sunday = new Date(
      monday.getFullYear(),
      monday.getMonth(),
      monday.getDate() + 6,
      23,
      59,
      59,
      999
    );
    return {
      start: monday,
      end: sunday,
      startKey: toLocalDateKey(monday),
      endKey: toLocalDateKey(sunday),
    };
  }

  if (preset === "month") {
    const start = new Date(ref.getFullYear(), ref.getMonth(), 1, 0, 0, 0, 0);
    const end = new Date(ref.getFullYear(), ref.getMonth() + 1, 0, 23, 59, 59, 999);
    return {
      start,
      end,
      startKey: toLocalDateKey(start),
      endKey: toLocalDateKey(end),
    };
  }

  if (preset === "last7") {
    const start = new Date(
      ref.getFullYear(),
      ref.getMonth(),
      ref.getDate() - 6,
      0,
      0,
      0,
      0
    );
    const end = endOfLocalDay(ref);
    return {
      start,
      end,
      startKey: toLocalDateKey(start),
      endKey: toLocalDateKey(end),
    };
  }

  if (preset === "last30") {
    const start = new Date(
      ref.getFullYear(),
      ref.getMonth(),
      ref.getDate() - 29,
      0,
      0,
      0,
      0
    );
    const end = endOfLocalDay(ref);
    return {
      start,
      end,
      startKey: toLocalDateKey(start),
      endKey: toLocalDateKey(end),
    };
  }

  return { start: null, end: null, startKey: "", endKey: "" };
};

/**
 * Checks whether a date range has startDate after endDate.
 *
 * @param {string} startDate
 * @param {string} endDate
 * @returns {boolean}
 */
export const isInvalidDateRange = (startDate = "", endDate = "") => {
  const start = parseOrderDate(startDate);
  const end = parseOrderDate(endDate);
  if (!start || !end) return false;
  return startOfLocalDay(start).getTime() > endOfLocalDay(end).getTime();
};

/**
 * Filters orders inclusively within local [startDate, endDate] boundaries.
 * When neither bound is set, returns all orders (including legacy orders without dates).
 * When at least one bound is set, orders without a valid date are excluded.
 *
 * @param {Array} orders
 * @param {{ startDate?: string, endDate?: string }} [range]
 * @returns {Array}
 */
export const filterOrdersByDateRange = (
  orders = [],
  { startDate = "", endDate = "" } = {}
) => {
  const safeOrders = Array.isArray(orders) ? orders : [];
  const startParsed = parseOrderDate(startDate);
  const endParsed = parseOrderDate(endDate);

  if (!startParsed && !endParsed) {
    return safeOrders;
  }

  const startMs = startParsed ? startOfLocalDay(startParsed).getTime() : null;
  const endMs = endParsed ? endOfLocalDay(endParsed).getTime() : null;

  if (startMs !== null && endMs !== null && startMs > endMs) {
    return [];
  }

  return safeOrders.filter((order) => {
    const orderDate = parseOrderDate(order?.date);
    if (!orderDate) return false;
    const ms = orderDate.getTime();
    if (startMs !== null && ms < startMs) return false;
    if (endMs !== null && ms > endMs) return false;
    return true;
  });
};

/**
 * Extracts normalized financial figures for an order using stored values.
 * Product revenue excludes shipping fee so shipping is never counted as product revenue.
 *
 * @param {Object} order
 * @returns {{
 *   status: string,
 *   isCancelled: boolean,
 *   items: Array,
 *   grossSubtotal: number,
 *   discountAmount: number,
 *   shippingFee: number,
 *   orderTotal: number,
 *   productRevenue: number,
 *   unitsCount: number
 * }}
 */
export const getOrderAnalyticsFinancials = (order) => {
  const status = normalizeOrderStatus(order?.status);
  const isCancelled = status === "Cancelled";
  const fin = getOrderFinancials(order);
  const hasRevenueData = fin.total !== null && fin.shippingFee !== null;
  const productRevenue = hasRevenueData
    ? Math.max(0, fin.total - fin.shippingFee)
    : 0;
  const items = fin.items.filter((item) => item.valid);
  const unitsCount = items.reduce((sum, item) => sum + item.quantity, 0);

  return {
    status,
    isCancelled,
    items,
    grossSubtotal: fin.subtotal ?? 0,
    discountAmount: fin.discountAmount ?? 0,
    shippingFee: fin.shippingFee ?? 0,
    orderTotal: fin.total ?? 0,
    productRevenue,
    unitsCount,
  };
};

/**
 * Computes Sales Overview KPIs and financial totals breakdown.
 * Excludes cancelled orders from revenue, products sold, and AOV, and excludes
 * shipping from product revenue while exposing all financial totals distinctly.
 *
 * @param {Array} orders
 * @returns {{
 *   totalOrders: number,
 *   activeOrders: number,
 *   pendingOrders: number,
 *   processingOrders: number,
 *   shippedOrders: number,
 *   completedOrders: number,
 *   cancelledOrders: number,
 *   totalRevenue: number,
 *   grossProductSubtotal: number,
 *   totalDiscounts: number,
 *   totalShipping: number,
 *   totalOrderValue: number,
 *   totalProductsSold: number,
 *   averageOrderValue: number,
 *   averageOrderBilling: number
 * }}
 */
export const computeSalesOverview = (orders = []) => {
  const safeOrders = Array.isArray(orders) ? orders : [];

  let activeOrders = 0;
  let pendingOrders = 0;
  let processingOrders = 0;
  let shippedOrders = 0;
  let completedOrders = 0;
  let cancelledOrders = 0;

  let totalRevenue = 0;
  let grossProductSubtotal = 0;
  let totalDiscounts = 0;
  let totalShipping = 0;
  let totalOrderValue = 0;
  let totalProductsSold = 0;

  safeOrders.forEach((order) => {
    const fin = getOrderAnalyticsFinancials(order);

    if (fin.status === "Pending") pendingOrders += 1;
    else if (fin.status === "Processing") processingOrders += 1;
    else if (fin.status === "Shipped") shippedOrders += 1;
    else if (fin.status === "Delivered") completedOrders += 1;
    else if (fin.status === "Cancelled") cancelledOrders += 1;

    if (fin.isCancelled) {
      return;
    }

    activeOrders += 1;
    totalRevenue += fin.productRevenue;
    grossProductSubtotal += fin.grossSubtotal;
    totalDiscounts += fin.discountAmount;
    totalShipping += fin.shippingFee;
    totalOrderValue += fin.orderTotal;
    totalProductsSold += fin.unitsCount;
  });

  const averageOrderValue = activeOrders > 0 ? totalRevenue / activeOrders : 0;
  const averageOrderBilling = activeOrders > 0 ? totalOrderValue / activeOrders : 0;

  return {
    totalOrders: safeOrders.length,
    activeOrders,
    pendingOrders,
    processingOrders,
    shippedOrders,
    completedOrders,
    cancelledOrders,
    totalRevenue,
    grossProductSubtotal,
    totalDiscounts,
    totalShipping,
    totalOrderValue,
    totalProductsSold,
    averageOrderValue,
    averageOrderBilling,
  };
};

/**
 * Computes sales metrics for Today, This Week, This Month, and All Time.
 *
 * @param {Array} orders
 * @param {Date} [referenceDate]
 * @returns {{
 *   today: Object,
 *   week: Object,
 *   month: Object,
 *   allTime: Object
 * }}
 */
export const computeSalesByDatePresets = (orders = [], referenceDate = new Date()) => {
  const buildSummary = (subsetOrders) => {
    const ov = computeSalesOverview(subsetOrders);
    return {
      revenue: ov.totalRevenue,
      orderTotalValue: ov.totalOrderValue,
      totalOrders: ov.totalOrders,
      activeOrders: ov.activeOrders,
      cancelledOrders: ov.cancelledOrders,
      unitsSold: ov.totalProductsSold,
    };
  };

  const todayBounds = getDatePresetBounds("today", referenceDate);
  const weekBounds = getDatePresetBounds("week", referenceDate);
  const monthBounds = getDatePresetBounds("month", referenceDate);

  return {
    today: buildSummary(
      filterOrdersByDateRange(orders, {
        startDate: todayBounds.startKey,
        endDate: todayBounds.endKey,
      })
    ),
    week: buildSummary(
      filterOrdersByDateRange(orders, {
        startDate: weekBounds.startKey,
        endDate: weekBounds.endKey,
      })
    ),
    month: buildSummary(
      filterOrdersByDateRange(orders, {
        startDate: monthBounds.startKey,
        endDate: monthBounds.endKey,
      })
    ),
    allTime: buildSummary(orders),
  };
};

/**
 * Builds a complete, gap-free Daily or Monthly revenue time series.
 * Automatically uses daily buckets for shorter date ranges (<= 45 days) and
 * monthly buckets for longer date ranges, while populating zero-sales days/months.
 * Excludes cancelled orders and excludes shipping from product revenue.
 *
 * @param {Array} orders
 * @param {{
 *   startDate?: string,
 *   endDate?: string,
 *   granularity?: "auto"|"daily"|"monthly",
 *   referenceDate?: Date
 * }} [options]
 * @returns {{
 *   granularity: "daily"|"monthly",
 *   startDateKey: string,
 *   endDateKey: string,
 *   points: Array<{
 *     key: string,
 *     label: string,
 *     shortLabel: string,
 *     revenue: number,
 *     orderTotal: number,
 *     orders: number,
 *     units: number
 *   }>
 * }}
 */
export const buildRevenueSeries = (
  orders = [],
  {
    startDate = "",
    endDate = "",
    granularity = "auto",
    referenceDate = new Date(),
  } = {}
) => {
  const ref = parseOrderDate(referenceDate) || new Date();
  const filtered = filterOrdersByDateRange(orders, { startDate, endDate }).filter(
    (o) => normalizeOrderStatus(o?.status) !== "Cancelled"
  );

  const parsedStart = parseOrderDate(startDate);
  const parsedEnd = parseOrderDate(endDate);

  if (
    parsedStart &&
    parsedEnd &&
    startOfLocalDay(parsedStart).getTime() > endOfLocalDay(parsedEnd).getTime()
  ) {
    return {
      granularity: "daily",
      startDateKey: toLocalDateKey(parsedStart),
      endDateKey: toLocalDateKey(parsedEnd),
      points: [],
    };
  }

  const validDates = filtered
    .map((o) => parseOrderDate(o?.date))
    .filter(Boolean)
    .sort((a, b) => a.getTime() - b.getTime());

  let rangeStart;
  let rangeEnd;

  if (parsedStart && parsedEnd) {
    rangeStart = startOfLocalDay(parsedStart);
    rangeEnd = startOfLocalDay(parsedEnd);
  } else if (parsedStart) {
    rangeStart = startOfLocalDay(parsedStart);
    const latestOrderDay =
      validDates.length > 0 ? startOfLocalDay(validDates[validDates.length - 1]) : null;
    const refDay = startOfLocalDay(ref);
    rangeEnd =
      latestOrderDay && latestOrderDay.getTime() > refDay.getTime()
        ? latestOrderDay
        : refDay;
    if (rangeEnd.getTime() < rangeStart.getTime()) {
      rangeEnd = rangeStart;
    }
  } else if (parsedEnd) {
    rangeEnd = startOfLocalDay(parsedEnd);
    const earliestOrderDay = validDates.length > 0 ? startOfLocalDay(validDates[0]) : null;
    const defaultStart = new Date(
      rangeEnd.getFullYear(),
      rangeEnd.getMonth(),
      rangeEnd.getDate() - 13,
      0,
      0,
      0,
      0
    );
    rangeStart =
      earliestOrderDay && earliestOrderDay.getTime() < rangeEnd.getTime()
        ? earliestOrderDay
        : defaultStart;
  } else if (validDates.length > 0) {
    rangeStart = startOfLocalDay(validDates[0]);
    const latestOrderDay = startOfLocalDay(validDates[validDates.length - 1]);
    const refDay = startOfLocalDay(ref);
    rangeEnd = latestOrderDay.getTime() > refDay.getTime() ? latestOrderDay : refDay;
    // Ensure at least a 7-day window when all history is very recent
    const minWindowStart = new Date(
      rangeEnd.getFullYear(),
      rangeEnd.getMonth(),
      rangeEnd.getDate() - 6,
      0,
      0,
      0,
      0
    );
    if (rangeStart.getTime() > minWindowStart.getTime()) {
      rangeStart = minWindowStart;
    }
  } else {
    rangeEnd = startOfLocalDay(ref);
    rangeStart = new Date(
      rangeEnd.getFullYear(),
      rangeEnd.getMonth(),
      rangeEnd.getDate() - 13,
      0,
      0,
      0,
      0
    );
  }

  const daySpan = Math.max(
    1,
    Math.round((rangeEnd.getTime() - rangeStart.getTime()) / MS_PER_DAY) + 1
  );

  const resolvedGranularity =
    granularity === "daily" || granularity === "monthly"
      ? granularity
      : daySpan <= AUTO_DAILY_MAX_DAYS
        ? "daily"
        : "monthly";

  const bucketMap = new Map();

  if (resolvedGranularity === "daily") {
    const cursor = new Date(rangeStart.getTime());
    while (cursor.getTime() <= rangeEnd.getTime()) {
      const key = toLocalDateKey(cursor);
      bucketMap.set(key, {
        key,
        label: cursor.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        }),
        shortLabel: cursor.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
        }),
        revenue: 0,
        orderTotal: 0,
        orders: 0,
        units: 0,
      });
      cursor.setDate(cursor.getDate() + 1);
    }

    filtered.forEach((order) => {
      const orderDate = parseOrderDate(order?.date);
      if (!orderDate) return;
      const key = toLocalDateKey(orderDate);
      const bucket = bucketMap.get(key);
      if (!bucket) return;
      const fin = getOrderAnalyticsFinancials(order);
      bucket.revenue += fin.productRevenue;
      bucket.orderTotal += fin.orderTotal;
      bucket.orders += 1;
      bucket.units += fin.unitsCount;
    });
  } else {
    const startMonth = new Date(rangeStart.getFullYear(), rangeStart.getMonth(), 1);
    const endMonth = new Date(rangeEnd.getFullYear(), rangeEnd.getMonth(), 1);
    const cursor = new Date(startMonth.getTime());

    while (cursor.getTime() <= endMonth.getTime()) {
      const key = toLocalMonthKey(cursor);
      bucketMap.set(key, {
        key,
        label: cursor.toLocaleDateString("en-US", {
          month: "long",
          year: "numeric",
        }),
        shortLabel: cursor.toLocaleDateString("en-US", {
          month: "short",
          year: "numeric",
        }),
        revenue: 0,
        orderTotal: 0,
        orders: 0,
        units: 0,
      });
      cursor.setMonth(cursor.getMonth() + 1);
    }

    filtered.forEach((order) => {
      const orderDate = parseOrderDate(order?.date);
      if (!orderDate) return;
      const key = toLocalMonthKey(orderDate);
      const bucket = bucketMap.get(key);
      if (!bucket) return;
      const fin = getOrderAnalyticsFinancials(order);
      bucket.revenue += fin.productRevenue;
      bucket.orderTotal += fin.orderTotal;
      bucket.orders += 1;
      bucket.units += fin.unitsCount;
    });
  }

  return {
    granularity: resolvedGranularity,
    startDateKey: toLocalDateKey(rangeStart),
    endDateKey: toLocalDateKey(rangeEnd),
    points: Array.from(bucketMap.values()),
  };
};

/**
 * Allocates an order's net product revenue proportionally across its line items
 * so item/category revenues reflect discounts and never include shipping.
 *
 * @param {Object} orderFin
 * @returns {Array<{ item: Object, allocatedRevenue: number }>}
 */
const allocateOrderItemsRevenue = (orderFin) => {
  const items = orderFin.items;
  const positiveSubtotals = items.map((item) =>
    Math.max(0, Number(item.lineSubtotal) || 0)
  );
  const totalLineSubtotal = positiveSubtotals.reduce((sum, val) => sum + val, 0);

  return items.map((item, idx) => {
    let allocatedRevenue = 0;
    if (totalLineSubtotal > 0) {
      allocatedRevenue =
        (positiveSubtotals[idx] / totalLineSubtotal) * orderFin.productRevenue;
    } else if (items.length > 0 && orderFin.productRevenue > 0) {
      allocatedRevenue = orderFin.productRevenue / items.length;
    }
    return { item, allocatedRevenue };
  });
};

/**
 * Computes Best-Selling Products report, aggregating all variants under their
 * parent product, excluding cancelled orders, and ranking by units sold.
 *
 * @param {Array} orders
 * @param {Array} products
 * @returns {Array<{
 *   rank: number,
 *   productId: string,
 *   name: string,
 *   image: string,
 *   category: string,
 *   unitsSold: number,
 *   revenue: number,
 *   ordersCount: number,
 *   variantCount: number
 * }>}
 */
export const computeBestSellingProducts = (orders = [], products = []) => {
  const safeOrders = Array.isArray(orders) ? orders : [];
  const safeProducts = Array.isArray(products) ? products : [];

  const productById = new Map(safeProducts.map((p) => [String(p.id), p]));
  const aggregated = new Map();

  safeOrders.forEach((order) => {
    const fin = getOrderAnalyticsFinancials(order);
    if (fin.isCancelled) return;

    const allocated = allocateOrderItemsRevenue(fin);
    allocated.forEach(({ item, allocatedRevenue }) => {
      const hasId = item.id !== undefined && item.id !== null && String(item.id).trim() !== "";
      const productKey = hasId ? String(item.id) : `name:${String(item.name || "Item").trim()}`;
      const matchedProduct = hasId ? productById.get(productKey) : undefined;

      const resolvedName = item.name || matchedProduct?.name || "Unnamed Product";
      const resolvedImage = item.image || matchedProduct?.image || "";
      const rawCategory = item.category || matchedProduct?.category || "";
      const resolvedCategory =
        typeof rawCategory === "string" && rawCategory.trim()
          ? rawCategory.trim()
          : "Uncategorized";

      if (!aggregated.has(productKey)) {
        aggregated.set(productKey, {
          productId: productKey,
          name: resolvedName,
          image: resolvedImage,
          category: resolvedCategory,
          unitsSold: 0,
          revenue: 0,
          orderKeys: new Set(),
          variantKeys: new Set(),
        });
      }

      const entry = aggregated.get(productKey);
      if (!entry.image && resolvedImage) entry.image = resolvedImage;
      if (entry.category === "Uncategorized" && resolvedCategory !== "Uncategorized") {
        entry.category = resolvedCategory;
      }

      entry.unitsSold += item.quantity;
      entry.revenue += allocatedRevenue;
      if (order?.id != null) {
        entry.orderKeys.add(String(order.id));
      }
      if (item.size || item.color) {
        entry.variantKeys.add(`${item.size || ""}|${item.color || ""}`);
      }
    });
  });

  const sorted = Array.from(aggregated.values()).sort((a, b) => {
    if (b.unitsSold !== a.unitsSold) return b.unitsSold - a.unitsSold;
    if (b.revenue !== a.revenue) return b.revenue - a.revenue;
    return a.name.localeCompare(b.name);
  });

  return sorted.map((entry, idx) => ({
    rank: idx + 1,
    productId: entry.productId,
    name: entry.name,
    image: entry.image,
    category: entry.category,
    unitsSold: entry.unitsSold,
    revenue: entry.revenue,
    ordersCount: entry.orderKeys.size,
    variantCount: entry.variantKeys.size,
  }));
};

/**
 * Computes Sales by Category report, excluding cancelled orders and
 * computing percentage share of total product revenue.
 *
 * @param {Array} orders
 * @param {Array} products
 * @returns {Array<{
 *   category: string,
 *   unitsSold: number,
 *   revenue: number,
 *   percentage: number,
 *   ordersCount: number
 * }>}
 */
export const computeSalesByCategory = (orders = [], products = []) => {
  const safeOrders = Array.isArray(orders) ? orders : [];
  const safeProducts = Array.isArray(products) ? products : [];

  const productById = new Map(safeProducts.map((p) => [String(p.id), p]));
  const categoryMap = new Map();
  let totalProductRevenue = 0;

  safeOrders.forEach((order) => {
    const fin = getOrderAnalyticsFinancials(order);
    if (fin.isCancelled) return;

    const allocated = allocateOrderItemsRevenue(fin);
    allocated.forEach(({ item, allocatedRevenue }) => {
      const matchedProduct =
        item.id !== undefined && item.id !== null
          ? productById.get(String(item.id))
          : undefined;
      const rawCategory = item.category || matchedProduct?.category || "";
      const category =
        typeof rawCategory === "string" && rawCategory.trim()
          ? rawCategory.trim()
          : "Uncategorized";

      if (!categoryMap.has(category)) {
        categoryMap.set(category, {
          category,
          unitsSold: 0,
          revenue: 0,
          orderKeys: new Set(),
        });
      }

      const entry = categoryMap.get(category);
      entry.unitsSold += item.quantity;
      entry.revenue += allocatedRevenue;
      if (order?.id != null) {
        entry.orderKeys.add(String(order.id));
      }
      totalProductRevenue += allocatedRevenue;
    });
  });

  return Array.from(categoryMap.values())
    .map((entry) => ({
      category: entry.category,
      unitsSold: entry.unitsSold,
      revenue: entry.revenue,
      percentage:
        totalProductRevenue > 0 ? (entry.revenue / totalProductRevenue) * 100 : 0,
      ordersCount: entry.orderKeys.size,
    }))
    .sort((a, b) => {
      if (b.revenue !== a.revenue) return b.revenue - a.revenue;
      if (b.unitsSold !== a.unitsSold) return b.unitsSold - a.unitsSold;
      return a.category.localeCompare(b.category);
    });
};

/**
 * Computes order counts and value totals across all existing order statuses.
 *
 * @param {Array} orders
 * @returns {Array<{
 *   status: string,
 *   count: number,
 *   percentage: number,
 *   totalValue: number,
 *   productRevenue: number
 * }>}
 */
export const computeOrderStatusStats = (orders = []) => {
  const safeOrders = Array.isArray(orders) ? orders : [];
  const totalOrders = safeOrders.length;

  const statsMap = new Map(
    ORDER_STATUSES.map((status) => [
      status,
      { status, count: 0, totalValue: 0, productRevenue: 0 },
    ])
  );

  safeOrders.forEach((order) => {
    const fin = getOrderAnalyticsFinancials(order);
    if (!statsMap.has(fin.status)) {
      statsMap.set(fin.status, {
        status: fin.status,
        count: 0,
        totalValue: 0,
        productRevenue: 0,
      });
    }
    const entry = statsMap.get(fin.status);
    entry.count += 1;
    entry.totalValue += fin.orderTotal;
    entry.productRevenue += fin.isCancelled ? 0 : fin.productRevenue;
  });

  return Array.from(statsMap.values()).map((entry) => ({
    ...entry,
    percentage: totalOrders > 0 ? (entry.count / totalOrders) * 100 : 0,
  }));
};

/**
 * Formats a value safely for RFC 4180 CSV cells (handles commas, quotes, newlines).
 *
 * @param {*} value
 * @returns {string}
 */
export const escapeCsvCell = (value) => {
  const str = String(value ?? "");
  return `"${str.replace(/"/g, '""')}"`;
};

/**
 * Builds a CSV string from headers and rows.
 *
 * @param {Array<string>} headers
 * @param {Array<Array<*>>} rows
 * @returns {string}
 */
export const buildCsvString = (headers, rows) => {
  return [headers, ...rows]
    .map((row) => row.map(escapeCsvCell).join(","))
    .join("\n");
};

/**
 * Parses an RFC 4180-compatible CSV string into normalized row arrays.
 * Supports UTF-8 BOMs, quoted fields containing commas/newlines, and escaped
 * double quotes (""), while skipping empty rows and surfacing malformed quote syntax.
 *
 * @param {string} csvText
 * @returns {{
 *   valid: boolean,
 *   rows: Array<Array<string>>,
 *   malformedRowNumbers: Array<number>,
 *   error: string|null
 * }}
 */
export const parseCsv = (csvText) => {
  if (typeof csvText !== "string") {
    return {
      valid: false,
      rows: [],
      malformedRowNumbers: [],
      error: "CSV content must be a text string.",
    };
  }

  // Strip UTF-8 BOM added by Excel / downloadCsv()
  const input = csvText.charCodeAt(0) === 0xfeff ? csvText.slice(1) : csvText;

  const rows = [];
  const malformedRowNumbers = [];
  let currentRow = [];
  let currentField = "";
  let inQuotes = false;
  let justClosedQuote = false;
  let rowIsMalformed = false;
  let rowNumber = 1;

  const finalizeRow = () => {
    currentRow.push(currentField);
    const isEmptyRow =
      currentRow.length === 1 && currentRow[0].trim() === "" && !rowIsMalformed;

    if (!isEmptyRow) {
      if (rowIsMalformed) {
        malformedRowNumbers.push(rowNumber);
      } else {
        rows.push(currentRow);
      }
    }

    currentRow = [];
    currentField = "";
    justClosedQuote = false;
    rowIsMalformed = false;
    rowNumber += 1;
  };

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
          justClosedQuote = true;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (justClosedQuote) {
      if (ch === ",") {
        currentRow.push(currentField);
        currentField = "";
        justClosedQuote = false;
        continue;
      }
      if (ch === "\r" || ch === "\n") {
        if (ch === "\r" && input[i + 1] === "\n") {
          i += 1;
        }
        finalizeRow();
        continue;
      }
      if (ch === " " || ch === "\t") {
        continue;
      }
      // Unexpected trailing characters immediately after closing quote
      rowIsMalformed = true;
      currentField += ch;
      justClosedQuote = false;
      continue;
    }

    if (ch === '"' && currentField.trim() === "") {
      currentField = "";
      inQuotes = true;
      continue;
    }

    if (ch === ",") {
      currentRow.push(currentField);
      currentField = "";
      continue;
    }

    if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && input[i + 1] === "\n") {
        i += 1;
      }
      finalizeRow();
      continue;
    }

    currentField += ch;
  }

  if (inQuotes) {
    return {
      valid: false,
      rows: [],
      malformedRowNumbers: [...malformedRowNumbers, rowNumber],
      error: "Malformed CSV: unclosed quotation mark.",
    };
  }

  const hasTrailingContent =
    currentRow.length > 0 || currentField.length > 0 || rowIsMalformed;
  if (hasTrailingContent) {
    finalizeRow();
  }

  return {
    valid: true,
    rows,
    malformedRowNumbers,
    error: null,
  };
};

const roundMoney = (val) => Number((Number(val) || 0).toFixed(2));

/**
 * Builds CSV content for the Sales Summary report.
 *
 * @param {Object} overview
 * @param {string} dateRangeLabel
 * @param {Object} [settings]
 * @returns {string}
 */
export const buildSalesSummaryCsv = (
  overview,
  dateRangeLabel = "All Time",
  settings
) => {
  const currencySymbol = normalizeStoreSettings(settings).currencySymbol;
  const headers = ["Metric", "Value", "Date Range", "Notes"];
  const rows = [
    [
      `Product Revenue (${currencySymbol})`,
      roundMoney(overview.totalRevenue),
      dateRangeLabel,
      "Net product revenue (excludes cancelled orders and shipping fees)",
    ],
    [
      `Gross Product Subtotal (${currencySymbol})`,
      roundMoney(overview.grossProductSubtotal),
      dateRangeLabel,
      "Product subtotal before coupon discounts (excludes cancelled orders)",
    ],
    [
      `Discounts Given (${currencySymbol})`,
      roundMoney(overview.totalDiscounts),
      dateRangeLabel,
      "Coupon discounts applied on non-cancelled orders",
    ],
    [
      `Shipping Fees Collected (${currencySymbol})`,
      roundMoney(overview.totalShipping),
      dateRangeLabel,
      "Shipping fees on non-cancelled orders (separate from product revenue)",
    ],
    [
      `Total Order Billing Value (${currencySymbol})`,
      roundMoney(overview.totalOrderValue),
      dateRangeLabel,
      "Stored order totals including shipping (excludes cancelled orders)",
    ],
    [
      `Average Order Value - Net Product (${currencySymbol})`,
      roundMoney(overview.averageOrderValue),
      dateRangeLabel,
      "Product revenue divided by active (non-cancelled) orders",
    ],
    [
      "Total Orders",
      overview.totalOrders,
      dateRangeLabel,
      "All orders in selected date range",
    ],
    [
      "Active Orders",
      overview.activeOrders,
      dateRangeLabel,
      "Non-cancelled orders",
    ],
    [
      "Pending Orders",
      overview.pendingOrders,
      dateRangeLabel,
      "Orders with Pending status",
    ],
    [
      "Completed Orders (Delivered)",
      overview.completedOrders,
      dateRangeLabel,
      "Orders with Delivered status",
    ],
    [
      "Cancelled Orders",
      overview.cancelledOrders,
      dateRangeLabel,
      "Excluded from revenue and units sold",
    ],
    [
      "Total Products Sold (Units)",
      overview.totalProductsSold,
      dateRangeLabel,
      "Units sold across non-cancelled orders",
    ],
  ];

  return buildCsvString(headers, rows);
};

/**
 * Builds CSV content for the Best-Selling Products report.
 *
 * @param {Array} bestSelling
 * @param {string} [dateRangeLabel]
 * @param {Object} [settings]
 * @returns {string}
 */
export const buildBestSellingProductsCsv = (
  bestSelling = [],
  dateRangeLabel = "All Time",
  settings
) => {
  const currencySymbol = normalizeStoreSettings(settings).currencySymbol;
  const headers = [
    "Rank",
    "Product ID",
    "Product Name",
    "Category",
    "Units Sold",
    `Product Revenue (${currencySymbol})`,
    "Orders Count",
    "Date Range",
  ];
  const rows = bestSelling.map((item) => [
    item.rank,
    item.productId,
    item.name,
    item.category,
    item.unitsSold,
    roundMoney(item.revenue),
    item.ordersCount,
    dateRangeLabel,
  ]);
  return buildCsvString(headers, rows);
};

/**
 * Builds CSV content for the Sales by Category report.
 *
 * @param {Array} categoryStats
 * @param {string} [dateRangeLabel]
 * @param {Object} [settings]
 * @returns {string}
 */
export const buildSalesByCategoryCsv = (
  categoryStats = [],
  dateRangeLabel = "All Time",
  settings
) => {
  const currencySymbol = normalizeStoreSettings(settings).currencySymbol;
  const headers = [
    "Category",
    "Units Sold",
    `Product Revenue (${currencySymbol})`,
    "Share of Product Revenue (%)",
    "Orders Count",
    "Date Range",
  ];
  const rows = categoryStats.map((item) => [
    item.category,
    item.unitsSold,
    roundMoney(item.revenue),
    Number(item.percentage.toFixed(2)),
    item.ordersCount,
    dateRangeLabel,
  ]);
  return buildCsvString(headers, rows);
};

/**
 * Builds CSV content for the Order Status report.
 *
 * @param {Array} statusStats
 * @param {string} [dateRangeLabel]
 * @param {Object} [settings]
 * @returns {string}
 */
export const buildOrderStatusCsv = (
  statusStats = [],
  dateRangeLabel = "All Time",
  settings
) => {
  const currencySymbol = normalizeStoreSettings(settings).currencySymbol;
  const headers = [
    "Order Status",
    "Order Count",
    "Share of Orders (%)",
    `Order Total Value (${currencySymbol})`,
    `Product Revenue (${currencySymbol})`,
    "Date Range",
  ];
  const rows = statusStats.map((item) => [
    item.status,
    item.count,
    Number(item.percentage.toFixed(2)),
    roundMoney(item.totalValue),
    roundMoney(item.productRevenue),
    dateRangeLabel,
  ]);
  return buildCsvString(headers, rows);
};

/**
 * Triggers a browser CSV file download with UTF-8 BOM for spreadsheet compatibility.
 *
 * @param {string} filename
 * @param {string} csvContent
 */
export const downloadCsv = (filename, csvContent) => {
  const blob = new Blob(["\uFEFF" + csvContent], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};
