import { computeProductStock } from "./variantUtils.js";

const PRIOR_WEIGHT = 5;
const PRIOR_MEAN = 3.5;

const getValidNonNegativePrice = (value) => {
  if (
    (typeof value !== "number" && typeof value !== "string") ||
    (typeof value === "string" && value.trim() === "")
  ) {
    return null;
  }

  const price = Number(value);
  return Number.isFinite(price) && price >= 0 ? price : null;
};

/**
 * Checks whether a product is valid, available for purchase, and has positive stock.
 *
 * @param {Object} product
 * @returns {boolean}
 */
export const isProductAvailable = (product) => {
  if (!product || product.id == null) return false;
  if (
    product.available === false ||
    product.isAvailable === false ||
    product.status === "unavailable" ||
    product.status === "inactive"
  ) {
    return false;
  }
  return computeProductStock(product) > 0;
};

/**
 * Calculates price, originalPrice, and discount percentage safely for a product.
 *
 * @param {Object} product
 * @returns {{ price: number, originalPrice: number|null, hasDiscount: boolean, discountPercent: number|null }}
 */
export const getProductPricing = (product) => {
  const rawPrice = getValidNonNegativePrice(product?.price);
  const price = rawPrice ?? 0;
  const rawOriginal = getValidNonNegativePrice(product?.originalPrice);
  const hasDiscount =
    rawPrice !== null &&
    rawOriginal !== null &&
    rawOriginal > price &&
    rawOriginal > 0;

  const discountPercent = hasDiscount
    ? Math.round(((rawOriginal - price) / rawOriginal) * 100)
    : null;

  return {
    price,
    originalPrice: hasDiscount ? rawOriginal : null,
    hasDiscount,
    discountPercent:
      discountPercent && discountPercent > 0 ? discountPercent : null,
  };
};

/**
 * Indexes customer reviews by product ID for O(1) lookup.
 *
 * @param {Array} reviews
 * @returns {Map<string, { sum: number, count: number }>}
 */
export const buildReviewStatsMap = (reviews) => {
  const map = new Map();
  if (!Array.isArray(reviews)) return map;

  for (const review of reviews) {
    if (!review || review.productId == null) continue;
    const ratingNum = Number(review.rating);
    if (!Number.isFinite(ratingNum) || ratingNum < 0) continue;

    const key = String(review.productId);
    const current = map.get(key);
    if (current) {
      current.sum += ratingNum;
      current.count += 1;
    } else {
      map.set(key, { sum: ratingNum, count: 1 });
    }
  }

  return map;
};

/**
 * Resolves rating and review count for a product using customer reviews first,
 * falling back to baseline product rating metadata when available.
 *
 * @param {Object} product
 * @param {Map<string, { sum: number, count: number }>} reviewStatsMap
 * @returns {{ rating: number, reviewCount: number, displayRating: string, hasRating: boolean }}
 */
export const getProductRatingStats = (product, reviewStatsMap) => {
  if (!product || product.id == null) {
    return {
      rating: 0,
      reviewCount: 0,
      displayRating: "0.0",
      hasRating: false,
    };
  }

  const reviewStats = reviewStatsMap?.get(String(product.id));
  if (reviewStats && reviewStats.count > 0) {
    const avg = reviewStats.sum / reviewStats.count;
    return {
      rating: avg,
      reviewCount: reviewStats.count,
      displayRating: avg.toFixed(1),
      hasRating: true,
    };
  }

  const baseRating = Number(product.rating);
  const rawReviews = Number(product.reviews);
  const baseReviews =
    Number.isFinite(rawReviews) && rawReviews > 0 ? Math.floor(rawReviews) : 0;

  if (Number.isFinite(baseRating) && baseRating > 0) {
    return {
      rating: baseRating,
      reviewCount: baseReviews,
      displayRating: baseRating.toFixed(1),
      hasRating: true,
    };
  }

  return {
    rating: 0,
    reviewCount: baseReviews,
    displayRating: "0.0",
    hasRating: false,
  };
};

/**
 * Computes a deterministic Bayesian-weighted quality score from rating and review count.
 *
 * @param {{ rating: number, reviewCount: number, hasRating: boolean }} stats
 * @returns {number}
 */
export const computeRatingScore = (stats) => {
  if (!stats || !stats.hasRating || stats.rating <= 0) {
    return 0;
  }
  const effectiveCount = stats.reviewCount > 0 ? stats.reviewCount : 1;
  return (
    (effectiveCount * stats.rating + PRIOR_WEIGHT * PRIOR_MEAN) /
    (effectiveCount + PRIOR_WEIGHT)
  );
};

const compareById = (a, b) =>
  String(a.id).localeCompare(String(b.id), undefined, { numeric: true });

