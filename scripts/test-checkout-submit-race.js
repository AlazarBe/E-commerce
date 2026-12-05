import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { applyAtomicOrderStockDeduction } from "../src/utils/checkoutUtils.js";
import { DEFAULT_STORE_SETTINGS } from "../src/utils/storeSettingsUtils.js";

const require = createRequire(import.meta.url);
const { createServer } = await import(require.resolve("vite"));
const React = (await import(require.resolve("react"))).default;
const internals =
  React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
const routerShimId = "\0checkout-test-router";

const vite = await createServer({
  plugins: [
    {
      name: "checkout-test-router",
      enforce: "pre",
      resolveId(source) {
        return source === "react-router-dom" ? routerShimId : null;
      },
      load(id) {
        return id === routerShimId
          ? 'export const Link = "a"; export const useNavigate = () => globalThis.__checkoutNavigate;'
          : null;
      },
    },
  ],
  ssr: { noExternal: ["react-router-dom"] },
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});

function findElement(node, predicate) {
  if (node == null || typeof node === "boolean") return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const match = findElement(child, predicate);
      if (match) return match;
    }
    return null;
  }
  if (typeof node === "object" && "type" in node && "props" in node) {
    if (predicate(node)) return node;
    return findElement(node.props.children, predicate);
  }
  return null;
}

try {
  const [
    { default: Checkout },
    { CartContext },
    { OrderContext },
    { AuthContext },
    { ProductContext },
    { StoreSettingsContext },
  ] = await Promise.all([
    vite.ssrLoadModule("/src/pages/Checkout.jsx"),
    vite.ssrLoadModule("/src/contexts/cartContext.js"),
    vite.ssrLoadModule("/src/contexts/orderContext.js"),
    vite.ssrLoadModule("/src/contexts/authContext.js"),
    vite.ssrLoadModule("/src/contexts/productContext.js"),
    vite.ssrLoadModule("/src/contexts/storeSettingsContext.js"),
  ]);

  const initialProducts = [
    { id: 11, name: "Race Test Product", price: 100, stock: 10 },
  ];
  let liveProducts = initialProducts;
  const cart = [
    {
      id: 11,
      cartItemId: "11",
      name: "Race Test Product",
      price: 100,
      stock: 10,
      quantity: 2,
    },
  ];
  const orders = [];
  const movements = [];
  const navigations = [];
  let clearedCartCount = 0;
  const contextValues = new Map([
    [
      CartContext,
      {
        cart,
        setCart(nextCart) {
          if (nextCart.length === 0) clearedCartCount += 1;
        },
      },
    ],
    [
      OrderContext,
      {
        addOrder(order) {
          orders.push(order);
        },
      },
    ],
    [AuthContext, { user: { email: "customer@example.com" } }],
    [
      ProductContext,
      {
        products: liveProducts,
        deductStockForOrder(orderItems) {
          const result = applyAtomicOrderStockDeduction(
            liveProducts,
            orderItems
          );
          if (result.success) {
            liveProducts = result.updatedProducts;
            movements.push(...result.movements);
          }
          return result;
        },
      },
    ],
    [
      StoreSettingsContext,
      {
        settings: {
          ...DEFAULT_STORE_SETTINGS,
          minimumOrderAmount: 0,
          freeShippingEnabled: false,
        },
      },
    ],
  ]);

  const previousDispatcher = internals.H;
  const previousNavigate = globalThis.__checkoutNavigate;
  globalThis.__checkoutNavigate = (...args) => navigations.push(args);

  let hookIndex = 0;
  const hooks = [];
  const dispatcher = {
    useContext(context) {
      hookIndex++;
      return contextValues.get(context);
    },
    useMemo(factory) {
      hookIndex++;
      return factory();
    },
    useRef(initialValue) {
      const index = hookIndex++;
      if (!hooks[index]) hooks[index] = { current: initialValue };
      return hooks[index];
    },
    useState(initialValue) {
      const index = hookIndex++;
      if (!hooks[index]) {
        hooks[index] = {
          value: typeof initialValue === "function" ? initialValue() : initialValue,
        };
      }
      return [
        hooks[index].value,
        (value) => {
          hooks[index].value =
            typeof value === "function" ? value(hooks[index].value) : value;
        },
      ];
    },
  };

  try {
    hookIndex = 0;
    internals.H = dispatcher;
    const tree = Checkout();
    const form = findElement(tree, (element) => element.type === "form");
    assert.ok(form, "Expected checkout form");

    const event = { preventDefault() {} };
    form.props.onSubmit(event);
    form.props.onSubmit(event);

    assert.equal(orders.length, 1, "Rapid repeated submits must create one order");
    assert.equal(liveProducts[0].stock, 8, "Stock must be deducted once");
    assert.equal(movements.length, 1, "Exactly one order movement must be recorded");
    assert.equal(clearedCartCount, 1);
    assert.equal(navigations.length, 1);
    assert.equal(orders[0].items[0].quantity, 2);
    console.log("✅ Repeated checkout submits create one order, deduction, movement, and navigation");
  } finally {
    internals.H = previousDispatcher;
    globalThis.__checkoutNavigate = previousNavigate;
  }
} finally {
  await vite.close();
}

console.log("\nPassed checkout submit race regression.");
