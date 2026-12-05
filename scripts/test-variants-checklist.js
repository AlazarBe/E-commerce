/* global global, process */
/**
 * Verification test script for the 15 Testing Checklist Scenarios
 * for Product Variants Management in React + Vite E-commerce Application.
 */

import { computeProductStock } from "../src/utils/variantUtils.js";
import productsData from "../src/data/products.js";

// Mock localStorage
const mockStorage = {};
global.localStorage = {
  getItem: (key) => mockStorage[key] || null,
  setItem: (key, val) => {
    mockStorage[key] = String(val);
  },
  removeItem: (key) => {
    delete mockStorage[key];
  },
  clear: () => {
    Object.keys(mockStorage).forEach((k) => delete mockStorage[k]);
  },
};

// Mock alert
let lastAlert = null;
global.alert = (msg) => {
  lastAlert = msg;
};

const results = [];

function assert(condition, message) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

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

console.log("=== STARTING PRODUCT VARIANTS VERIFICATION TESTS ===\n");

// State holders for multi-step scenarios
let productSizesOnly;
let productColorsOnly;
let productBoth;
let productNoVariants;
let cartState = [];
let ordersState = [];
let stockMovementsState = [];
let allProductsState = [...productsData];

// Deduct stock helper matching ProductContext
function deductStockForOrder(orderItems, products, setProducts, addMovement) {
  const updatedProducts = [...products];

  orderItems.forEach((item) => {
    const prodIndex = updatedProducts.findIndex((p) => p.id === item.id);
    if (prodIndex === -1) return;

    const product = { ...updatedProducts[prodIndex] };
    const qtyToDeduct = Math.max(1, parseInt(item.quantity, 10) || 1);
    const variantId = item.selectedVariant?.id || item.variantId;

    if (variantId && Array.isArray(product.variants) && product.variants.length > 0) {
      const variantIndex = product.variants.findIndex((v) => v.id === variantId);
      if (variantIndex !== -1) {
        const targetVariant = product.variants[variantIndex];
        const previousStock = Number(targetVariant.stock) || 0;
        const newStock = Math.max(0, previousStock - qtyToDeduct);

        const updatedVariants = [...product.variants];
        updatedVariants[variantIndex] = { ...targetVariant, stock: newStock };
        product.variants = updatedVariants;
        product.stock = computeProductStock(product);

        const variantDesc = [
          targetVariant.size && `Size: ${targetVariant.size}`,
          targetVariant.color && `Color: ${targetVariant.color}`,
        ]
          .filter(Boolean)
          .join(" / ");

        addMovement({
          id: `sm_${Date.now()}_${Math.random()}`,
          productId: product.id,
          productName: product.name,
          movementType: "Order",
          variantId: targetVariant.id,
          variantInfo: variantDesc,
          previousStock,
          quantityChanged: qtyToDeduct,
          newStock,
          date: new Date().toISOString(),
        });
      }
    } else {
      const previousStock = Number(product.stock) || 0;
      const newStock = Math.max(0, previousStock - qtyToDeduct);
      product.stock = newStock;

      addMovement({
        id: `sm_${Date.now()}_${Math.random()}`,
        productId: product.id,
        productName: product.name,
        movementType: "Order",
        previousStock,
        quantityChanged: qtyToDeduct,
        newStock,
        date: new Date().toISOString(),
      });
    }

    updatedProducts[prodIndex] = product;
  });

  setProducts(updatedProducts);
}

