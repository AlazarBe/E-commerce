/**
 * Default fallback image to avoid empty string src warnings.
 */
export const DEFAULT_PRODUCT_IMAGE =
  "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=800&q=80";

/**
 * Returns a valid non-empty image URL or the fallback image URL.
 * Never returns an empty string, preventing React / browser empty src reload warnings.
 *
 * @param {string|null|undefined} image
 * @returns {string}
 */
export const getSafeImage = (image) => {
  if (typeof image === "string" && image.trim().length > 0) {
    return image.trim();
  }
  return DEFAULT_PRODUCT_IMAGE;
};

/**
 * Checks whether a product has configured variants requiring option selection.
 *
 * @param {Object} product
 * @returns {boolean}
 */
export const hasProductVariants = (product) => {
  return Boolean(
    product && Array.isArray(product.variants) && product.variants.length > 0
  );
};

export const isValidNonNegativeWholeStock = (rawStock) => {
  if (typeof rawStock === "number") {
    return Number.isSafeInteger(rawStock) && rawStock >= 0;
  }
  if (typeof rawStock !== "string") return false;

  const trimmed = rawStock.trim();
  if (!/^\d+$/.test(trimmed)) return false;
  const stock = Number(trimmed);
  return Number.isSafeInteger(stock) && stock >= 0;
};

export const validateVariantStocks = (variants) => {
  if (!Array.isArray(variants)) {
    return { valid: false, variants: [], totalStock: null };
  }

  const validatedVariants = [];
  let totalStock = 0;
  for (const variant of variants) {
    if (
      !variant ||
      typeof variant !== "object" ||
      Array.isArray(variant) ||
      !isValidNonNegativeWholeStock(variant.stock)
    ) {
      return { valid: false, variants: [], totalStock: null };
    }

    const stock = Number(variant.stock);
    totalStock += stock;
    if (!Number.isSafeInteger(totalStock)) {
      return { valid: false, variants: [], totalStock: null };
    }
    validatedVariants.push({ ...variant, stock });
  }

  return { valid: true, variants: validatedVariants, totalStock };
};

/**
 * Calculates overall product stock.
 * If product has variants, stock is calculated as the sum of all variant stocks.
 * Otherwise returns the product's base stock.
 *
 * @param {Object} product
 * @returns {number}
 */
export const computeProductStock = (product) => {
  if (!product) return 0;
  if (Array.isArray(product.variants) && product.variants.length > 0) {
    return product.variants.reduce(
      (sum, v) => {
        const stock = Number(v.stock);
        return sum + (Number.isFinite(stock) ? Math.max(0, stock) : 0);
      },
      0
    );
  }
  return Math.max(0, parseInt(product.stock, 10) || 0);
};

/**
 * Formats variant attributes into a readable label (e.g. "Size: M / Color: Black" or "M / Black").
 *
 * @param {Object} variant
 * @param {boolean} short
 * @returns {string}
 */
export const formatVariantLabel = (variant, short = false) => {
  if (!variant) return "";
  if (short) {
    return [variant.size, variant.color].filter(Boolean).join(" / ");
  }
  return [
    variant.size && `Size: ${variant.size}`,
    variant.color && `Color: ${variant.color}`,
  ]
    .filter(Boolean)
    .join(" / ");
};

/**
 * Generates a unique cart item ID based on product ID and variant ID.
 *
 * @param {Object} product
 * @param {Object|null} variant
 * @returns {string}
 */
export const getCartItemId = (product, variant = null) => {
  const activeVariant = variant || product?.selectedVariant;
  if (activeVariant && activeVariant.id) {
    return `${product.id}-${activeVariant.id}`;
  }
  if (product?.cartItemId) {
    return String(product.cartItemId);
  }
  return String(product?.id || "");
};
