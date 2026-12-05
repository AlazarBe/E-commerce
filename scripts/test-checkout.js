/* global process */
/**
 * Focused verification tests for BUG-003 (Checkout live-stock, availability,
 * variant, price validation, and atomic inventory deduction).
 */

import assert from "node:assert/strict";
import {
  applyAtomicOrderStockDeduction,
  buildOrderItemsFromValidated,
  calculateCheckoutTotals,
  CHECKOUT_ERRORS,
  validateCheckoutCart,
} from "../src/utils/checkoutUtils.js";
import { DEFAULT_STORE_SETTINGS } from "../src/utils/storeSettingsUtils.js";
import coupons from "../src/data/coupons.js";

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

const makeLiveCatalog = () => [
  {
    id: 1,
    name: "Wireless Headphones",
    price: 1500,
    category: "Electronics",
    stock: 10,
    image: "hp.jpg",
  },
  {
    id: 2,
    name: "Smart Watch",
    price: 2500,
    category: "Electronics",
    stock: 8,
    image: "watch.jpg",
  },
  {
    id: 3,
    name: "Running Shoes",
    price: 1800,
    category: "Fashion",
    stock: 12,
    variants: [
      { id: "var_m_blk", size: "M", color: "Black", stock: 5 },
      { id: "var_l_wht", size: "L", color: "White", stock: 7 },
    ],
    image: "shoes.jpg",
  },
];

/**
 * Simulates Checkout.handleSubmit orchestration using live catalog state.
 */
function simulateCheckoutSubmit({
  cart,
  liveProducts,
  settings = DEFAULT_STORE_SETTINGS,
  appliedCoupon = null,
}) {
  const orders = [];
  let currentCart = cart.map((item) => ({ ...item }));
  let currentProducts = liveProducts.map((p) => ({
    ...p,
    variants: Array.isArray(p.variants) ? p.variants.map((v) => ({ ...v })) : p.variants,
  }));
  let stockMovements = [];

  const submit = () => {
    const validation = validateCheckoutCart(currentCart, currentProducts);
    if (validation.hasBlockingErrors) {
      return {
        status: "blocked",
        errors: validation.errors,
        orders,
        products: currentProducts,
        cart: currentCart,
        stockMovements,
      };
    }

    if (validation.hasPriceChanges) {
      currentCart = validation.validatedItems;
      return {
        status: "price_review_required",
        priceChanges: validation.priceChanges,
        orders,
        products: currentProducts,
        cart: currentCart,
        stockMovements,
      };
    }

    const recalculated = calculateCheckoutTotals(
      validation.validatedItems,
      settings,
      appliedCoupon
    );
    if (recalculated.belowMinimum) {
      return {
        status: "below_minimum",
        orders,
        products: currentProducts,
        cart: currentCart,
        stockMovements,
      };
    }

    const orderItems = buildOrderItemsFromValidated(validation.validatedItems);
    const stockResult = applyAtomicOrderStockDeduction(currentProducts, orderItems);
    if (!stockResult.success) {
      return {
        status: "stock_failed",
        error: stockResult.message,
        orders,
        products: currentProducts,
        cart: currentCart,
        stockMovements,
      };
    }

    currentProducts = stockResult.updatedProducts;
    stockMovements = [...stockResult.movements, ...stockMovements];

    const order = {
      id: `ord_${orders.length + 1}`,
      items: orderItems,
      subtotal: recalculated.subtotal,
      shippingFee: recalculated.shippingFee,
      discountAmount: recalculated.discountAmount,
      couponCode: appliedCoupon ? appliedCoupon.code : null,
      total: recalculated.total,
      status: "Pending",
    };
    orders.push(order);
    currentCart = [];

    return {
      status: "success",
      order,
      orders,
      products: currentProducts,
      cart: currentCart,
      stockMovements,
    };
  };

  return {
    submit,
    updateCatalog: (nextProducts) => {
      currentProducts = nextProducts;
    },
  };
}

runScenario(1, "Normal checkout with sufficient stock creates order, deducts stock, and clears cart", () => {
  const catalog = makeLiveCatalog();
  const cart = [
    { id: 1, cartItemId: "1", name: "Wireless Headphones", price: 1500, quantity: 2 },
    {
      id: 3,
      cartItemId: "3-var_m_blk",
      name: "Running Shoes",
      price: 1800,
      quantity: 3,
      selectedVariant: { id: "var_m_blk", size: "M", color: "Black", stock: 5 },
      variantId: "var_m_blk",
    },
  ];

  const sim = simulateCheckoutSubmit({ cart, liveProducts: catalog });
  const res = sim.submit();

  assert.equal(res.status, "success");
  assert.equal(res.orders.length, 1);
  assert.equal(res.cart.length, 0);
  assert.equal(res.products.find((p) => p.id === 1).stock, 8);
  const shoes = res.products.find((p) => p.id === 3);
  assert.equal(shoes.variants.find((v) => v.id === "var_m_blk").stock, 2);
  assert.equal(shoes.variants.find((v) => v.id === "var_l_wht").stock, 7);
  assert.equal(shoes.stock, 9);
  assert.equal(res.stockMovements.length, 2);
});

