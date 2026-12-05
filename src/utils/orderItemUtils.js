const hasNumericValue = (value) =>
  (typeof value === "number" ||
    (typeof value === "string" && value.trim() !== "")) &&
  Number.isFinite(Number(value));

const getSafeKeyPart = (value) =>
  (typeof value === "string" ||
    (typeof value === "number" && Number.isFinite(value))) &&
  String(value)
    ? String(value)
    : null;

const getRowKey = (item, index) => {
  const cartItemId = getSafeKeyPart(item?.cartItemId);
  const variantId = getSafeKeyPart(item?.selectedVariant?.id ?? item?.variantId);
  const productId = getSafeKeyPart(item?.id);
  const identity =
    cartItemId ||
    (productId && variantId ? `${productId}-${variantId}` : productId) ||
    "item";
  return `${identity}-${index}`;
};

const getSafeDisplayValue = (value) =>
  typeof value === "string" ||
  (typeof value === "number" && Number.isFinite(value))
    ? value
    : null;

/**
 * Validates persisted order line items for display without changing stored data.
 * Invalid entries remain represented so the UI can report unavailable details.
 */
export const normalizeOrderItems = (rawItems) => {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return {
      items: [{ valid: false, key: "items-unavailable" }],
      itemCount: null,
      hasUnavailableItems: true,
    };
  }

  let itemCount = 0;
  let itemCountOverflow = false;
  let hasUnavailableItems = false;
  const items = rawItems.map((rawItem, index) => {
    const validObject =
      rawItem !== null &&
      typeof rawItem === "object" &&
      !Array.isArray(rawItem);
    const quantity = validObject ? Number(rawItem.quantity) : Number.NaN;
    const price = validObject ? Number(rawItem.price) : Number.NaN;
    const lineTotal = price * quantity;
    const valid =
      validObject &&
      typeof rawItem.name === "string" &&
      rawItem.name.trim().length > 0 &&
      hasNumericValue(rawItem.quantity) &&
      Number.isSafeInteger(quantity) &&
      quantity > 0 &&
      hasNumericValue(rawItem.price) &&
      price >= 0 &&
      Number.isFinite(lineTotal);

    if (!valid) {
      hasUnavailableItems = true;
      return { valid: false, key: getRowKey(rawItem, index) };
    }

    if (!itemCountOverflow) {
      itemCount += quantity;
      if (!Number.isSafeInteger(itemCount)) {
        itemCountOverflow = true;
        itemCount = null;
      }
    }

    return {
      valid: true,
      key: getRowKey(rawItem, index),
      item: {
        ...rawItem,
        id: getSafeDisplayValue(rawItem.id),
        category:
          typeof rawItem.category === "string" ? rawItem.category : "",
        size: getSafeDisplayValue(rawItem.size),
        color: getSafeDisplayValue(rawItem.color),
        quantity,
        price,
        selectedVariant:
          rawItem.selectedVariant &&
          typeof rawItem.selectedVariant === "object" &&
          !Array.isArray(rawItem.selectedVariant)
            ? {
                id: getSafeDisplayValue(rawItem.selectedVariant.id),
                size: getSafeDisplayValue(rawItem.selectedVariant.size),
                color: getSafeDisplayValue(rawItem.selectedVariant.color),
              }
            : null,
      },
    };
  });

  return {
    items,
    itemCount: hasUnavailableItems || itemCountOverflow ? null : itemCount,
    hasUnavailableItems,
  };
};

export const isValidOrderMoney = (value) =>
  hasNumericValue(value) && Number(value) >= 0;