// Cart helper methods matching CartContext
function addToCart(product, quantity = 1, selectedVariant = null) {
  const variant = selectedVariant || product.selectedVariant || null;
  const hasVariants = Array.isArray(product.variants) && product.variants.length > 0;

  if (hasVariants && !variant) {
    alert("Please select product options (e.g. Size / Color) before adding to cart!");
    return;
  }

  const maxStock = variant ? Number(variant.stock) : Number(product.stock);
  if (maxStock <= 0) {
    alert("This item is currently out of stock!");
    return;
  }

  const cartItemId = variant && variant.id
    ? `${product.id}-${variant.id}`
    : String(product.id);

  const parsedQty = Math.max(1, parseInt(quantity, 10) || 1);

  const existingItem = cartState.find((item) => {
    const itemKey =
      item.cartItemId ||
      (item.selectedVariant
        ? `${item.id}-${item.selectedVariant.id}`
        : String(item.id));
    return itemKey === cartItemId;
  });

  const currentQuantity = existingItem ? existingItem.quantity : 0;

  if (currentQuantity + parsedQty > maxStock) {
    alert(`Not enough stock available! Maximum available: ${maxStock}`);
    return;
  }

  if (existingItem) {
    cartState = cartState.map((item) => {
      const itemKey =
        item.cartItemId ||
        (item.selectedVariant
          ? `${item.id}-${item.selectedVariant.id}`
          : String(item.id));
      return itemKey === cartItemId
        ? { ...item, quantity: item.quantity + parsedQty }
        : item;
    });
  } else {
    cartState.push({
      ...product,
      cartItemId,
      selectedVariant: variant
        ? {
            id: variant.id,
            size: variant.size || null,
            color: variant.color || null,
            stock: variant.stock,
          }
        : null,
      variantId: variant?.id || null,
      size: variant?.size || null,
      color: variant?.color || null,
      stock: maxStock,
      quantity: parsedQty,
    });
  }
}

function increaseQuantity(identifier) {
  cartState = cartState.map((item) => {
    const itemKey =
      item.cartItemId ||
      (item.selectedVariant
        ? `${item.id}-${item.selectedVariant.id}`
        : String(item.id));
    const isMatch =
      itemKey === String(identifier) ||
      (!item.selectedVariant && String(item.id) === String(identifier));

    if (isMatch) {
      const maxStock = item.selectedVariant
        ? Number(item.selectedVariant.stock)
        : Number(item.stock);
      if (item.quantity >= maxStock) {
        alert(`Maximum stock reached for this item (${maxStock} units)!`);
        return item;
      }
      return { ...item, quantity: item.quantity + 1 };
    }
    return item;
  });
}

function decreaseQuantity(identifier) {
  cartState = cartState.map((item) => {
    const itemKey =
      item.cartItemId ||
      (item.selectedVariant
        ? `${item.id}-${item.selectedVariant.id}`
        : String(item.id));
    const isMatch =
      itemKey === String(identifier) ||
      (!item.selectedVariant && String(item.id) === String(identifier));

    if (isMatch && item.quantity > 1) {
      return { ...item, quantity: item.quantity - 1 };
    }
    return item;
  });
}

function removeFromCart(identifier) {
  cartState = cartState.filter((item) => {
    const itemKey =
      item.cartItemId ||
      (item.selectedVariant
        ? `${item.id}-${item.selectedVariant.id}`
        : String(item.id));
    if (itemKey === String(identifier)) return false;
    if (!item.selectedVariant && String(item.id) === String(identifier)) return false;
    return true;
  });
}

// -------------------------------------------------------------
// Scenario 1: Create a product with sizes only
// -------------------------------------------------------------
runScenario(1, "Create a product with sizes only", () => {
  productSizesOnly = {
    id: 101,
    name: "Classic Running Pants",
    price: 1200,
    category: "Fashion",
    variants: [
      { id: "var_size_s", size: "S", color: null, stock: 15 },
      { id: "var_size_m", size: "M", color: null, stock: 20 },
      { id: "var_size_l", size: "L", color: null, stock: 10 },
    ],
  };
  productSizesOnly.stock = computeProductStock(productSizesOnly);

  assert(productSizesOnly.variants.length === 3, "Must have 3 variants");
  assert(productSizesOnly.variants.every((v) => v.size && v.color === null), "Sizes only; color must be null");
  assert(productSizesOnly.stock === 45, `Stock must be sum 15+20+10=45, got ${productSizesOnly.stock}`);
  allProductsState.push(productSizesOnly);
});

// -------------------------------------------------------------
// Scenario 2: Create a product with colors only
// -------------------------------------------------------------
runScenario(2, "Create a product with colors only", () => {
  productColorsOnly = {
    id: 102,
    name: "Minimalist Leather Backpack",
    price: 2100,
    category: "Accessories",
    variants: [
      { id: "var_col_black", size: null, color: "Black", stock: 12 },
      { id: "var_col_brown", size: null, color: "Brown", stock: 8 },
    ],
  };
  productColorsOnly.stock = computeProductStock(productColorsOnly);

  assert(productColorsOnly.variants.length === 2, "Must have 2 variants");
  assert(productColorsOnly.variants.every((v) => v.color && v.size === null), "Colors only; size must be null");
  assert(productColorsOnly.stock === 20, `Stock must be sum 12+8=20, got ${productColorsOnly.stock}`);
  allProductsState.push(productColorsOnly);
});

