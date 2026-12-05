/* global process */
/**
 * Verification tests for Order Analytics & Sales Reports utilities.
 */

import assert from "node:assert/strict";
import {
  buildBestSellingProductsCsv,
  buildOrderStatusCsv,
  buildRevenueSeries,
  buildSalesByCategoryCsv,
  buildSalesSummaryCsv,
  computeBestSellingProducts,
  computeOrderStatusStats,
  computeSalesByCategory,
  computeSalesByDatePresets,
  computeSalesOverview,
  escapeCsvCell,
  filterOrdersByDateRange,
  ORDER_STATUSES,
} from "../src/utils/analyticsUtils.js";

const results = [];

function runScenario(num, name, fn) {
  try {
    fn();
    results.push({ num, name, passed: true });
    console.log(`✅ Scenario ${num}: ${name} - PASSED`);
  } catch (err) {
    results.push({ num, name, passed: false, error: err.message });
    console.error(`❌ Scenario ${num}: ${name} - FAILED:`, err.message);
  }
}

const sampleProducts = [
  {
    id: 1,
    name: "Wireless Headphones",
    category: "Electronics",
    image: "https://example.com/headphones.jpg",
  },
  {
    id: 3,
    name: "Running Shoes",
    category: "Fashion",
    image: "https://example.com/shoes.jpg",
  },
  {
    id: 12,
    name: 'Travel Wallet, "Deluxe" Edition',
    category: "Accessories",
    image: "https://example.com/wallet.jpg",
  },
  {
    id: 99,
    name: "Mystery Gift",
    category: "",
    image: "",
  },
];

// Reference local date: Wednesday, Nov 25, 2026 14:00 local time
const refDate = new Date(2026, 10, 25, 14, 0, 0, 0);
const localIso = (y, m, d, h = 12, min = 0) =>
  new Date(y, m - 1, d, h, min, 0, 0).toISOString();

const sampleOrders = [
  // Order 1: Today, Delivered, multi-item + coupon + shipping
  {
    id: "ord-today-1",
    date: localIso(2026, 11, 25, 9, 30),
    status: "Delivered",
    items: [
      { id: 1, name: "Wireless Headphones", price: 1500, quantity: 2, category: "Electronics" },
      {
        id: 3,
        name: "Running Shoes",
        price: 1000,
        quantity: 1,
        category: "Fashion",
        selectedVariant: { id: "v_42_red", size: "42", color: "Red" },
      },
    ],
    subtotal: 4000,
    shippingFee: 100,
    discountAmount: 400, // 10% off
    total: 3700, // productRevenue = 3600
  },
  // Order 2: Same week (Monday Nov 23), Pending, another variant of Running Shoes
  {
    id: "ord-week-2",
    date: localIso(2026, 11, 23, 18, 15),
    status: "Pending",
    items: [
      {
        id: 3,
        name: "Running Shoes",
        price: 1000,
        quantity: 3,
        selectedVariant: { id: "v_43_blk", size: "43", color: "Black" },
      },
    ],
    subtotal: 3000,
    shippingFee: 100,
    discountAmount: 0,
    total: 3100, // productRevenue = 3000
  },
  // Order 3: Earlier this month (Nov 5), Processing, special chars in name + missing category
  {
    id: "ord-month-3",
    date: localIso(2026, 11, 5, 0, 5),
    status: "Processing",
    items: [
      { id: 12, name: 'Travel Wallet, "Deluxe" Edition', price: 550, quantity: 2 },
      { id: 99, name: "Mystery Gift", price: 200, quantity: 1 },
    ],
    subtotal: 1300,
    shippingFee: 100,
    discountAmount: 0,
    total: 1400, // productRevenue = 1300
  },
  // Order 4: Today, Cancelled — MUST be excluded from revenue & products sold
  {
    id: "ord-today-cancelled",
    date: localIso(2026, 11, 25, 11, 0),
    status: "Cancelled",
    items: [
      { id: 1, name: "Wireless Headphones", price: 1500, quantity: 10, category: "Electronics" },
    ],
    subtotal: 15000,
    shippingFee: 100,
    discountAmount: 0,
    total: 15100,
  },
  // Order 5: Older month (Aug 12, 2026), Shipped
  {
    id: "ord-aug-5",
    date: localIso(2026, 8, 12, 16, 45),
    status: "Shipped",
    items: [
      { id: 1, name: "Wireless Headphones", price: 1500, quantity: 1, category: "Electronics" },
    ],
    subtotal: 1500,
    shippingFee: 100,
    discountAmount: 0,
    total: 1600, // productRevenue = 1500
  },
];

