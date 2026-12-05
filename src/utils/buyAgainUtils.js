import {
  formatVariantLabel,
  getCartItemId,
  hasProductVariants,
} from "./variantUtils.js";

export const BUY_AGAIN_ERRORS = {
  INVALID_ITEM: "INVALID_ITEM",
  PRODUCT_NOT_FOUND: "PRODUCT_NOT_FOUND",
  PRODUCT_UNAVAILABLE: "PRODUCT_UNAVAILABLE",
  VARIANT_REQUIRED: "VARIANT_REQUIRED",
  VARIANT_NOT_FOUND: "VARIANT_NOT_FOUND",
  OUT_OF_STOCK: "OUT_OF_STOCK",
  INSUFFICIENT_STOCK: "INSUFFICIENT_STOCK",
};

const normalizeAttr = (value) =>
  typeof value === "string" ? value.trim().toLowerCase() : "";

const isLiveProductEnabled = (product) => {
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
 * Computes the canonical cart key for a cart or order item.
 *
 * @param {Object} item
 * @returns {string}
 */
export const getNormalizedItemKey = (item) => {
  if (!item) return "";
  if (item.cartItemId) return String(item.cartItemId);
  if (item.selectedVariant?.id) {
    return `${item.id}-${item.selectedVariant.id}`;
  }
  if (item.variantId) {
    return `${item.id}-${item.variantId}`;
  }
  return String(item.id ?? "");
};

/**
 * Counts how many units of a target product/variant are already in the cart.
 *
 * @param {Array} cart
 * @param {Object} liveProduct
 * @param {Object|null} liveVariant
 * @returns {number}
 */
export const getExistingCartQuantity = (cart, liveProduct, liveVariant = null) => {
  if (!Array.isArray(cart) || !liveProduct || liveProduct.id == null) return 0;
  const targetKey = getCartItemId(liveProduct, liveVariant);

  return cart.reduce((sum, cartItem) => {
    if (!cartItem) return sum;
    const itemKey = getNormalizedItemKey(cartItem);
    const isDirectMatch = itemKey === targetKey;
    const isLegacyNonVariantMatch =
      !liveVariant &&
      !cartItem.selectedVariant &&
      !cartItem.variantId &&
      String(cartItem.id) === String(liveProduct.id);

    if (isDirectMatch || isLegacyNonVariantMatch) {
      const qty = Math.max(0, parseInt(cartItem.quantity, 10) || 0);
      return sum + qty;
    }
    return sum;
  }, 0);
};

/**
 * Verifies a historical order item's variant against the live product's variants.
 * Never substitutes a different variant automatically.
 *
 * @param {Object} liveProduct
 * @param {Object} orderItem
 * @returns {{ valid: boolean, liveVariant: Object|null, reason?: string, variantLabel: string }}
 */
export const resolveLiveVariant = (liveProduct, orderItem) => {
  const liveHasVariants = hasProductVariants(liveProduct);
  const histVariantId =
    orderItem?.selectedVariant?.id ?? orderItem?.variantId ?? null;
  const histSize = orderItem?.selectedVariant?.size ?? orderItem?.size ?? null;
  const histColor = orderItem?.selectedVariant?.color ?? orderItem?.color ?? null;
  const hadHistoricalVariant = Boolean(histVariantId || histSize || histColor);
  const variantLabel = formatVariantLabel(
    { size: histSize, color: histColor },
    false
  );

  if (liveHasVariants) {
    if (!hadHistoricalVariant) {
      return {
        valid: false,
        liveVariant: null,
        reason: BUY_AGAIN_ERRORS.VARIANT_REQUIRED,
        variantLabel: "",
      };
    }

    if (histVariantId !== null && String(histVariantId).trim() !== "") {
      const matchedById = liveProduct.variants.find(
        (v) => String(v.id) === String(histVariantId)
      );
      if (!matchedById) {
        return {
          valid: false,
          liveVariant: null,
          reason: BUY_AGAIN_ERRORS.VARIANT_NOT_FOUND,
          variantLabel,
        };
      }
      return {
        valid: true,
        liveVariant: matchedById,
        variantLabel: formatVariantLabel(matchedById, false) || variantLabel,
      };
    }

    // Legacy fallback when historical order item stored size/color without variantId
    const matchedByAttrs = liveProduct.variants.find(
      (v) =>
        normalizeAttr(v.size) === normalizeAttr(histSize) &&
        normalizeAttr(v.color) === normalizeAttr(histColor)
    );
    if (!matchedByAttrs) {
      return {
        valid: false,
        liveVariant: null,
        reason: BUY_AGAIN_ERRORS.VARIANT_NOT_FOUND,
        variantLabel,
      };
    }

    return {
      valid: true,
      liveVariant: matchedByAttrs,
      variantLabel: formatVariantLabel(matchedByAttrs, false) || variantLabel,
    };
  }

  // Live product has no variants, but customer originally purchased a specific variant
  if (hadHistoricalVariant) {
    return {
      valid: false,
      liveVariant: null,
      reason: BUY_AGAIN_ERRORS.VARIANT_NOT_FOUND,
      variantLabel,
    };
  }

  return {
    valid: true,
    liveVariant: null,
    variantLabel: "",
  };
};

/**
 * Resolves and validates a single historical order item against current ProductContext
 * data and current CartContext contents.
 *
 * @param {Object} orderItem
 * @param {Array} liveProducts
 * @param {Array} [currentCart]
 * @param {number} [requestedQuantity]
 * @returns {{
 *   success: boolean,
 *   reason?: string,
 *   message: string,
 *   liveProduct?: Object,
 *   liveVariant?: Object|null,
 *   quantity?: number,
 *   cartItemId?: string,
 *   availableStock?: number,
 *   existingCartQty?: number,
 *   orderItem: Object
 * }}
 */
export const resolveBuyAgainItem = (
  orderItem,
  liveProducts = [],
  currentCart = [],
  requestedQuantity = 1
) => {
  const fallbackName = orderItem?.name || "This product";

  if (!orderItem || orderItem.id == null) {
    return {
      success: false,
      reason: BUY_AGAIN_ERRORS.INVALID_ITEM,
      message: `${fallbackName} cannot be reordered because its product reference is invalid.`,
      orderItem,
    };
  }

  const productsList = Array.isArray(liveProducts) ? liveProducts : [];
  const liveProduct = productsList.find(
    (p) => p && p.id != null && String(p.id) === String(orderItem.id)
  );

  if (!liveProduct) {
    return {
      success: false,
      reason: BUY_AGAIN_ERRORS.PRODUCT_NOT_FOUND,
      message: `"${fallbackName}" is no longer available in the store catalog.`,
      orderItem,
    };
  }

  const productName = liveProduct.name || fallbackName;

  if (!isLiveProductEnabled(liveProduct)) {
    return {
      success: false,
      reason: BUY_AGAIN_ERRORS.PRODUCT_UNAVAILABLE,
      message: `"${productName}" is currently unavailable for purchase.`,
      liveProduct,
      orderItem,
    };
  }

  const variantCheck = resolveLiveVariant(liveProduct, orderItem);
  if (!variantCheck.valid) {
    if (variantCheck.reason === BUY_AGAIN_ERRORS.VARIANT_REQUIRED) {
      return {
        success: false,
        reason: BUY_AGAIN_ERRORS.VARIANT_REQUIRED,
        message: `"${productName}" now requires selecting options (Size / Color). Please choose an option on the product page.`,
        liveProduct,
        orderItem,
      };
    }

    const optionDesc = variantCheck.variantLabel
      ? ` (${variantCheck.variantLabel})`
      : "";
    return {
      success: false,
      reason: BUY_AGAIN_ERRORS.VARIANT_NOT_FOUND,
      message: `The previously selected option for "${productName}"${optionDesc} is no longer available.`,
      liveProduct,
      orderItem,
    };
  }

  const liveVariant = variantCheck.liveVariant;
  const displayName = variantCheck.variantLabel
    ? `${productName} (${variantCheck.variantLabel})`
    : productName;

  const rawStock = liveVariant ? liveVariant.stock : liveProduct.stock;
  const availableStock = Number(rawStock);

  if (!Number.isFinite(availableStock) || availableStock <= 0) {
    return {
      success: false,
      reason: BUY_AGAIN_ERRORS.OUT_OF_STOCK,
      message: `"${displayName}" is currently out of stock.`,
      liveProduct,
      liveVariant,
      availableStock: 0,
      orderItem,
    };
  }

  const qty = Math.max(1, parseInt(requestedQuantity, 10) || 1);
  const existingCartQty = getExistingCartQuantity(
    currentCart,
    liveProduct,
    liveVariant
  );

  if (existingCartQty + qty > availableStock) {
    const msg =
      existingCartQty > 0
        ? `Insufficient stock for "${displayName}": you already have ${existingCartQty} in your cart, and only ${availableStock} ${availableStock === 1 ? "is" : "are"} available.`
        : `Insufficient stock for "${displayName}": requested ${qty}, but only ${availableStock} ${availableStock === 1 ? "is" : "are"} available.`;

    return {
      success: false,
      reason: BUY_AGAIN_ERRORS.INSUFFICIENT_STOCK,
      message: msg,
      liveProduct,
      liveVariant,
      availableStock,
      existingCartQty,
      orderItem,
    };
  }

  const cartItemId = getCartItemId(liveProduct, liveVariant);

  return {
    success: true,
    message: `Added ${qty} × "${displayName}" to your cart.`,
    liveProduct,
    liveVariant,
    quantity: qty,
    cartItemId,
    availableStock,
    existingCartQty,
    orderItem,
  };
};

/**
 * Validates a collection of historical order items (e.g., an entire multi-product order)
 * against live products and current cart contents without mutating orders or cart.
 * Tracks cumulative quantities so repeated items never exceed live stock.
 *
 * @param {Array} orderItems
 * @param {Array} liveProducts
 * @param {Array} [currentCart]
 * @param {{ useOrderQuantities?: boolean, defaultQuantity?: number }} [options]
 * @returns {{
 *   status: "all_added"|"partial"|"none_added",
 *   validItems: Array,
 *   unavailableItems: Array,
 *   message: string
 * }}
 */
export const prepareBuyAgainOrder = (
  orderItems = [],
  liveProducts = [],
  currentCart = [],
  { useOrderQuantities = true, defaultQuantity = 1 } = {}
) => {
  const safeOrderItems = Array.isArray(orderItems) ? orderItems : [];
  const simulatedCart = Array.isArray(currentCart)
    ? currentCart.map((c) => ({ ...c }))
    : [];

  const validItems = [];
  const unavailableItems = [];

  for (const orderItem of safeOrderItems) {
    const requestedQty = useOrderQuantities
      ? Math.max(1, parseInt(orderItem?.quantity, 10) || defaultQuantity)
      : defaultQuantity;

    const result = resolveBuyAgainItem(
      orderItem,
      liveProducts,
      simulatedCart,
      requestedQty
    );

    if (result.success) {
      validItems.push(result);

      const existingIdx = simulatedCart.findIndex(
        (c) => getNormalizedItemKey(c) === result.cartItemId
      );
      if (existingIdx !== -1) {
        simulatedCart[existingIdx] = {
          ...simulatedCart[existingIdx],
          quantity:
            (parseInt(simulatedCart[existingIdx].quantity, 10) || 0) +
            result.quantity,
        };
      } else {
        simulatedCart.push({
          ...result.liveProduct,
          cartItemId: result.cartItemId,
          selectedVariant: result.liveVariant
            ? {
                id: result.liveVariant.id,
                size: result.liveVariant.size || null,
                color: result.liveVariant.color || null,
                stock: result.liveVariant.stock,
              }
            : null,
          variantId: result.liveVariant?.id || null,
          quantity: result.quantity,
          stock: result.availableStock,
        });
      }
    } else {
      unavailableItems.push(result);
    }
  }

  let status;
  let message;

  if (validItems.length > 0 && unavailableItems.length === 0) {
    status = "all_added";
    message =
      validItems.length === 1
        ? validItems[0].message
        : `Added all ${validItems.length} items to your cart.`;
  } else if (validItems.length > 0 && unavailableItems.length > 0) {
    status = "partial";
    const failureDetails = unavailableItems.map((u) => u.message).join(" ");
    message = `Added ${validItems.length} of ${safeOrderItems.length} items to your cart. Some items could not be added: ${failureDetails}`;
  } else {
    status = "none_added";
    const failureDetails = unavailableItems.map((u) => u.message).join(" ");
    message =
      failureDetails ||
      "No items from this order are currently available to add to your cart.";
  }

  return {
    status,
    validItems,
    unavailableItems,
    message,
  };
};

/**
 * Validates and adds a single historical order item to the cart via `addToCart`.
 *
 * @param {Object} orderItem
 * @param {Array} liveProducts
 * @param {Array} currentCart
 * @param {Function} addToCart
 * @param {number} [requestedQuantity]
 * @returns {{ success: boolean, type: "success"|"error", itemKey: string, message: string }}
 */
export const executeBuyAgainItem = (
  orderItem,
  liveProducts,
  currentCart,
  addToCart,
  requestedQuantity = 1
) => {
  const itemKey = getNormalizedItemKey(orderItem);
  const validation = resolveBuyAgainItem(
    orderItem,
    liveProducts,
    currentCart,
    requestedQuantity
  );

  if (!validation.success) {
    return {
      success: false,
      type: "error",
      itemKey,
      message: validation.message,
    };
  }

  const addResult = addToCart(
    validation.liveProduct,
    validation.quantity,
    validation.liveVariant,
    { suppressAlert: true }
  );

  if (!addResult?.success) {
    return {
      success: false,
      type: "error",
      itemKey,
      message: addResult?.message || "Could not add item to cart.",
    };
  }

  return {
    success: true,
    type: "success",
    itemKey,
    message: validation.message,
  };
};

/**
 * Validates and adds all eligible items from a historical order to the cart,
 * preserving existing cart contents and clearly reporting unavailable items.
 *
 * @param {Array} orderItems
 * @param {Array} liveProducts
 * @param {Array} currentCart
 * @param {Function} addToCart
 * @param {{ useOrderQuantities?: boolean, defaultQuantity?: number }} [options]
 * @returns {{ success: boolean, type: "success"|"warning"|"error", addedCount: number, message: string }}
 */
export const executeBuyAgainOrder = (
  orderItems,
  liveProducts,
  currentCart,
  addToCart,
  options = { useOrderQuantities: true }
) => {
  const safeItems = Array.isArray(orderItems) ? orderItems : [];
  const preparation = prepareBuyAgainOrder(
    safeItems,
    liveProducts,
    currentCart,
    options
  );

  if (preparation.validItems.length === 0) {
    return {
      success: false,
      type: "error",
      addedCount: 0,
      message: preparation.message,
    };
  }

  const failedAtCart = [];
  let addedCount = 0;

  for (const valid of preparation.validItems) {
    const res = addToCart(
      valid.liveProduct,
      valid.quantity,
      valid.liveVariant,
      { suppressAlert: true }
    );
    if (res?.success) {
      addedCount += 1;
    } else {
      failedAtCart.push(
        res?.message || `"${valid.liveProduct?.name || "Item"}" could not be added.`
      );
    }
  }

  const totalUnavailable = [
    ...preparation.unavailableItems.map((u) => u.message),
    ...failedAtCart,
  ];

  if (addedCount > 0 && totalUnavailable.length === 0) {
    return {
      success: true,
      type: "success",
      addedCount,
      message: preparation.message,
    };
  }

  if (addedCount > 0) {
    return {
      success: false,
      type: "warning",
      addedCount,
      message: `Added ${addedCount} of ${safeItems.length} items to your cart. Some items could not be added: ${totalUnavailable.join(" ")}`,
    };
  }

  return {
    success: false,
    type: "error",
    addedCount: 0,
    message: totalUnavailable.join(" ") || preparation.message,
  };
};

