/* global global, process */
/**
 * Focused verification tests for BUG-008:
 * Admin Product Form State & Price Validation in src/admin/AdminProducts.jsx
 */

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import productsData from "../src/data/products.js";
import {
  ACTIVITY_ACTIONS,
  loadActivityLogs,
} from "../src/utils/activityLogUtils.js";
import {
  computeProductStock,
  isValidNonNegativeWholeStock,
  validateVariantStocks,
} from "../src/utils/variantUtils.js";

const require = createRequire(import.meta.url);
const { createServer } = await import(require.resolve("vite"));
const React = (await import(require.resolve("react"))).default;

const results = [];

async function runScenario(num, name, fn) {
  try {
    await fn();
    results.push({ num, name, passed: true });
    console.log(`✅ Scenario ${num}: ${name} - PASSED`);
  } catch (err) {
    results.push({ num, name, passed: false, error: err.stack || err.message });
    console.error(`❌ Scenario ${num}: ${name} - FAILED:`, err.message);
  }
}

function createMemoryStorage(initial = {}) {
  const store = { ...initial };
  let removeCount = 0;
  return {
    getItem: (key) => (Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null),
    setItem: (key, val) => {
      store[key] = String(val);
    },
    removeItem: (key) => {
      removeCount += 1;
      delete store[key];
    },
    clear: () => {
      Object.keys(store).forEach((k) => delete store[k]);
    },
    getRemoveCount: () => removeCount,
    snapshot: () => ({ ...store }),
  };
}

function createInitialCatalog() {
  return [
    {
      id: 101,
      name: "Wireless Mouse",
      price: 500,
      category: "Electronics",
      image: "/mouse.jpg",
      stock: 20,
      variants: [
        { id: "v1", size: null, color: "Black", stock: 12 },
        { id: "v2", size: null, color: "White", stock: 8 },
      ],
    },
    {
      id: 102,
      name: "Canvas Tote Bag",
      price: 250,
      category: "Fashion",
      image: "/bag.jpg",
      stock: 15,
      variants: [],
    },
  ];
}

// --- React tree traversal helpers ---

function getTextContent(node) {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(getTextContent).join("");
  if (typeof node === "object" && node.props) {
    return getTextContent(node.props.children);
  }
  return "";
}

function findElements(node, predicate, acc = []) {
  if (node === null || node === undefined || typeof node === "boolean") return acc;
  if (Array.isArray(node)) {
    for (const child of node) {
      findElements(child, predicate, acc);
    }
    return acc;
  }
  if (typeof node === "object" && "type" in node && "props" in node) {
    if (predicate(node)) {
      acc.push(node);
    }
    if (node.props && node.props.children !== undefined) {
      findElements(node.props.children, predicate, acc);
    }
  }
  return acc;
}

function findFormCard(tree) {
  return findElements(
    tree,
    (el) =>
      el.type === "section" &&
      ["Add New Product", "Edit Product"].includes(el.props["aria-label"])
  )[0] || null;
}

function findFormHeading(tree) {
  const card = findFormCard(tree);
  if (!card) return null;
  const h2 = findElements(card, (el) => el.type === "h2")[0];
  return h2 ? getTextContent(h2).trim() : null;
}

function findForm(tree) {
  return findElements(
    tree,
    (el) =>
      el.type === "form" &&
      findElements(el, (child) => child.props?.id === "product-name").length > 0
  )[0] || null;
}

function findButtonByText(tree, textSubstring) {
  return (
    findElements(tree, (el) => el.type === "button" && getTextContent(el).includes(textSubstring))[0] ||
    null
  );
}

function findCloseButton(tree) {
  return (
    findElements(
      tree,
      (el) =>
        el.type === "button" &&
        /^Close (add|edit) product form$/.test(el.props["aria-label"] || "")
    )[0] ||
    null
  );
}

function findSubmitButton(tree) {
  const form = findForm(tree);
  if (!form) return null;
  return findElements(form, (el) => el.type === "button" && el.props.type === "submit")[0] || null;
}

function findField(tree, id) {
  return (
    findElements(
      tree,
      (el) => (el.type === "input" || el.type === "select") && el.props.id === id
    )[0] || null
  );
}

function findVariantEditor(tree) {
  return findElements(
    tree,
    (el) => typeof el.type === "function" && el.type.name === "ProductVariantEditor"
  )[0] || null;
}

function findRowEditButton(tree, productName) {
  const rows = findElements(tree, (el) => el.type === "tr");
  const targetRow = rows.find((row) => getTextContent(row).includes(productName));
  if (!targetRow) return null;
  return findElements(targetRow, (el) => el.type === "button" && getTextContent(el).trim() === "Edit")[0] || null;
}

function findToast(tree) {
  const toastEl = findElements(
    tree,
    (el) => el.type === "div" && el.props.role === "alert"
  )[0];
  if (!toastEl) return null;
  const message = findElements(
    toastEl,
    (el) =>
      el.type === "span" &&
      el.props["aria-hidden"] !== true &&
      el.props["aria-hidden"] !== "true"
  )[0];
  return {
    message: message ? getTextContent(message).trim() : "",
  };
}

function depsChanged(prevDeps, nextDeps) {
  if (!prevDeps || !nextDeps || prevDeps.length !== nextDeps.length) return true;
  for (let i = 0; i < prevDeps.length; i++) {
    if (!Object.is(prevDeps[i], nextDeps[i])) return true;
  }
  return false;
}

