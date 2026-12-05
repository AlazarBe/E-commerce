import { parseCsv } from "./analyticsUtils.js";
import {
  hasProductVariants,
  isValidNonNegativeWholeStock,
} from "./variantUtils.js";
import {
  DEFAULT_STORE_SETTINGS,
  formatStoreCurrency,
} from "./storeSettingsUtils.js";

const createInventoryMovementId = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `sm_${Date.now()}_${Math.random()}`;

const getFiniteMovementValue = (value) => {
  if (
    (typeof value !== "number" && typeof value !== "string") ||
    (typeof value === "string" && value.trim() === "")
  ) {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/**
 * Resolves the signed quantity and report labels for a stored stock movement.
 *
 * @param {Object} movement
 * @returns {{
 *   movementType: string,
 *   quantity: number,
 *   previousStock: number|null,
 *   newStock: number|null,
 *   tableDescription: string,
 *   exportDescription: string,
 *   restockedUnits: number,
 *   removedUnits: number
 * }}
 */
export const normalizeStockMovement = (movement) => {
  const record =
    movement && typeof movement === "object" ? movement : {};
  const movementType =
    typeof record.movementType === "string" && record.movementType.trim()
      ? record.movementType.trim()
      : "Unknown";
  const quantityAdded = getFiniteMovementValue(record.quantityAdded);
  const quantityChanged = getFiniteMovementValue(record.quantityChanged);
  const previousStock = getFiniteMovementValue(record.previousStock);
  const newStock = getFiniteMovementValue(record.newStock);
  const stockDelta =
    previousStock === null || newStock === null
      ? null
      : newStock - previousStock;

  let quantity = 0;
  switch (movementType) {
    case "Restock":
    case "Bulk Restock": {
      const source = quantityAdded ?? quantityChanged ?? stockDelta;
      quantity = source !== null && source > 0 ? source : 0;
      break;
    }
    case "Order Cancelled": {
      const source = quantityAdded ?? quantityChanged ?? stockDelta;
      quantity = source !== null && source > 0 ? source : 0;
      break;
    }
    case "Order":
      if (quantityChanged !== null) {
        quantity = quantityChanged === 0 ? 0 : -Math.abs(quantityChanged);
      } else if (stockDelta !== null && stockDelta < 0) {
        quantity = stockDelta;
      }
      break;
    case "Import":
      quantity = quantityChanged ?? stockDelta ?? 0;
      break;
    case "Adjustment":
      if (quantityAdded !== null) {
        quantity = quantityAdded > 0 ? quantityAdded : 0;
      } else if (stockDelta !== null) {
        quantity = stockDelta;
      } else if (quantityChanged !== null) {
        quantity =
          quantityChanged < 0 ? quantityChanged : -quantityChanged;
      }
      break;
    default:
      quantity = quantityChanged ?? quantityAdded ?? stockDelta ?? 0;
      break;
  }

  const exportDescription =
    movementType === "Restock" || movementType === "Bulk Restock"
      ? "Restocked"
      : movementType === "Adjustment"
        ? quantity > 0
          ? "Stock Added"
          : quantity < 0
            ? "Stock Removed"
            : "Stock Adjusted"
        : movementType === "Import"
          ? quantity > 0
            ? "Imported Stock Added"
            : quantity < 0
              ? "Imported Stock Removed"
              : "Imported Stock Unchanged"
          : movementType === "Order"
            ? "Order Deduction"
            : movementType === "Order Cancelled"
              ? "Order Cancellation Restoration"
              : "Stock Movement";

  const tableDescription =
    movementType === "Adjustment"
      ? quantity > 0
        ? "Stock Added"
        : quantity < 0
          ? "Stock Removed"
          : "Stock Adjusted"
      : movementType === "Import"
        ? "CSV Import"
        : movementType === "Order"
          ? "Order Purchased"
          : movementType === "Order Cancelled"
            ? "Restocked (Cancelled)"
            : movementType === "Restock" || movementType === "Bulk Restock"
              ? "Restocked"
              : "Stock Movement";

  const countsAsRestock =
    movementType === "Restock" ||
    movementType === "Bulk Restock" ||
    movementType === "Import";
  const countsAsRemoval =
    movementType === "Adjustment" ||
    movementType === "Order" ||
    movementType === "Import";

  return {
    movementType,
    quantity,
    previousStock,
    newStock,
    tableDescription,
    exportDescription,
    restockedUnits: countsAsRestock && quantity > 0 ? quantity : 0,
    removedUnits: countsAsRemoval && quantity < 0 ? Math.abs(quantity) : 0,
  };
};

/**
 * Validates and computes a bulk edit operation across selected products.
 * Variant products (detected via hasProductVariants) are excluded from aggregate
 * stock adjustments so variant stock integrity is never corrupted, while category
 * and price updates still apply cleanly.
 *
 * @param {Object} params
 * @param {Array} params.productList
 * @param {Array} params.selectedProductIds
 * @param {string} [params.bulkCategory=""]
 * @param {string} [params.bulkPriceDirection="increase"]
 * @param {string} [params.bulkPriceType="amount"]
 * @param {string|number} [params.bulkPriceValue=""]
 * @param {string} [params.bulkStockDirection="add"]
 * @param {string|number} [params.bulkStockQuantity=""]
 * @returns {Object}
 */
export const planBulkProductEdit = ({
  productList = [],
  selectedProductIds = [],
  bulkCategory = "",
  bulkPriceDirection = "increase",
  bulkPriceType = "amount",
  bulkPriceValue = "",
  bulkStockDirection = "add",
  bulkStockQuantity = "",
  currencySettings = DEFAULT_STORE_SETTINGS,
}) => {
  const safeProducts = Array.isArray(productList) ? productList : [];
  const safeSelectedIds = Array.isArray(selectedProductIds) ? selectedProductIds : [];

  if (safeSelectedIds.length === 0) {
    return { ok: false, toastType: "error", message: "Please select products first." };
  }

  const hasCategoryChange = bulkCategory !== "";
  const hasPriceChange = bulkPriceValue !== "";
  const hasStockChange = bulkStockQuantity !== "";

  if (!hasCategoryChange && !hasPriceChange && !hasStockChange) {
    return { ok: false, toastType: "error", message: "Please enter at least one change." };
  }

  const selectedIdSet = new Set(safeSelectedIds.map((id) => String(id)));
  const selectedProducts = safeProducts.filter(
    (product) => product && selectedIdSet.has(String(product.id))
  );

  if (selectedProducts.length === 0) {
    return { ok: false, toastType: "error", message: "No matching products selected." };
  }

  let priceValue = 0;
  if (hasPriceChange) {
    priceValue = Number(bulkPriceValue);
    if (!Number.isFinite(priceValue) || priceValue <= 0) {
      return { ok: false, toastType: "error", message: "Enter a valid price adjustment." };
    }

    const invalidPrice = selectedProducts.some((product) => {
      const currentPrice = Number(product.price) || 0;
      const adjustment =
        bulkPriceType === "percentage"
          ? currentPrice * (priceValue / 100)
          : priceValue;
      const updatedPrice =
        bulkPriceDirection === "increase"
          ? currentPrice + adjustment
          : currentPrice - adjustment;
      return updatedPrice < 0;
    });

    if (invalidPrice) {
      return {
        ok: false,
        toastType: "error",
        message: "The adjustment would make a product price negative.",
      };
    }
  }

  const variantSelectedProducts = hasStockChange
    ? selectedProducts.filter((product) => hasProductVariants(product))
    : [];
  const regularStockProducts = hasStockChange
    ? selectedProducts.filter((product) => !hasProductVariants(product))
    : [];

  let stockQuantity = 0;
  if (hasStockChange) {
    stockQuantity = Number(bulkStockQuantity);
    if (!Number.isSafeInteger(stockQuantity) || stockQuantity <= 0) {
      return {
        ok: false,
        toastType: "error",
        message: "Enter a valid whole stock quantity.",
      };
    }

    // Only variant products were selected and only a stock change was requested
    if (regularStockProducts.length === 0 && !hasCategoryChange && !hasPriceChange) {
      return {
        ok: false,
        toastType: "error",
        skippedVariantStockProducts: variantSelectedProducts,
        message:
          "Variant product stock cannot be bulk-edited directly and must be managed individually per variant.",
      };
    }

    const invalidStock = regularStockProducts.some((product) => {
      const currentStock = Number(product.stock) || 0;
      return bulkStockDirection === "remove" && stockQuantity > currentStock;
    });

    if (invalidStock) {
      return {
        ok: false,
        toastType: "error",
        message: "Some regular products do not have enough stock to remove that quantity.",
      };
    }
  }

  const timestamp = new Date().toISOString();
  const movements = [];
  const updatedProductMap = new Map();
  const actuallyUpdatedProducts = [];

  for (const product of selectedProducts) {
    const isVariantProduct = hasProductVariants(product);
    const shouldApplyStock = hasStockChange && !isVariantProduct;
    const willModifyProduct =
      hasCategoryChange || hasPriceChange || shouldApplyStock;

    if (!willModifyProduct) {
      continue;
    }

    const updatedProduct = { ...product };

    if (hasCategoryChange) {
      updatedProduct.category = bulkCategory;
    }

    if (hasPriceChange) {
      const currentPrice = Number(product.price) || 0;
      const adjustment =
        bulkPriceType === "percentage"
          ? currentPrice * (priceValue / 100)
          : priceValue;
      updatedProduct.price =
        bulkPriceDirection === "increase"
          ? currentPrice + adjustment
          : currentPrice - adjustment;
    }

    if (shouldApplyStock) {
      const previousStock = Number(product.stock) || 0;
      const newStock =
        bulkStockDirection === "add"
          ? previousStock + stockQuantity
          : previousStock - stockQuantity;
      updatedProduct.stock = newStock;

      const movementId = createInventoryMovementId();
      if (bulkStockDirection === "add") {
        movements.push({
          id: movementId,
          productId: product.id,
          productName: product.name,
          productImage: product.image || "",
          movementType: "Bulk Restock",
          previousStock,
          quantityAdded: stockQuantity,
          newStock,
          date: timestamp,
        });
      } else {
        movements.push({
          id: movementId,
          productId: product.id,
          productName: product.name,
          movementType: "Adjustment",
          previousStock,
          quantityChanged: stockQuantity,
          newStock,
          reason: "Bulk edit",
          date: timestamp,
        });
      }
    }

    updatedProductMap.set(String(product.id), updatedProduct);
    actuallyUpdatedProducts.push(updatedProduct);
  }

  const updatedProducts = safeProducts.map(
    (product) => updatedProductMap.get(String(product.id)) || product
  );

  const appliedSummaries = [];
  if (hasCategoryChange) {
    appliedSummaries.push(`category -> ${bulkCategory}`);
  }
  if (hasPriceChange) {
    appliedSummaries.push(
      `price ${bulkPriceDirection} by ${
        bulkPriceType === "percentage"
          ? `${priceValue}%`
          : formatStoreCurrency(priceValue, currencySettings)
      }`
    );
  }
  if (hasStockChange && regularStockProducts.length > 0) {
    appliedSummaries.push(
      `stock ${bulkStockDirection === "add" ? "+" : "-"}${stockQuantity} (${regularStockProducts.length} regular)`
    );
  }
  if (variantSelectedProducts.length > 0) {
    appliedSummaries.push(
      `${variantSelectedProducts.length} variant product(s) skipped for stock`
    );
  }

  const updatedCount = actuallyUpdatedProducts.length;
  const skippedVariantCount = variantSelectedProducts.length;

  let toastType = "success";
  let message = `${updatedCount} product${updatedCount === 1 ? "" : "s"} updated successfully!`;

  if (skippedVariantCount > 0) {
    toastType = "info";
    if (regularStockProducts.length > 0) {
      message = `Updated ${updatedCount} product${updatedCount === 1 ? "" : "s"} (${regularStockProducts.length} regular stock updated). Skipped stock change for ${skippedVariantCount} variant product${skippedVariantCount === 1 ? "" : "s"} — manage variant stock individually.`;
    } else {
      message = `Updated category/price for ${updatedCount} product${updatedCount === 1 ? "" : "s"}. Skipped stock change for ${skippedVariantCount} variant product${skippedVariantCount === 1 ? "" : "s"} — manage variant stock individually.`;
    }
  }

  return {
    ok: true,
    toastType,
    message,
    updatedProducts,
    updatedCount,
    updatedProductsList: actuallyUpdatedProducts,
    stockUpdatedProducts: regularStockProducts,
    skippedVariantStockProducts: variantSelectedProducts,
    movements,
    activity: {
      entityName: `${updatedCount} product${updatedCount === 1 ? "" : "s"}`,
      description: `Bulk updated ${updatedCount} products (${appliedSummaries.join("; ")})`,
      metadata: {
        updatedCount,
        productNames: actuallyUpdatedProducts.map((p) => p.name),
        ...(hasCategoryChange ? { category: bulkCategory } : {}),
        ...(hasPriceChange
          ? {
              priceDirection: bulkPriceDirection,
              priceType: bulkPriceType,
              priceValue,
            }
          : {}),
        ...(hasStockChange
          ? {
              stockDirection: bulkStockDirection,
              stockQuantity,
              stockUpdatedCount: regularStockProducts.length,
              stockUpdatedProductNames: regularStockProducts.map((p) => p.name),
              skippedVariantCount,
              skippedVariantNames: variantSelectedProducts.map((p) => p.name),
            }
          : {}),
      },
    },
  };
};

/**
 * Parses an inventory CSV string using RFC 4180 parsing and stages stock updates
 * strictly for regular (non-variant) products, safely skipping variant products
 * and reporting accurate updated/skipped/unmatched/malformed counts.
 *
 * @param {string} csvText
 * @param {Array} productList
 * @returns {Object}
 */
export const planInventoryCsvImport = (csvText, productList = []) => {
  const safeProducts = Array.isArray(productList) ? productList : [];
  const parsed = parseCsv(csvText);

  if (!parsed.valid) {
    return {
      ok: false,
      toastType: "error",
      message: parsed.error || "The CSV file contains malformed syntax.",
    };
  }

  if (parsed.rows.length === 0) {
    return {
      ok: false,
      toastType: "error",
      message: "The CSV file has no product records.",
    };
  }

  if (parsed.rows.length === 1 && parsed.malformedRowNumbers.length === 0) {
    return {
      ok: false,
      toastType: "error",
      message: "The CSV file has no product records.",
    };
  }

  const headers = parsed.rows[0].map((header) => header.trim().toLowerCase());
  const nameIndex = headers.indexOf("product name");
  const stockIndex = headers.indexOf("stock");

  if (nameIndex === -1 || stockIndex === -1) {
    return {
      ok: false,
      toastType: "error",
      message: 'CSV must contain "Product Name" and "Stock" columns.',
    };
  }

  const dataRows = parsed.rows.slice(1);
  let invalidRowCount = parsed.malformedRowNumbers.length;
  const validRows = [];

  for (const row of dataRows) {
    if (Math.max(nameIndex, stockIndex) >= row.length) {
      invalidRowCount += 1;
      continue;
    }

    const name = row[nameIndex]?.trim() || "";
    const stockRaw = row[stockIndex]?.trim() || "";

    if (!name || !isValidNonNegativeWholeStock(stockRaw)) {
      invalidRowCount += 1;
      continue;
    }

    validRows.push({
      name,
      newStock: Number(stockRaw),
    });
  }

  if (validRows.length === 0) {
    return {
      ok: false,
      toastType: "error",
      invalidRowCount,
      message:
        invalidRowCount > 0
          ? `No valid product records found (${invalidRowCount} invalid or malformed row${invalidRowCount === 1 ? "" : "s"} skipped).`
          : "No valid product records found.",
    };
  }

  const matchedRegularMap = new Map();
  const skippedVariantProducts = [];
  const skippedVariantIds = new Set();
  const unmatchedNames = [];

  for (const item of validRows) {
    const product = safeProducts.find(
      (p) =>
        p &&
        typeof p.name === "string" &&
        p.name.trim().toLowerCase() === item.name.toLowerCase()
    );

    if (!product) {
      unmatchedNames.push(item.name);
      continue;
    }

    if (hasProductVariants(product)) {
      if (!skippedVariantIds.has(String(product.id))) {
        skippedVariantIds.add(String(product.id));
        skippedVariantProducts.push({
          productId: product.id,
          name: product.name,
          requestedStock: item.newStock,
        });
      }
      continue;
    }

    matchedRegularMap.set(String(product.id), {
      product,
      previousStock: Number(product.stock) || 0,
      newStock: item.newStock,
    });
  }

  const matchedProducts = Array.from(matchedRegularMap.values());
  const unmatchedCount = unmatchedNames.length;
  const skippedVariantCount = skippedVariantProducts.length;

  if (matchedProducts.length === 0) {
    if (skippedVariantCount > 0) {
      const extraNotes = [];
      if (unmatchedCount > 0) extraNotes.push(`${unmatchedCount} unmatched`);
      if (invalidRowCount > 0) extraNotes.push(`${invalidRowCount} invalid/malformed`);
      const extraSuffix = extraNotes.length > 0 ? ` (${extraNotes.join(", ")} also skipped)` : "";
      return {
        ok: false,
        toastType: "error",
        updatedCount: 0,
        skippedVariantProducts,
        skippedVariantCount,
        unmatchedCount,
        invalidRowCount,
        message: `No products updated. Skipped ${skippedVariantCount} variant product${skippedVariantCount === 1 ? "" : "s"} because variant stock must be managed individually${extraSuffix}.`,
      };
    }

    return {
      ok: false,
      toastType: "error",
      updatedCount: 0,
      skippedVariantProducts: [],
      skippedVariantCount: 0,
      unmatchedCount,
      invalidRowCount,
      message: "No matching products found.",
    };
  }

  const updatedProducts = safeProducts.map((product) => {
    const imported = matchedRegularMap.get(String(product.id));
    return imported ? { ...product, stock: imported.newStock } : product;
  });

  const timestamp = new Date().toISOString();
  const movements = matchedProducts.map(({ product, previousStock, newStock }) => ({
    id: createInventoryMovementId(),
    productId: product.id,
    productName: product.name,
    movementType: "Import",
    previousStock,
    quantityChanged: newStock - previousStock,
    newStock,
    reason: "CSV Import",
    date: timestamp,
  }));

  const skipParts = [];
  if (skippedVariantCount > 0) {
    skipParts.push(
      `${skippedVariantCount} variant product${skippedVariantCount === 1 ? "" : "s"} skipped (manage variant stock individually)`
    );
  }
  if (unmatchedCount > 0) {
    skipParts.push(`${unmatchedCount} unmatched skipped`);
  }
  if (invalidRowCount > 0) {
    skipParts.push(`${invalidRowCount} invalid/malformed row${invalidRowCount === 1 ? "" : "s"} skipped`);
  }

  const hasSkips = skippedVariantCount > 0 || invalidRowCount > 0;
  const toastType = hasSkips ? "info" : "success";
  const skipSummary = skipParts.length > 0 ? ` ${skipParts.join("; ")}.` : "";
  const message = `${matchedProducts.length} product${matchedProducts.length === 1 ? "" : "s"} updated.${skipSummary}`;

  return {
    ok: true,
    toastType,
    message,
    updatedProducts,
    matchedProducts,
    updatedCount: matchedProducts.length,
    skippedVariantProducts,
    skippedVariantCount,
    unmatchedCount,
    invalidRowCount,
    movements,
    activitySummary: {
      updatedCount: matchedProducts.length,
      skippedVariantCount,
      skippedVariantNames: skippedVariantProducts.map((v) => v.name),
      unmatchedCount,
      invalidRowCount,
      descriptionSuffix: skipParts.length > 0 ? ` (${skipParts.join(", ")})` : "",
      updatedProducts: matchedProducts.map(({ product, previousStock, newStock }) => ({
        productId: product.id,
        name: product.name,
        previousStock,
        newStock,
      })),
    },
  };
};