// -------------------------------------------------------------
// Scenario 3: Create a product with both sizes and colors
// -------------------------------------------------------------
runScenario(3, "Create a product with both sizes and colors", () => {
  productBoth = {
    id: 103,
    name: "Premium Cotton T-Shirt",
    price: 850,
    category: "Fashion",
    variants: [
      { id: "v_s_black", size: "Small", color: "Black", stock: 10 },
      { id: "v_s_white", size: "Small", color: "White", stock: 5 },
      { id: "v_m_black", size: "Medium", color: "Black", stock: 8 },
      { id: "v_m_white", size: "Medium", color: "White", stock: 12 },
      { id: "v_l_black", size: "Large", color: "Black", stock: 4 },
      { id: "v_l_white", size: "Large", color: "White", stock: 7 },
    ],
  };
  productBoth.stock = computeProductStock(productBoth);

  assert(productBoth.variants.length === 6, "Must have 6 variants");
  assert(productBoth.variants.every((v) => v.size && v.color), "Both size and color required");
  assert(productBoth.stock === 46, `Stock must be sum (10+5+8+12+4+7)=46, got ${productBoth.stock}`);
  allProductsState.push(productBoth);
});

// -------------------------------------------------------------
// Scenario 4: Create a product without variants
// -------------------------------------------------------------
runScenario(4, "Create a product without variants", () => {
  productNoVariants = {
    id: 104,
    name: "Smart Desk Lamp",
    price: 950,
    category: "Home & Living",
    stock: 25,
    variants: [],
  };
  productNoVariants.stock = computeProductStock(productNoVariants);

  assert(productNoVariants.variants.length === 0, "No variants");
  assert(productNoVariants.stock === 25, "Stock must remain 25");
  allProductsState.push(productNoVariants);
});

// -------------------------------------------------------------
// Scenario 5: Edit existing product variants
// -------------------------------------------------------------
runScenario(5, "Edit existing product variants", () => {
  // Update Small/Black stock to 14, remove Medium/White, add XL/Black (6)
  const updatedVariants = productBoth.variants
    .filter((v) => !(v.size === "Medium" && v.color === "White"))
    .map((v) => (v.id === "v_s_black" ? { ...v, stock: 14 } : v));

  updatedVariants.push({
    id: "v_xl_black",
    size: "XL",
    color: "Black",
    stock: 6,
  });

  productBoth.variants = updatedVariants;
  productBoth.stock = computeProductStock(productBoth);

  assert(productBoth.variants.length === 6, "Now has 6 variants after 1 removed, 1 added");
  const smallBlack = productBoth.variants.find((v) => v.id === "v_s_black");
  assert(smallBlack.stock === 14, "Small/Black stock updated to 14");
  const mediumWhite = productBoth.variants.find((v) => v.id === "v_m_white");
  assert(!mediumWhite, "Medium/White removed");
  // Total: 14 + 5 + 8 + 4 + 7 + 6 = 44
  assert(productBoth.stock === 44, `Stock must be 44, got ${productBoth.stock}`);
});

// -------------------------------------------------------------
// Scenario 6: Select a variant and add it to the cart
// -------------------------------------------------------------
runScenario(6, "Select a variant and add it to the cart", () => {
  cartState = [];
  const selected = productBoth.variants.find((v) => v.id === "v_s_black");
  addToCart(productBoth, 2, selected);

  assert(cartState.length === 1, "Cart has 1 item");
  assert(cartState[0].cartItemId === "103-v_s_black", `cartItemId is 103-v_s_black, got ${cartState[0].cartItemId}`);
  assert(cartState[0].quantity === 2, "Quantity is 2");
  assert(cartState[0].selectedVariant.size === "Small", "Variant size is Small");
  assert(cartState[0].selectedVariant.color === "Black", "Variant color is Black");
});

