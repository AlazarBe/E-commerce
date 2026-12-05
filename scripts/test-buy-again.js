/* global process */
/**
 * Focused verification tests for BUG-002 (Buy Again product, variant, and stock validation).
 */

import assert from "node:assert/strict";
import {
  BUY_AGAIN_ERRORS,
  executeBuyAgainItem,
  executeBuyAgainOrder,
  prepareBuyAgainOrder,
  resolveBuyAgainItem,
} from "../src/utils/buyAgainUtils.js";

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

/**
 * Lightweight cart harness mirroring CartContext.addToCart validation & merging rules.
 */
function createMockCartHarness(initialCart = []) {
  let cart = initialCart.map((c) => ({ ...c }));

  const addToCart = (product, quantity = 1, selectedVariant = null) => {
    if (!product || product.id == null) {
      return { success: false, message: "This product is unavailable." };
    }
    const variant = selectedVariant || product.selectedVariant || null;
    const hasVariants = Array.isArray(product.variants) && product.variants.length > 0;
    if (hasVariants && !variant) {
      return { success: false, message: "Please select product options." };
    }
    let resolvedVariant = variant;
    if (hasVariants && variant) {
      const matched = product.variants.find((v) => String(v.id) === String(variant.id));
      if (!matched) {
        return { success: false, message: "Selected option no longer exists." };
      }
      resolvedVariant = matched;
    }

    const maxStock = resolvedVariant ? Number(resolvedVariant.stock) : Number(product.stock);
    if (!Number.isFinite(maxStock) || maxStock <= 0) {
      return { success: false, message: "Out of stock." };
    }

    const cartItemId =
      resolvedVariant && resolvedVariant.id
        ? `${product.id}-${resolvedVariant.id}`
        : String(product.id);
    const parsedQty = Math.max(1, parseInt(quantity, 10) || 1);
    const existing = cart.find(
      (item) =>
        (item.cartItemId ||
          (item.selectedVariant ? `${item.id}-${item.selectedVariant.id}` : String(item.id))) ===
        cartItemId
    );
    const currentQty = existing ? existing.quantity : 0;

    if (currentQty + parsedQty > maxStock) {
      return { success: false, message: "Not enough stock available." };
    }

    const normalizedVariant = resolvedVariant
      ? {
          id: resolvedVariant.id,
          size: resolvedVariant.size || null,
          color: resolvedVariant.color || null,
          stock: maxStock,
        }
      : null;

    if (existing) {
      cart = cart.map((item) =>
        item === existing
          ? {
              ...item,
              price: product.price,
              name: product.name,
              stock: maxStock,
              selectedVariant: normalizedVariant ?? item.selectedVariant,
              quantity: item.quantity + parsedQty,
            }
          : item
      );
    } else {
      cart = [
        ...cart,
        {
          ...product,
          cartItemId,
          selectedVariant: normalizedVariant,
          variantId: resolvedVariant?.id || null,
          size: resolvedVariant?.size || null,
          color: resolvedVariant?.color || null,
          stock: maxStock,
          quantity: parsedQty,
        },
      ];
    }

    return { success: true, cartItemId };
  };

  return {
    getCart: () => cart,
    addToCart,
  };
}

const liveCatalog = [
  {
    id: 1,
    name: "Wireless Headphones (Updated)",
    price: 1750,
    category: "Electronics",
    stock: 6,
    image: "hp.jpg",
  },
  {
    id: 2,
    name: "Low Stock Lamp",
    price: 950,
    category: "Home & Living",
    stock: 2,
    image: "lamp.jpg",
  },
  {
    id: 5,
    name: "Bluetooth Speaker",
    price: 1200,
    category: "Electronics",
    stock: 0,
    image: "speaker.jpg",
  },
  {
    id: 3,
    name: "Running Shoes",
    price: 1800,
    category: "Fashion",
    stock: 12,
    variants: [
      { id: "var_m_blk", size: "M", color: "Black", stock: 4 },
      { id: "var_l_wht", size: "L", color: "White", stock: 0 },
      { id: "var_xl_blu", size: "XL", color: "Blue", stock: 8 },
    ],
    image: "shoes.jpg",
  },
];

runScenario(1, "Buy Again with existing product that has sufficient stock uses live product data", () => {
  const historicalItem = {
    id: 1,
    name: "Wireless Headphones",
    price: 1500, // old historical price
    quantity: 1,
    category: "Electronics",
  };
  const harness = createMockCartHarness();
  const res = executeBuyAgainItem(historicalItem, liveCatalog, harness.getCart(), harness.addToCart, 1);

  assert.equal(res.success, true);
  assert.equal(res.type, "success");
  assert.equal(harness.getCart().length, 1);
  assert.equal(harness.getCart()[0].price, 1750);
  assert.equal(harness.getCart()[0].name, "Wireless Headphones (Updated)");
  assert.equal(harness.getCart()[0].stock, 6);
  assert.equal(harness.getCart()[0].quantity, 1);
});

