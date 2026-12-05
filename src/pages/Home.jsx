import { Link } from "react-router-dom";
import { useCallback, useContext, useMemo } from "react";
import HomeCartImage from "../assets/Modern 3D Shopping Cart Banner.png"
import { CartContext } from "../contexts/cartContext";
import { ReviewContext } from "../contexts/reviewContext";
import { WishListContext } from "../contexts/wishListContext";
import { RecentlyViewedContext } from "../contexts/recentlyViewedContext";
import { ProductContext } from "../contexts/productContext";
import { StoreSettingsContext } from "../contexts/storeSettingsContext";
import { formatStoreCurrency } from "../utils/storeSettingsUtils";
import {
  computeProductStock,
  getSafeImage,
  hasProductVariants,
} from "../utils/variantUtils";
import {
  buildReviewStatsMap,
  getProductPricing,
  getProductRatingStats,
  getRecommendedProducts,
} from "../utils/recommendationUtils";

/**
 * Shared showcase card used by Recently Viewed and Recommended Products sections,
 * preserving each section's distinct styling while unifying variant, pricing, stock,
 * rating, and wishlist behavior.
 */
function ShowcaseProductCard({
  product,
  variant,
  isWishlisted,
  ratingStats,
  onToggleWishList,
  onAddToCart,
  onRemove,
  curatedLabel,
  settings,
}) {
  const isRecommended = variant === "rec";
  const productName = product.name || "Unnamed Product";
  const productCategory = product.category || "General";
  const stock = computeProductStock(product);
  const isInStock = stock > 0;
  const hasVariants = hasProductVariants(product);
  const { price, originalPrice, hasDiscount, discountPercent } =
    getProductPricing(product);

  return (
    <article className="group overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_8px_24px_rgba(15,23,42,0.06)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_18px_38px_rgba(15,23,42,0.12)]">
      <div className="relative flex h-56 items-start justify-between bg-slate-100 p-3">
        <div className="relative z-10 flex flex-wrap gap-1.5">
          {isRecommended && curatedLabel && (
            <span className="rounded-full bg-blue-700 px-2.5 py-1 text-[11px] font-black text-white">{curatedLabel}</span>
          )}
          {discountPercent && (
            <span className="rounded-full bg-rose-100 px-2.5 py-1 text-[11px] font-black text-rose-700">
              -{discountPercent}%
            </span>
          )}
          {product.isnew && (
            <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-black text-emerald-800">NEW</span>
          )}
        </div>

        <div className="relative z-10 flex gap-2">
          <button
            type="button"
            className={`flex h-9 w-9 items-center justify-center rounded-full border bg-white text-lg shadow-sm transition hover:text-rose-500 ${
              isWishlisted
                ? "border-rose-100 bg-rose-50 text-rose-500"
                : "border-slate-200 text-slate-500"
            }`}
            aria-label={
              isWishlisted
                ? `Remove ${productName} from wishlist`
                : `Add ${productName} to wishlist`
            }
            aria-pressed={isWishlisted}
            onClick={() => onToggleWishList(product)}
            title={isWishlisted ? "Remove from wishlist" : "Add to wishlist"}
          >
            {isWishlisted ? "♥" : "♡"}
          </button>

          {onRemove && (
            <button
              type="button"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-sm text-slate-500 shadow-sm transition hover:border-rose-200 hover:text-rose-600"
              aria-label={`Remove ${productName} from history`}
              onClick={() => onRemove(product.id)}
              title="Remove from history"
            >
              ✕
            </button>
          )}
        </div>

        <Link
          to={`/products/${product.id}`}
          className="absolute inset-0 flex items-center justify-center"
        >
          <img
            src={getSafeImage(product.image)}
            alt={productName}
            loading="lazy"
            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
          />
        </Link>
      </div>

      <div className="flex flex-col p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-slate-600">{productCategory}</span>
          <span
            className={`shrink-0 text-xs font-bold ${
              isInStock ? "text-emerald-700" : "text-slate-500"
            }`}
          >
            <span className={`mr-1 inline-block h-2 w-2 rounded-full ${
              isInStock ? "bg-emerald-500" : "bg-slate-400"
            }`}></span>
            {isInStock ? `${stock} in stock` : "Out of stock"}
          </span>
        </div>

        <h3 className="mt-3 line-clamp-2 min-h-12 text-base font-black leading-snug text-slate-950">
          <Link className="hover:text-blue-700" to={`/products/${product.id}`}>{productName}</Link>
        </h3>

        <div className="mt-2 flex items-center gap-1.5 text-sm">
          {ratingStats.hasRating ? (
            <>
              <span className="text-amber-500" aria-hidden="true">
                ★
              </span>
              <span className="font-bold text-slate-700">
                {ratingStats.displayRating}
              </span>
              <span className="text-slate-500">
                ({ratingStats.reviewCount})
              </span>
            </>
          ) : (
            <span className="text-xs text-slate-500">No reviews yet</span>
          )}
        </div>

        <div className="mt-3">
          <div className="flex items-baseline gap-2">
            <span className="text-lg font-black text-blue-700">
              {formatStoreCurrency(price, settings)}
            </span>
            {hasDiscount && (
              <span className="text-sm text-slate-500 line-through">
                {formatStoreCurrency(originalPrice, settings)}
              </span>
            )}
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2">
          {hasVariants ? (
            <Link
              to={`/products/${product.id}`}
              className="inline-flex h-10 flex-1 items-center justify-center rounded-lg bg-blue-600 px-3 text-sm font-bold text-white transition hover:bg-blue-700"
            >
              <span>View Options</span>
            </Link>
          ) : (
            <button
              type="button"
              className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 text-sm font-bold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-700"
              onClick={() => onAddToCart(product)}
              disabled={!isInStock}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="h-4 w-4"
              >
                <circle cx="9" cy="21" r="1" />
                <circle cx="20" cy="21" r="1" />
                <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
              </svg>
              <span>{isInStock ? "Add to Cart" : "Out of Stock"}</span>
            </button>
          )}

          <Link
            to={`/products/${product.id}`}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-lg font-bold text-slate-600 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
            aria-label={`View details for ${productName}`}
            title="View details"
          >
            →
          </Link>
        </div>
      </div>
    </article>
  );
}