async function mountAdminProducts(
  vite,
  initialProducts = createInitialCatalog(),
  { confirmResult = true, initialStorage = {} } = {}
) {
  const prevStorage = global.localStorage;
  const prevWindow = global.window;
  const prevSetTimeout = global.setTimeout;

  const storage = createMemoryStorage(initialStorage);
  const confirmCalls = [];
  global.localStorage = storage;
  global.window = {
    confirm: (message) => {
      confirmCalls.push(message);
      return confirmResult;
    },
  };
  // Ensure toast timers do not keep Node open
  global.setTimeout = (fn, ms, ...args) => {
    const t = prevSetTimeout(fn, ms, ...args);
    if (t && typeof t.unref === "function") t.unref();
    return t;
  };

  const [
    { default: AdminProducts },
    { ProductContext },
    { AuthContext },
  ] = await Promise.all([
    vite.ssrLoadModule("/src/admin/AdminProducts.jsx"),
    vite.ssrLoadModule("/src/contexts/productContext.js"),
    vite.ssrLoadModule("/src/contexts/authContext.js"),
  ]);

  let productsState = initialProducts.map((p) => ({
    ...p,
    variants: Array.isArray(p.variants) ? p.variants.map((v) => ({ ...v })) : [],
  }));
  const stockMovements = [];
  const adminUser = {
    name: "Test Admin",
    email: "admin@example.com",
    role: "super_admin",
    isActive: true,
  };

  const internals = React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const prevDispatcher = internals.H;

  let hookIndex = 0;
  let isFirstRender = true;
  const hooks = [];
  let latestTree = null;

  const dispatcher = {
    useState(initial) {
      const idx = hookIndex++;
      if (isFirstRender) {
        const value = typeof initial === "function" ? initial() : initial;
        const setState = (action) => {
          const prev = hooks[idx].value;
          hooks[idx].value = typeof action === "function" ? action(prev) : action;
        };
        hooks[idx] = { value, setState };
      }
      return [hooks[idx].value, hooks[idx].setState];
    },
    useRef(initial) {
      const idx = hookIndex++;
      if (isFirstRender) hooks[idx] = { current: initial };
      return hooks[idx];
    },
    useCallback(fn, deps) {
      const idx = hookIndex++;
      if (isFirstRender || depsChanged(hooks[idx]?.deps, deps)) {
        hooks[idx] = { value: fn, deps };
      }
      return hooks[idx].value;
    },
    useMemo(fn, deps) {
      const idx = hookIndex++;
      if (isFirstRender || depsChanged(hooks[idx]?.deps, deps)) {
        hooks[idx] = { value: fn(), deps };
      }
      return hooks[idx].value;
    },
    useContext(ctx) {
      if (ctx === AuthContext) {
        return { user: adminUser };
      }
      if (ctx === ProductContext) {
        return {
          products: productsState,
          setProducts: (updater) => {
            productsState = typeof updater === "function" ? updater(productsState) : updater;
          },
          addStockMovement: (movement) => {
            stockMovements.push(movement);
          },
        };
      }
      return ctx?._currentValue;
    },
    useEffect() {},
  };

  function render() {
    hookIndex = 0;
    internals.H = dispatcher;
    try {
      latestTree = AdminProducts();
    } finally {
      internals.H = prevDispatcher;
    }
    isFirstRender = false;
    storage.setItem("products", JSON.stringify(productsState));
    return latestTree;
  }

  render();

  function setFieldValue(id, value) {
    const field = findField(latestTree, id);
    assert.ok(field, `Expected field #${id} to be rendered`);
    field.props.onChange({ target: { name: field.props.name, value } });
    render();
  }

  function submitForm() {
    const form = findForm(latestTree);
    assert.ok(form, "Expected product form to be rendered");
    let defaultPrevented = false;
    form.props.onSubmit({
      preventDefault: () => {
        defaultPrevented = true;
      },
    });
    assert.equal(defaultPrevented, true, "Form submit should prevent default browser submission");
    render();
  }

  function submitFormContainingInput(ariaLabel) {
    const form = findElements(
      latestTree,
      (el) =>
        el.type === "form" &&
        findElements(
          el,
          (child) =>
            child.type === "input" && child.props["aria-label"] === ariaLabel
        ).length > 0
    )[0];
    assert.ok(form, `Expected form containing the "${ariaLabel}" field`);
    form.props.onSubmit({ preventDefault() {} });
    render();
  }

  return {
    getTree: () => latestTree,
    getProducts: () => productsState,
    getStorage: () => storage,
    getConfirmCalls: () => confirmCalls,
    getStockMovements: () => stockMovements,
    render,
    setFieldValue,
    setInputByAccessibleName(ariaLabel, value) {
      const input = findElements(
        latestTree,
        (el) => el.type === "input" && el.props["aria-label"] === ariaLabel
      )[0];
      assert.ok(
        input,
        `Expected input named "${ariaLabel}"; found ${
          findElements(latestTree, (el) => el.type === "input")
            .map((el) => el.props["aria-label"] || el.props.id || "(unnamed)")
            .join(", ") || "no inputs"
        }`
      );
      input.props.onChange({ target: { value } });
      render();
    },
    setSelectByAccessibleName(ariaLabel, value) {
      const select = findElements(
        latestTree,
        (el) => el.type === "select" && el.props["aria-label"] === ariaLabel
      )[0];
      assert.ok(select, `Expected select named "${ariaLabel}"`);
      select.props.onChange({ target: { value } });
      render();
    },
    setVariantEditorState(type, nextVariants) {
      const editor = findVariantEditor(latestTree);
      assert.ok(editor, "Expected ProductVariantEditor to be rendered");
      editor.props.setVariantType(type);
      editor.props.setVariants(nextVariants);
      render();
    },
    submitForm,
    submitFormContainingInput,
    clickAddNewProduct() {
      const btn = findButtonByText(latestTree, "Add New Product");
      assert.ok(btn, "Expected '+ Add New Product' button");
      btn.props.onClick();
      render();
    },
    clickHeaderCloseForm() {
      const btn = findButtonByText(latestTree, "Close Form");
      assert.ok(btn, "Expected 'Close Form' toggle button");
      btn.props.onClick();
      render();
    },
    clickModalCloseButton() {
      const btn = findCloseButton(latestTree);
      assert.ok(btn, "Expected form ✕ close button");
      btn.props.onClick();
      render();
    },
    clickCancelButton() {
      const form = findForm(latestTree);
      assert.ok(form, "Expected form to find Cancel button");
      const btn = findButtonByText(form, "Cancel");
      assert.ok(btn, "Expected Cancel button inside form");
      btn.props.onClick();
      render();
    },
    clickEditProduct(productName) {
      const btn = findRowEditButton(latestTree, productName);
      assert.ok(btn, `Expected Edit button for "${productName}"`);
      btn.props.onClick();
      render();
    },
    clickProductAction(productName, actionLabel) {
      const row = findElements(latestTree, (el) => el.type === "tr").find(
        (candidate) => getTextContent(candidate).includes(productName)
      );
      assert.ok(row, `Expected row for "${productName}"`);
      const button = findElements(
        row,
        (el) =>
          el.type === "button" &&
          getTextContent(el).trim() === actionLabel
      )[0];
      assert.ok(button, `Expected ${actionLabel} button for "${productName}"`);
      button.props.onClick();
      render();
    },
    clickResetCatalog() {
      const btn = findButtonByText(latestTree, "Reset Demo Data");
      assert.ok(btn, "Expected Reset Demo Data button");
      btn.props.onClick();
      render();
    },
    cleanup() {
      internals.H = prevDispatcher;
      global.localStorage = prevStorage;
      global.window = prevWindow;
      global.setTimeout = prevSetTimeout;
    },
  };
}