runScenario(2, "Buy Again with a deleted product is rejected and leaves cart unchanged", () => {
  const deletedOrderItem = {
    id: 999,
    name: "Discontinued Watch",
    price: 2500,
    quantity: 1,
  };
  const existingCartItem = { id: 1, cartItemId: "1", name: "Wireless Headphones", price: 1750, stock: 6, quantity: 1 };
  const harness = createMockCartHarness([existingCartItem]);

  const validation = resolveBuyAgainItem(deletedOrderItem, liveCatalog, harness.getCart(), 1);
  assert.equal(validation.success, false);
  assert.equal(validation.reason, BUY_AGAIN_ERRORS.PRODUCT_NOT_FOUND);
  assert.match(validation.message, /Discontinued Watch/);

  const res = executeBuyAgainItem(deletedOrderItem, liveCatalog, harness.getCart(), harness.addToCart, 1);
  assert.equal(res.success, false);
  assert.equal(res.type, "error");
  assert.equal(harness.getCart().length, 1);
  assert.equal(harness.getCart()[0].quantity, 1);
});

runScenario(3, "Buy Again with decreased stock rejects exceeding quantities and never exceeds live stock", () => {
  const historicalItem = {
    id: 2,
    name: "Low Stock Lamp",
    price: 900,
    quantity: 4, // ordered 4 when stock was higher; live stock is now 2
  };
  const harness = createMockCartHarness();

  const overOrder = resolveBuyAgainItem(historicalItem, liveCatalog, harness.getCart(), historicalItem.quantity);
  assert.equal(overOrder.success, false);
  assert.equal(overOrder.reason, BUY_AGAIN_ERRORS.INSUFFICIENT_STOCK);
  assert.match(overOrder.message, /only 2/);

  // Adding 1 unit still succeeds when live stock is 2
  const singleAdd = executeBuyAgainItem(historicalItem, liveCatalog, harness.getCart(), harness.addToCart, 1);
  assert.equal(singleAdd.success, true);
  assert.equal(harness.getCart()[0].quantity, 1);
});

runScenario(4, "Buy Again with an out-of-stock product is rejected", () => {
  const oosItem = {
    id: 5,
    name: "Bluetooth Speaker",
    price: 1200,
    quantity: 1,
  };
  const harness = createMockCartHarness();

  const res = executeBuyAgainItem(oosItem, liveCatalog, harness.getCart(), harness.addToCart, 1);
  assert.equal(res.success, false);
  assert.match(res.message, /out of stock/i);
  assert.equal(harness.getCart().length, 0);
});

runScenario(5, "Buy Again with a variant product resolves live variant stock and preserves selection", () => {
  const variantOrderItem = {
    id: 3,
    cartItemId: "3-var_m_blk",
    name: "Running Shoes",
    price: 1600,
    quantity: 1,
    selectedVariant: { id: "var_m_blk", size: "M", color: "Black", stock: 25 },
    variantId: "var_m_blk",
    size: "M",
    color: "Black",
  };
  const harness = createMockCartHarness();
  const res = executeBuyAgainItem(variantOrderItem, liveCatalog, harness.getCart(), harness.addToCart, 1);

  assert.equal(res.success, true);
  assert.equal(harness.getCart().length, 1);
  assert.equal(harness.getCart()[0].cartItemId, "3-var_m_blk");
  assert.equal(harness.getCart()[0].selectedVariant.stock, 4); // live stock, not historical 25
  assert.equal(harness.getCart()[0].price, 1800);
});

runScenario(6, "Buy Again rejects when previously selected variant no longer exists (no auto-substitution)", () => {
  const removedVariantItem = {
    id: 3,
    cartItemId: "3-var_removed",
    name: "Running Shoes",
    price: 1800,
    quantity: 1,
    selectedVariant: { id: "var_removed", size: "S", color: "Red", stock: 10 },
    variantId: "var_removed",
    size: "S",
    color: "Red",
  };
  const harness = createMockCartHarness();

  const validation = resolveBuyAgainItem(removedVariantItem, liveCatalog, harness.getCart(), 1);
  assert.equal(validation.success, false);
  assert.equal(validation.reason, BUY_AGAIN_ERRORS.VARIANT_NOT_FOUND);
  assert.match(validation.message, /Size: S \/ Color: Red/);
  assert.equal(harness.getCart().length, 0);
});