runScenario(2, "Product deleted after being added to cart blocks checkout with no order or deduction", () => {
  const catalog = makeLiveCatalog().filter((p) => p.id !== 1); // product 1 deleted
  const cart = [
    { id: 1, cartItemId: "1", name: "Wireless Headphones", price: 1500, quantity: 1 },
  ];

  const sim = simulateCheckoutSubmit({ cart, liveProducts: catalog });
  const res = sim.submit();

  assert.equal(res.status, "blocked");
  assert.equal(res.errors[0].reason, CHECKOUT_ERRORS.PRODUCT_NOT_FOUND);
  assert.equal(res.orders.length, 0);
  assert.equal(res.stockMovements.length, 0);
});

runScenario(3, "Product stock reduced below cart quantity blocks checkout and never clamps stock to zero", () => {
  const catalog = makeLiveCatalog();
  catalog[0].stock = 2; // reduced below cart quantity 5
  const cart = [
    { id: 1, cartItemId: "1", name: "Wireless Headphones", price: 1500, quantity: 5, stock: 10 },
  ];

  const sim = simulateCheckoutSubmit({ cart, liveProducts: catalog });
  const res = sim.submit();

  assert.equal(res.status, "blocked");
  assert.equal(res.errors[0].reason, CHECKOUT_ERRORS.INSUFFICIENT_STOCK);
  assert.equal(res.orders.length, 0);
  assert.equal(res.products.find((p) => p.id === 1).stock, 2); // NOT clamped to 0!

  // Also verify atomic stock helper itself refuses to clamp if called directly
  const directAttempt = applyAtomicOrderStockDeduction(catalog, cart);
  assert.equal(directAttempt.success, false);
  assert.equal(directAttempt.reason, "INSUFFICIENT_STOCK");
  assert.equal(catalog[0].stock, 2);
});

runScenario(4, "Product stock reduced to zero blocks checkout", () => {
  const catalog = makeLiveCatalog();
  catalog[0].stock = 0;
  const cart = [
    { id: 1, cartItemId: "1", name: "Wireless Headphones", price: 1500, quantity: 1, stock: 10 },
  ];

  const sim = simulateCheckoutSubmit({ cart, liveProducts: catalog });
  const res = sim.submit();

  assert.equal(res.status, "blocked");
  assert.equal(res.errors[0].reason, CHECKOUT_ERRORS.OUT_OF_STOCK);
  assert.equal(res.orders.length, 0);
  assert.equal(res.products[0].stock, 0);
});

runScenario(5, "Product price changed after being added to cart halts checkout and requires price review", () => {
  const catalog = makeLiveCatalog();
  catalog[0].price = 1950; // increased from 1500 to 1950
  const cart = [
    { id: 1, cartItemId: "1", name: "Wireless Headphones", price: 1500, quantity: 2, stock: 10 },
  ];

  const sim = simulateCheckoutSubmit({ cart, liveProducts: catalog });
  const res = sim.submit();

  assert.equal(res.status, "price_review_required");
  assert.equal(res.priceChanges.length, 1);
  assert.equal(res.priceChanges[0].oldPrice, 1500);
  assert.equal(res.priceChanges[0].newPrice, 1950);
  assert.equal(res.orders.length, 0); // no order created yet
  assert.equal(res.products[0].stock, 10); // no stock deducted yet
  assert.equal(res.cart[0].price, 1950); // cart synced for review
});

runScenario(6, "Selected variant deleted after add-to-cart blocks checkout without substituting another variant", () => {
  const catalog = makeLiveCatalog();
  catalog[2].variants = [{ id: "var_l_wht", size: "L", color: "White", stock: 7 }]; // var_m_blk deleted
  const cart = [
    {
      id: 3,
      cartItemId: "3-var_m_blk",
      name: "Running Shoes",
      price: 1800,
      quantity: 1,
      selectedVariant: { id: "var_m_blk", size: "M", color: "Black", stock: 5 },
      variantId: "var_m_blk",
    },
  ];

  const sim = simulateCheckoutSubmit({ cart, liveProducts: catalog });
  const res = sim.submit();

  assert.equal(res.status, "blocked");
  assert.equal(res.errors[0].reason, CHECKOUT_ERRORS.VARIANT_NOT_FOUND);
  assert.equal(res.orders.length, 0);
  assert.equal(res.products[2].variants[0].stock, 7); // sibling variant untouched
});

