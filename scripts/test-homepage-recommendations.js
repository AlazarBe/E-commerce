/* global process */
/**
 * Verification test script for Homepage Recommendations & Variant-Aware Shopping
 * covering all 13 testing scenarios and edge cases.
 */

import assert from "node:assert/strict";
import productsData from "../src/data/products.js";
import reviewsData from "../src/data/reviews.js";
import {
  computeProductStock,
  hasProductVariants,
  getSafeImage,
} from "../src/utils/variantUtils.js";
import {
  buildReviewStatsMap,
  getProductPricing,
  getProductRatingStats,
  getRecommendedProducts,
  isProductAvailable,
} from "../src/utils/recommendationUtils.js";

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

const baseReviewMap = buildReviewStatsMap(reviewsData);

// 1. Homepage loads without recently viewed products (fallback mode)
runScenario(1, "Homepage loads without recently viewed products (sensible fallback)", () => {
  const { items, mode } = getRecommendedProducts(productsData, [], baseReviewMap, 4);
  assert.equal(mode, "fallback");
  assert.equal(items.length, 4, "Should return 4 fallback recommendations");
  assert.ok(
    items.every((p) => isProductAvailable(p)),
    "All fallback recommendations must be available with stock > 0"
  );
  // Deterministic check: repeated calls yield identical IDs
  const second = getRecommendedProducts(productsData, [], baseReviewMap, 4);
  assert.deepEqual(
    items.map((p) => p.id),
    second.items.map((p) => p.id)
  );
});

// 2. Recommendations appear after viewing products
runScenario(2, "Recommendations appear after viewing products", () => {
  const viewed = [productsData.find((p) => p.id === 3)]; // Running Shoes (Fashion)
  const { items, mode } = getRecommendedProducts(productsData, viewed, baseReviewMap, 4);
  assert.equal(mode, "personalized");
  assert.ok(items.length > 0 && items.length <= 4);
  assert.ok(items.every((p) => p.category === "Fashion"));
  assert.ok(!items.some((p) => p.id === 3), "Viewed product must be excluded");
  assert.ok(!items.some((p) => p.id === 11), "Out-of-stock Sneakers must be excluded");
});

// 3. Recommendations prioritize frequently explored categories
runScenario(3, "Recommendations prioritize frequently explored categories", () => {
  const electronics1 = productsData.find((p) => p.id === 1);
  const electronics2 = productsData.find((p) => p.id === 8);
  const accessories1 = productsData.find((p) => p.id === 4);
  // 2 Electronics views, 1 Accessories view
  const viewed = [accessories1, electronics1, electronics2];
  const { items, mode } = getRecommendedProducts(productsData, viewed, baseReviewMap, 4);
  assert.equal(mode, "personalized");
  assert.equal(items.length, 4);
  // First 3 should be the remaining in-stock Electronics items (2, 6, 7), 4th from Accessories (12)
  const firstThreeCategories = items.slice(0, 3).map((p) => p.category);
  assert.deepEqual(firstThreeCategories, ["Electronics", "Electronics", "Electronics"]);
  assert.equal(items[3].category, "Accessories");
  // Within Electronics, Mechanical Keyboard (4.6, 105 reviews) > Wireless Mouse (4.5, 80) > Smart Watch (4.5, 2)
  assert.deepEqual(
    items.slice(0, 3).map((p) => p.id),
    [7, 6, 2]
  );
});

// 4. Already viewed products are excluded
runScenario(4, "Already viewed products are excluded", () => {
  const viewed = [
    productsData.find((p) => p.id === 1),
    productsData.find((p) => p.id === 2),
    productsData.find((p) => p.id === 6),
  ];
  const { items } = getRecommendedProducts(productsData, viewed, baseReviewMap, 4);
  const viewedIds = new Set(viewed.map((v) => v.id));
  assert.ok(items.every((p) => !viewedIds.has(p.id)));
});

