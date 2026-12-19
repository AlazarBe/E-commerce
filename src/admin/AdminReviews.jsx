import { useContext, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ReviewContext } from "../contexts/reviewContext";
import { ProductContext } from "../contexts/productContext";
import { AuthContext } from "../contexts/authContext";
import ProductImage from "../components/ProductImage";
import {
  ADMIN_ACTION_BUTTON_CLASSES,
  ADMIN_ACTION_DELETE_CLASSES,
  ADMIN_CLEAR_FILTERS_BUTTON_CLASSES,
} from "./adminButtonClasses";
import {
  ACTIVITY_ACTIONS,
  ACTIVITY_ENTITY_TYPES,
  logActivity,
} from "../utils/activityLogUtils";

function AdminReviews() {
  const { allReviews = [], setAllReviews } = useContext(ReviewContext);
  const { products = [] } = useContext(ProductContext);
  const { user } = useContext(AuthContext);
  const [searchQuery, setSearchQuery] = useState("");
  const [ratingFilter, setRatingFilter] = useState("all");
  const [feedback, setFeedback] = useState(null);

  const productsById = useMemo(() => {
    const map = new Map();
    for (const product of Array.isArray(products) ? products : []) {
      if (product && product.id != null) {
        map.set(String(product.id), product);
      }
    }
    return map;
  }, [products]);

  const filteredReviews = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return allReviews.filter((review) => {
      if (!review || typeof review !== "object") return false;
      const product = productsById.get(String(review.productId));
      const matchesRating =
        ratingFilter === "all" || Number(review.rating) === Number(ratingFilter);
      const matchesSearch =
        !query ||
        [review.name, review.comment, product?.name]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(query);
      return matchesRating && matchesSearch;
    });
  }, [allReviews, productsById, ratingFilter, searchQuery]);

  const averageRating = useMemo(() => {
    if (allReviews.length === 0) return "0.0";
    const sum = allReviews.reduce((acc, r) => acc + (Number(r?.rating) || 0), 0);
    return (sum / allReviews.length).toFixed(1);
  }, [allReviews]);

  const hasActiveFilters = searchQuery.trim() !== "" || ratingFilter !== "all";

  const handleDeleteReview = (review) => {
    const product = productsById.get(String(review.productId));
    const productName = product?.name || `Product #${review.productId}`;
    if (
      typeof window !== "undefined" &&
      typeof window.confirm === "function" &&
      !window.confirm(
        `Remove review by ${review.name || "Customer"} on ${productName}?`
      )
    ) {
      return;
    }

    setAllReviews((prev) =>
      prev.filter((entry) => String(entry?.id) !== String(review.id))
    );
    logActivity({
      actor: user,
      action: ACTIVITY_ACTIONS.PRODUCT_UPDATED,
      entityType: ACTIVITY_ENTITY_TYPES.PRODUCT,
      entityId: review.productId,
      entityName: productName,
      description: `Removed ${review.rating}-star review by ${review.name || "Customer"} on ${productName}`,
      metadata: {
        reviewId: review.id,
        productId: review.productId,
        rating: review.rating,
      },
    });
    setFeedback({
      type: "success",
      message: `Removed review by ${review.name || "Customer"}.`,
    });
  };

  return (
    <div className="admin-reviews w-full min-w-0">
      <div className="admin-products-header mb-7 flex flex-wrap items-start justify-between gap-5 max-[768px]:flex-col max-[768px]:items-stretch">
        <div className="header-text-group min-w-0 flex-1">
          <h1 className="m-0 mb-1.5 text-[28px] font-extrabold tracking-[-0.02em] text-gray-900">
            Customer Reviews
          </h1>
          <p className="m-0 text-sm text-gray-500">
            Monitor ratings and moderate customer product reviews.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-[5px] text-xs font-bold text-amber-800">
            ★ {averageRating} avg
          </span>
          <span className="table-count-badge rounded-full border border-gray-200 bg-gray-100 px-3 py-[5px] text-xs font-semibold text-gray-600">
            {filteredReviews.length} of {allReviews.length}{" "}
            {allReviews.length === 1 ? "review" : "reviews"}
          </span>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700"
        >
          {feedback.message}
        </div>
      )}

      <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <input
          type="search"
          aria-label="Search reviews"
          placeholder="Search by product, reviewer, or comment..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="h-10 min-w-[200px] flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-blue-500"
        />
        <select
          aria-label="Filter by star rating"
          value={ratingFilter}
          onChange={(e) => setRatingFilter(e.target.value)}
          className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 outline-none focus:border-blue-500"
        >
          <option value="all">All Ratings</option>
          <option value="5">5 Stars</option>
          <option value="4">4 Stars</option>
          <option value="3">3 Stars</option>
          <option value="2">2 Stars</option>
          <option value="1">1 Star</option>
        </select>
        {hasActiveFilters && (
          <button
            type="button"
            className={ADMIN_CLEAR_FILTERS_BUTTON_CLASSES}
            onClick={() => {
              setSearchQuery("");
              setRatingFilter("all");
            }}
          >
            Clear Filters
          </button>
        )}
      </div>

      {filteredReviews.length === 0 ? (
        <div className="admin-empty-products rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-[60px] text-center">
          <span className="admin-empty-icon mb-[14px] inline-block text-[42px]" aria-hidden="true">
            ⭐
          </span>
          <h2 className="m-0 mb-1.5 text-[17px] font-bold text-gray-900">
            {allReviews.length === 0 ? "No reviews yet" : "No matching reviews"}
          </h2>
          <p className="mx-auto mb-0 mt-0 max-w-[440px] text-sm leading-6 text-gray-500">
            {allReviews.length === 0
              ? "Customer product reviews will appear here once submitted."
              : "Try adjusting your search or star rating filter."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,360px),1fr))] gap-[18px]">
          {filteredReviews.map((review) => {
            const product = productsById.get(String(review.productId));
            const rating = Math.max(0, Math.min(5, Number(review.rating) || 0));

            return (
              <article
                key={review.id}
                className="flex flex-col gap-4 rounded-[14px] border border-slate-200 bg-white p-[22px] shadow-[0_4px_16px_rgba(15,23,42,0.04)]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="m-0 text-base font-bold text-slate-900">
                      {review.name || "Customer"}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {review.date || "Date unavailable"}
                    </p>
                  </div>
                  <span
                    className="shrink-0 text-sm tracking-wide text-amber-500"
                    aria-label={`${rating} out of 5 stars`}
                  >
                    {"★".repeat(rating)}
                    <span className="text-slate-300">
                      {"★".repeat(5 - rating)}
                    </span>
                  </span>
                </div>

                <div className="flex items-center gap-3 rounded-[10px] border border-slate-200 bg-slate-50 p-[10px]">
                  <ProductImage
                    src={product?.image}
                    alt={product?.name || "Product"}
                    className="product-image-surface h-12 w-12 shrink-0 rounded-lg bg-white object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <span className="block text-[11px] font-bold uppercase tracking-[0.04em] text-slate-500">
                      Product
                    </span>
                    {product ? (
                      <Link
                        to={`/products/${product.id}`}
                        className="block truncate text-[13px] font-bold text-blue-700 hover:underline"
                      >
                        {product.name}
                      </Link>
                    ) : (
                      <strong className="text-[13px] text-slate-800">
                        Product not found (#{review.productId})
                      </strong>
                    )}
                  </div>
                </div>

                <p className="m-0 flex-1 rounded-[10px] bg-slate-50 px-[14px] py-[13px] text-sm leading-[1.55] text-slate-700 [overflow-wrap:anywhere]">
                  {review.comment}
                </p>

                <div className="flex justify-end border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    className={`admin-action-btn ${ADMIN_ACTION_BUTTON_CLASSES} ${ADMIN_ACTION_DELETE_CLASSES}`}
                    onClick={() => handleDeleteReview(review)}
                  >
                    Remove Review
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default AdminReviews;