runScenario(7, "Selected variant stock reduced below requested quantity blocks checkout", () => {
  const catalog = makeLiveCatalog();
  catalog[2].variants[0].stock = 1; // var_m_blk reduced to 1
  const cart = [
    {
      id: 3,
      cartItemId: "3-var_m_blk",
      name: "Running Shoes",
      price: 1800,
      quantity: 3,
      selectedVariant: { id: "var_m_blk", size: "M", color: "Black", stock: 5 },
      variantId: "var_m_blk",
    },
  ];

  const sim = simulateCheckoutSubmit({ cart, liveProducts: catalog });
  const res = sim.submit();

  assert.equal(res.status, "blocked");
  assert.equal(res.errors[0].reason, CHECKOUT_ERRORS.INSUFFICIENT_STOCK);
  assert.equal(res.orders.length, 0);
  assert.equal(res.products[2].variants[0].stock, 1);

  // Direct atomic deduction also rejects without mutating
  const direct = applyAtomicOrderStockDeduction(catalog, cart);
  assert.equal(direct.success, false);
  assert.equal(catalog[2].variants[0].stock, 1);
});

runScenario(8, "Multiple cart items where one item is invalid guarantees zero orders and zero stock deduction for all items", () => {
  const catalog = makeLiveCatalog();
  catalog[1].stock = 1; // Smart Watch has only 1, cart wants 3
  const cart = [
    { id: 1, cartItemId: "1", name: "Wireless Headphones", price: 1500, quantity: 2, stock: 10 }, // valid
    { id: 2, cartItemId: "2", name: "Smart Watch", price: 2500, quantity: 3, stock: 8 }, // invalid
    {
      id: 3,
      cartItemId: "3-var_m_blk",
      name: "Running Shoes",
      price: 1800,
      quantity: 1,
      selectedVariant: { id: "var_m_blk", size: "M", color: "Black", stock: 5 },
      variantId: "var_m_blk",
    }, // valid
  ];

  const sim = simulateCheckoutSubmit({ cart, liveProducts: catalog });
  const res = sim.submit();

  assert.equal(res.status, "blocked");
  assert.equal(res.orders.length, 0);
  assert.equal(res.stockMovements.length, 0);
  // Valid items MUST NOT have been deducted either
  assert.equal(res.products.find((p) => p.id === 1).stock, 10);
  assert.equal(res.products.find((p) => p.id === 2).stock, 1);
  assert.equal(res.products.find((p) => p.id === 3).variants[0].stock, 5);

  // Also test direct atomic stock deduction rollback when 2nd item fails
  const directFail = applyAtomicOrderStockDeduction(catalog, cart);
  assert.equal(directFail.success, false);
  assert.equal(catalog[0].stock, 10);
  assert.equal(catalog[2].variants[0].stock, 5);
});

runScenario(9, "Valid checkout succeeds after customer reviews updated prices and saves current prices", () => {
  const catalog = makeLiveCatalog();
  catalog[0].price = 2000; // updated from 1500 -> 2000
  const cart = [
    { id: 1, cartItemId: "1", name: "Wireless Headphones", price: 1500, quantity: 2, stock: 10 },
  ];

  const sim = simulateCheckoutSubmit({ cart, liveProducts: catalog });

  // First submit halts for price review
  const firstAttempt = sim.submit();
  assert.equal(firstAttempt.status, "price_review_required");
  assert.equal(firstAttempt.orders.length, 0);
  assert.equal(firstAttempt.products[0].stock, 10);

  // Second submit after review succeeds with updated price (2000 * 2 = 4000)
  const secondAttempt = sim.submit();
  assert.equal(secondAttempt.status, "success");
  assert.equal(secondAttempt.order.subtotal, 4000);
  assert.equal(secondAttempt.order.items[0].price, 2000);
  assert.equal(secondAttempt.order.total, 4000 + DEFAULT_STORE_SETTINGS.defaultShippingFee);
  assert.equal(secondAttempt.products[0].stock, 8);
});