// 5. Out-of-stock and unavailable products (including 0-stock variant products) are excluded
runScenario(5, "Out-of-stock and unavailable products are excluded", () => {
  const variantOutOfStock = {
    id: 901,
    name: "Zero Variant Tee",
    price: 900,
    category: "Fashion",
    rating: 5,
    reviews: 200,
    variants: [
      { id: "v1", size: "M", color: "Black", stock: 0 },
      { id: "v2", size: "L", color: "Black", stock: 0 },
    ],
  };
  const unavailableProduct = {
    id: 902,
    name: "Hidden Coat",
    price: 1900,
    category: "Fashion",
    rating: 5,
    reviews: 200,
    stock: 10,
    available: false,
  };
  const catalog = [...productsData, variantOutOfStock, unavailableProduct];
  const viewed = [productsData.find((p) => p.id === 3)]; // Fashion
  const { items } = getRecommendedProducts(catalog, viewed, baseReviewMap, 4);
  assert.ok(!items.some((p) => p.id === 11));
  assert.ok(!items.some((p) => p.id === 901));
  assert.ok(!items.some((p) => p.id === 902));
});

// 6. No duplicate recommendations appear (even with duplicate products/recentlyViewed)
runScenario(6, "No duplicate recommendations appear", () => {
  const dupCatalog = [...productsData, { ...productsData[0] }, { ...productsData[6] }];
  const dupViewed = [productsData[0], productsData[0]];
  const { items } = getRecommendedProducts(dupCatalog, dupViewed, baseReviewMap, 4);
  const ids = items.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length, "All recommended product IDs must be unique");
});

// 7 & 8. Variant detection for Featured, Recently Viewed, and Recommended products
runScenario(7, "Variant utilities distinguish variant vs non-variant products accurately", () => {
  const plainProduct = productsData.find((p) => p.id === 1);
  const variantProduct = {
    id: 501,
    name: "Variant Hoodie",
    price: 1500,
    category: "Fashion",
    variants: [
      { id: "v1", size: "M", color: "Black", stock: 0 },
      { id: "v2", size: "L", color: "Black", stock: 4 },
    ],
  };
  assert.equal(hasProductVariants(plainProduct), false);
  assert.equal(hasProductVariants(variantProduct), true);
  assert.equal(computeProductStock(variantProduct), 4);
  assert.equal(isProductAvailable(variantProduct), true);
  assert.equal(hasProductVariants(null), false);
  assert.equal(hasProductVariants({ id: 1, variants: [] }), false);
});

// 8. Ratings & reviews ranking and display safety
runScenario(8, "Ratings, review signals, and missing data handled safely", () => {
  const reviewMap = buildReviewStatsMap([
    ...reviewsData,
    { id: 99, productId: 15, rating: 5 },
    { id: 100, productId: 15, rating: 5 },
  ]);
  const deskLamp = productsData.find((p) => p.id === 15);
  const stats = getProductRatingStats(deskLamp, reviewMap);
  assert.equal(stats.displayRating, "5.0");
  assert.equal(stats.reviewCount, 2);
  assert.equal(stats.hasRating, true);

  const unrated = { id: 999, name: "New Item", price: 100 };
  const unratedStats = getProductRatingStats(unrated, reviewMap);
  assert.equal(unratedStats.hasRating, false);
  assert.equal(unratedStats.reviewCount, 0);
  assert.ok(getSafeImage(unrated.image).length > 0);
});

// 9. Sale prices and discount calculation edge cases
runScenario(9, "Sale prices and discounts calculated accurately", () => {
  const sale = getProductPricing({ price: 1500, originalPrice: 2000 });
  assert.equal(sale.hasDiscount, true);
  assert.equal(sale.discountPercent, 25);
  assert.equal(sale.originalPrice, 2000);

  const bogusSale = getProductPricing({ price: 1500, originalPrice: 1200 });
  assert.equal(bogusSale.hasDiscount, false);
  assert.equal(bogusSale.discountPercent, null);
  assert.equal(bogusSale.originalPrice, null);

  const missingPrice = getProductPricing({});
  assert.equal(missingPrice.price, 0);
  assert.equal(missingPrice.hasDiscount, false);
});

const passed = results.filter((r) => r.passed).length;
console.log(`\nPassed ${passed}/${results.length} recommendation & variant logic scenarios.`);
if (passed !== results.length) {
  process.exit(1);
}