function Home() {
  const { products } = useContext(ProductContext);
  const { settings } = useContext(StoreSettingsContext);
  const { addToCart } = useContext(CartContext);
  const { allReviews } = useContext(ReviewContext);
  const { addToWishList, removeFromWishList, isInWishList } =
    useContext(WishListContext);
  const {
    recentlyViewed,
    removeFromRecentlyViewed,
    clearRecentlyViewed,
  } = useContext(RecentlyViewedContext);

  const toggleWishList = useCallback(
    (product) => {
      if (!product || product.id == null) return;
      if (isInWishList(product.id)) {
        removeFromWishList(product.id);
      } else {
        addToWishList(product);
      }
    },
    [isInWishList, removeFromWishList, addToWishList]
  );

  const reviewStatsMap = useMemo(
    () => buildReviewStatsMap(allReviews),
    [allReviews]
  );

  const productsById = useMemo(() => {
    const map = new Map();
    if (Array.isArray(products)) {
      for (const product of products) {
        if (product && product.id != null) {
          map.set(String(product.id), product);
        }
      }
    }
    return map;
  }, [products]);

  const featuredProducts = useMemo(() => {
    if (!Array.isArray(products)) return [];
    return products.filter(
      (product) => product && product.id != null && product.featured
    );
  }, [products]);

  const featuredCategories = useMemo(
    () =>
      [
        ...new Set(
          (Array.isArray(products) ? products : [])
            .map((product) =>
              typeof product?.category === "string"
                ? product.category.trim()
                : "",
            )
            .filter(Boolean),
        ),
      ].sort((a, b) => a.localeCompare(b)),
    [products],
  );

  const newArrivals = useMemo(
    () =>
      (Array.isArray(products) ? products : [])
        .filter((product) => product?.id != null && product.isnew)
        .slice(0, 4),
    [products],
  );

  const promotedProducts = useMemo(
    () =>
      (Array.isArray(products) ? products : [])
        .filter((product) => product?.id != null && getProductPricing(product).hasDiscount)
        .slice(0, 4),
    [products],
  );

  const hydratedRecentlyViewed = useMemo(() => {
    if (!Array.isArray(recentlyViewed)) return [];
    const seen = new Set();
    return recentlyViewed.reduce((acc, item) => {
      if (!item || item.id == null) return acc;
      const key = String(item.id);
      if (seen.has(key)) return acc;
      seen.add(key);
      acc.push(productsById.get(key) || item);
      return acc;
    }, []);
  }, [recentlyViewed, productsById]);

  const { items: recommendedProducts, mode: recommendationMode } = useMemo(
    () => getRecommendedProducts(products, recentlyViewed, reviewStatsMap, 4),
    [products, recentlyViewed, reviewStatsMap]
  );

  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 py-8 sm:px-6 lg:px-8">
      <section className="grid overflow-hidden rounded-3xl bg-gradient-to-br from-blue-50 via-white to-indigo-100 shadow-card md:grid-cols-2">
        <div className="flex flex-col items-start justify-center p-7 sm:p-10 lg:p-14">
          <h1 className="max-w-xl text-4xl font-black leading-tight tracking-tight text-slate-950 sm:text-5xl">
            Discover products you&rsquo;ll love
          </h1>
          <p className="mt-4 max-w-lg text-base leading-7 text-slate-600 sm:text-lg">
            Find quality products at great prices. Shop your favorites today.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link to="/products" className="inline-flex h-12 items-center justify-center rounded-lg bg-blue-600 px-6 text-sm font-black text-white shadow-lg shadow-blue-600/20 transition hover:bg-blue-700">
              Shop Now
            </Link>
            <Link to="#featured-categories" className="inline-flex h-12 items-center justify-center rounded-lg border border-slate-200 bg-white px-6 text-sm font-bold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700">
              Explore categories
            </Link>
          </div>
        </div>
        <div className="flex min-h-64 items-center justify-center p-6 sm:min-h-80 md:p-8">
          <img className="max-h-96 w-full rounded-2xl object-contain" src={HomeCartImage} alt="Featured shopping products" />
        </div>
      </section>

      {featuredCategories.length > 0 && (
        <section
          className="mt-12"
          id="featured-categories"
          aria-labelledby="featured-categories-title"
        >
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.16em] text-blue-700">Find your next favorite</p>
              <h2 id="featured-categories-title" className="mt-2 text-2xl font-black tracking-tight text-slate-950 sm:text-3xl">Shop by category</h2>
            </div>
            <Link to="/products" className="text-sm font-bold text-blue-700 transition hover:text-blue-800">
              Browse all products <span aria-hidden="true">→</span>
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
            {featuredCategories.map((category) => (
              <Link
                className="group flex min-h-20 min-w-0 items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 font-bold text-slate-800 shadow-sm transition hover:-translate-y-0.5 hover:border-blue-200 hover:bg-blue-50"
                to={`/products?category=${encodeURIComponent(category)}`}
                key={category}
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-lg font-black text-blue-700" aria-hidden="true">
                  {category.slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0 truncate">{category}</span>
                <span className="ml-auto text-slate-400 transition group-hover:text-blue-700" aria-hidden="true">↗</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="mt-12">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.16em] text-blue-700">Picked for you</p>
            <h2 className="mt-2 text-2xl font-black tracking-tight text-slate-950 sm:text-3xl">Featured Products</h2>
          </div>
          <Link to="/products" className="text-sm font-bold text-blue-700 transition hover:text-blue-800">
            View collection <span aria-hidden="true">→</span>
          </Link>
        </div>
        <p className="mb-5 text-sm text-slate-500">Explore some of our popular products</p>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {featuredProducts.map((product) => {
            const ratingStats = getProductRatingStats(product, reviewStatsMap);
            const isWishlisted = isInWishList(product.id);
            const stock = computeProductStock(product);
            const isInStock = stock > 0;
            const hasVariants = hasProductVariants(product);
            const { price, originalPrice, hasDiscount } =
              getProductPricing(product);
            const productName = product.name || "Unnamed Product";

            return (
              <article className="relative flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_8px_24px_rgba(15,23,42,0.05)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_18px_38px_rgba(15,23,42,0.12)]" key={product.id}>
                <button
                  type="button"
                  className={`absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full border text-lg shadow-md transition ${
                    isWishlisted
                      ? "border-rose-100 bg-rose-50 text-rose-500"
                      : "border-slate-200 bg-white text-slate-500 hover:text-rose-500"
                  }`}
                  aria-label={
                    isWishlisted
                      ? `Remove ${productName} from wishlist`
                      : `Add ${productName} to wishlist`
                  }
                  aria-pressed={isWishlisted}
                  onClick={() => toggleWishList(product)}
                >
                  {isWishlisted ? "♥" : "♡"}
                </button>
                <Link
                  className="group flex h-56 w-full items-center justify-center overflow-hidden bg-slate-100"
                  to={`/products/${product.id}`}
                >
                  <img className="h-full w-full object-cover transition duration-500 group-hover:scale-105" src={getSafeImage(product.image)} alt={productName} />
                </Link>

                <div className="flex flex-1 flex-col p-5">
                  <Link to={`/products/${product.id}`}>
                    <h3 className="text-base font-black text-slate-950 hover:text-blue-700">{productName}</h3>
                  </Link>
                  <p className="mt-1 text-sm text-slate-500">{product.category || "General"}</p>
                  <p className="mt-2 text-sm text-slate-600">
                    {ratingStats.hasRating
                      ? `⭐ ${ratingStats.displayRating} / 5 (${ratingStats.reviewCount} ${
                          ratingStats.reviewCount === 1 ? "review" : "reviews"
                        })`
                      : "⭐ No reviews yet"}
                  </p>

                  <p className="mt-3 flex items-baseline gap-2 text-lg font-black text-blue-700">
                    {formatStoreCurrency(price, settings)}
                    {hasDiscount && (
                      <>
                        {" "}
                        <span className="text-sm font-normal text-slate-600 line-through">
                          {formatStoreCurrency(originalPrice, settings)}
                        </span>
                      </>
                    )}
                  </p>

                  {hasVariants ? (
                    <Link
                      to={`/products/${product.id}`}
                      className="mt-3 inline-flex h-10 w-full items-center justify-center rounded-lg bg-blue-600 px-4 text-sm font-bold text-white transition hover:bg-blue-700"
                    >
                      View Options
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => addToCart(product)}
                      disabled={!isInStock}
                      className="mt-3 inline-flex h-10 w-full items-center justify-center rounded-lg bg-blue-600 px-4 text-sm font-bold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-700"
                    >
                      {isInStock ? "Add to Cart" : "Out of Stock"}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {newArrivals.length > 0 && (
        <section className="mt-12">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.16em] text-blue-700">Just landed</p>
              <h2 className="mt-2 text-2xl font-black tracking-tight text-slate-950 sm:text-3xl">New arrivals</h2>
            </div>
            <Link to="/products" className="text-sm font-bold text-blue-700 transition hover:text-blue-800">
              See all <span aria-hidden="true">→</span>
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {newArrivals.map((product) => (
              <ShowcaseProductCard
                key={product.id}
                product={product}
                variant="rec"
                isWishlisted={isInWishList(product.id)}
                ratingStats={getProductRatingStats(product, reviewStatsMap)}
                onToggleWishList={toggleWishList}
                onAddToCart={addToCart}
                curatedLabel="New arrival"
                settings={settings}
              />
            ))}
          </div>
        </section>
      )}

      {promotedProducts.length > 0 && (
        <section className="mt-12 grid gap-6 rounded-3xl border border-blue-100 bg-gradient-to-br from-blue-50 to-indigo-50 p-5 sm:p-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div className="flex flex-col items-start justify-center">
            <p className="text-xs font-black uppercase tracking-[0.16em] text-blue-700">Limited-time value</p>
            <h2 className="mt-2 text-2xl font-black tracking-tight text-slate-950 sm:text-3xl">Good finds, better prices.</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">Explore current offers from across the store.</p>
            <Link to="/products" className="mt-5 inline-flex h-11 items-center justify-center rounded-lg bg-blue-600 px-5 text-sm font-bold text-white transition hover:bg-blue-700">
              Shop offers
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            {promotedProducts.map((product) => (
              <ShowcaseProductCard
                key={product.id}
                product={product}
                variant="rv"
                isWishlisted={isInWishList(product.id)}
                ratingStats={getProductRatingStats(product, reviewStatsMap)}
                onToggleWishList={toggleWishList}
                onAddToCart={addToCart}
                settings={settings}
              />
            ))}
          </div>
        </section>
      )}

      {hydratedRecentlyViewed.length > 0 && (
        <section
          className="mt-12 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
          aria-labelledby="recently-viewed-title"
        >
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-[0.15em] text-blue-700">
                <span className="h-2 w-2 rounded-full bg-blue-600" aria-hidden="true"></span>
                Pick up where you left off
              </span>
              <h2 className="mt-2 text-2xl font-black tracking-tight text-slate-950" id="recently-viewed-title">Recently Viewed</h2>
              <p className="mt-1 text-sm text-slate-500">
                Items you’ve explored recently. Fast and easy to jump back in.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">
                {hydratedRecentlyViewed.length}{" "}
                {hydratedRecentlyViewed.length === 1 ? "item" : "items"}
              </span>
              {clearRecentlyViewed && (
                <button
                  type="button"
                  className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                  onClick={clearRecentlyViewed}
                  title="Clear all recently viewed items"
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
                  <span>Clear history</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {hydratedRecentlyViewed.map((product) => (
              <ShowcaseProductCard
                key={product.id}
                product={product}
                variant="rv"
                isWishlisted={isInWishList(product.id)}
                ratingStats={getProductRatingStats(product, reviewStatsMap)}
                onToggleWishList={toggleWishList}
                onAddToCart={addToCart}
                onRemove={removeFromRecentlyViewed}
                settings={settings}
              />
            ))}
          </div>
        </section>
      )}

      {recommendedProducts.length > 0 && (
        <section
          className="mt-12 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
          aria-labelledby="recommended-title"
        >
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-[0.15em] text-indigo-700">
                <span className="text-base" aria-hidden="true">
                  ✨
                </span>
                {recommendationMode === "personalized"
                  ? "Curated For You"
                  : "Popular Picks"}
              </span>
              <h2 className="mt-2 text-2xl font-black tracking-tight text-slate-950" id="recommended-title">Recommended Products</h2>
              <p className="mt-1 text-sm text-slate-500">
                {recommendationMode === "personalized"
                  ? "Inspired by the categories you've explored. Handpicked to match your taste."
                  : "Top-rated and featured picks available now."}
              </p>
            </div>

            <div>
              <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700">
                {recommendedProducts.length}{" "}
                {recommendedProducts.length === 1 ? "suggestion" : "suggestions"}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {recommendedProducts.map((product) => (
              <ShowcaseProductCard
                key={product.id}
                product={product}
                variant="rec"
                isWishlisted={isInWishList(product.id)}
                ratingStats={getProductRatingStats(product, reviewStatsMap)}
                onToggleWishList={toggleWishList}
                onAddToCart={addToCart}
                curatedLabel={
                  recommendationMode === "personalized"
                    ? "★ For You"
                    : "★ Top Pick"
                }
                settings={settings}
              />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

export default Home;