runScenario(7, "Buy Again rejects when selected variant has insufficient or zero stock even if sibling variants have stock", () => {
  const oosVariantItem = {
    id: 3,
    cartItemId: "3-var_l_wht",
    name: "Running Shoes",
    price: 1800,
    quantity: 1,
    selectedVariant: { id: "var_l_wht", size: "L", color: "White", stock: 5 },
    variantId: "var_l_wht",
  };
  const harness = createMockCartHarness();
  const oosRes = resolveBuyAgainItem(oosVariantItem, liveCatalog, harness.getCart(), 1);
  assert.equal(oosRes.success, false);
  assert.equal(oosRes.reason, BUY_AGAIN_ERRORS.OUT_OF_STOCK);

  // Selected variant has 4 in stock, cart already has 3, requesting 2 must fail
  const lowVariantItem = {
    id: 3,
    cartItemId: "3-var_m_blk",
    name: "Running Shoes",
    price: 1800,
    quantity: 2,
    selectedVariant: { id: "var_m_blk", size: "M", color: "Black", stock: 20 },
    variantId: "var_m_blk",
  };
  const harnessWithCart = createMockCartHarness([
    {
      id: 3,
      cartItemId: "3-var_m_blk",
      name: "Running Shoes",
      price: 1800,
      quantity: 3,
      stock: 4,
      selectedVariant: { id: "var_m_blk", size: "M", color: "Black", stock: 4 },
    },
  ]);
  const lowRes = resolveBuyAgainItem(lowVariantItem, liveCatalog, harnessWithCart.getCart(), 2);
  assert.equal(lowRes.success, false);
  assert.equal(lowRes.reason, BUY_AGAIN_ERRORS.INSUFFICIENT_STOCK);
  assert.equal(harnessWithCart.getCart()[0].quantity, 3);
});

runScenario(8, "Buy Again with mixture of available and unavailable products handles partial availability accurately", () => {
  const mixedOrderItems = [
    { id: 1, name: "Wireless Headphones", price: 1500, quantity: 2 }, // valid (stock 6)
    { id: 999, name: "Deleted Item", price: 500, quantity: 1 }, // deleted
    { id: 5, name: "Bluetooth Speaker", price: 1200, quantity: 1 }, // out of stock
    {
      id: 3,
      cartItemId: "3-var_m_blk",
      name: "Running Shoes",
      price: 1800,
      quantity: 1,
      selectedVariant: { id: "var_m_blk", size: "M", color: "Black", stock: 10 },
      variantId: "var_m_blk",
    }, // valid (stock 4)
  ];

  // Existing unrelated cart item must be preserved
  const harness = createMockCartHarness([
    { id: 88, cartItemId: "88", name: "Existing Cart Item", price: 300, stock: 5, quantity: 1 },
  ]);

  const prep = prepareBuyAgainOrder(mixedOrderItems, liveCatalog, harness.getCart(), {
    useOrderQuantities: true,
  });
  assert.equal(prep.status, "partial");
  assert.equal(prep.validItems.length, 2);
  assert.equal(prep.unavailableItems.length, 2);

  const execRes = executeBuyAgainOrder(
    mixedOrderItems,
    liveCatalog,
    harness.getCart(),
    harness.addToCart,
    { useOrderQuantities: true }
  );

  assert.equal(execRes.success, false);
  assert.equal(execRes.type, "warning");
  assert.equal(execRes.addedCount, 2);
  assert.match(execRes.message, /Added 2 of 4 items/);
  assert.match(execRes.message, /Deleted Item/);
  assert.match(execRes.message, /Bluetooth Speaker/);
  assert.equal(harness.getCart().length, 3); // 1 existing + 2 valid reordered items
});

runScenario(9, "Buy Again merges without duplicates when cart already contains the same product and enforces stock limit", () => {
  const orderItem = { id: 2, name: "Low Stock Lamp", price: 950, quantity: 1 };
  const harness = createMockCartHarness([
    { id: 2, cartItemId: "2", name: "Low Stock Lamp", price: 950, stock: 10, quantity: 1 },
  ]);

  // First Buy Again: 1 + 1 <= 2 (succeeds, merged into single cart item)
  const first = executeBuyAgainItem(orderItem, liveCatalog, harness.getCart(), harness.addToCart, 1);
  assert.equal(first.success, true);
  assert.equal(harness.getCart().length, 1);
  assert.equal(harness.getCart()[0].quantity, 2);
  assert.equal(harness.getCart()[0].stock, 2);

  // Second Buy Again: 2 + 1 > 2 (rejected, no duplicate or overflow)
  const second = executeBuyAgainItem(orderItem, liveCatalog, harness.getCart(), harness.addToCart, 1);
  assert.equal(second.success, false);
  assert.equal(harness.getCart().length, 1);
  assert.equal(harness.getCart()[0].quantity, 2);
});

runScenario(10, "Original historical order data remains completely unchanged after Buy Again", () => {
  const originalOrder = {
    id: "ord_hist_1",
    date: "2026-10-01T10:00:00.000Z",
    total: 3300,
    status: "Delivered",
    items: [
      { id: 1, name: "Wireless Headphones", price: 1500, quantity: 1 },
      { id: 999, name: "Deleted Item", price: 1800, quantity: 1 },
    ],
  };
  const snapshotBefore = JSON.stringify(originalOrder);
  const harness = createMockCartHarness();

  executeBuyAgainItem(originalOrder.items[0], liveCatalog, harness.getCart(), harness.addToCart, 1);
  executeBuyAgainOrder(originalOrder.items, liveCatalog, harness.getCart(), harness.addToCart, {
    useOrderQuantities: true,
  });

  assert.equal(JSON.stringify(originalOrder), snapshotBefore);
});

const passed = results.filter((r) => r.passed).length;
console.log(`\nPassed ${passed}/${results.length} Buy Again scenarios.`);
if (passed !== results.length) {
  process.exit(1);
}
