

import { Link } from "react-router-dom";
import { useContext, useMemo, useState } from "react";
import { CartContext } from "../contexts/cartContext";
import { ReviewContext } from "../contexts/reviewContext";
import { WishListContext } from "../contexts/wishListContext";
import { ComparisonContext } from "../contexts/comparisonContext";
import { ProductContext } from "../contexts/productContext";
import { StoreSettingsContext } from "../contexts/storeSettingsContext";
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

function Products({ routeSearch } = {}) {
  const { products } = useContext(ProductContext);
  const { settings } = useContext(StoreSettingsContext);
  const { addToCart } = useContext(CartContext);
  const categories = [
    ...new Set(
      (Array.isArray(products) ? products : [])
        .map((product) =>
          typeof product.category === "string" ? product.category.trim() : "",
        )
        .filter(Boolean),
    ),
  ].sort((a, b) => a.localeCompare(b));
  const [searchTerm, setSearchTerm] = useState(() => {
    const search =
      routeSearch ??
      (typeof window === "undefined" ? "" : window.location?.search || "");
    return new URLSearchParams(search).get("search") || "";
  });
  const [selectedCategory, setSelectedCategory] = useState(() => {
    const search =
      routeSearch ??
      (typeof window === "undefined" ? "" : window.location?.search || "");
    const requestedCategory =
      new URLSearchParams(search).get("category") || "All";
    return requestedCategory === "All" || categories.includes(requestedCategory)
      ? requestedCategory
      : "All";
  });
  const [sortOrder, setSortOrder] = useState("default");
  const { allReviews } = useContext(ReviewContext);
  const reviewStatsMap = useMemo(
    () => buildReviewStatsMap(allReviews),
    [allReviews]
  );
  const { addToWishList, removeFromWishList, isInWishList } =
    useContext(WishListContext);

  const { addToCompare, removeFromCompare, isInCompare, compareList } =
    useContext(ComparisonContext);
  const toggleWishlist = (product) => {
    if (isInWishList(product.id)) {
      removeFromWishList(product.id);
    } else {
      addToWishList(product);
    }
  };
  const toggleCompare = (product) => {
    if (isInCompare(product.id)) {
      removeFromCompare(product.id);
    } else {
      addToCompare(product);
    }
  };
  const filteredProducts = products.filter((product) => {
    const matchesSearch =
      product.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (typeof product.category === "string" &&
        product.category.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesCategory =
      selectedCategory === "All" || product.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  const sortedProducts =
    sortOrder === "default"
      ? filteredProducts
      : [...filteredProducts].sort((a, b) => {
          if (sortOrder === "name") {
            return a.name.localeCompare(b.name);
          }
          if (sortOrder === "low-high") {
            return a.price - b.price;
          }
          if (sortOrder === "high-low") {
            return b.price - a.price;
          }
          return 0;
        });
  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">Our Products</h1>
      <p className="mt-2 text-slate-500">Explore our collection of products.</p>
      <p className="mt-3 text-sm font-semibold text-slate-600" aria-live="polite">
        Products selected for comparison: {compareList.length}/3
      </p>

      <div className="mt-8">
        <input
          type="search"
          aria-label="Search products"
          placeholder="Search Products..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm shadow-sm outline-none transition placeholder:text-slate-500 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
        />
      </div>
      <div className="mt-4 flex flex-wrap gap-2" aria-label="Filter products by category">
        {["All", ...categories].map((category) => (
            <button
              key={category}
              type="button"
              aria-pressed={selectedCategory === category}
              className={`rounded-full border px-4 py-2 text-sm font-bold transition ${
                selectedCategory === category
                  ? "border-blue-600 bg-blue-600 text-white shadow-md shadow-blue-600/20"
                  : "border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:text-blue-700"
              }`}
              onClick={() => setSelectedCategory(category)}
            >
              {category}
            </button>
          ))}
      </div>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-2">
          <label htmlFor="sort" className="text-sm font-semibold text-slate-600">Sort by:</label>

          <select
            id="sort"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
            className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-blue-500"
          >
            <option value="default">Default</option>
            <option value="name">Name: A to Z</option>
            <option value="low-high">Price: Low to High</option>
            <option value="high-low">Price: High to Low</option>
          </select>
        </div>

        <button
          type="button"
          className="h-10 rounded-lg border border-slate-200 bg-white px-4 text-sm font-bold text-slate-600 transition hover:bg-slate-50"
          onClick={() => {
            setSearchTerm("");
            setSelectedCategory("All");
            setSortOrder("default");
            if (typeof window !== "undefined" && window.history?.replaceState) {
              window.history.replaceState({}, "", "/products");
            }
          }}
        >
          Clear Filters
        </button>
      </div>

      <p className="mt-6 text-sm font-semibold text-slate-600">
        Showing {sortedProducts.length}{" "}
        {sortedProducts.length === 1 ? "product" : "products"}
      </p>
      <section className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-labelledby="product-results-heading">
        <h2 id="product-results-heading" className="sr-only">
          Product results
        </h2>
        {sortedProducts.length > 0 ? (
          sortedProducts.map((product) => {
            const stock = computeProductStock(product);
            const stockStatus =
              stock === 0
                ? { label: "Out of Stock", className: "out-of-stock" }
                : stock <= 5
                  ? { label: "Low Stock", className: "low-stock" }
                  : { label: "In Stock", className: "in-stock" };
            const { price, originalPrice, hasDiscount, discountPercent } =
              getProductPricing(product);
            const ratingStats = getProductRatingStats(product, reviewStatsMap);
            const hasVariants = hasProductVariants(product);
            const isWishlisted = isInWishList(product.id);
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
                      ? `Remove ${product.name} from wishlist`
                      : `Add ${product.name} to wishlist`
                  }
                  aria-pressed={isWishlisted}
                  onClick={() => toggleWishlist(product)}
                >
                  {isWishlisted ? "♥" : "♡"}
                </button>
                <div className="absolute left-3 top-3 z-10">
                  <span className={`rounded-full px-2.5 py-1 text-[11px] font-black ${
                    stock === 0
                      ? "bg-slate-500 text-white"
                      : stock <= 5
                        ? "bg-amber-500 text-amber-950"
                        : "bg-slate-900 text-white"
                  }`}>
                    {stockStatus.label}
                  </span>
                </div>
                <Link
                  className="product-image-surface group flex h-56 w-full items-center justify-center overflow-hidden bg-slate-100"
                  to={`/products/${product.id}`}
                >
                  <ProductImage className="h-full w-full object-cover transition duration-500 group-hover:scale-105" src={product.image} alt={product.name} />
                </Link>

                <div className="flex flex-1 flex-col p-5">
                  {hasDiscount && discountPercent !== null && (
                    <span className="inline-flex w-fit rounded-full bg-rose-50 px-2 py-1 text-xs font-black text-rose-700">{discountPercent}% OFF</span>
                  )}

                  <div className="mt-2 flex items-baseline gap-2">
                    {hasDiscount && (
                      <span className="text-sm text-slate-600 line-through">
                        {formatStoreCurrency(originalPrice, settings)}
                      </span>
                    )}

                    <span className="text-lg font-black text-blue-700">
                      {formatStoreCurrency(price, settings)}
                    </span>
                  </div>
                  <h3>
                    <Link className="mt-2 text-base font-black text-slate-950 hover:text-blue-700" to={`/products/${product.id}`}>{product.name}</Link>
                  </h3>
                  <p
                    className="mt-2 text-sm text-slate-600"
                    aria-label={
                      ratingStats.hasRating
                        ? `Rated ${ratingStats.displayRating} out of 5 from ${ratingStats.reviewCount} ${
                            ratingStats.reviewCount === 1 ? "review" : "reviews"
                          }`
                        : "No reviews yet"
                    }
                  >
                    {ratingStats.hasRating
                      ? `⭐ ${ratingStats.displayRating} / 5 (${ratingStats.reviewCount} ${
                          ratingStats.reviewCount === 1 ? "review" : "reviews"
                        })`
                      : "⭐ No reviews yet"}
                  </p>

                  <p className="mt-1 text-sm text-slate-500">{product.category}</p>

                  {hasVariants ? (
                    <Link
                      to={`/products/${product.id}`}
                      className="mt-3 inline-flex h-10 w-full items-center justify-center rounded-lg bg-blue-600 px-4 text-sm font-bold text-white transition hover:bg-blue-700"
                    >
                      Select Options
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => addToCart(product)}
                      disabled={stock === 0}
                      className="mt-3 inline-flex h-10 w-full items-center justify-center rounded-lg bg-blue-600 px-4 text-sm font-bold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-700"
                    >
                      {stock === 0 ? "Out of Stock" : "Add to Cart"}
                    </button>
                  )}
                  <button
                    type="button"
                    className={`mt-2 inline-flex h-10 w-full items-center justify-center rounded-lg border px-4 text-sm font-bold transition ${
                      isInCompare(product.id)
                        ? "border-blue-200 bg-blue-50 text-blue-700"
                        : "border-slate-200 bg-white text-slate-700 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
                    }`}
                    aria-pressed={isInCompare(product.id)}
                    onClick={() => toggleCompare(product)}
                  >
                    {isInCompare(product.id)
                      ? "Remove from Compare"
                      : "Compare"}
                  </button>
                </div>
              </article>
            );
          })
        ) : (
          <p className="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center text-slate-500">No Products Found</p>
        )}
      </section>
    </main>
  );
}

export default Products;