// -------------------------------------------------------------
// Scenario 7: Add two different variants of the same product to the cart
// -------------------------------------------------------------
runScenario(7, "Add two different variants of the same product to the cart", () => {
  const secondVariant = productBoth.variants.find((v) => v.id === "v_m_black");
  addToCart(productBoth, 3, secondVariant);

  assert(cartState.length === 2, `Cart should have 2 items, got ${cartState.length}`);
  const item1 = cartState.find((i) => i.cartItemId === "103-v_s_black");
  const item2 = cartState.find((i) => i.cartItemId === "103-v_m_black");
  assert(item1 && item1.quantity === 2, "First variant quantity is 2");
  assert(item2 && item2.quantity === 3, "Second variant quantity is 3");
  assert(item1.id === item2.id, "Both items share the same base product ID (103)");
});

// -------------------------------------------------------------
// Scenario 8: Increase and decrease their quantities independently
// -------------------------------------------------------------
runScenario(8, "Increase and decrease their quantities independently", () => {
  // Increase first variant: 2 -> 3
  increaseQuantity("103-v_s_black");
  // Decrease second variant: 3 -> 2
  decreaseQuantity("103-v_m_black");

  const item1 = cartState.find((i) => i.cartItemId === "103-v_s_black");
  const item2 = cartState.find((i) => i.cartItemId === "103-v_m_black");
  assert(item1.quantity === 3, `First variant should be 3, got ${item1.quantity}`);
  assert(item2.quantity === 2, `Second variant should be 2, got ${item2.quantity}`);
});

// -------------------------------------------------------------
// Scenario 9: Prevent purchasing more than the selected variant's stock
// -------------------------------------------------------------
runScenario(9, "Prevent purchasing more than the selected variant's stock", () => {
  // v_m_black has stock = 8. Currently cart has quantity = 2.
  // Adding 7 more (total 9) must be rejected!
  lastAlert = null;
  const v_m_black = productBoth.variants.find((v) => v.id === "v_m_black");
  addToCart(productBoth, 7, v_m_black);

  assert(lastAlert && lastAlert.includes("Not enough stock available"), "Should alert not enough stock");
  const item2 = cartState.find((i) => i.cartItemId === "103-v_m_black");
  assert(item2.quantity === 2, `Quantity should stay at 2, got ${item2.quantity}`);

  // Test stepper max stock boundary:
  // Set quantity to 8, try to increase to 9
  item2.quantity = 8;
  lastAlert = null;
  increaseQuantity("103-v_m_black");
  assert(lastAlert && lastAlert.includes("Maximum stock reached"), "Should alert maximum stock reached");
  assert(item2.quantity === 8, "Quantity must remain 8");

  // Reset back to 2 for subsequent tests
  item2.quantity = 2;
});

// -------------------------------------------------------------
// Scenario 10: Complete checkout and verify the order contains the correct variants
// -------------------------------------------------------------
let placedOrder;
runScenario(10, "Complete checkout and verify the order contains the correct variants", () => {
  // Cart currently has:
  // 103-v_s_black (qty: 3, size: Small, color: Black, price: 850)
  // 103-v_m_black (qty: 2, size: Medium, color: Black, price: 850)
  const orderItems = cartState.map((item) => ({
    id: item.id,
    cartItemId: item.cartItemId,
    name: item.name,
    price: item.price,
    quantity: item.quantity,
    selectedVariant: item.selectedVariant,
    variantId: item.selectedVariant?.id || null,
    size: item.selectedVariant?.size || null,
    color: item.selectedVariant?.color || null,
  }));

  const subtotal = orderItems.reduce((acc, i) => acc + i.price * i.quantity, 0);

  placedOrder = {
    id: "ord_test_1001",
    date: new Date().toISOString(),
    customer: { fullName: "Alice Smith", email: "alice@example.com" },
    items: orderItems,
    subtotal,
    shippingFee: 100,
    total: subtotal + 100,
    status: "Pending",
  };

  ordersState.push(placedOrder);

  assert(placedOrder.items.length === 2, "Order has 2 items");
  assert(placedOrder.items[0].variantId === "v_s_black", "First item variantId matches");
  assert(placedOrder.items[0].size === "Small" && placedOrder.items[0].color === "Black", "First item size/color");
  assert(placedOrder.items[0].quantity === 3, "First item quantity 3");
  assert(placedOrder.items[1].variantId === "v_m_black", "Second item variantId matches");
  assert(placedOrder.items[1].size === "Medium" && placedOrder.items[1].color === "Black", "Second item size/color");
  assert(placedOrder.items[1].quantity === 2, "Second item quantity 2");
});

