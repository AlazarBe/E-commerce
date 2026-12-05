/* global global, process */
/**
 * Focused verification tests for BUG-011:
 * Product ID Type Mismatch and Missing Category Guard
 */

import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createServer } = await import(require.resolve("vite"));
const React = (await import(require.resolve("react"))).default;
const { renderToStaticMarkup } = await import(require.resolve("react-dom/server"));
const { MemoryRouter, Routes, Route } = await import(require.resolve("react-router-dom"));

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

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, val) => store.set(key, String(val)),
    removeItem: (key) => store.delete(key),
    clear: () => store.clear(),
  };
}

const vite = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});

try {
  const [
    { default: ProductDetails },
    { default: AdminQuestions },
    { default: OrderDetails },
    { CartContext },
    { ReviewContext },
    { WishListContext },
    { RecentlyViewedContext },
    { ProductContext },
    { QuestionContext },
    { AuthContext },
    { StoreSettingsContext },
    { OrderContext },
    { DEFAULT_STORE_SETTINGS },
  ] = await Promise.all([
    vite.ssrLoadModule("/src/pages/ProductDetails.jsx"),
    vite.ssrLoadModule("/src/admin/AdminQuestions.jsx"),
    vite.ssrLoadModule("/src/pages/OrderDetails.jsx"),
    vite.ssrLoadModule("/src/contexts/cartContext.js"),
    vite.ssrLoadModule("/src/contexts/reviewContext.js"),
    vite.ssrLoadModule("/src/contexts/wishListContext.js"),
    vite.ssrLoadModule("/src/contexts/recentlyViewedContext.js"),
    vite.ssrLoadModule("/src/contexts/productContext.js"),
    vite.ssrLoadModule("/src/contexts/questionContext.js"),
    vite.ssrLoadModule("/src/contexts/authContext.js"),
    vite.ssrLoadModule("/src/contexts/storeSettingsContext.js"),
    vite.ssrLoadModule("/src/contexts/orderContext.js"),
    vite.ssrLoadModule("/src/utils/storeSettingsUtils.js"),
  ]);

  const uuidId = "550e8400-e29b-41d4-a716-446655440000";

  const sampleProducts = [
    {
      id: 1,
      name: "Numeric Headphones",
      price: 1200,
      category: "Electronics",
      image: "/headphones.jpg",
      stock: 10,
      rating: 4.8,
      reviews: 1,
    },
    {
      id: 2,
      name: "Numeric Speaker",
      price: 800,
      category: "Electronics",
      image: "/speaker.jpg",
      stock: 5,
      rating: 4.5,
      reviews: 0,
    },
    {
      id: "prod-string-42",
      name: "String Denim Jacket",
      price: 2500,
      category: "Fashion",
      image: "/jacket.jpg",
      stock: 7,
      rating: 4.6,
      reviews: 1,
    },
    {
      id: uuidId,
      name: "UUID Ceramic Mug",
      price: 350,
      category: "Home & Living",
      image: "/mug.jpg",
      stock: 15,
      rating: 5.0,
      reviews: 1,
    },
    {
      id: "no-cat-product",
      name: "Mystery Box Missing Category",
      price: 499,
      image: "/box.jpg",
      stock: 4,
    },
    {
      id: "null-cat-product",
      name: "Mystery Box Null Category",
      price: 599,
      category: null,
      image: "/box2.jpg",
      stock: 4,
    },
    {
      id: "num-cat-product",
      name: "Mystery Box Non-String Category",
      price: 699,
      category: 12345,
      image: "/box3.jpg",
      stock: 4,
    },
  ];

  const sampleReviews = [
    {
      id: "rev-1",
      productId: 1,
      name: "Alice",
      userEmail: "alice@example.com",
      rating: 5,
      comment: "Great numeric product!",
      date: "2026-11-20",
    },
    {
      id: "rev-2",
      productId: "prod-string-42",
      name: "Bob",
      userEmail: "bob@example.com",
      rating: 4,
      comment: "Nice string-ID jacket!",
      date: "2026-11-21",
    },
    {
      id: "rev-3",
      productId: uuidId,
      name: "Cara",
      userEmail: "cara@example.com",
      rating: 5,
      comment: "Love this UUID mug!",
      date: "2026-11-22",
    },
  ];

  const sampleQuestions = [
    {
      id: "q-1",
      productId: 1,
      userEmail: "alice@example.com",
      userName: "Alice",
      question: "Does numeric headphone have ANC?",
      answer: "Yes!",
      date: "2026-11-20",
    },
    {
      id: "q-2",
      productId: "prod-string-42",
      userEmail: "bob@example.com",
      userName: "Bob",
      question: "Is the denim jacket true to size?",
      answer: "",
      date: "2026-11-21",
    },
    {
      id: "q-3",
      productId: uuidId,
      userEmail: "cara@example.com",
      userName: "Cara",
      question: "Is the mug microwave safe?",
      answer: "Yes, top-rack safe too.",
      date: "2026-11-22",
    },
    {
      id: "q-4",
      productId: "1", // string "1" referencing numeric product id 1
      userEmail: "dan@example.com",
      userName: "Dan",
      question: "Mixed ID type question",
      answer: "",
      date: "2026-11-23",
    },
  ];

  const customerUser = {
    name: "Customer",
    email: "cust@example.com",
    role: "customer",
    isActive: true,
  };

  function withTestGlobals(fn) {
    const prevStorage = global.localStorage;
    const prevWindow = global.window;
    global.localStorage = createMemoryStorage();
    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {},
      localStorage: global.localStorage,
    };
    try {
      return fn();
    } finally {
      global.localStorage = prevStorage;
      global.window = prevWindow;
    }
  }

  function renderProductDetails(routeId, { products = sampleProducts, reviews = sampleReviews, questions = sampleQuestions, user = customerUser } = {}) {
    return withTestGlobals(() =>
      renderToStaticMarkup(
        React.createElement(
          MemoryRouter,
          { initialEntries: [`/products/${routeId}`] },
          React.createElement(
            AuthContext.Provider,
            { value: { user } },
            React.createElement(
              StoreSettingsContext.Provider,
              { value: { settings: DEFAULT_STORE_SETTINGS } },
              React.createElement(
                ProductContext.Provider,
                { value: { products } },
                React.createElement(
                  CartContext.Provider,
                  { value: { addToCart: () => {} } },
                  React.createElement(
                    WishListContext.Provider,
                    {
                      value: {
                        addToWishList: () => {},
                        removeFromWishList: () => {},
                        isInWishList: () => false,
                      },
                    },
                    React.createElement(
                      RecentlyViewedContext.Provider,
                      { value: { addToRecentlyViewed: () => {} } },
                      React.createElement(
                        ReviewContext.Provider,
                        { value: { allReviews: reviews, setAllReviews: () => {} } },
                        React.createElement(
                          QuestionContext.Provider,
                          { value: { questions, addQuestion: () => {} } },
                          React.createElement(
                            Routes,
                            null,
                            React.createElement(Route, {
                              path: "/products/:id",
                              element: React.createElement(ProductDetails),
                            })
                          )
                        )
                      )
                    )
                  )
                )
              )
            )
          )
        )
      )
    );
  }

  function findFormSubmitters(node, acc = []) {
    if (!node || typeof node !== "object") return acc;
    if (Array.isArray(node)) {
      node.forEach((child) => findFormSubmitters(child, acc));
      return acc;
    }
    if (node.type === "form" && typeof node.props?.onSubmit === "function") {
      acc.push(node);
    }
    if (node.props?.children) {
      findFormSubmitters(node.props.children, acc);
    }
    return acc;
  }

  function containsText(node, text) {
    if (typeof node === "string") return node.includes(text);
    if (Array.isArray(node)) return node.some((child) => containsText(child, text));
    if (node && typeof node === "object") {
      return containsText(node.props?.children, text);
    }
    return false;
  }

  function invokeProductDetailsHandlers(
    routeId,
    productList,
    {
      user = customerUser,
      reviews = sampleReviews,
      questions = sampleQuestions,
      reviewValues = { comment: "Awesome item!", rating: "5" },
      questionText = "When does it ship?",
      submitReview = true,
      submitQuestion = true,
      repeatReview = false,
      repeatQuestion = false,
      beforeSubmit = () => {},
    } = {}
  ) {
    const internals = React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
    const prevDispatcher = internals.H;

    let savedReviews = Array.isArray(reviews) ? [...reviews] : [];
    const addedQuestions = [];
    let hookIdx = 0;
    const hooks = [];

    function render(currentRouteId) {
      hookIdx = 0;
      internals.H = {
        useContext(ctx) {
          if (ctx === QuestionContext) {
            return {
              questions,
              addQuestion: (q) => addedQuestions.push(q),
            };
          }
          if (ctx === AuthContext) return { user };
          if (ctx === ProductContext) return { products: productList };
          if (ctx === StoreSettingsContext) return { settings: DEFAULT_STORE_SETTINGS };
          if (ctx === WishListContext) {
            return {
              addToWishList: () => {},
              removeFromWishList: () => {},
              isInWishList: () => false,
            };
          }
          if (ctx === RecentlyViewedContext) return { addToRecentlyViewed: () => {} };
          if (ctx === ReviewContext) {
            return {
              allReviews: savedReviews,
              setAllReviews: (updater) => {
                savedReviews =
                  typeof updater === "function" ? updater(savedReviews) : updater;
              },
            };
          }
          if (ctx === CartContext) return { addToCart: () => {} };
          // useParams reads RouteContext
          return { matches: [{ params: { id: String(currentRouteId) } }] };
        },
        useState(initial) {
          const i = hookIdx++;
          if (!hooks[i]) {
            const val = typeof initial === "function" ? initial() : initial;
            hooks[i] = {
              value: val,
              setter: (next) => {
                hooks[i].value = typeof next === "function" ? next(hooks[i].value) : next;
              },
            };
          }
          return [hooks[i].value, hooks[i].setter];
        },
        useEffect() {},
        useMemo(fn) {
          return fn();
        },
        useCallback(fn) {
          return fn;
        },
        useRef(v) {
          const i = hookIdx++;
          if (!hooks[i]) hooks[i] = { current: v };
          return hooks[i];
        },
      };
      try {
        return ProductDetails();
      } finally {
        internals.H = prevDispatcher;
      }
    }

    render(routeId);
    const findElements = (node, predicate, matches = []) => {
      if (node == null || typeof node === "boolean") return matches;
      if (Array.isArray(node)) {
        node.forEach((child) => findElements(child, predicate, matches));
        return matches;
      }
      if (typeof node === "object" && "type" in node && "props" in node) {
        if (predicate(node)) matches.push(node);
        findElements(node.props.children, predicate, matches);
      }
      return matches;
    };
    const findFeedback = (tree, id) =>
      findElements(
        tree,
        (element) => element.type === "p" && element.props.id === id
      )[0]?.props.children;
    const findReviewForm = (tree) =>
      findFormSubmitters(tree).find(
        (form) =>
          findElements(form, (element) => element.props.id === "review-rating")
            .length > 0 &&
          findElements(form, (element) => element.props.id === "review-comment")
            .length > 0
      );
    const findQuestionForm = (tree) =>
      findFormSubmitters(tree).find(
        (form) =>
          findElements(
            form,
            (element) => element.props.id === "product-question"
          ).length > 0 ||
          containsText(form, "to ask a question")
      );

    let tree = render(routeId);
    if (reviewValues) {
      const reviewForm = findReviewForm(tree);
      if (reviewForm) {
        const controls = findElements(
          reviewForm,
          (element) =>
            (element.type === "textarea" || element.type === "select") &&
            element.props.name
        );
        for (const [name, value] of Object.entries(reviewValues)) {
          controls
            .find((control) => control.props.name === name)
            ?.props.onChange({ target: { name, value } });
        }
        tree = render(routeId);
      }
    }

    beforeSubmit();
    const reviewForm = findReviewForm(tree);
    if (submitReview && reviewForm) {
      reviewForm.props.onSubmit({ preventDefault: () => {} });
      if (repeatReview) reviewForm.props.onSubmit({ preventDefault: () => {} });
    }

    const questionForm = findQuestionForm(tree);
    if (questionText != null) {
      const questionTextarea = findElements(
        questionForm,
        (element) => element.type === "textarea" && element.props.name === "question"
      )[0];
      questionTextarea?.props.onChange({ target: { value: questionText } });
      tree = render(routeId);
    }
    const currentQuestionForm = findQuestionForm(tree);
    if (submitQuestion && currentQuestionForm) {
      currentQuestionForm.props.onSubmit({ preventDefault: () => {} });
      if (repeatQuestion) {
        currentQuestionForm.props.onSubmit({ preventDefault: () => {} });
      }
    }

    tree = render(routeId);
    return {
      savedReviews,
      addedQuestions,
      reviewFeedback: findFeedback(tree, "review-feedback"),
      questionFeedback: findFeedback(tree, "question-feedback"),
    };
  }

  await runScenario(1, "Numeric product ID resolves correctly", () => {
    const html = renderProductDetails("1");
    assert.equal(html.includes("Product not found"), false);
    assert.ok(html.includes("Numeric Headphones"));
    assert.ok(html.includes("Electronics"));
  });

  await runScenario(2, "String product ID resolves correctly", () => {
    const html = renderProductDetails("prod-string-42");
    assert.equal(html.includes("Product not found"), false);
    assert.ok(html.includes("String Denim Jacket"));
    assert.ok(html.includes("Fashion"));
  });

  await runScenario(3, "UUID-style product ID resolves correctly", () => {
    const html = renderProductDetails(uuidId);
    assert.equal(html.includes("Product not found"), false);
    assert.ok(html.includes("UUID Ceramic Mug"));
    assert.ok(html.includes("Home &amp; Living"));
  });

  await runScenario(4, "Reviews associate with string and UUID product IDs", () => {
    const stringHtml = renderProductDetails("prod-string-42");
    assert.ok(stringHtml.includes("Nice string-ID jacket!"));
    assert.equal(stringHtml.includes("Great numeric product!"), false);

    const uuidHtml = renderProductDetails(uuidId);
    assert.ok(uuidHtml.includes("Love this UUID mug!"));

    const { savedReviews } = invokeProductDetailsHandlers("prod-string-42", sampleProducts);
    const createdReview = savedReviews[savedReviews.length - 1];
    assert.strictEqual(createdReview.productId, "prod-string-42");
  });

  await runScenario(5, "Questions associate with string and UUID product IDs", () => {
    const stringHtml = renderProductDetails("prod-string-42");
    assert.ok(stringHtml.includes("Is the denim jacket true to size?"));

    const uuidHtml = renderProductDetails(uuidId);
    assert.ok(uuidHtml.includes("Is the mug microwave safe?"));

    // Mixed type: question.productId "1" matches numeric product.id 1
    const numericHtml = renderProductDetails("1");
    assert.ok(numericHtml.includes("Mixed ID type question"));

    const { addedQuestions } = invokeProductDetailsHandlers(uuidId, sampleProducts);
    assert.strictEqual(addedQuestions[0].productId, uuidId);
  });

  await runScenario(6, "AdminQuestions correctly matches string, UUID, and mixed IDs", () => {
    const html = withTestGlobals(() =>
      renderToStaticMarkup(
        React.createElement(
          ProductContext.Provider,
          { value: { products: sampleProducts } },
          React.createElement(
            QuestionContext.Provider,
            { value: { questions: sampleQuestions, answerQuestion: () => {} } },
            React.createElement(AdminQuestions)
          )
        )
      )
    );

    assert.ok(html.includes("Numeric Headphones"));
    assert.ok(html.includes("String Denim Jacket"));
    assert.ok(html.includes("UUID Ceramic Mug"));
    assert.equal(
      html.includes("Product not found"),
      false,
      "All questions (numeric, string, UUID, mixed) should match their products"
    );
  });

  await runScenario(7, "OrderDetails correctly matches string, UUID, and numeric order/product IDs", async () => {
    const { resolveBuyAgainItem } = await vite.ssrLoadModule("/src/utils/buyAgainUtils.js");

    const orders = [
      {
        id: "ord-string-99",
        userEmail: customerUser.email,
        status: "Delivered",
        total: 2500,
        items: [
          {
            id: "prod-string-42",
            name: "String Denim Jacket",
            price: 2500,
            quantity: 1,
            image: "/jacket.jpg",
          },
          {
            id: uuidId,
            name: "UUID Ceramic Mug",
            price: 350,
            quantity: 2,
            image: "/mug.jpg",
          },
        ],
      },
      {
        id: 777,
        userEmail: customerUser.email,
        status: "Pending",
        total: 1200,
        items: [
          {
            id: "1",
            name: "Numeric Headphones",
            price: 1200,
            quantity: 1,
            image: "/headphones.jpg",
          },
        ],
      },
    ];

    function renderOrder(orderRouteId) {
      return withTestGlobals(() =>
        renderToStaticMarkup(
          React.createElement(
            MemoryRouter,
            { initialEntries: [`/orders/${orderRouteId}`] },
            React.createElement(
              AuthContext.Provider,
              { value: { user: customerUser } },
              React.createElement(
                OrderContext.Provider,
                { value: { orders, updateOrderStatus: () => {}, cancelOrder: () => {} } },
                React.createElement(
                  CartContext.Provider,
                  { value: { cart: [], addToCart: () => {} } },
                  React.createElement(
                    ProductContext.Provider,
                    { value: { products: sampleProducts, restoreStockForOrder: () => {} } },
                    React.createElement(
                      StoreSettingsContext.Provider,
                      { value: { settings: DEFAULT_STORE_SETTINGS } },
                      React.createElement(
                        Routes,
                        null,
                        React.createElement(Route, {
                          path: "/orders/:id",
                          element: React.createElement(OrderDetails),
                        })
                      )
                    )
                  )
                )
              )
            )
          )
        )
      );
    }

    const stringOrderHtml = renderOrder("ord-string-99");
    assert.equal(stringOrderHtml.includes("Order Not Found"), false);
    assert.ok(stringOrderHtml.includes("String Denim Jacket"));
    assert.ok(stringOrderHtml.includes('href="/products/prod-string-42"'));
    assert.ok(stringOrderHtml.includes(`href="/products/${uuidId}"`));

    const numericOrderHtml = renderOrder("777");
    assert.equal(numericOrderHtml.includes("Order Not Found"), false);
    assert.ok(numericOrderHtml.includes("Order #777"));
    assert.ok(numericOrderHtml.includes("Numeric Headphones"));

    // Verify Buy Again product relationship lookup works across string, UUID, and mixed numeric/string IDs
    const strCheck = resolveBuyAgainItem(orders[0].items[0], sampleProducts, [], 1);
    assert.equal(strCheck.success, true);
    assert.equal(strCheck.liveProduct.id, "prod-string-42");

    const uuidCheck = resolveBuyAgainItem(orders[0].items[1], sampleProducts, [], 1);
    assert.equal(uuidCheck.success, true);
    assert.equal(uuidCheck.liveProduct.id, uuidId);

    const mixedCheck = resolveBuyAgainItem(orders[1].items[0], sampleProducts, [], 1);
    assert.equal(mixedCheck.success, true);
    assert.strictEqual(mixedCheck.liveProduct.id, 1);
  });

  await runScenario(8, "Missing category does not crash ProductDetails", () => {
    const html = renderProductDetails("no-cat-product");
    assert.equal(html.includes("Product not found"), false);
    assert.ok(html.includes("Mystery Box Missing Category"));
    assert.ok(html.includes("Discover this quality general product"));
    assert.equal(html.includes("Mystery Box Null Category"), false, "Should not relate category-less products");
  });

  await runScenario(9, "Null and non-string category do not crash ProductDetails", () => {
    const nullHtml = renderProductDetails("null-cat-product");
    assert.equal(nullHtml.includes("Product not found"), false);
    assert.ok(nullHtml.includes("Mystery Box Null Category"));
    assert.ok(nullHtml.includes("Discover this quality general product"));

    const nonStringHtml = renderProductDetails("num-cat-product");
    assert.equal(nonStringHtml.includes("Product not found"), false);
    assert.ok(nonStringHtml.includes("Mystery Box Non-String Category"));
    assert.ok(nonStringHtml.includes("Discover this quality general product"));
  });

  await runScenario(10, "Existing numeric-ID behavior remains unchanged", () => {
    const html = renderProductDetails("1");
    assert.ok(html.includes("Numeric Headphones"));
    assert.ok(html.includes("Great numeric product!"));
    assert.ok(html.includes("Does numeric headphone have ANC?"));
    assert.ok(html.includes("Numeric Speaker"), "Related product in same category should still display");

    const { savedReviews, addedQuestions } = invokeProductDetailsHandlers("1", sampleProducts);
    const createdReview = savedReviews[savedReviews.length - 1];
    assert.strictEqual(createdReview.productId, 1);
    assert.strictEqual(addedQuestions[0].productId, 1);
  });

  await runScenario(11, "Whole-number review averages use one-decimal visible and accessible ratings", () => {
    const reviews = [{ ...sampleReviews[0], rating: 4 }];
    const html = renderProductDetails("1", { reviews });
    assert.ok(html.includes('aria-label="4.0 out of 5 stars"'));
    assert.ok(html.includes(">4.0 / 5<"));
  });

  await runScenario(12, "Fractional review averages use one-decimal visible and accessible ratings", () => {
    const reviews = [
      { ...sampleReviews[0], id: "rating-4", rating: 4 },
      { ...sampleReviews[0], id: "rating-5", rating: 5 },
    ];
    const html = renderProductDetails("1", { reviews });
    assert.ok(html.includes('aria-label="4.5 out of 5 stars"'));
    assert.ok(html.includes(">4.5 / 5<"));
  });

  await runScenario(13, "Ratings near a one-decimal rounding boundary agree in visible and accessible labels", () => {
    const reviews = [4, 4, 4, 5].map((rating, index) => ({
      ...sampleReviews[0],
      id: `boundary-${index}`,
      rating,
    }));
    const html = renderProductDetails("1", { reviews });
    assert.ok(html.includes('aria-label="4.3 out of 5 stars"'));
    assert.ok(html.includes(">4.3 / 5<"));
  });

  await runScenario(14, "No reviews do not expose stale product ratings or show a fabricated average", () => {
    const html = renderProductDetails("1", { reviews: [] });
    assert.ok(html.includes('aria-label="No rating yet"'));
    assert.ok(html.includes(">No rating yet<"));
    assert.ok(html.includes("0 reviews"));
    assert.equal(html.includes("4.8 out of 5 stars"), false);
    assert.equal(html.includes("0.0 / 5"), false);
  });

  await runScenario(15, "Adding reviews updates the displayed and accessible average", () => {
    const firstReview = { ...sampleReviews[0], rating: 5 };
    const oneReviewHtml = renderProductDetails("1", { reviews: [firstReview] });
    const updatedHtml = renderProductDetails("1", {
      reviews: [firstReview, { ...firstReview, id: "updated-rating", rating: 3 }],
    });

    assert.ok(oneReviewHtml.includes('aria-label="5.0 out of 5 stars"'));
    assert.ok(oneReviewHtml.includes(">5.0 / 5<"));
    assert.ok(updatedHtml.includes('aria-label="4.0 out of 5 stars"'));
    assert.ok(updatedHtml.includes(">4.0 / 5<"));
  });

  await runScenario(16, "Logged-out review submission is blocked by the authentication guard", () => {
    let authenticated = true;
    const user = {
      name: "Customer",
      get email() {
        return authenticated ? customerUser.email : "";
      },
    };
    const { savedReviews, reviewFeedback } = invokeProductDetailsHandlers(
      "1",
      sampleProducts,
      {
        user,
        beforeSubmit: () => {
          authenticated = false;
        },
        questionText: null,
        submitQuestion: false,
      }
    );
    assert.equal(savedReviews.length, sampleReviews.length);
    assert.equal(reviewFeedback, "Please log in to write a review.");

    const loggedOutHtml = renderProductDetails("1", { user: null });
    assert.match(loggedOutHtml, /Please/);
    assert.match(loggedOutHtml, /log in<\/a> to write a review/);
    assert.equal(loggedOutHtml.includes('id="review-rating"'), false);
    assert.equal(loggedOutHtml.includes('id="review-comment"'), false);
  });

  await runScenario(17, "Valid authenticated review is trimmed and retains user and product association", () => {
    const { savedReviews, reviewFeedback } = invokeProductDetailsHandlers(
      uuidId,
      sampleProducts,
      {
        reviewValues: { comment: "  Excellent item!  ", rating: "4" },
        questionText: null,
        submitQuestion: false,
        repeatReview: true,
      }
    );
    assert.equal(savedReviews.length, sampleReviews.length + 1);
    const createdReview = savedReviews.at(-1);
    assert.equal(createdReview.productId, uuidId);
    assert.equal(createdReview.userEmail, customerUser.email);
    assert.equal(createdReview.name, customerUser.name);
    assert.equal(createdReview.comment, "Excellent item!");
    assert.equal(createdReview.rating, 4);
    assert.equal(reviewFeedback, "Your review has already been submitted.");
  });

  await runScenario(18, "Empty and whitespace-only review content are rejected with feedback", () => {
    for (const comment of ["", "   \t "]) {
      const { savedReviews, reviewFeedback } = invokeProductDetailsHandlers(
        "1",
        sampleProducts,
        {
          reviewValues: { comment, rating: "5" },
          questionText: null,
          submitQuestion: false,
        }
      );
      assert.equal(savedReviews.length, sampleReviews.length);
      assert.equal(reviewFeedback, "Please enter your review before submitting.");
    }
  });

  await runScenario(19, "Missing, nonnumeric, and out-of-range review ratings are rejected", () => {
    for (const rating of ["", "invalid", "0", "6", "2.5", true]) {
      const { savedReviews, reviewFeedback } = invokeProductDetailsHandlers(
        "1",
        sampleProducts,
        {
          reviewValues: { comment: "Valid comment", rating },
          questionText: null,
          submitQuestion: false,
        }
      );
      assert.equal(savedReviews.length, sampleReviews.length);
      assert.equal(reviewFeedback, "Choose a rating from 1 to 5 stars.");
    }
  });

  await runScenario(20, "Existing review ownership prevents a second review", () => {
    const existingReviews = [
      ...sampleReviews,
      {
        id: "customer-review",
        productId: 1,
        userEmail: " CUST@example.com ",
        rating: 5,
        comment: "Already reviewed",
      },
    ];
    const { savedReviews, reviewFeedback } = invokeProductDetailsHandlers(
      "1",
      sampleProducts,
      {
        reviews: existingReviews,
        questionText: null,
        submitQuestion: false,
      }
    );
    assert.equal(savedReviews.length, existingReviews.length);
    assert.equal(reviewFeedback, undefined);
    const html = renderProductDetails("1", { reviews: existingReviews });
    assert.match(html, /You have already reviewed this product\./);
    assert.equal(html.includes('id="review-rating"'), false);
    assert.equal(html.includes('id="review-comment"'), false);
  });

  await runScenario(21, "Empty and whitespace-only questions are rejected with feedback", () => {
    for (const questionText of ["", " \n\t "]) {
      const { addedQuestions, questionFeedback } =
        invokeProductDetailsHandlers("1", sampleProducts, {
          reviewValues: null,
          submitReview: false,
          questionText,
        });
      assert.equal(addedQuestions.length, 0);
      assert.equal(questionFeedback, "Please enter a question before submitting.");
    }
  });

  await runScenario(22, "Valid questions are trimmed and associated with the product", () => {
    const { addedQuestions, questionFeedback } = invokeProductDetailsHandlers(
      uuidId,
      sampleProducts,
      {
        reviewValues: null,
        submitReview: false,
        questionText: "  Is this item handmade?  ",
        repeatQuestion: true,
      }
    );
    assert.equal(addedQuestions.length, 1);
    assert.equal(addedQuestions[0].productId, uuidId);
    assert.equal(addedQuestions[0].userEmail, customerUser.email);
    assert.equal(addedQuestions[0].question, "Is this item handmade?");
    assert.equal(
      questionFeedback,
      "Your question has already been submitted. Enter a new question to continue."
    );
  });

  await runScenario(23, "Logged-out questions are rejected and show the login convention", () => {
    const { addedQuestions, questionFeedback } = invokeProductDetailsHandlers(
      "1",
      sampleProducts,
      {
        user: null,
        reviewValues: null,
        submitReview: false,
        questionText: null,
      }
    );
    assert.equal(addedQuestions.length, 0);
    assert.equal(questionFeedback, "Please log in to ask a question.");

    const loggedOutHtml = renderProductDetails("1", { user: null });
    assert.match(loggedOutHtml, /log in<\/a> to ask a question/);
  });

  await runScenario(24, "Review and question fields have labels, required attributes, and accessible feedback", () => {
    const html = renderProductDetails("1");
    assert.match(html, /for="review-rating">Your rating/);
    assert.match(html, /id="review-rating"[^>]*required/);
    assert.match(html, /for="review-comment">Your review/);
    assert.match(html, /id="review-comment"[^>]*required/);
    assert.match(html, /for="product-question">Your question/);
    assert.match(html, /id="product-question"[^>]*required/);

    const { reviewFeedback, questionFeedback } = invokeProductDetailsHandlers(
      "1",
      sampleProducts,
      {
        reviewValues: { comment: " ", rating: "5" },
        questionText: " ",
      }
    );
    assert.equal(reviewFeedback, "Please enter your review before submitting.");
    assert.equal(questionFeedback, "Please enter a question before submitting.");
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
