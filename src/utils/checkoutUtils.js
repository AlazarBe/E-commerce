import {
  BUY_AGAIN_ERRORS,
  getNormalizedItemKey,
  resolveLiveVariant,
} from "./buyAgainUtils.js";
import {
  calculateCheckoutShipping,
  checkMinimumOrderAmount,
} from "./storeSettingsUtils.js";
import { formatVariantLabel, getCartItemId, computeProductStock } from "./variantUtils.js";

export const CHECKOUT_ERRORS = {
  EMPTY_CART: "EMPTY_CART",
  INVALID_QUANTITY: "INVALID_QUANTITY",
  INVALID_STOCK: "INVALID_STOCK",
  INVALID_PRICE: "INVALID_PRICE",
  ...BUY_AGAIN_ERRORS,
};

const getValidWholeStock = (value) => {
  if (
    (typeof value !== "number" && typeof value !== "string") ||
    (typeof value === "string" && value.trim() === "")
  ) {
    return null;
  }

  const stock = Number(value);
  return Number.isSafeInteger(stock) && stock >= 0 ? stock : null;
};

const isProductPurchasable = (product) => {
  if (!product || product.id == null) return false;
  if (
    product.available === false ||
    product.isAvailable === false ||
    product.status === "unavailable" ||
    product.status === "inactive"
  ) {
    return false;
  }
  return true;
};

/**
 * Validates every item in the checkout cart against current live ProductContext data.
 * Detects deleted/unavailable products, missing/deleted variants, insufficient stock,
 * and price mismatches without mutating cart or product state.
 *
 * @param {Array} cart
 * @param {Array} liveProducts
 * @returns {{
 *   valid: boolean,
 *   hasBlockingErrors: boolean,
 *   hasPriceChanges: boolean,
 *   errors: Array,
 *   priceChanges: Array,
 *   validatedItems: Array
 * }}
 */