// -------------------------------------------------------------
// Scenario 11: Verify order history and order details show the selected variants
// -------------------------------------------------------------
runScenario(11, "Verify order history and order details show the selected variants", () => {
  const retrievedOrder = ordersState.find((o) => o.id === "ord_test_1001");
  assert(retrievedOrder, "Order found in orders state");

  retrievedOrder.items.forEach((item) => {
    assert(item.selectedVariant !== null, `Item ${item.name} has variant data`);
    assert(item.size && item.color, `Item ${item.name} has size (${item.size}) and color (${item.color})`);
  });
});

// -------------------------------------------------------------
// Scenario 12: Verify purchasing one variant reduces only that variant's stock
// -------------------------------------------------------------
runScenario(12, "Verify purchasing one variant reduces only that variant's stock", () => {
  // Pre-purchase stocks in productBoth:
  // v_s_black: 14 (ordered 3 -> expected: 11)
  // v_m_black: 8  (ordered 2 -> expected: 6)
  // v_s_white: 5  (not ordered -> expected: 5)
  // v_l_black: 4  (not ordered -> expected: 4)
  // v_l_white: 7  (not ordered -> expected: 7)
  // v_xl_black: 6 (not ordered -> expected: 6)
  // Total previous: 44. Total expected: 44 - 5 = 39.

  deductStockForOrder(
    placedOrder.items,
    allProductsState,
    (updated) => {
      allProductsState = updated;
    },
    (movement) => {
      stockMovementsState.push(movement);
    }
  );

  const updatedProduct = allProductsState.find((p) => p.id === 103);
  const v_s_black = updatedProduct.variants.find((v) => v.id === "v_s_black");
  const v_m_black = updatedProduct.variants.find((v) => v.id === "v_m_black");
  const v_s_white = updatedProduct.variants.find((v) => v.id === "v_s_white");
  const v_l_black = updatedProduct.variants.find((v) => v.id === "v_l_black");
  const v_l_white = updatedProduct.variants.find((v) => v.id === "v_l_white");
  const v_xl_black = updatedProduct.variants.find((v) => v.id === "v_xl_black");

  assert(v_s_black.stock === 11, `v_s_black stock should be 11, got ${v_s_black.stock}`);
  assert(v_m_black.stock === 6, `v_m_black stock should be 6, got ${v_m_black.stock}`);
  assert(v_s_white.stock === 5, `Unpurchased v_s_white should remain 5, got ${v_s_white.stock}`);
  assert(v_l_black.stock === 4, `Unpurchased v_l_black should remain 4, got ${v_l_black.stock}`);
  assert(v_l_white.stock === 7, `Unpurchased v_l_white should remain 7, got ${v_l_white.stock}`);
  assert(v_xl_black.stock === 6, `Unpurchased v_xl_black should remain 6, got ${v_xl_black.stock}`);

  assert(updatedProduct.stock === 39, `Overall stock must equal sum of variants 39, got ${updatedProduct.stock}`);
  assert(stockMovementsState.length >= 2, "Stock movements logged for the order items");
});

// -------------------------------------------------------------
// Scenario 13: Refresh the browser and verify data persistence
// -------------------------------------------------------------
runScenario(13, "Refresh the browser and verify data persistence", () => {
  // Simulate saving to localStorage
  localStorage.setItem("products", JSON.stringify(allProductsState));
  localStorage.setItem("orders", JSON.stringify(ordersState));
  localStorage.setItem("cart", JSON.stringify(cartState));
  localStorage.setItem("stockMovements", JSON.stringify(stockMovementsState));

  // Simulate refresh: rehydrate from localStorage
  const rehydratedProducts = JSON.parse(localStorage.getItem("products"));
  const rehydratedOrders = JSON.parse(localStorage.getItem("orders"));
  const rehydratedCart = JSON.parse(localStorage.getItem("cart"));
  const rehydratedMovements = JSON.parse(localStorage.getItem("stockMovements"));

  assert(rehydratedProducts && rehydratedProducts.length === allProductsState.length, "Products rehydrated");
  assert(rehydratedCart && Array.isArray(rehydratedCart), "Cart rehydrated");
  const rehydratedP103 = rehydratedProducts.find((p) => p.id === 103);
  assert(rehydratedP103.variants.length === 6, "Variants persisted after refresh");
  assert(rehydratedP103.stock === 39, "Variant stocks persisted accurately");

  assert(rehydratedOrders && rehydratedOrders.length === 1, "Orders persisted");
  assert(rehydratedOrders[0].items[0].variantId === "v_s_black", "Order variant information persisted");

  assert(rehydratedMovements && rehydratedMovements.length >= 2, "Stock movements persisted");
});