async function mountVariantEditor(vite, initialVariants = []) {
  const { default: ProductVariantEditor } = await vite.ssrLoadModule(
    "/src/admin/ProductVariantEditor.jsx"
  );
  const internals = React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const previousDispatcher = internals.H;
  const hooks = [];
  let hookIndex = 0;
  let isFirstRender = true;
  let variantType = "sizes";
  let variants = initialVariants.map((variant) => ({ ...variant }));
  let error = null;
  let tree = null;

  const dispatcher = {
    useState(initialValue) {
      const index = hookIndex++;
      if (isFirstRender) {
        hooks[index] = {
          value: typeof initialValue === "function" ? initialValue() : initialValue,
        };
      }
      return [
        hooks[index].value,
        (action) => {
          const previous = hooks[index].value;
          hooks[index].value =
            typeof action === "function" ? action(previous) : action;
        },
      ];
    },
  };

  const render = () => {
    hookIndex = 0;
    internals.H = dispatcher;
    try {
      tree = ProductVariantEditor({
        variantType,
        setVariantType: (nextType) => {
          variantType = nextType;
        },
        variants,
        setVariants: (nextVariants) => {
          variants =
            typeof nextVariants === "function"
              ? nextVariants(variants)
              : nextVariants;
        },
        error,
        setError: (nextError) => {
          error = nextError;
        },
      });
    } finally {
      internals.H = previousDispatcher;
    }
    isFirstRender = false;
    return tree;
  };

  render();
  return {
    getTree: () => tree,
    getVariants: () => variants,
    getError: () => error,
    setInput(predicate, value) {
      const input = findElements(tree, predicate)[0];
      assert.ok(input, "Expected variant editor input to be rendered");
      input.props.onChange({ target: { value } });
      render();
    },
    clickButton(predicate) {
      const button = findElements(
        tree,
        (el) => el.type === "button" && predicate(el)
      )[0];
      assert.ok(button, "Expected variant editor button to be rendered");
      button.props.onClick({ preventDefault() {} });
      render();
    },
    cleanup() {
      internals.H = previousDispatcher;
    },
  };
}

const vite = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});