export const validateCheckoutCart = (cart = [], liveProducts = []) => {
  const safeCart = Array.isArray(cart) ? cart : [];
  const safeProducts = Array.isArray(liveProducts) ? liveProducts : [];

  if (safeCart.length === 0) {
    return {
      valid: false,
      hasBlockingErrors: true,
      hasPriceChanges: false,
      errors: [
        {
          reason: CHECKOUT_ERRORS.EMPTY_CART,
          itemKey: "",
          name: "Cart",
          message: "Your cart is empty. Add products before checking out.",
        },
      ],
      priceChanges: [],
      validatedItems: [],
    };
  }

  const errors = [];
  const priceChanges = [];
  const validatedItems = [];
  const cumulativeRequested = new Map();

  for (const cartItem of safeCart) {
    const itemKey = getNormalizedItemKey(cartItem);
    const fallbackName = cartItem?.name || "This product";

    if (!cartItem || cartItem.id == null) {
      errors.push({
        reason: CHECKOUT_ERRORS.INVALID_ITEM,
        itemKey,
        name: fallbackName,
        message: `"${fallbackName}" has an invalid product reference and cannot be purchased.`,
      });
      continue;
    }

    const liveProduct = safeProducts.find(
      (p) => p && p.id != null && String(p.id) === String(cartItem.id)
    );

    if (!liveProduct) {
      errors.push({
        reason: CHECKOUT_ERRORS.PRODUCT_NOT_FOUND,
        itemKey,
        name: fallbackName,
        message: `"${fallbackName}" is no longer available because it was removed from the store catalog.`,
      });
      continue;
    }

    const productName = liveProduct.name || fallbackName;

    if (!isProductPurchasable(liveProduct)) {
      errors.push({
        reason: CHECKOUT_ERRORS.PRODUCT_UNAVAILABLE,
        itemKey,
        name: productName,
        message: `"${productName}" is currently unavailable for purchase.`,
      });
      continue;
    }

    const variantCheck = resolveLiveVariant(liveProduct, cartItem);
    if (!variantCheck.valid) {
      if (variantCheck.reason === BUY_AGAIN_ERRORS.VARIANT_REQUIRED) {
        errors.push({
          reason: CHECKOUT_ERRORS.VARIANT_REQUIRED,
          itemKey,
          name: productName,
          message: `"${productName}" now requires selecting options (Size / Color). Please remove it and re-select options from the product page.`,
        });
      } else {
        const optLabel = variantCheck.variantLabel
          ? ` (${variantCheck.variantLabel})`
          : "";
        errors.push({
          reason: CHECKOUT_ERRORS.VARIANT_NOT_FOUND,
          itemKey,
          name: productName,
          message: `The selected option for "${productName}"${optLabel} is no longer available.`,
        });
      }
      continue;
    }

    const liveVariant = variantCheck.liveVariant;
    const variantLabel = liveVariant
      ? formatVariantLabel(liveVariant, false)
      : "";
    const displayName = variantLabel
      ? `${productName} (${variantLabel})`
      : productName;

    const rawQty = Number(cartItem.quantity);
    if (!Number.isSafeInteger(rawQty) || rawQty <= 0) {
      errors.push({
        reason: CHECKOUT_ERRORS.INVALID_QUANTITY,
        itemKey,
        name: displayName,
        message: `"${displayName}" has an invalid quantity in your cart.`,
      });
      continue;
    }

    const liveStock = getValidWholeStock(
      liveVariant ? liveVariant.stock : liveProduct.stock
    );
    if (liveStock === null) {
      errors.push({
        reason: CHECKOUT_ERRORS.INVALID_STOCK,
        itemKey,
        name: displayName,
        availableStock: 0,
        requestedQuantity: rawQty,
        message: `"${displayName}" has an invalid stock value and cannot be purchased right now.`,
      });
      continue;
    }

    if (liveStock === 0) {
      errors.push({
        reason: CHECKOUT_ERRORS.OUT_OF_STOCK,
        itemKey,
        name: displayName,
        availableStock: 0,
        requestedQuantity: rawQty,
        message: `"${displayName}" is currently out of stock.`,
      });
      continue;
    }

    const stockBucketKey = liveVariant
      ? `${liveProduct.id}::${liveVariant.id}`
      : `${liveProduct.id}::base`;
    const nextCumulativeQty =
      (cumulativeRequested.get(stockBucketKey) || 0) + rawQty;
    cumulativeRequested.set(stockBucketKey, nextCumulativeQty);

    if (nextCumulativeQty > liveStock) {
      errors.push({
        reason: CHECKOUT_ERRORS.INSUFFICIENT_STOCK,
        itemKey,
        name: displayName,
        availableStock: liveStock,
        requestedQuantity: nextCumulativeQty,
        message: `Insufficient stock for "${displayName}": requested ${nextCumulativeQty}, but only ${liveStock} ${liveStock === 1 ? "unit is" : "units are"} available.`,
      });
      continue;
    }

    const livePrice = Number(liveProduct.price);
    if (!Number.isFinite(livePrice) || livePrice < 0) {
      errors.push({
        reason: CHECKOUT_ERRORS.INVALID_PRICE,
        itemKey,
        name: displayName,
        message: `"${displayName}" does not have a valid current price.`,
      });
      continue;
    }

    const cartPrice = Number(cartItem.price);
    if (!Number.isFinite(cartPrice) || Math.abs(livePrice - cartPrice) > 1e-6) {
      priceChanges.push({
        itemKey,
        productId: liveProduct.id,
        name: displayName,
        oldPrice: Number.isFinite(cartPrice) ? cartPrice : 0,
        newPrice: livePrice,
      });
    }

    const canonicalCartItemId = getCartItemId(liveProduct, liveVariant);
    validatedItems.push({
      ...liveProduct,
      cartItemId: canonicalCartItemId,
      name: productName,
      price: livePrice,
      quantity: rawQty,
      image: liveProduct.image ?? cartItem.image ?? "",
      category: liveProduct.category ?? cartItem.category ?? "",
      stock: liveStock,
      selectedVariant: liveVariant
        ? {
            id: liveVariant.id,
            size: liveVariant.size || null,
            color: liveVariant.color || null,
            stock: liveStock,
          }
        : null,
      variantId: liveVariant?.id || null,
      size: liveVariant?.size || null,
      color: liveVariant?.color || null,
    });
  }

  return {
    valid: errors.length === 0 && priceChanges.length === 0,
    hasBlockingErrors: errors.length > 0,
    hasPriceChanges: priceChanges.length > 0,
    errors,
    priceChanges,
    validatedItems,
  };
};