runScenario(1, "Sales overview excludes cancelled orders & shipping and distinguishes financial totals", () => {
  const ov = computeSalesOverview(sampleOrders);

  assert.equal(ov.totalOrders, 5);
  assert.equal(ov.activeOrders, 4);
  assert.equal(ov.pendingOrders, 1);
  assert.equal(ov.processingOrders, 1);
  assert.equal(ov.shippedOrders, 1);
  assert.equal(ov.completedOrders, 1);
  assert.equal(ov.cancelledOrders, 1);

  // Active product revenue: 3600 + 3000 + 1300 + 1500 = 9400 (shipping 400 excluded, cancelled 15100 excluded)
  assert.equal(ov.totalRevenue, 9400);
  assert.equal(ov.grossProductSubtotal, 9800);
  assert.equal(ov.totalDiscounts, 400);
  assert.equal(ov.totalShipping, 400);
  assert.equal(ov.totalOrderValue, 9800); // 3700 + 3100 + 1400 + 1600
  assert.equal(ov.totalProductsSold, 10); // (2+1) + 3 + (2+1) + 1 = 10
  assert.equal(ov.averageOrderValue, 9400 / 4);
});

runScenario(2, "Sales by date presets (Today, This Week, This Month, All Time) & range filtering", () => {
  const presets = computeSalesByDatePresets(sampleOrders, refDate);

  // Today (Nov 25): only ord-today-1 is active (3600 rev, 3 units); ord-today-cancelled is excluded from revenue
  assert.equal(presets.today.revenue, 3600);
  assert.equal(presets.today.activeOrders, 1);
  assert.equal(presets.today.cancelledOrders, 1);
  assert.equal(presets.today.unitsSold, 3);

  // This Week (Mon Nov 23 - Sun Nov 29): ord-today-1 (3600) + ord-week-2 (3000) = 6600
  assert.equal(presets.week.revenue, 6600);
  assert.equal(presets.week.activeOrders, 2);
  assert.equal(presets.week.unitsSold, 6);

  // This Month (Nov 1 - Nov 30): + ord-month-3 (1300) = 7900
  assert.equal(presets.month.revenue, 7900);
  assert.equal(presets.month.activeOrders, 3);
  assert.equal(presets.month.unitsSold, 9);

  // All Time: + ord-aug-5 (1500) = 9400
  assert.equal(presets.allTime.revenue, 9400);
  assert.equal(presets.allTime.activeOrders, 4);
  assert.equal(presets.allTime.unitsSold, 10);

  // Custom date range boundary test (Nov 5 inclusive)
  const nov5Only = filterOrdersByDateRange(sampleOrders, {
    startDate: "2026-11-05",
    endDate: "2026-11-05",
  });
  assert.equal(nov5Only.length, 1);
  assert.equal(nov5Only[0].id, "ord-month-3");

  // Invalid date range (start > end) returns []
  const invalid = filterOrdersByDateRange(sampleOrders, {
    startDate: "2026-11-26",
    endDate: "2026-11-20",
  });
  assert.equal(invalid.length, 0);
});

runScenario(3, "Revenue chart uses daily for short ranges with zero-sales days and monthly for long ranges", () => {
  const dailySeries = buildRevenueSeries(sampleOrders, {
    startDate: "2026-11-22",
    endDate: "2026-11-25",
    referenceDate: refDate,
  });

  assert.equal(dailySeries.granularity, "daily");
  assert.equal(dailySeries.points.length, 4); // Nov 22, 23, 24, 25
  assert.deepEqual(
    dailySeries.points.map((p) => p.revenue),
    [0, 3000, 0, 3600]
  );

  // Single-day range
  const singleDay = buildRevenueSeries(sampleOrders, {
    startDate: "2026-11-25",
    endDate: "2026-11-25",
    referenceDate: refDate,
  });
  assert.equal(singleDay.granularity, "daily");
  assert.equal(singleDay.points.length, 1);
  assert.equal(singleDay.points[0].revenue, 3600);

  // Long range (> 45 days): Aug 1 to Nov 30 -> monthly with zero-sales Sep & Oct
  const monthlySeries = buildRevenueSeries(sampleOrders, {
    startDate: "2026-08-01",
    endDate: "2026-11-30",
    referenceDate: refDate,
  });
  assert.equal(monthlySeries.granularity, "monthly");
  assert.equal(monthlySeries.points.length, 4); // Aug, Sep, Oct, Nov
  assert.equal(monthlySeries.points[3].shortLabel, "Nov 2026");
  assert.deepEqual(
    monthlySeries.points.map((p) => p.revenue),
    [1500, 0, 0, 7900]
  );
});