runScenario(10, "Existing coupon, free-shipping threshold, and minimum-order calculations remain accurate with updated prices", () => {
  const catalog = makeLiveCatalog();
  catalog[0].price = 1800; // updated price
  const save10 = coupons.find((c) => c.code === "SAVE10");
  assert.ok(save10);

  const settings = {
    ...DEFAULT_STORE_SETTINGS,
    defaultShippingFee: 150,
    freeShippingEnabled: true,
    freeShippingThreshold: 3000,
    minimumOrderAmount: 1000,
  };

  const cart = [
    { id: 1, cartItemId: "1", name: "Wireless Headphones", price: 1500, quantity: 2, stock: 10 },
  ];

  const sim = simulateCheckoutSubmit({
    cart,
    liveProducts: catalog,
    settings,
    appliedCoupon: save10,
  });

  // Step 1: price changed 1500 -> 1800
  const reviewStep = sim.submit();
  assert.equal(reviewStep.status, "price_review_required");

  // Step 2: submit after review -> subtotal = 3600 (>= 3000 so free shipping = 0, SAVE10 = 360, total = 3240)
  const finalStep = sim.submit();
  assert.equal(finalStep.status, "success");
  assert.equal(finalStep.order.subtotal, 3600);
  assert.equal(finalStep.order.shippingFee, 0);
  assert.equal(finalStep.order.discountAmount, 360);
  assert.equal(finalStep.order.couponCode, "SAVE10");
  assert.equal(finalStep.order.total, 3240);
});

runScenario(11, "Malformed or fractional regular and variant stock values are rejected without deduction", () => {
  for (const stock of [undefined, null, "", -1, 1.5, "2.5"]) {
    const catalog = makeLiveCatalog();
    if (stock === undefined) {
      delete catalog[0].stock;
    } else {
      catalog[0].stock = stock;
    }

    const sim = simulateCheckoutSubmit({
      cart: [
        {
          id: 1,
          cartItemId: "1",
          name: "Wireless Headphones",
          price: 1500,
          quantity: 1,
        },
      ],
      liveProducts: catalog,
    });
    const result = sim.submit();
    assert.equal(result.status, "blocked");
    assert.equal(result.errors[0].reason, CHECKOUT_ERRORS.INVALID_STOCK);
    assert.equal(result.orders.length, 0);
    assert.equal(result.stockMovements.length, 0);
  }

  const variantCatalog = makeLiveCatalog();
  variantCatalog[2].variants[0].stock = 1.5;
  const variantResult = simulateCheckoutSubmit({
    cart: [
      {
        id: 3,
        cartItemId: "3-var_m_blk",
        name: "Running Shoes",
        price: 1800,
        quantity: 1,
        selectedVariant: { id: "var_m_blk" },
      },
    ],
    liveProducts: variantCatalog,
  }).submit();
  assert.equal(variantResult.status, "blocked");
  assert.equal(variantResult.errors[0].reason, CHECKOUT_ERRORS.INVALID_STOCK);
  assert.equal(variantCatalog[2].variants[0].stock, 1.5);
});

runScenario(12, "Duplicate cart lines cannot collectively exceed regular or variant stock", () => {
  const catalog = makeLiveCatalog();
  const regularCart = [
    { id: 1, cartItemId: "1", name: "Wireless Headphones", price: 1500, quantity: 6 },
    { id: "1", cartItemId: "1", name: "Wireless Headphones", price: 1500, quantity: 5 },
  ];
  const regularResult = simulateCheckoutSubmit({
    cart: regularCart,
    liveProducts: catalog,
  }).submit();
  assert.equal(regularResult.status, "blocked");
  assert.equal(regularResult.errors[0].reason, CHECKOUT_ERRORS.INSUFFICIENT_STOCK);
  assert.equal(regularResult.products[0].stock, 10);
  assert.equal(regularResult.stockMovements.length, 0);

  const variantCart = [
    {
      id: 3,
      cartItemId: "3-var_m_blk",
      name: "Running Shoes",
      price: 1800,
      quantity: 3,
      selectedVariant: { id: "var_m_blk" },
    },
    {
      id: "3",
      cartItemId: "3-var_m_blk",
      name: "Running Shoes",
      price: 1800,
      quantity: 3,
      selectedVariant: { id: "var_m_blk" },
    },
  ];
  const variantResult = simulateCheckoutSubmit({
    cart: variantCart,
    liveProducts: catalog,
  }).submit();
  assert.equal(variantResult.status, "blocked");
  assert.equal(variantResult.errors[0].reason, CHECKOUT_ERRORS.INSUFFICIENT_STOCK);
  assert.equal(variantResult.products[2].variants[0].stock, 5);
  assert.equal(variantResult.stockMovements.length, 0);
});

const passed = results.filter((r) => r.passed).length;
console.log(`\nPassed ${passed}/${results.length} checkout validation scenarios.`);
if (passed !== results.length) {
  process.exit(1);
}