/**
 * Calculates checkout subtotal, shipping fee, coupon discount, minimum-order status,
 * and final total from validated line items and current store settings.
 *
 * @param {Array} items
 * @param {Object} settings
 * @param {Object|null} appliedCoupon
 * @returns {{
 *   subtotal: number,
 *   shippingFee: number,
 *   isFreeShippingApplied: boolean,
 *   amountRemainingForFreeShipping: number,
 *   belowMinimum: boolean,
 *   minimumAmount: number,
 *   remainingAmount: number,
 *   discountAmount: number,
 *   total: number
 * }}
 */
export const calculateCheckoutTotals = (
  items = [],
  settings,
  appliedCoupon = null
) => {
  const safeItems = Array.isArray(items) ? items : [];
  const subtotal = safeItems.reduce(
    (sum, item) => sum + (Number(item.price) || 0) * (Number(item.quantity) || 0),
    0
  );

  const {
    shippingFee,
    isFreeShippingApplied,
    amountRemainingForFreeShipping,
  } = calculateCheckoutShipping(subtotal, safeItems.length, settings);

  const { belowMinimum, minimumAmount, remainingAmount } =
    checkMinimumOrderAmount(subtotal, settings);

  let discountAmount = 0;
  if (appliedCoupon && appliedCoupon.active !== false) {
    const rawDiscount = Number(appliedCoupon.discount) || 0;
    if (appliedCoupon.type === "fixed") {
      discountAmount = Math.min(subtotal, Math.max(0, rawDiscount));
    } else {
      discountAmount = Math.min(
        subtotal,
        Math.max(0, (subtotal * rawDiscount) / 100)
      );
    }
  }

  const total = Math.max(0, subtotal + shippingFee - discountAmount);

  return {
    subtotal,
    shippingFee,
    isFreeShippingApplied,
    amountRemainingForFreeShipping,
    belowMinimum,
    minimumAmount,
    remainingAmount,
    discountAmount,
    total,
  };
};

/**
 * Normalizes validated cart items into clean historical order-item snapshots.
 *
 * @param {Array} validatedItems
 * @returns {Array}
 */
export const buildOrderItemsFromValidated = (validatedItems = []) =>
  (Array.isArray(validatedItems) ? validatedItems : []).map((item) => ({
    id: item.id,
    cartItemId:
      item.cartItemId ||
      (item.selectedVariant
        ? `${item.id}-${item.selectedVariant.id}`
        : String(item.id)),
    name: item.name,
    price: Number(item.price),
    quantity: Number(item.quantity),
    image: item.image,
    category: item.category,
    selectedVariant: item.selectedVariant
      ? {
          id: item.selectedVariant.id,
          size: item.selectedVariant.size || null,
          color: item.selectedVariant.color || null,
          stock: item.selectedVariant.stock,
        }
      : null,
    variantId: item.selectedVariant?.id || item.variantId || null,
    size: item.selectedVariant?.size || item.size || null,
    color: item.selectedVariant?.color || item.color || null,
  }));

const createMovementId = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `sm_${Date.now()}_${Math.random()}`;

const cloneProductsForInventoryUpdate = (currentProducts = []) =>
  (Array.isArray(currentProducts) ? currentProducts : []).map((p) => ({
    ...p,
    variants: Array.isArray(p.variants)
      ? p.variants.map((v) => ({ ...v }))
      : p.variants,
  }));

/**
 * Atomically validates and stages stock deduction for all order items against a product list.
 * Never mutates the input array and never clamps insufficient stock to zero.
 *
 * @param {Array} currentProducts
 * @param {Array} orderItems
 * @returns {{ success: boolean, reason?: string, message?: string, updatedProducts?: Array, movements?: Array }}
 */
