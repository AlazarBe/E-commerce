import { useContext, useMemo } from "react";
import { ComparisonContext } from "../contexts/comparisonContext";
import { CartContext } from "../contexts/cartContext";
import { ReviewContext } from "../contexts/reviewContext";
import { ProductContext } from "../contexts/productContext";
import { StoreSettingsContext } from "../contexts/storeSettingsContext";
import { Link } from "react-router-dom";
import {
  computeProductStock,
  hasProductVariants,
} from "../utils/variantUtils";
import ProductImage from "../components/ProductImage";
import {
  buildReviewStatsMap,
  getProductPricing,
  getProductRatingStats,
} from "../utils/recommendationUtils";
import { formatStoreCurrency } from "../utils/storeSettingsUtils";
const isProductUnavailable = (product) =>
  !product ||
  product.available === false ||
  product.isAvailable === false ||
  product.status === "unavailable" ||
  product.status === "inactive";

function Compare() {
  const { products } = useContext(ProductContext);
  const { settings } = useContext(StoreSettingsContext);
  const { compareList, removeFromCompare, clearCompare } =
    useContext(ComparisonContext);
  const { addToCart } = useContext(CartContext);
  const { allReviews } = useContext(ReviewContext);

  const hydratedCompareList = useMemo(() => {
    const safeProducts = Array.isArray(products) ? products : [];
    const safeCompareList = Array.isArray(compareList) ? compareList : [];

    const productsById = new Map();
    for (const product of safeProducts) {
      if (product && product.id != null) {
        productsById.set(String(product.id), product);
      }
    }

    const seen = new Set();
    const resolved = [];
    for (const item of safeCompareList) {
      if (!item || item.id == null) continue;
      const key = String(item.id);
      if (seen.has(key)) continue;
      const liveProduct = productsById.get(key);
      if (liveProduct) {
        seen.add(key);
        resolved.push(liveProduct);
      }
      if (resolved.length >= 3) break;
    }

    return resolved;
  }, [compareList, products]);

  const reviewStatsMap = useMemo(
    () => buildReviewStatsMap(allReviews),
    [allReviews]
  );

  const handleAddToCart = (product) => {
    if (!product || hasProductVariants(product)) return;
    const totalStock = computeProductStock(product);
    if (isProductUnavailable(product) || totalStock <= 0) return;
    addToCart(product);
  };

  if (hydratedCompareList.length === 0) {
    return (
      <main className="mx-auto box-border min-h-[70vh] w-full max-w-[1180px] px-6 pt-11 pb-20 text-slate-900 max-[768px]:px-4 max-[768px]:pt-[30px] max-[768px]:pb-[60px]">
        <header className="mb-8 flex flex-wrap items-end justify-between gap-6 border-b border-slate-200 pb-6 max-[768px]:flex-col max-[768px]:items-start max-[768px]:gap-4">
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-brand-600">Side-by-side Specs</p>
            <h1 className="m-0 text-[clamp(28px,4vw,38px)] leading-[1.15] font-extrabold tracking-[-0.04em] text-slate-900">Product Comparison</h1>
            <p className="mt-2 text-[15px] leading-6 text-slate-500">
              Compare prices, specs, and stock to find the right product for you.
            </p>
          </div>
        </header>

        <section className="mt-2 rounded-[20px] border border-slate-200 bg-white px-6 py-[72px] text-center shadow-[0_4px_20px_-2px_rgba(15,23,42,0.04)]" aria-labelledby="empty-compare-title">
          <div className="mb-[18px] inline-block text-[54px] leading-none" aria-hidden="true">
            ⚖️
          </div>
          <h2 id="empty-compare-title" className="m-0 mb-2.5 text-2xl font-extrabold tracking-[-0.02em] text-slate-900">No products to compare yet</h2>
          <p className="mx-auto mb-7 max-w-[480px] text-[15px] leading-[1.6] text-slate-500">
            Explore our collection and click the <strong>Compare</strong> button
            on up to 3 products to see their details, specs, and prices side by side.
          </p>
          <Link to="/products" className="inline-flex items-center rounded-[10px] bg-brand-600 px-7 py-3 text-sm font-semibold text-white no-underline shadow-[0_4px_14px_rgba(37,99,235,0.25)] transition-all duration-200 hover:-translate-y-px hover:bg-brand-700 hover:shadow-[0_6px_18px_rgba(37,99,235,0.35)]">
            Browse Products
          </Link>
        </section>
      </main>
    );
  }

  const availableSlots = 3 - hydratedCompareList.length;

  return (
    <main className="mx-auto box-border min-h-[70vh] w-full max-w-[1180px] px-6 pt-11 pb-20 text-slate-900 max-[768px]:px-4 max-[768px]:pt-[30px] max-[768px]:pb-[60px]">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-6 border-b border-slate-200 pb-6 max-[768px]:flex-col max-[768px]:items-start max-[768px]:gap-4">
        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-brand-600">Side-by-side Specs</p>
          <h1 className="m-0 text-[clamp(28px,4vw,38px)] leading-[1.15] font-extrabold tracking-[-0.04em] text-slate-900">Product Comparison</h1>
          <p className="mt-2 text-[15px] leading-6 text-slate-500">
            Comparing {hydratedCompareList.length} of 3 items side-by-side to help you make the best choice.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 max-[768px]:w-full max-[768px]:justify-between">
          <span className="inline-flex items-center rounded-full border border-blue-100 bg-blue-50 px-3.5 py-[7px] text-xs font-bold tracking-[0.02em] text-blue-800">
            {hydratedCompareList.length} / 3 Products
          </span>
          {availableSlots > 0 && (
            <Link to="/products" className="inline-flex items-center rounded-[9px] border border-slate-200 bg-slate-50 px-3.5 py-[7px] text-xs font-semibold text-brand-600 no-underline transition-all duration-200 hover:border-blue-200 hover:bg-blue-50 hover:text-brand-700">
              + Add Product ({availableSlots} left)
            </Link>
          )}
          <button
            type="button"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-[9px] border border-slate-200 bg-white px-3.5 py-[7px] text-xs font-semibold text-slate-500 transition-all duration-200 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-2 focus-visible:outline-brand-600 focus-visible:outline-offset-2"
            onClick={clearCompare}
            title="Clear all compared products"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
            </svg>
            <span>Clear All</span>
          </button>
        </div>
      </header>

      <div className="w-full overflow-x-auto rounded-[18px] border border-slate-200 bg-white shadow-[0_4px_20px_-2px_rgba(15,23,42,0.05)] [-webkit-overflow-scrolling:touch]">
        <table className="mt-8 w-full min-w-[680px] border-separate border-spacing-0 text-left [&_td]:border-r [&_td]:border-b [&_td]:border-r-slate-100 [&_td]:border-b-slate-100 [&_td]:align-middle [&_tr:hover_td]:bg-[#fafbff] [&_tr:hover_.sticky]:bg-[#fafbff] [&_tr:last-child_td]:border-b-0">
          <thead>
            <tr>
              <th className="sticky left-0 z-[5] w-[220px] min-w-[180px] border-r border-slate-200 border-b-2 border-b-slate-200 bg-slate-50 px-5 py-6 align-top text-left max-[768px]:w-[150px] max-[768px]:min-w-[140px]">
                <span className="mb-1 block text-[15px] font-extrabold tracking-tight text-slate-900">Specifications</span>
                <span className="block text-xs font-medium text-slate-500">Side-by-side view</span>
              </th>

              {hydratedCompareList.map((product) => {
                const { price, originalPrice, hasDiscount, discountPercent } =
                  getProductPricing(product);
                const hasVariants = hasProductVariants(product);
                const totalStock = computeProductStock(product);
                const isInStock = !isProductUnavailable(product) && totalStock > 0;
                const categoryLabel =
                  typeof product.category === "string" && product.category.trim()
                    ? product.category.trim()
                    : "General";

                return (
                  <th key={product.id} className="relative min-w-[240px] border-r border-slate-100 border-b-2 border-b-slate-200 bg-slate-50 px-5 py-6 align-top text-left">
                    <div className="relative flex flex-col items-start text-left">
                      <button
                        type="button"
                        className="absolute -top-2.5 -right-1.5 z-[3] flex h-[30px] w-[30px] cursor-pointer items-center justify-center rounded-full border border-slate-200 bg-white text-xs text-slate-500 shadow-[0_2px_6px_rgba(15,23,42,0.08)] transition-all duration-200 hover:scale-110 hover:border-red-100 hover:bg-red-50 hover:text-red-500 focus-visible:outline-2 focus-visible:outline-brand-600 focus-visible:outline-offset-2"
                        onClick={() => removeFromCompare(product.id)}
                        aria-label={`Remove ${product.name} from comparison`}
                        title="Remove from comparison"
                      >
                        ✕
                      </button>

                      <Link
                        to={`/products/${product.id}`}
                        className="product-image-surface relative mb-3 block h-[150px] w-full overflow-hidden rounded-xl border border-slate-200 bg-white min-[769px]:h-[180px]"
                      >
                        <ProductImage className="box-border h-full w-full object-contain p-2.5 transition-transform duration-300 hover:scale-[1.06]" src={product.image} alt={product.name} />
                        {discountPercent && (
                          <span className="absolute top-2 left-2 rounded-[5px] bg-red-700 px-1.5 py-[3px] text-[10px] font-bold text-white">
                            -{discountPercent}%
                          </span>
                        )}
                        {product.isnew && (
                          <span className="absolute top-2 right-2 rounded-[5px] bg-slate-900 px-1.5 py-[3px] text-[10px] font-bold text-white">NEW</span>
                        )}
                      </Link>

                      <span className="mb-1 text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500">
                        {categoryLabel}
                      </span>

                      <Link
                        to={`/products/${product.id}`}
                        className="mb-2 line-clamp-2 min-h-10 text-[15px] leading-[1.35] font-bold text-slate-800 no-underline transition-colors hover:text-brand-600"
                      >
                        {product.name}
                      </Link>

                      <div className="mb-3.5 flex flex-wrap items-baseline gap-2">
                        <span className="text-lg font-extrabold text-slate-900">
                          {formatStoreCurrency(price, settings)}
                        </span>
                        {hasDiscount && (
                          <span                           className="text-xs font-medium text-slate-500 line-through">
                            {formatStoreCurrency(originalPrice, settings)}
                          </span>
                        )}
                      </div>

                      {hasVariants ? (
                        <Link
                          to={`/products/${product.id}`}
                          className="inline-flex w-full box-border items-center justify-center gap-1.5 rounded-[9px] bg-brand-600 px-3.5 py-2.5 text-[13px] font-semibold text-white no-underline transition-all duration-200 hover:-translate-y-px hover:bg-brand-700 hover:shadow-[0_4px_12px_rgba(37,99,235,0.25)] focus-visible:outline-2 focus-visible:outline-brand-600 focus-visible:outline-offset-2"
                        >
                          <span>View Options</span>
                        </Link>
                      ) : (
                        <button
                          type="button"
                          className="inline-flex w-full box-border items-center justify-center gap-1.5 rounded-[9px] bg-brand-600 px-3.5 py-2.5 text-[13px] font-semibold text-white transition-all duration-200 hover:-translate-y-px hover:bg-brand-700 hover:shadow-[0_4px_12px_rgba(37,99,235,0.25)] disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600 focus-visible:outline-2 focus-visible:outline-brand-600 focus-visible:outline-offset-2"
                          onClick={() => handleAddToCart(product)}
                          disabled={!isInStock}
                        >
                          <svg
                            width="15"
                            height="15"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <circle cx="9" cy="21" r="1" />
                            <circle cx="20" cy="21" r="1" />
                            <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
                          </svg>
                          <span>
                            {isInStock ? "Add to Cart" : "Out of Stock"}
                          </span>
                        </button>
                      )}
                    </div>
                  </th>
                );
              })}

              {availableSlots > 0 && (
                <th className="min-w-[240px] border-b-2 border-b-slate-200 bg-slate-50 px-5 py-6 align-top">
                  <div className="box-border flex h-full min-h-[340px] flex-col items-center justify-center rounded-[14px] border-2 border-dashed border-slate-300 bg-white px-[18px] py-6 text-center">
                    <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-blue-200 bg-blue-50 text-[22px] font-semibold text-brand-600">+</div>
                    <p className="m-0 mb-1 text-sm font-bold text-slate-800">Add another product</p>
                    <span className="mb-4 text-xs text-slate-500">
                      Compare up to 3 items
                    </span>
                    <Link to="/products" className="inline-flex items-center rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white no-underline transition-all duration-200 hover:bg-brand-700">
                      Browse Catalog
                    </Link>
                  </div>
                </th>
              )}
            </tr>
          </thead>

          <tbody>
            <tr>
              <td className="sticky left-0 z-[4] w-[220px] min-w-[180px] whitespace-nowrap border-r border-r-slate-200 bg-white px-5 py-[18px] text-[13px] font-bold text-slate-700 max-[768px]:w-[150px] max-[768px]:min-w-[140px]">
                <span className="mr-2 text-sm">💰</span> Price
              </td>
              {hydratedCompareList.map((product) => {
                const { price, originalPrice, hasDiscount } =
                  getProductPricing(product);
                return (
                  <td key={product.id} className="px-5 py-[18px] text-sm text-slate-800">
                    <span className="block text-base font-extrabold text-slate-900">
                      {formatStoreCurrency(price, settings)}
                    </span>
                    {hasDiscount && (
                      <span className="mt-0.5 block text-xs text-slate-500 line-through">
                        Was: {formatStoreCurrency(originalPrice, settings)}
                      </span>
                    )}
                  </td>
                );
              })}
              {availableSlots > 0 && <td className="px-5 py-[18px] text-center text-base text-slate-500">—</td>}
            </tr>

            <tr>
              <td className="sticky left-0 z-[4] w-[220px] min-w-[180px] whitespace-nowrap border-r border-r-slate-200 bg-white px-5 py-[18px] text-[13px] font-bold text-slate-700 max-[768px]:w-[150px] max-[768px]:min-w-[140px]">
                <span className="mr-2 text-sm">🏷️</span> Category
              </td>
              {hydratedCompareList.map((product) => {
                const categoryLabel =
                  typeof product.category === "string" && product.category.trim()
                    ? product.category.trim()
                    : "General";
                return (
                  <td key={product.id} className="px-5 py-[18px] text-sm text-slate-800">
                    <span className="inline-block rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{categoryLabel}</span>
                  </td>
                );
              })}
              {availableSlots > 0 && <td className="px-5 py-[18px] text-center text-base text-slate-500">—</td>}
            </tr>

            <tr>
              <td className="sticky left-0 z-[4] w-[220px] min-w-[180px] whitespace-nowrap border-r border-r-slate-200 bg-white px-5 py-[18px] text-[13px] font-bold text-slate-700 max-[768px]:w-[150px] max-[768px]:min-w-[140px]">
                <span className="mr-2 text-sm">⭐</span> Customer Rating
              </td>
              {hydratedCompareList.map((product) => {
                const ratingStats = getProductRatingStats(product, reviewStatsMap);
                return (
                  <td key={product.id} className="px-5 py-[18px] text-sm text-slate-800">
                    <div className="flex items-center gap-[5px] text-[13px]">
                      {ratingStats.hasRating ? (
                        <>
                          <span className="text-sm text-amber-700">★</span>
                          <span className="font-bold text-slate-900">{ratingStats.displayRating}</span>
                          <span className="text-xs text-slate-500">
                            ({ratingStats.reviewCount}{" "}
                            {ratingStats.reviewCount === 1 ? "review" : "reviews"})
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="font-bold text-slate-900">0.0</span>
                          <span className="text-xs text-slate-500">(0 reviews · No reviews yet)</span>
                        </>
                      )}
                    </div>
                  </td>
                );
              })}
              {availableSlots > 0 && <td className="px-5 py-[18px] text-center text-base text-slate-500">—</td>}
            </tr>

            <tr>
              <td className="sticky left-0 z-[4] w-[220px] min-w-[180px] whitespace-nowrap border-r border-r-slate-200 bg-white px-5 py-[18px] text-[13px] font-bold text-slate-700 max-[768px]:w-[150px] max-[768px]:min-w-[140px]">
                <span className="mr-2 text-sm">📦</span> Availability
              </td>
              {hydratedCompareList.map((product) => {
                const totalStock = computeProductStock(product);
                const isInStock = !isProductUnavailable(product) && totalStock > 0;
                return (
                  <td key={product.id} className="px-5 py-[18px] text-sm text-slate-800">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${isInStock ? "border-emerald-200 bg-emerald-50 text-emerald-600" : "border-red-200 bg-red-50 text-red-600"}`}
                    >
                      <span className={`inline-block h-1.5 w-1.5 rounded-full ${isInStock ? "bg-emerald-500" : "bg-red-500"}`}></span>
                      {isInStock
                        ? `In Stock (${totalStock} left)`
                        : "Out of Stock"}
                    </span>
                  </td>
                );
              })}
              {availableSlots > 0 && <td className="px-5 py-[18px] text-center text-base text-slate-500">—</td>}
            </tr>

            <tr>
              <td className="sticky left-0 z-[4] w-[220px] min-w-[180px] whitespace-nowrap border-r border-r-slate-200 bg-white px-5 py-[18px] text-[13px] font-bold text-slate-700 max-[768px]:w-[150px] max-[768px]:min-w-[140px]">
                <span className="mr-2 text-sm">🚚</span> Delivery
              </td>
              {hydratedCompareList.map((product) => (
                <td key={product.id} className="px-5 py-[18px] text-sm text-slate-800">
                  <span className="text-[13px] text-slate-600">
                    Standard Delivery ({formatStoreCurrency(settings.defaultShippingFee, settings)})
                  </span>
                </td>
              ))}
              {availableSlots > 0 && <td className="px-5 py-[18px] text-center text-base text-slate-500">—</td>}
            </tr>

            <tr>
              <td className="sticky left-0 z-[4] w-[220px] min-w-[180px] whitespace-nowrap border-r border-r-slate-200 bg-white px-5 py-[18px] text-[13px] font-bold text-slate-700 max-[768px]:w-[150px] max-[768px]:min-w-[140px]">
                <span className="mr-2 text-sm">⚡</span> Features & Tag
              </td>
              {hydratedCompareList.map((product) => (
                <td key={product.id} className="px-5 py-[18px] text-sm text-slate-800">
                  <div className="flex flex-wrap gap-1.5">
                    {product.isnew && (
                      <span className="inline-block rounded-md bg-slate-900 px-2 py-[3px] text-[11px] font-bold text-white">
                        New Arrival
                      </span>
                    )}
                    {product.featured && (
                      <span className="inline-block rounded-md border border-blue-200 bg-blue-50 px-2 py-[3px] text-[11px] font-bold text-blue-700">
                        Featured Choice
                      </span>
                    )}
                    {!product.isnew && !product.featured && (
                      <span className="inline-block rounded-md bg-slate-100 px-2 py-[3px] text-[11px] font-bold text-slate-500">
                        Standard Edition
                      </span>
                    )}
                  </div>
                </td>
              ))}
              {availableSlots > 0 && <td className="px-5 py-[18px] text-center text-base text-slate-500">—</td>}
            </tr>

            <tr>
              <td className="sticky left-0 z-[4] w-[220px] min-w-[180px] whitespace-nowrap border-r border-r-slate-200 bg-slate-50 px-5 py-5 text-[13px] font-bold text-slate-700 max-[768px]:w-[150px] max-[768px]:min-w-[140px]">
                <span className="mr-2 text-sm">⚙️</span> Quick Action
              </td>
              {hydratedCompareList.map((product) => {
                const hasVariants = hasProductVariants(product);
                const totalStock = computeProductStock(product);
                const isInStock = !isProductUnavailable(product) && totalStock > 0;

                return (
                  <td key={product.id} className="bg-slate-50 px-5 py-5">
                    <div className="flex flex-col gap-2">
                      {hasVariants ? (
                        <Link
                          to={`/products/${product.id}`}
                          className="inline-flex items-center justify-center rounded-lg bg-brand-600 px-3.5 py-[9px] text-xs font-semibold text-white no-underline transition hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-brand-600 focus-visible:outline-offset-2"
                        >
                          View Options
                        </Link>
                      ) : (
                        <button
                          type="button"
                          className="inline-flex items-center justify-center rounded-lg bg-brand-600 px-3.5 py-[9px] text-xs font-semibold text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600 focus-visible:outline-2 focus-visible:outline-brand-600 focus-visible:outline-offset-2"
                          onClick={() => handleAddToCart(product)}
                          disabled={!isInStock}
                        >
                          {isInStock ? "Add to Cart" : "Out of Stock"}
                        </button>
                      )}
                      <button
                        type="button"
                        className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-[7px] text-xs font-semibold text-slate-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-500"
                        onClick={() => removeFromCompare(product.id)}
                      >
                        Remove
                      </button>
                    </div>
                  </td>
                );
              })}
              {availableSlots > 0 && <td className="bg-slate-50 px-5 py-[18px] text-center text-base text-slate-500">—</td>}
            </tr>
          </tbody>
        </table>
      </div>
    </main>
  );
}

export default Compare;