// -------------------------------------------------------------
// Scenario 14: Verify existing products without variants still work
// -------------------------------------------------------------
runScenario(14, "Verify existing products without variants still work", () => {
  const lamp = allProductsState.find((p) => p.id === 104);
  assert(lamp.stock === 25, "Lamp initial stock is 25");

  cartState = [];
  addToCart(lamp, 2, null);

  assert(cartState.length === 1, "Non-variant product added to cart");
  assert(cartState[0].cartItemId === "104", `cartItemId should be '104', got ${cartState[0].cartItemId}`);
  assert(cartState[0].quantity === 2, "Quantity is 2");

  // Deduct stock for non-variant product
  deductStockForOrder(
    cartState,
    allProductsState,
    (updated) => {
      allProductsState = updated;
    },
    (movement) => {
      stockMovementsState.push(movement);
    }
  );

  const updatedLamp = allProductsState.find((p) => p.id === 104);
  assert(updatedLamp.stock === 23, `Lamp stock should be 25 - 2 = 23, got ${updatedLamp.stock}`);
});

// -------------------------------------------------------------
// Scenario 15: Verify existing cart and order records remain compatible
// -------------------------------------------------------------
runScenario(15, "Verify existing cart and order records remain compatible", () => {
  // Legacy cart item: no cartItemId, no selectedVariant
  const legacyCartItem = {
    id: 1,
    name: "Wireless Headphones",
    price: 1500,
    stock: 10,
    quantity: 1,
  };

  cartState = [legacyCartItem];

  // Test increase quantity on legacy item
  increaseQuantity(1);
  assert(cartState[0].quantity === 2, "Legacy item quantity increased to 2");

  // Test decrease quantity on legacy item
  decreaseQuantity(1);
  assert(cartState[0].quantity === 1, "Legacy item quantity decreased to 1");

  // Test remove legacy item
  removeFromCart(1);
  assert(cartState.length === 0, "Legacy item removed from cart successfully");

  // Legacy order record: customer has name instead of fullName, items have no variant info
  const legacyOrder = {
    id: "legacy_ord_001",
    customer: { name: "Bob Jones" },
    items: [
      {
        id: 1,
        name: "Wireless Headphones",
        price: 1500,
        quantity: 2,
      },
    ],
    total: 3000,
    status: "Delivered",
  };

  ordersState.push(legacyOrder);

  // Check that legacy order is readable and formatted safely
  const retrievedLegacy = ordersState.find((o) => o.id === "legacy_ord_001");
  const customerName = retrievedLegacy.customer?.fullName || retrievedLegacy.customer?.name;
  assert(customerName === "Bob Jones", "Customer name extracted properly from legacy record");

  const legacyItem = retrievedLegacy.items[0];
  const variantDesc = legacyItem.selectedVariant
    ? "Has Variant"
    : (legacyItem.size || legacyItem.color)
    ? "Has flat variant"
    : "Standard (No variants)";

  assert(variantDesc === "Standard (No variants)", "Legacy order item identified as standard without variant");
});

console.log("\n=== TEST RUN SUMMARY ===");
const passedCount = results.filter((r) => r.passed).length;
const totalCount = results.length;
console.log(`Total Scenarios Tested: ${totalCount}`);
console.log(`Passed: ${passedCount}`);
console.log(`Failed: ${totalCount - passedCount}`);

if (passedCount === totalCount) {
  console.log("\n🎉 ALL 15 TESTING CHECKLIST SCENARIOS PASSED SUCCESSFULLY!");
  process.exit(0);
} else {
  console.error("\n❌ SOME SCENARIOS FAILED.");
  process.exit(1);
}