export const applyAtomicOrderStockDeduction = (
  currentProducts = [],
  orderItems = []
) => {
  if (!Array.isArray(orderItems) || orderItems.length === 0) {
    return {
      success: false,
      reason: "EMPTY_ORDER",
      message: "Cannot deduct stock for an empty order.",
    };
  }

  const workingProducts = cloneProductsForInventoryUpdate(currentProducts);
  const pendingMovements = [];
  const timestamp = new Date().toISOString();

  for (const item of orderItems) {
    if (!item || item.id == null) {
      return {
        success: false,
        reason: "INVALID_ITEM",
        message: "Order contains an invalid product reference.",
      };
    }

    const prodIndex = workingProducts.findIndex(
      (p) => p && String(p.id) === String(item.id)
    );
    if (prodIndex === -1) {
      return {
        success: false,
        reason: "PRODUCT_NOT_FOUND",
        message: `"${item.name || "Product"}" is no longer available in the catalog.`,
      };
    }

    const product = workingProducts[prodIndex];
    if (!isProductPurchasable(product)) {
      return {
        success: false,
        reason: "PRODUCT_UNAVAILABLE",
        message: `"${product.name || item.name || "Product"}" is currently unavailable.`,
      };
    }

    const qtyToDeduct = Number(item.quantity);
    if (!Number.isSafeInteger(qtyToDeduct) || qtyToDeduct <= 0) {
      return {
        success: false,
        reason: "INVALID_QUANTITY",
        message: `Invalid quantity for "${product.name || "Product"}".`,
      };
    }

    const hasVariants =
      Array.isArray(product.variants) && product.variants.length > 0;
    const variantId = item.selectedVariant?.id || item.variantId;

    if (hasVariants) {
      if (!variantId) {
        return {
          success: false,
          reason: "VARIANT_REQUIRED",
          message: `"${product.name}" requires a selected option before checkout.`,
        };
      }

      const variantIndex = product.variants.findIndex(
        (v) => String(v.id) === String(variantId)
      );
      if (variantIndex === -1) {
        return {
          success: false,
          reason: "VARIANT_NOT_FOUND",
          message: `Selected option for "${product.name}" is no longer available.`,
        };
      }

      const targetVariant = product.variants[variantIndex];
      const previousStock = getValidWholeStock(targetVariant.stock);
      if (previousStock === null) {
        return {
          success: false,
          reason: "INVALID_STOCK",
          message: `"${product.name}" has an invalid stock value for the selected option.`,
        };
      }
      if (previousStock < qtyToDeduct) {
        const variantLabel = formatVariantLabel(targetVariant, false);
        return {
          success: false,
          reason: "INSUFFICIENT_STOCK",
          message: `Insufficient stock for "${product.name}"${variantLabel ? ` (${variantLabel})` : ""}: requested ${qtyToDeduct}, only ${previousStock} available.`,
        };
      }

      const newStock = previousStock - qtyToDeduct;
      product.variants[variantIndex] = {
        ...targetVariant,
        stock: newStock,
      };
      product.stock = computeProductStock(product);

      pendingMovements.push({
        id: createMovementId(),
        productId: product.id,
        productName: product.name,
        productImage: product.image || "",
        movementType: "Order",
        variantId: targetVariant.id,
        variantInfo: formatVariantLabel(targetVariant, false),
        previousStock,
        quantityChanged: qtyToDeduct,
        newStock,
        date: timestamp,
      });
    } else {
      if (variantId || item.selectedVariant) {
        return {
          success: false,
          reason: "VARIANT_NOT_FOUND",
          message: `Selected option for "${product.name}" is no longer available.`,
        };
      }

      const previousStock = getValidWholeStock(product.stock);
      if (previousStock === null) {
        return {
          success: false,
          reason: "INVALID_STOCK",
          message: `"${product.name}" has an invalid stock value.`,
        };
      }
      if (previousStock < qtyToDeduct) {
        return {
          success: false,
          reason: "INSUFFICIENT_STOCK",
          message: `Insufficient stock for "${product.name}": requested ${qtyToDeduct}, only ${previousStock} available.`,
        };
      }

      const newStock = previousStock - qtyToDeduct;
      product.stock = newStock;

      pendingMovements.push({
        id: createMovementId(),
        productId: product.id,
        productName: product.name,
        productImage: product.image || "",
        movementType: "Order",
        previousStock,
        quantityChanged: qtyToDeduct,
        newStock,
        date: timestamp,
      });
    }
  }

  return {
    success: true,
    updatedProducts: workingProducts,
    movements: pendingMovements,
  };
};

/**
 * Computes updated product stocks and movement records for order cancellation restoration
 * without performing any side effects or mutating input arrays.
 *
 * @param {Array} currentProducts
 * @param {Array} orderItems
 * @returns {{
 *   success: boolean,
 *   reason?: string,
 *   updatedProducts: Array,
 *   movements: Array,
 *   changed: boolean
 * }}
 */