runScenario(4, "Best-selling products aggregates variants under parent product and excludes cancelled orders", () => {
  const best = computeBestSellingProducts(sampleOrders, sampleProducts);

  // Running Shoes: 1 (v_42_red) + 3 (v_43_blk) = 4 units (Rank #1)
  // Wireless Headphones: 2 (today) + 1 (aug) = 3 units (Rank #2); 10 cancelled units excluded!
  // Travel Wallet: 2 units (Rank #3)
  // Mystery Gift: 1 unit (Rank #4)
  assert.equal(best.length, 4);
  assert.equal(best[0].rank, 1);
  assert.equal(best[0].productId, "3");
  assert.equal(best[0].name, "Running Shoes");
  assert.equal(best[0].unitsSold, 4);
  assert.equal(best[0].variantCount, 2);
  // Revenue for Running Shoes: (1000/4000)*3600 + 3000 = 900 + 3000 = 3900
  assert.equal(best[0].revenue, 3900);

  assert.equal(best[1].rank, 2);
  assert.equal(best[1].productId, "1");
  assert.equal(best[1].unitsSold, 3);
  // Revenue for Headphones: (3000/4000)*3600 + 1500 = 2700 + 1500 = 4200
  assert.equal(best[1].revenue, 4200);
});

runScenario(5, "Sales by category handles missing categories gracefully and percentages sum to 100%", () => {
  const cats = computeSalesByCategory(sampleOrders, sampleProducts);
  const byName = new Map(cats.map((c) => [c.category, c]));

  assert.equal(byName.get("Electronics").revenue, 4200);
  assert.equal(byName.get("Electronics").unitsSold, 3);
  assert.equal(byName.get("Fashion").revenue, 3900);
  assert.equal(byName.get("Fashion").unitsSold, 4);
  assert.equal(byName.get("Accessories").revenue, 1100);
  assert.equal(byName.get("Accessories").unitsSold, 2);
  assert.equal(byName.get("Uncategorized").revenue, 200);
  assert.equal(byName.get("Uncategorized").unitsSold, 1);

  const totalPct = cats.reduce((s, c) => s + c.percentage, 0);
  assert.ok(Math.abs(totalPct - 100) < 0.001);
});

runScenario(6, "Order status statistics covers all 5 project statuses accurately", () => {
  const stats = computeOrderStatusStats(sampleOrders);
  assert.deepEqual(
    stats.map((s) => s.status),
    ORDER_STATUSES
  );
  stats.forEach((s) => {
    assert.equal(s.count, 1);
    assert.equal(s.percentage, 20);
  });
  const cancelledStat = stats.find((s) => s.status === "Cancelled");
  assert.equal(cancelledStat.productRevenue, 0);
  assert.equal(cancelledStat.totalValue, 15100);
});

runScenario(7, "CSV exports include clear headings, escape commas/quotes, and respect date range", () => {
  assert.equal(escapeCsvCell('Hello, "World"'), '"Hello, ""World"""');

  const novOrders = filterOrdersByDateRange(sampleOrders, {
    startDate: "2026-11-01",
    endDate: "2026-11-30",
  });
  const novOverview = computeSalesOverview(novOrders);
  const novBest = computeBestSellingProducts(novOrders, sampleProducts);
  const novCats = computeSalesByCategory(novOrders, sampleProducts);
  const novStatus = computeOrderStatusStats(novOrders);

  const summaryCsv = buildSalesSummaryCsv(novOverview, "Nov 1, 2026 – Nov 30, 2026");
  assert.match(summaryCsv, /"Metric","Value","Date Range","Notes"/);
  assert.match(summaryCsv, /"Product Revenue \(Birr\)","7900"/);

  const bestCsv = buildBestSellingProductsCsv(novBest, "Nov 1, 2026 – Nov 30, 2026");
  assert.match(bestCsv, /"Rank","Product ID","Product Name","Category","Units Sold"/);
  assert.match(bestCsv, /"Travel Wallet, ""Deluxe"" Edition"/);

  const catCsv = buildSalesByCategoryCsv(novCats, "Nov 1, 2026 – Nov 30, 2026");
  assert.match(catCsv, /"Category","Units Sold","Product Revenue \(Birr\)","Share of Product Revenue \(%\)"/);

  const statusCsv = buildOrderStatusCsv(novStatus, "Nov 1, 2026 – Nov 30, 2026");
  assert.match(statusCsv, /"Order Status","Order Count","Share of Orders \(%\)"/);
  assert.match(statusCsv, /"Shipped","0","0"/);
});