try {
  // 1. Closing edit mode resets the selected product.
  await runScenario(1, "Closing edit mode resets the selected product", async () => {
    const harness = await mountAdminProducts(vite);
    try {
      harness.clickEditProduct("Wireless Mouse");
      assert.ok(findFormCard(harness.getTree()), "Form should open in edit mode");
      assert.equal(findField(harness.getTree(), "product-name").props.value, "Wireless Mouse");
      assert.equal(findField(harness.getTree(), "product-price").props.value, 500);

      harness.clickHeaderCloseForm();
      assert.equal(findFormCard(harness.getTree()), null, "Form should be closed");

      harness.clickAddNewProduct();
      assert.equal(findField(harness.getTree(), "product-name").props.value, "");
      assert.equal(findField(harness.getTree(), "product-price").props.value, "");
      assert.equal(findField(harness.getTree(), "product-category").props.value, "");
      assert.equal(findField(harness.getTree(), "product-image").props.value, "");
      assert.equal(findField(harness.getTree(), "product-stock").props.value, "");
      assert.equal(getTextContent(findSubmitButton(harness.getTree())).trim(), "✓ Add Product to Catalog");
    } finally {
      harness.cleanup();
    }
  });

  // 2. Reopening the form starts in creation mode.
  await runScenario(2, "Reopening the form starts in creation mode", async () => {
    const harness = await mountAdminProducts(vite);
    try {
      harness.clickEditProduct("Wireless Mouse");
      harness.clickHeaderCloseForm();
      harness.clickAddNewProduct();

      assert.equal(findFormHeading(harness.getTree()), "Add New Product");
      assert.equal(getTextContent(findSubmitButton(harness.getTree())).trim(), "✓ Add Product to Catalog");

      harness.setFieldValue("product-name", "Mechanical Keyboard");
      harness.setFieldValue("product-category", "Electronics");
      harness.setFieldValue("product-price", "1200");
      harness.setFieldValue("product-stock", "8");
      harness.submitForm();

      const products = harness.getProducts();
      assert.equal(products.length, 3, "Should create a new product rather than updating an existing one");
      assert.equal(products[0].name, "Mechanical Keyboard");
      assert.equal(products[0].price, 1200);
      assert.equal(products.find((p) => p.id === 101).name, "Wireless Mouse");
    } finally {
      harness.cleanup();
    }
  });

  // 3. The close button resets edit state.
  await runScenario(3, "The close button (✕) resets edit state including fields and variants", async () => {
    const harness = await mountAdminProducts(vite);
    try {
      harness.clickEditProduct("Wireless Mouse");
      assert.equal(findFormHeading(harness.getTree()), "Edit Product");
      assert.equal(findField(harness.getTree(), "product-stock").props.disabled, true);

      harness.clickModalCloseButton();
      assert.equal(findFormCard(harness.getTree()), null, "Form should close when clicking ✕");

      harness.clickAddNewProduct();
      assert.equal(findFormHeading(harness.getTree()), "Add New Product");
      assert.equal(findField(harness.getTree(), "product-name").props.value, "");
      assert.equal(findField(harness.getTree(), "product-price").props.value, "");
      assert.equal(findField(harness.getTree(), "product-stock").props.disabled, false);

      harness.setFieldValue("product-name", "USB-C Cable");
      harness.setFieldValue("product-category", "Accessories");
      harness.setFieldValue("product-price", "150");
      harness.setFieldValue("product-stock", "25");
      harness.submitForm();

      const products = harness.getProducts();
      assert.equal(products.length, 3);
      assert.equal(products.find((p) => p.id === 101).name, "Wireless Mouse");
      assert.equal(products.find((p) => p.id === 101).price, 500);
    } finally {
      harness.cleanup();
    }
  });

  // 4. Editing displays the correct heading.
  await runScenario(4, "Editing displays the correct heading ('Edit Product')", async () => {
    const harness = await mountAdminProducts(vite);
    try {
      harness.clickEditProduct("Canvas Tote Bag");
      assert.equal(findFormHeading(harness.getTree()), "Edit Product");
      assert.equal(findFormCard(harness.getTree()).props["aria-label"], "Edit Product");
    } finally {
      harness.cleanup();
    }
  });

  // 5. Creating displays the correct heading.
  await runScenario(5, "Creating displays the correct heading ('Add New Product')", async () => {
    const harness = await mountAdminProducts(vite);
    try {
      harness.clickAddNewProduct();
      assert.equal(findFormHeading(harness.getTree()), "Add New Product");
      assert.equal(findFormCard(harness.getTree()).props["aria-label"], "Add New Product");
    } finally {
      harness.cleanup();
    }
  });

  // 6. Zero price is accepted (creation & editing).
  await runScenario(6, "Zero price is accepted in both creation and edit modes", async () => {
    const harness = await mountAdminProducts(vite);
    try {
      // Create with price "0"
      harness.clickAddNewProduct();
      harness.setFieldValue("product-name", "Free Promo Sticker");
      harness.setFieldValue("product-category", "Accessories");
      harness.setFieldValue("product-price", "0");
      harness.setFieldValue("product-stock", "100");
      harness.submitForm();

      assert.equal(harness.getProducts().length, 3);
      const created = harness.getProducts()[0];
      assert.equal(created.name, "Free Promo Sticker");
      assert.strictEqual(created.price, 0);
      assert.equal(
        findToast(harness.getTree()).message,
        '"Free Promo Sticker" added successfully!'
      );

      // Edit existing product to price "0"
      harness.clickEditProduct("Canvas Tote Bag");
      harness.setFieldValue("product-price", "0");
      harness.submitForm();

      const updated = harness.getProducts().find((p) => p.id === 102);
      assert.strictEqual(updated.price, 0);
      assert.equal(findToast(harness.getTree()).message, "Product updated successfully!");

      // Re-edit product whose price is numeric 0 without touching price field
      harness.clickEditProduct("Canvas Tote Bag");
      assert.strictEqual(findField(harness.getTree(), "product-price").props.value, 0);
      harness.setFieldValue("product-name", "Canvas Tote Bag (Free)");
      harness.submitForm();

      const reUpdated = harness.getProducts().find((p) => p.id === 102);
      assert.equal(reUpdated.name, "Canvas Tote Bag (Free)");
      assert.strictEqual(reUpdated.price, 0);
    } finally {
      harness.cleanup();
    }
  });

  // 7. Negative price is rejected (creation & editing).
  await runScenario(7, "Negative price is rejected in both creation and edit modes", async () => {
    const harness = await mountAdminProducts(vite);
    try {
      // Create with negative price
      harness.clickAddNewProduct();
      harness.setFieldValue("product-name", "Invalid Product");
      harness.setFieldValue("product-category", "Electronics");
      harness.setFieldValue("product-price", "-10");
      harness.setFieldValue("product-stock", "5");
      harness.submitForm();

      assert.equal(harness.getProducts().length, 2, "Product should not be created with negative price");
      assert.ok(findFormCard(harness.getTree()), "Form should stay open on validation error");
      assert.equal(findToast(harness.getTree()).message, "Please enter a valid price.");

      // Edit with negative price
      harness.clickEditProduct("Canvas Tote Bag");
      harness.setFieldValue("product-price", "-0.5");
      harness.submitForm();

      assert.equal(harness.getProducts().find((p) => p.id === 102).price, 250);
      assert.ok(findFormCard(harness.getTree()), "Edit form should stay open on validation error");
      assert.equal(findToast(harness.getTree()).message, "Please enter a valid price.");
    } finally {
      harness.cleanup();
    }
  });

  // 8. Empty and non-numeric prices are rejected (creation & editing).
  await runScenario(8, "Empty, whitespace, non-numeric, NaN, and Infinity prices are rejected", async () => {
    const invalidInputs = ["", "   ", "abc", "12px", "NaN", NaN, "Infinity", Infinity, "-Infinity"];

    const harness = await mountAdminProducts(vite);
    try {
      // Creation mode
      harness.clickAddNewProduct();
      harness.setFieldValue("product-name", "Test Product");
      harness.setFieldValue("product-category", "Electronics");
      harness.setFieldValue("product-stock", "5");

      for (const badPrice of invalidInputs) {
        harness.setFieldValue("product-price", badPrice);
        harness.submitForm();
        assert.equal(harness.getProducts().length, 2, `Creation should reject price: ${String(badPrice)}`);
        assert.equal(findToast(harness.getTree()).message, "Please enter a valid price.");
      }

      // Edit mode
      harness.clickEditProduct("Canvas Tote Bag");
      for (const badPrice of invalidInputs) {
        harness.setFieldValue("product-price", badPrice);
        harness.submitForm();
        assert.equal(
          harness.getProducts().find((p) => p.id === 102).price,
          250,
          `Edit should reject price: ${String(badPrice)}`
        );
        assert.equal(findToast(harness.getTree()).message, "Please enter a valid price.");
      }
    } finally {
      harness.cleanup();
    }
  });

  // 9. Valid positive prices are saved correctly.
  await runScenario(9, "Valid positive prices are saved as numeric values in creation and edit modes", async () => {
    const harness = await mountAdminProducts(vite);
    try {
      harness.clickAddNewProduct();
      harness.setFieldValue("product-name", "Studio Monitor");
      harness.setFieldValue("product-category", "Electronics");
      harness.setFieldValue("product-price", "3499.5");
      harness.setFieldValue("product-stock", "12");
      harness.submitForm();

      const created = harness.getProducts()[0];
      assert.equal(created.name, "Studio Monitor");
      assert.strictEqual(created.price, 3499.5);
      assert.equal(typeof created.price, "number");

      harness.clickEditProduct("Canvas Tote Bag");
      harness.setFieldValue("product-price", " 799 ");
      harness.submitForm();

      const updated = harness.getProducts().find((p) => p.id === 102);
      assert.strictEqual(updated.price, 799);
      assert.equal(typeof updated.price, "number");
    } finally {
      harness.cleanup();
    }
  });

  // 10. Editing one product cannot accidentally modify another.
  await runScenario(10, "Editing one product and closing or switching cannot accidentally modify another", async () => {
    const harness = await mountAdminProducts(vite);
    try {
      // Edit Product 1, modify field, close via ✕, reopen via + Add New Product, submit new product
      harness.clickEditProduct("Wireless Mouse");
      harness.setFieldValue("product-name", "Mutated Mouse");
      harness.setFieldValue("product-price", "9999");
      harness.clickModalCloseButton();

      harness.clickAddNewProduct();
      harness.setFieldValue("product-name", "Desk Lamp");
      harness.setFieldValue("product-category", "Home & Living");
      harness.setFieldValue("product-price", "850");
      harness.setFieldValue("product-stock", "10");
      harness.submitForm();

      assert.equal(harness.getProducts().length, 3);
      assert.equal(harness.getProducts().find((p) => p.id === 101).name, "Wireless Mouse");
      assert.equal(harness.getProducts().find((p) => p.id === 101).price, 500);
      assert.equal(harness.getProducts().find((p) => p.id === 102).name, "Canvas Tote Bag");
      assert.equal(harness.getProducts().find((p) => p.id === 102).price, 250);

      // Edit Product 1, cancel, then edit Product 2 -> only Product 2 changes
      harness.clickEditProduct("Wireless Mouse");
      harness.clickCancelButton();
      harness.clickEditProduct("Canvas Tote Bag");
      harness.setFieldValue("product-name", "Leather Tote Bag");
      harness.setFieldValue("product-price", "1100");
      harness.submitForm();

      assert.equal(harness.getProducts().find((p) => p.id === 101).name, "Wireless Mouse");
      assert.equal(harness.getProducts().find((p) => p.id === 101).price, 500);
      assert.equal(harness.getProducts().find((p) => p.id === 102).name, "Leather Tote Bag");
      assert.equal(harness.getProducts().find((p) => p.id === 102).price, 1100);
    } finally {
      harness.cleanup();
    }
  });

  await runScenario(11, "Product filtering limits visible rows and selection tracks only visible changes", async () => {
    const harness = await mountAdminProducts(vite);
    try {
      const searchField = findElements(
        harness.getTree(),
        (el) =>
          el.type === "input" &&
          el.props["aria-label"] === "Search products by name or ID"
      )[0];
      assert.ok(searchField, "Expected product search field");
      searchField.props.onChange({ target: { value: "Mouse" } });
      harness.render();

      let productRows = findElements(
        harness.getTree(),
        (el) => el.type === "tr" && getTextContent(el).includes("Wireless Mouse")
      );
      assert.equal(productRows.length, 1);
      assert.equal(
        findElements(harness.getTree(), (el) => el.type === "tr")
          .filter((row) => getTextContent(row).includes("Canvas Tote Bag")).length,
        0
      );

      let selectAll = findElements(
        harness.getTree(),
        (el) => el.type === "input" && el.props["aria-label"] === "Select all visible products"
      )[0];
      selectAll.props.onChange({ target: { checked: true } });
      harness.render();
      productRows = findElements(
        harness.getTree(),
        (el) => el.type === "tr" && getTextContent(el).includes("Wireless Mouse")
      );
      const selectedRowCheckbox = findElements(
        productRows[0],
        (el) => el.type === "input" && el.props.type === "checkbox"
      )[0];
      assert.equal(selectedRowCheckbox.props.checked, true);
      assert.ok(findButtonByText(harness.getTree(), "Delete Selected (1)"));

      const updatedSearch = findElements(
        harness.getTree(),
        (el) =>
          el.type === "input" &&
          el.props["aria-label"] === "Search products by name or ID"
      )[0];
      updatedSearch.props.onChange({ target: { value: "Canvas" } });
      harness.render();
      selectAll = findElements(
        harness.getTree(),
        (el) => el.type === "input" && el.props["aria-label"] === "Select all visible products"
      )[0];
      selectAll.props.onChange({ target: { checked: false } });
      harness.render();
      assert.ok(findButtonByText(harness.getTree(), "Delete Selected (1)"));
    } finally {
      harness.cleanup();
    }
  });

  await runScenario(12, "Cancelling catalog reset leaves products and storage unchanged", async () => {
    const initialProducts = [
      {
        id: "custom-product",
        name: "Custom Product",
        price: 99,
        category: "Accessories",
        stock: 7,
      },
    ];
    const harness = await mountAdminProducts(vite, initialProducts, {
      confirmResult: false,
      initialStorage: {
        products: JSON.stringify(initialProducts),
        activityLogs: "[]",
      },
    });

    try {
      const beforeProducts = harness.getProducts();
      const beforeStorage = harness.getStorage().snapshot();
      harness.clickResetCatalog();

      assert.deepEqual(harness.getProducts(), beforeProducts);
      assert.deepEqual(harness.getStorage().snapshot(), beforeStorage);
      assert.equal(harness.getStorage().getRemoveCount(), 0);
      assert.equal(loadActivityLogs(harness.getStorage()).length, 0);
      assert.equal(harness.getConfirmCalls().length, 1);
      assert.match(harness.getConfirmCalls()[0], /replace all current catalog changes/i);
    } finally {
      harness.cleanup();
    }
  });

  await runScenario(13, "Confirmed reset restores and persists demo catalog and logs exactly once", async () => {
    const initialProducts = [
      {
        id: "custom-product",
        name: "Custom Product",
        price: 99,
        category: "Accessories",
        stock: 7,
      },
    ];
    const initialMovements = [{ id: "existing-movement" }];
    const harness = await mountAdminProducts(vite, initialProducts, {
      initialStorage: {
        products: JSON.stringify(initialProducts),
        stockMovements: JSON.stringify(initialMovements),
        activityLogs: "[]",
      },
    });

    try {
      harness.clickResetCatalog();
      const expectedCatalog = productsData.map((product) =>
        Array.isArray(product.variants) && product.variants.length > 0
          ? { ...product, stock: computeProductStock(product) }
          : product
      );
      assert.deepEqual(harness.getProducts(), expectedCatalog);
      assert.deepEqual(
        JSON.parse(harness.getStorage().getItem("products")),
        expectedCatalog
      );
      assert.equal(harness.getStorage().getRemoveCount(), 0);
      assert.deepEqual(harness.getStockMovements(), []);
      assert.deepEqual(
        JSON.parse(harness.getStorage().getItem("stockMovements")),
        initialMovements
      );

      const activityLogs = loadActivityLogs(harness.getStorage());
      assert.equal(activityLogs.length, 1);
      assert.equal(activityLogs[0].action, ACTIVITY_ACTIONS.PRODUCT_CATALOG_RESET);
      assert.equal(activityLogs[0].entityType, "product");
      assert.equal(activityLogs[0].entityId, "demo_catalog");
      assert.match(activityLogs[0].description, /Reset product catalog to demo data/);
      assert.equal(activityLogs[0].metadata.productCount, productsData.length);
      assert.equal(
        activityLogs[0].metadata.variantProductCount,
        expectedCatalog.filter(
          (product) => Array.isArray(product.variants) && product.variants.length > 0
        ).length
      );
    } finally {
      harness.cleanup();
    }
  });

  await runScenario(14, "Variant stock accepts only safe non-negative whole numbers", async () => {
    for (const stock of [0, 1, 10, "0", "1", "10"]) {
      assert.equal(isValidNonNegativeWholeStock(stock), true);
    }
    for (const stock of [
      "1.5",
      -1,
      "-1",
      "",
      "   ",
      "not-a-number",
      Number.MAX_SAFE_INTEGER + 1,
      "9007199254740992",
    ]) {
      assert.equal(isValidNonNegativeWholeStock(stock), false);
    }

    const sourceVariant = {
      id: "variant-image",
      stock: "10",
      image: "/variant.jpg",
      price: 99,
      sku: "SKU-10",
    };
    const valid = validateVariantStocks([sourceVariant]);
    assert.equal(valid.valid, true);
    assert.equal(valid.totalStock, 10);
    assert.deepEqual(valid.variants[0], { ...sourceVariant, stock: 10 });
    assert.equal(sourceVariant.stock, "10");
    assert.equal(validateVariantStocks([{ stock: "1.5" }]).valid, false);
    assert.equal(
      computeProductStock({
        variants: [{ stock: 1.5 }],
      }),
      1.5,
      "Derived stock must not silently truncate a legacy fractional variant value"
    );
  });

  await runScenario(15, "Variant creation and editing reject invalid stock without mutating products", async () => {
    const invalidStocks = [
      "1.5",
      "-1",
      "",
      "not-a-number",
      "9007199254740992",
    ];

    const createHarness = await mountAdminProducts(vite);
    try {
      createHarness.clickAddNewProduct();
      createHarness.setFieldValue("product-name", "Invalid Variant Product");
      createHarness.setFieldValue("product-price", "50");
      const originalProducts = JSON.stringify(createHarness.getProducts());

      for (const stock of invalidStocks) {
        createHarness.setVariantEditorState("sizes", [
          { id: "new-variant", size: "S", color: null, stock },
        ]);
        createHarness.submitForm();
        assert.equal(JSON.stringify(createHarness.getProducts()), originalProducts);
        assert.match(findToast(createHarness.getTree()).message, /whole-number stock/i);
        assert.match(findVariantEditor(createHarness.getTree()).props.error, /whole-number stock/i);
      }
    } finally {
      createHarness.cleanup();
    }

    const editHarness = await mountAdminProducts(vite);
    try {
      editHarness.clickEditProduct("Wireless Mouse");
      const originalProducts = JSON.stringify(editHarness.getProducts());

      for (const stock of invalidStocks) {
        editHarness.setVariantEditorState("colors", [
          {
            id: "v1",
            size: null,
            color: "Black",
            stock,
            image: "/black-variant.jpg",
          },
        ]);
        editHarness.submitForm();
        assert.equal(JSON.stringify(editHarness.getProducts()), originalProducts);
        assert.match(findToast(editHarness.getTree()).message, /whole-number stock/i);
        assert.match(findVariantEditor(editHarness.getTree()).props.error, /whole-number stock/i);
      }
    } finally {
      editHarness.cleanup();
    }
  });

  await runScenario(16, "Valid variant stock is saved as integers while preserving variant properties", async () => {
    const harness = await mountAdminProducts(vite);
    try {
      harness.clickAddNewProduct();
      harness.setFieldValue("product-name", "Valid Variant Product");
      harness.setFieldValue("product-price", "50");
      harness.setVariantEditorState("sizes", [
        { id: "zero", size: "S", color: null, stock: "0", image: "/s.jpg", sku: "S-0" },
        { id: "one", size: "M", color: null, stock: "1", image: "/m.jpg", sku: "M-1" },
        { id: "ten", size: "L", color: null, stock: "10", image: "/l.jpg", sku: "L-10" },
      ]);
      harness.submitForm();

      const created = harness.getProducts()[0];
      assert.equal(created.stock, 11);
      assert.deepEqual(
        created.variants.map((variant) => variant.stock),
        [0, 1, 10]
      );
      assert.equal(created.variants[1].image, "/m.jpg");
      assert.equal(created.variants[1].sku, "M-1");

      harness.clickEditProduct("Wireless Mouse");
      harness.setVariantEditorState("colors", [
        {
          id: "v1",
          size: null,
          color: "Black",
          stock: "0",
          image: "/edited-black.jpg",
          sku: "BLACK-0",
        },
        {
          id: "v2",
          size: null,
          color: "White",
          stock: "10",
          image: "/edited-white.jpg",
          sku: "WHITE-10",
        },
      ]);
      harness.submitForm();
      const updated = harness.getProducts().find((product) => product.id === 101);
      assert.equal(updated.stock, 10);
      assert.equal(updated.variants[0].id, "v1");
      assert.equal(updated.variants[0].image, "/edited-black.jpg");
      assert.equal(updated.variants[1].sku, "WHITE-10");
    } finally {
      harness.cleanup();
    }
  });

  await runScenario(17, "Variant editor does not truncate generated, manual, or edited stock input", async () => {
    const generator = await mountVariantEditor(vite);
    try {
      generator.setInput((el) => el.props.id === "gen-default-stock", "1.5");
      generator.clickButton(
        (el) => getTextContent(el).trim() === "⚡ Generate Combinations Table"
      );
      assert.deepEqual(generator.getVariants(), []);
      assert.match(generator.getError(), /whole number/i);

      generator.setInput((el) => el.props.id === "gen-default-stock", "0");
      generator.clickButton(
        (el) => getTextContent(el).trim() === "⚡ Generate Combinations Table"
      );
      assert.deepEqual(
        generator.getVariants().map((variant) => variant.stock),
        [0, 0, 0]
      );
    } finally {
      generator.cleanup();
    }

    const manual = await mountVariantEditor(vite);
    try {
      manual.setInput(
        (el) => el.props["aria-label"] === "Variant size",
        "XS"
      );
      manual.setInput(
        (el) => el.props["aria-label"] === "Variant stock",
        "1.5"
      );
      manual.clickButton((el) => getTextContent(el).includes("+ Add Variant"));
      assert.deepEqual(manual.getVariants(), []);
      assert.match(manual.getError(), /whole number/i);

      manual.setInput(
        (el) => el.props["aria-label"] === "Variant stock",
        "10"
      );
      manual.clickButton((el) => getTextContent(el).includes("+ Add Variant"));
      assert.equal(manual.getVariants()[0].stock, 10);
    } finally {
      manual.cleanup();
    }

    const editor = await mountVariantEditor(vite, [
      { id: "v1", size: "S", color: null, stock: 1 },
    ]);
    try {
      editor.setInput(
        (el) =>
          el.type === "input" &&
          el.props["aria-label"] === "Stock for size S",
        "1.5"
      );
      assert.equal(editor.getVariants()[0].stock, "1.5");
      assert.match(getTextContent(editor.getTree()), /Invalid/);
    } finally {
      editor.cleanup();
    }
  });

  await runScenario(18, "Variant restock and adjustment reject fractional or invalid stock without mutations", async () => {
    const cases = [
      {
        action: "Restock",
        expectedFeedback: "Enter a valid quantity greater than zero.",
        quantity: "1.5",
        stock: 5,
      },
      {
        action: "Adjust Stock",
        expectedFeedback: "Enter a valid quantity greater than zero.",
        quantity: "1.5",
        stock: 5,
      },
      {
        action: "Restock",
        expectedFeedback:
          "This variant has invalid stock. Correct its stock value before restocking.",
        quantity: "1",
        stock: 1.5,
      },
      {
        action: "Adjust Stock",
        expectedFeedback:
          "This variant has invalid stock. Correct its stock value before adjusting inventory.",
        quantity: "1",
        stock: 1.5,
      },
      {
        action: "Restock",
        expectedFeedback:
          "The resulting variant stock exceeds the supported range.",
        quantity: "1",
        stock: Number.MAX_SAFE_INTEGER,
      },
    ];

    for (const [index, testCase] of cases.entries()) {
      const product = {
        id: `variant-stock-${index}`,
        name: `Variant Stock ${index}`,
        price: 10,
        category: "Accessories",
        stock: testCase.stock,
        variants: [
          {
            id: "variant-1",
            size: "S",
            color: null,
            stock: testCase.stock,
          },
        ],
      };
      const harness = await mountAdminProducts(vite, [product]);
      try {
        const originalProducts = JSON.stringify(harness.getProducts());
        harness.clickProductAction(product.name, testCase.action);
        const selectLabel =
          testCase.action === "Restock"
            ? `Variant to restock for ${product.name}`
            : `Variant for stock adjustment of ${product.name}`;
        const inputLabel =
          testCase.action === "Restock"
            ? `Quantity to restock for ${product.name}`
            : `Quantity to remove from ${product.name}`;
        harness.setSelectByAccessibleName(selectLabel, "variant-1");
        harness.setInputByAccessibleName(inputLabel, testCase.quantity);
        harness.submitFormContainingInput(inputLabel);

        assert.equal(JSON.stringify(harness.getProducts()), originalProducts);
        assert.equal(harness.getStockMovements().length, 0);
        assert.equal(
          findToast(harness.getTree()).message,
          testCase.expectedFeedback
        );
      } finally {
        harness.cleanup();
      }
    }
  });
} finally {
  await vite.close();
}

const passed = results.filter((r) => r.passed).length;
const failed = results.filter((r) => !r.passed).length;
console.log(`\nSummary: ${passed} passed, ${failed} failed (total ${results.length})`);
if (failed > 0) {
  process.exit(1);
}