export const applyOrderStockRestoration = (
  currentProducts = [],
  orderItems
) => {
  const failedRestoration = (reason) => ({
    success: false,
    reason,
    updatedProducts: cloneProductsForInventoryUpdate(currentProducts),
    movements: [],
    changed: false,
  });

  if (!Array.isArray(orderItems)) {
    return failedRestoration("Order items are invalid; inventory was not restored.");
  }
  if (orderItems.length === 0) {
    return {
      success: true,
      updatedProducts: cloneProductsForInventoryUpdate(currentProducts),
      movements: [],
      changed: false,
    };
  }

  const workingProducts = cloneProductsForInventoryUpdate(currentProducts);
  const pendingMovements = [];
  const timestamp = new Date().toISOString();
  let changed = false;

  for (const item of orderItems) {
    if (
      !item ||
      typeof item !== "object" ||
      Array.isArray(item) ||
      item.id == null ||
      String(item.id).trim() === ""
    ) {
      return failedRestoration(
        "An order item has an invalid product reference; inventory was not restored."
      );
    }

    const rawQuantity = item.quantity;
    const qtyToRestore =
      rawQuantity === undefined
        ? 1
        : typeof rawQuantity === "number" ||
            (typeof rawQuantity === "string" && rawQuantity.trim() !== "")
          ? Number(rawQuantity)
          : null;
    if (!Number.isSafeInteger(qtyToRestore) || qtyToRestore <= 0) {
      return failedRestoration(
        "An order item has an invalid quantity; inventory was not restored."
      );
    }

    const prodIndex = workingProducts.findIndex(
      (p) => p && String(p.id) === String(item.id)
    );
    if (prodIndex === -1) {
      return failedRestoration(
        "A product in this order no longer exists; inventory was not restored."
      );
    }

    const product = workingProducts[prodIndex];
    const hasVariants =
      Array.isArray(product.variants) && product.variants.length > 0;
    const variantId = item.selectedVariant?.id || item.variantId;
    const hasHistoricalVariant =
      Boolean(item.selectedVariant) ||
      item.variantId != null ||
      item.size != null ||
      item.color != null;

    if (hasVariants) {
      if (!variantId) {
        return failedRestoration(
          "A product variant in this order cannot be identified; inventory was not restored."
        );
      }
      const variantIndex = product.variants.findIndex(
        (v) => String(v.id) === String(variantId)
      );
      if (variantIndex === -1) {
        return failedRestoration(
          "A product variant in this order no longer exists; inventory was not restored."
        );
      }

      const targetVariant = product.variants[variantIndex];
      const previousStock = getValidWholeStock(targetVariant.stock);
      if (previousStock === null) {
        return failedRestoration(
          "A product variant has invalid stock; inventory was not restored."
        );
      }
      const newStock = previousStock + qtyToRestore;
      if (!Number.isSafeInteger(newStock)) {
        return failedRestoration(
          "Restored stock would exceed the supported inventory limit."
        );
      }

      product.variants[variantIndex] = {
        ...targetVariant,
        stock: newStock,
      };
      product.stock = computeProductStock(product);
      changed = true;

      pendingMovements.push({
        id: createMovementId(),
        productId: product.id,
        productName: product.name,
        productImage: product.image || "",
        movementType: "Order Cancelled",
        variantId: targetVariant.id,
        variantInfo: formatVariantLabel(targetVariant, false),
        previousStock,
        quantityAdded: qtyToRestore,
        newStock,
        date: timestamp,
      });
    } else if (hasHistoricalVariant) {
      return failedRestoration(
        "A historical product variant cannot be matched; inventory was not restored."
      );
    } else {
      const previousStock = getValidWholeStock(product.stock);
      if (previousStock === null) {
        return failedRestoration(
          "A product has invalid stock; inventory was not restored."
        );
      }
      const newStock = previousStock + qtyToRestore;
      if (!Number.isSafeInteger(newStock)) {
        return failedRestoration(
          "Restored stock would exceed the supported inventory limit."
        );
      }
      product.stock = newStock;
      changed = true;

      pendingMovements.push({
        id: createMovementId(),
        productId: product.id,
        productName: product.name,
        productImage: product.image || "",
        movementType: "Order Cancelled",
        previousStock,
        quantityAdded: qtyToRestore,
        newStock,
        date: timestamp,
      });
    }
  }

  return {
    success: true,
    updatedProducts: workingProducts,
    movements: pendingMovements,
    changed,
  };
};