runScenario(8, "Regression: multi-product orders, variants, discounts, shipping, and cancelled orders reconcile exactly", () => {
  const regressionProducts = [
    { id: 1, name: "Wireless Headphones", category: "Electronics", image: "" },
    { id: 2, name: "Smart Watch", category: "Electronics", image: "" },
    { id: 3, name: "Running Shoes", category: "Fashion", image: "" },
    { id: 4, name: "Backpack", category: "Accessories", image: "" },
  ];

  const regressionOrders = [
    // Multi-product + multiple variants of same parent + 20% discount + shipping
    {
      id: "reg-1",
      date: localIso(2026, 11, 20, 10, 0),
      status: "Delivered",
      items: [
        {
          id: 3,
          name: "Running Shoes",
          price: 2000,
          quantity: 2,
          category: "Fashion",
          selectedVariant: { id: "v_41_red", size: "41", color: "Red" },
        },
        {
          id: 3,
          name: "Running Shoes",
          price: 2000,
          quantity: 1,
          category: "Fashion",
          selectedVariant: { id: "v_42_blk", size: "42", color: "Black" },
        },
        {
          id: 1,
          name: "Wireless Headphones",
          price: 1500,
          quantity: 2,
          category: "Electronics",
        },
      ],
      subtotal: 9000,
      discountAmount: 1800, // SAVE20
      shippingFee: 100,
      total: 7300, // net product revenue = 7200
    },
    // Non-integer proportional split (3 items splitting 1000 Birr net revenue) + shipping
    {
      id: "reg-2",
      date: localIso(2026, 11, 21, 15, 30),
      status: "Processing",
      items: [
        { id: 1, name: "Wireless Headphones", price: 500, quantity: 1, category: "Electronics" },
        { id: 2, name: "Smart Watch", price: 500, quantity: 1, category: "Electronics" },
        { id: 4, name: "Backpack", price: 500, quantity: 1, category: "Accessories" },
      ],
      subtotal: 1500,
      discountAmount: 500,
      shippingFee: 100,
      total: 1100, // net product revenue = 1000
    },
    // Large gross subtotal with discount so gross (41,550) > net product revenue (37,900)
    {
      id: "reg-3",
      date: localIso(2026, 11, 22, 12, 0),
      status: "Shipped",
      items: [
        { id: 2, name: "Smart Watch", price: 2500, quantity: 10, category: "Electronics" },
        { id: 4, name: "Backpack", price: 1655, quantity: 10, category: "Accessories" },
      ],
      subtotal: 41550,
      discountAmount: 3650,
      shippingFee: 100,
      total: 38000, // net product revenue = 37,900
    },
    // Cancelled order with variants and discount — must be completely excluded
    {
      id: "reg-cancelled",
      date: localIso(2026, 11, 22, 14, 0),
      status: "Cancelled",
      items: [
        {
          id: 3,
          name: "Running Shoes",
          price: 2000,
          quantity: 5,
          selectedVariant: { id: "v_41_red", size: "41", color: "Red" },
        },
        { id: 4, name: "Backpack", price: 1200, quantity: 3 },
      ],
      subtotal: 13600,
      discountAmount: 1360,
      shippingFee: 100,
      total: 12340,
    },
    // Out-of-range order (excluded when filtered)
    {
      id: "reg-oct",
      date: localIso(2026, 10, 15, 9, 0),
      status: "Delivered",
      items: [{ id: 1, name: "Wireless Headphones", price: 1500, quantity: 4, category: "Electronics" }],
      subtotal: 6000,
      discountAmount: 0,
      shippingFee: 100,
      total: 6100,
    },
  ];

  // Unfiltered reconciliation
  const allOverview = computeSalesOverview(regressionOrders);
  const allProducts = computeBestSellingProducts(regressionOrders, regressionProducts);
  const allCategories = computeSalesByCategory(regressionOrders, regressionProducts);
  const allSeries = buildRevenueSeries(regressionOrders, {
    startDate: "2026-10-15",
    endDate: "2026-11-22",
  });

  const expectedAllRevenue = 7200 + 1000 + 37900 + 6000; // 52,100
  assert.equal(allOverview.totalRevenue, expectedAllRevenue);

  const sumProductRevAll = allProducts.reduce((s, p) => s + p.revenue, 0);
  const sumCategoryRevAll = allCategories.reduce((s, c) => s + c.revenue, 0);
  const sumSeriesRevAll = allSeries.points.reduce((s, pt) => s + pt.revenue, 0);

  assert.ok(Math.abs(sumProductRevAll - allOverview.totalRevenue) < 1e-9);
  assert.ok(Math.abs(sumCategoryRevAll - allOverview.totalRevenue) < 1e-9);
  assert.ok(Math.abs(sumSeriesRevAll - allOverview.totalRevenue) < 1e-9);

  // Filtered reconciliation (Nov 20 - Nov 22)
  const novFiltered = filterOrdersByDateRange(regressionOrders, {
    startDate: "2026-11-20",
    endDate: "2026-11-22",
  });
  const novOv = computeSalesOverview(novFiltered);
  const novProd = computeBestSellingProducts(novFiltered, regressionProducts);
  const novCat = computeSalesByCategory(novFiltered, regressionProducts);
  const novStatus = computeOrderStatusStats(novFiltered);

  const expectedNovRevenue = 7200 + 1000 + 37900; // 46,100
  assert.equal(novOv.totalRevenue, expectedNovRevenue);
  assert.ok(Math.abs(novProd.reduce((s, p) => s + p.revenue, 0) - expectedNovRevenue) < 1e-9);
  assert.ok(Math.abs(novCat.reduce((s, c) => s + c.revenue, 0) - expectedNovRevenue) < 1e-9);
  assert.ok(
    Math.abs(
      novStatus
        .filter((s) => s.status !== "Cancelled")
        .reduce((sum, s) => sum + s.productRevenue, 0) - expectedNovRevenue
    ) < 1e-9
  );

  // Verify variants aggregated under parent Running Shoes (id: 3): 3 units, 4800 Birr (no duplication, cancelled excluded)
  const shoes = novProd.find((p) => p.productId === "3");
  assert.equal(shoes.unitsSold, 3);
  assert.equal(shoes.variantCount, 2);
  assert.equal(shoes.revenue, 4800);

  // Verify reg-3 alone reconciles to 37,900 net (not 41,550 gross)
  const reg3Only = filterOrdersByDateRange(regressionOrders, {
    startDate: "2026-11-22",
    endDate: "2026-11-22",
  });
  const reg3Ov = computeSalesOverview(reg3Only);
  const reg3Prod = computeBestSellingProducts(reg3Only, regressionProducts);
  assert.equal(reg3Ov.totalRevenue, 37900);
  assert.equal(reg3Ov.grossProductSubtotal, 41550);
  assert.ok(Math.abs(reg3Prod.reduce((s, p) => s + p.revenue, 0) - 37900) < 1e-9);
});