/**
 * Generates up to `limit` deterministic product recommendations based on recently viewed
 * category frequency, recency, availability/stock, and rating/review signals, with a
 * featured & top-rated fallback when no viewing history is available.
 *
 * @param {Array} products
 * @param {Array} recentlyViewed
 * @param {Map<string, { sum: number, count: number }>} reviewStatsMap
 * @param {number} limit
 * @returns {{ items: Array, mode: "personalized"|"fallback" }}
 */
export const getRecommendedProducts = (
  products,
  recentlyViewed,
  reviewStatsMap,
  limit = 4
) => {
  const maxItems = Math.max(0, Number(limit) || 0);
  if (!Array.isArray(products) || products.length === 0 || maxItems === 0) {
    return { items: [], mode: "fallback" };
  }

  const productsById = new Map();
  const uniqueAvailableProducts = [];

  for (const product of products) {
    if (!product || product.id == null) continue;
    const idKey = String(product.id);
    if (productsById.has(idKey)) continue;
    productsById.set(idKey, product);

    if (isProductAvailable(product)) {
      uniqueAvailableProducts.push(product);
    }
  }

  if (uniqueAvailableProducts.length === 0) {
    return { items: [], mode: "fallback" };
  }

  const viewedIds = new Set();
  const categoryStats = new Map();

  if (Array.isArray(recentlyViewed)) {
    recentlyViewed.forEach((viewed, index) => {
      if (!viewed || viewed.id == null) return;
      const idKey = String(viewed.id);
      if (viewedIds.has(idKey)) return;
      viewedIds.add(idKey);

      const liveProduct = productsById.get(idKey);
      const rawCategory = liveProduct?.category ?? viewed.category;
      const category =
        typeof rawCategory === "string" ? rawCategory.trim() : "";
      if (!category) return;

      const existing = categoryStats.get(category);
      if (existing) {
        existing.count += 1;
      } else {
        categoryStats.set(category, { count: 1, mostRecentIndex: index });
      }
    });
  }

  const candidates = uniqueAvailableProducts.filter(
    (product) => !viewedIds.has(String(product.id))
  );

  if (candidates.length === 0) {
    return { items: [], mode: "fallback" };
  }

  const scoredCandidates = candidates.map((product) => {
    const ratingStats = getProductRatingStats(product, reviewStatsMap);
    const qualityScore = computeRatingScore(ratingStats);
    const cat =
      typeof product.category === "string" ? product.category.trim() : "";
    const catInfo = cat ? categoryStats.get(cat) : null;

    return {
      product,
      ratingStats,
      qualityScore,
      categoryCount: catInfo ? catInfo.count : 0,
      categoryRecentIndex: catInfo ? catInfo.mostRecentIndex : Infinity,
    };
  });

  const categoryMatches = scoredCandidates.filter(
    (entry) => entry.categoryCount > 0
  );

  if (categoryMatches.length > 0) {
    categoryMatches.sort((a, b) => {
      if (b.categoryCount !== a.categoryCount) {
        return b.categoryCount - a.categoryCount;
      }
      if (a.categoryRecentIndex !== b.categoryRecentIndex) {
        return a.categoryRecentIndex - b.categoryRecentIndex;
      }
      if (b.qualityScore !== a.qualityScore) {
        return b.qualityScore - a.qualityScore;
      }
      if (Boolean(b.product.featured) !== Boolean(a.product.featured)) {
        return b.product.featured ? 1 : -1;
      }
      if (b.ratingStats.rating !== a.ratingStats.rating) {
        return b.ratingStats.rating - a.ratingStats.rating;
      }
      if (b.ratingStats.reviewCount !== a.ratingStats.reviewCount) {
        return b.ratingStats.reviewCount - a.ratingStats.reviewCount;
      }
      return compareById(a.product, b.product);
    });

    return {
      items: categoryMatches.slice(0, maxItems).map((entry) => entry.product),
      mode: "personalized",
    };
  }

  const fallbackCandidates = [...scoredCandidates].sort((a, b) => {
    const scoreA = a.qualityScore + (a.product.featured ? 0.8 : 0);
    const scoreB = b.qualityScore + (b.product.featured ? 0.8 : 0);
    if (scoreB !== scoreA) {
      return scoreB - scoreA;
    }
    if (b.qualityScore !== a.qualityScore) {
      return b.qualityScore - a.qualityScore;
    }
    if (Boolean(b.product.featured) !== Boolean(a.product.featured)) {
      return b.product.featured ? 1 : -1;
    }
    if (b.ratingStats.rating !== a.ratingStats.rating) {
      return b.ratingStats.rating - a.ratingStats.rating;
    }
    if (b.ratingStats.reviewCount !== a.ratingStats.reviewCount) {
      return b.ratingStats.reviewCount - a.ratingStats.reviewCount;
    }
    return compareById(a.product, b.product);
  });

  return {
    items: fallbackCandidates.slice(0, maxItems).map((entry) => entry.product),
    mode: "fallback",
  };
};