runScenario(9, "Malformed historical item records do not produce NaN analytics or hide valid orders", () => {
  const validOrder = {
    id: "valid-next-to-malformed",
    date: localIso(2026, 11, 25),
    status: "Delivered",
    items: [{ id: 1, name: "Wireless Headphones", price: 100, quantity: 2 }],
    subtotal: 200,
    shippingFee: 0,
    total: 200,
  };
  const malformedOrder = {
    id: "malformed-items",
    date: localIso(2026, 11, 25),
    status: "Pending",
    items: [null, { name: "Broken", price: null, quantity: "invalid" }],
  };
  const overview = computeSalesOverview([malformedOrder, validOrder]);
  assert.equal(overview.totalOrders, 2);
  assert.equal(overview.totalRevenue, 200);
  assert.equal(overview.totalProductsSold, 2);
  assert.ok(
    [
      overview.totalRevenue,
      overview.grossProductSubtotal,
      overview.totalDiscounts,
      overview.totalShipping,
      overview.totalOrderValue,
    ].every(Number.isFinite)
  );
  assert.equal(
    computeBestSellingProducts([malformedOrder, validOrder], sampleProducts)[0]
      .productId,
    "1"
  );
});

const passed = results.filter((r) => r.passed).length;
console.log(`\nPassed ${passed}/${results.length} order analytics unit scenarios.`);
if (passed !== results.length) {
  process.exit(1);
}
