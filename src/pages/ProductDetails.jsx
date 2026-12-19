import { useContext, useState, useEffect, useRef } from "react";
import { CartContext } from "../contexts/cartContext";
import { ComparisonContext } from "../contexts/comparisonContext";
import { useParams, Link } from "react-router-dom";
import { ReviewContext } from "../contexts/reviewContext";
import { WishListContext } from "../contexts/wishListContext";
import { RecentlyViewedContext } from "../contexts/recentlyViewedContext"
import { ProductContext } from "../contexts/productContext";
import { QuestionContext } from "../contexts/questionContext";
import { AuthContext } from "../contexts/authContext";
import { StoreSettingsContext } from "../contexts/storeSettingsContext";
import {
  computeProductStock,
  getCartItemId,
} from "../utils/variantUtils";
import ProductImage from "../components/ProductImage";
import { formatStoreCurrency } from "../utils/storeSettingsUtils";
function ProductDetails() {
  const { questions, addQuestion } = useContext(QuestionContext);
  const comparisonContext = useContext(ComparisonContext);
  const { user } = useContext(AuthContext)
  const { products } = useContext(ProductContext);
  const { settings } = useContext(StoreSettingsContext);
  const [quantity, setQuantity] = useState(1);
  const { addToWishList, removeFromWishList, isInWishList } =
    useContext(WishListContext);
  const { addToRecentlyViewed } = useContext(RecentlyViewedContext);
  const [newReview, setNewReview] = useState({
    name: "",
    rating: "5",
    comment: "",
  });
  const [newQuestion, setNewQuestion] = useState("");
  const [reviewFeedback, setReviewFeedback] = useState(null);
  const [questionFeedback, setQuestionFeedback] = useState(null);
  const reviewSubmissionLockRef = useRef(false);
  const questionSubmissionLockRef = useRef(false);
  const [selectedRating, setSelectedRating] = useState("All");
  const { allReviews, setAllReviews } = useContext(ReviewContext);
  const { cart = [], addToCart } = useContext(CartContext);
  const { id } = useParams();
  const product = Array.isArray(products)
    ? products.find(
        (item) => item && item.id != null && String(item.id) === String(id)
      )
    : null;

  const [selectedSize, setSelectedSize] = useState("");
  const [selectedColor, setSelectedColor] = useState("");

  const hasVariants = Boolean(product && Array.isArray(product.variants) && product.variants.length > 0);
  const hasSizes = Boolean(hasVariants && product.variants.some((v) => Boolean(v.size)));
  const hasColors = Boolean(hasVariants && product.variants.some((v) => Boolean(v.color)));

  const availableSizes = hasSizes ? [...new Set(product.variants.map((v) => v.size).filter(Boolean))] : [];
  const availableColors = hasColors ? [...new Set(product.variants.map((v) => v.color).filter(Boolean))] : [];

  const [prevId, setPrevId] = useState(id);
  if (prevId !== id) {
    setPrevId(id);
    setSelectedSize("");
    setSelectedColor("");
    setQuantity(1);
  }

  const isSelectionComplete = !hasVariants || ((!hasSizes || Boolean(selectedSize)) && (!hasColors || Boolean(selectedColor)));

  const selectedVariant = hasVariants && isSelectionComplete
    ? product.variants.find((v) => (!hasSizes || v.size === selectedSize) && (!hasColors || v.color === selectedColor)) || null
    : null;

  const currentMaxStock = hasVariants
    ? selectedVariant
      ? computeProductStock(selectedVariant)
      : 0
    : computeProductStock(product);

  const cartQuantity = Array.isArray(cart)
    ? cart.reduce((total, cartItem) => {
        if (
          !product ||
          !cartItem ||
          cartItem.id == null ||
          String(cartItem.id) !== String(product.id)
        ) {
          return total;
        }

        const quantityInCart = Number(cartItem.quantity);
        if (!Number.isFinite(quantityInCart) || quantityInCart <= 0) {
          return total;
        }
        if (!hasVariants) {
          return total + quantityInCart;
        }
        if (!selectedVariant) {
          return total;
        }

        const cartVariant =
          cartItem.selectedVariant ||
          (cartItem.variantId != null ||
          cartItem.size != null ||
          cartItem.color != null
            ? {
                id: cartItem.variantId,
                size: cartItem.size,
                color: cartItem.color,
              }
            : null);
        let matchesVariant = false;
        if (selectedVariant.id != null && cartVariant?.id != null) {
          matchesVariant =
            String(cartVariant.id) === String(selectedVariant.id);
        } else if (
          cartVariant &&
          (selectedVariant.size != null || selectedVariant.color != null) &&
          (cartVariant.size != null || cartVariant.color != null)
        ) {
          const normalizeAttribute = (value) =>
            String(value ?? "").trim().toLowerCase();
          matchesVariant =
            normalizeAttribute(cartVariant.size) ===
              normalizeAttribute(selectedVariant.size) &&
            normalizeAttribute(cartVariant.color) ===
              normalizeAttribute(selectedVariant.color);
        } else if (selectedVariant.id != null) {
          matchesVariant =
            String(getCartItemId(cartItem, cartVariant)) ===
            String(getCartItemId(product, selectedVariant));
        }

        return matchesVariant ? total + quantityInCart : total;
      }, 0)
    : 0;
  const remainingStock = Math.max(0, currentMaxStock - cartQuantity);
  const quantityToAdd =
    remainingStock > 0 ? Math.min(quantity, remainingStock) : 1;
  const handleAddToCart = () => {
    if (
      remainingStock <= 0 ||
      !isSelectionComplete ||
      (hasVariants && !selectedVariant)
    ) {
      return;
    }
    addToCart(product, quantityToAdd, selectedVariant);
  };

  const getSizeStatus = (size) => {
    if (!hasColors || !selectedColor) {
      const matchVariants = product.variants.filter((v) => v.size === size);
      if (matchVariants.length === 0) return "unavailable";
      const totalStock = matchVariants.reduce((sum, v) => sum + (Number(v.stock) || 0), 0);
      return totalStock > 0 ? "available" : "out-of-stock";
    }
    const combo = product.variants.find((v) => v.size === size && v.color === selectedColor);
    if (!combo) return "unavailable";
    return Number(combo.stock) > 0 ? "available" : "out-of-stock";
  };

  const getColorStatus = (color) => {
    if (!hasSizes || !selectedSize) {
      const matchVariants = product.variants.filter((v) => v.color === color);
      if (matchVariants.length === 0) return "unavailable";
      const totalStock = matchVariants.reduce((sum, v) => sum + (Number(v.stock) || 0), 0);
      return totalStock > 0 ? "available" : "out-of-stock";
    }
    const combo = product.variants.find((v) => v.color === color && v.size === selectedSize);
    if (!combo) return "unavailable";
    return Number(combo.stock) > 0 ? "available" : "out-of-stock";
  };

  useEffect(() => {
    if (product) {
      addToRecentlyViewed(product);
    }
  }, [product, addToRecentlyViewed]);

  if (!product) {
    return (
      <main className="mx-auto w-full max-w-[1120px] px-3.5 pt-5 pb-10 text-slate-800 min-[481px]:px-[18px] min-[481px]:pt-6 min-[481px]:pb-[52px] min-[761px]:px-6 min-[761px]:pt-8 min-[761px]:pb-[72px]">
        <div className="mx-auto my-[72px] max-w-[560px] rounded-[18px] border border-slate-200 bg-white p-[42px] text-center">
          <h1 className="m-0 mb-2.5 text-[28px] font-bold text-slate-900">Product not found</h1>
          <p className="mb-5 text-slate-500 leading-relaxed">It may have been moved or is no longer available.</p>
          <Link to="/products" className="font-semibold text-brand-600 hover:underline">Browse all products</Link>
        </div>
      </main>
    );
  }


  const normalizedCategory =
    typeof product.category === "string" ? product.category.trim() : "";
  const safeCategory = normalizedCategory || "General";

  const relatedProducts = normalizedCategory
    ? products.filter(
        (item) =>
          typeof item?.category === "string" &&
          item.category.trim() === normalizedCategory &&
          String(item.id) !== String(product.id)
      )
    : [];
  const toggleWishList = (product) => {
    if (isInWishList(product.id)) {
      removeFromWishList(product.id);
    } else {
      addToWishList(product);
    }
  };
  const isCompared =
    typeof comparisonContext?.isInCompare === "function" &&
    comparisonContext.isInCompare(product.id);

  const productReviews = (Array.isArray(allReviews) ? allReviews : []).filter(
    (review) => review && String(review.productId) === String(product.id)
  );
  const normalizedUserEmail =
    typeof user?.email === "string" ? user.email.trim().toLowerCase() : "";
  const hasReviewed = Boolean(
    normalizedUserEmail &&
      productReviews.some(
        (review) =>
          typeof review.userEmail === "string" &&
          review.userEmail.trim().toLowerCase() === normalizedUserEmail
      )
  );
  const totalReviews = productReviews.length;
  const validRatings = productReviews
    .map((review) => Number(review.rating))
    .filter((rating) => Number.isFinite(rating) && rating >= 1 && rating <= 5);
  const hasRating = validRatings.length > 0;
  const averageRating = hasRating
    ? validRatings.reduce((total, rating) => total + rating, 0) /
      validRatings.length
    : 0;
  const displayedAverageRating = hasRating ? averageRating.toFixed(1) : null;

  const handleReviewChange = (e) => {
    const { name, value } = e.target;

    setReviewFeedback(null);
    setNewReview((prevReview) => ({
      ...prevReview,
      [name]: value,
    }));
  };
  const handleReviewSubmit = (e) => {
    e.preventDefault();

    if (!user || typeof user.email !== "string" || !user.email.trim()) {
      setReviewFeedback({
        type: "error",
        message: "Please log in to write a review.",
      });
      return;
    }

    if (hasReviewed) {
      setReviewFeedback({
        type: "error",
        message: "You have already reviewed this product.",
      });
      return;
    }

    if (reviewSubmissionLockRef.current) {
      setReviewFeedback({
        type: "error",
        message: "Your review has already been submitted.",
      });
      return;
    }

    const comment =
      typeof newReview.comment === "string" ? newReview.comment.trim() : "";
    if (!comment) {
      setReviewFeedback({
        type: "error",
        message: "Please enter your review before submitting.",
      });
      return;
    }

    const ratingValue = newReview.rating;
    const rating =
      typeof ratingValue === "number" ||
      (typeof ratingValue === "string" && ratingValue.trim())
        ? Number(ratingValue)
        : Number.NaN;
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      setReviewFeedback({
        type: "error",
        message: "Choose a rating from 1 to 5 stars.",
      });
      return;
    }

    if (typeof setAllReviews !== "function") {
      setReviewFeedback({
        type: "error",
        message: "Reviews are currently unavailable. Please try again later.",
      });
      return;
    }

    reviewSubmissionLockRef.current = true;
    const review = {
      id: crypto.randomUUID(),
      productId: product.id,
      name:
        typeof user.name === "string" && user.name.trim()
          ? user.name.trim()
          : user.email.trim(),
      userEmail: user.email.trim(),
      rating,
      comment,
      date: new Date().toISOString().split("T")[0],
    };

    setAllReviews((prevReviews) =>
      Array.isArray(prevReviews) ? [...prevReviews, review] : [review]
    );

    setNewReview({
      name: "",
      rating: "5",
      comment: "",
    });
    setReviewFeedback({
      type: "success",
      message: "Your review was submitted.",
    });
  };

  const productQuestions = (Array.isArray(questions) ? questions : []).filter(
    (question) => String(question.productId) === String(product.id)
  );

  const handleQuestionSubmit = (e) => {
    e.preventDefault();

    if (!user || typeof user.email !== "string" || !user.email.trim()) {
      setQuestionFeedback({
        type: "error",
        message: "Please log in to ask a question.",
      });
      return;
    }

    if (questionSubmissionLockRef.current) {
      setQuestionFeedback({
        type: "error",
        message: "Your question has already been submitted. Enter a new question to continue.",
      });
      return;
    }

    const questionText =
      typeof newQuestion === "string" ? newQuestion.trim() : "";
    if (!questionText) {
      setQuestionFeedback({
        type: "error",
        message: "Please enter a question before submitting.",
      });
      return;
    }

    if (typeof addQuestion !== "function") {
      setQuestionFeedback({
        type: "error",
        message: "Questions are currently unavailable. Please try again later.",
      });
      return;
    }

    questionSubmissionLockRef.current = true;
    addQuestion({
      id: crypto.randomUUID(),
      productId: product.id,
      userEmail: user.email.trim(),
      userName:
        typeof user.name === "string" && user.name.trim()
          ? user.name.trim()
          : user.email.trim(),
      question: questionText,
      answer: "",
      date: new Date().toISOString().split("T")[0],
    });

    setNewQuestion("");
    setQuestionFeedback({
      type: "success",
      message: "Your question was submitted.",
    });
  };
  const filteredReviews = productReviews.filter((review) => {
    return selectedRating === "All" || review.rating === Number(selectedRating);
  });
  const isWishlisted = isInWishList(product.id);
  return (
    <main className="mx-auto w-full max-w-[1120px] px-3.5 pt-5 pb-10 text-slate-800 min-[481px]:px-[18px] min-[481px]:pt-6 min-[481px]:pb-[52px] min-[761px]:px-6 min-[761px]:pt-8 min-[761px]:pb-[72px]">
      <nav className="mb-6 flex items-center gap-2.5 text-[13px] text-slate-500" aria-label="Breadcrumb">
        <Link className="text-slate-500 transition-colors hover:text-brand-600" to="/products">Products</Link>
        <span aria-hidden="true">/</span>
        <span className="truncate">{product.name}</span>
      </nav>

      <section className="grid min-w-0 items-center gap-[30px] md:gap-[clamp(32px,6vw,76px)] min-[761px]:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]" aria-label={product.name}>
        <div className="theme-product-image-panel relative grid min-h-[280px] place-items-center overflow-hidden rounded-2xl border border-slate-200 p-[30px_20px] [background:radial-gradient(ellipse_at_50%_45%,#fff_0%,#f8faff_70%),#f5f7fb] min-[481px]:min-h-[340px] min-[481px]:p-9 md:min-h-[430px] md:p-11">
          <span className="absolute top-5 left-5 rounded-full border border-slate-200 bg-white/90 px-3 py-2 text-xs font-semibold text-slate-600">{safeCategory}</span>
          <button
            type="button"
            className={`absolute top-3 right-3 z-[1] grid h-[42px] w-[42px] cursor-pointer place-items-center rounded-full border text-[25px] leading-none shadow-[0_4px_14px_rgba(23,32,51,0.12)] transition-all duration-200 hover:scale-[1.08] hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 hover:shadow-[0_6px_18px_rgba(225,29,72,0.18)] focus-visible:outline-2 focus-visible:outline-brand-600 focus-visible:outline-offset-2 ${isWishlisted ? "border-rose-100 bg-rose-50 text-rose-600" : "border-slate-200/90 bg-white/95 text-slate-500"}`}
            aria-label={
              isWishlisted
                ? `Remove ${product.name} from wishlist`
                : `Add ${product.name} to wishlist`
            }
            aria-pressed={isWishlisted}
            onClick={() => toggleWishList(product)}
          >
            {isWishlisted ? "♥" : "♡"}
          </button>
          <ProductImage className="h-[220px] w-full object-contain min-[481px]:h-[270px] md:h-[350px]" src={product.image} alt={product.name} />
        </div>

        <div className="flex min-w-0 flex-col justify-center min-[761px]:max-w-[600px]">
          <p className="mb-2.5 text-[11px] leading-6 font-bold uppercase tracking-[0.12em] text-brand-600">Thoughtfully selected for you</p>
          <h1 className="m-0 text-[clamp(30px,4vw,42px)] leading-[1.12] font-bold tracking-[-0.045em] text-slate-900">{product.name}</h1>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-[13px] text-slate-500">
            <span
              className="text-[15px] tracking-wide text-amber-500"
              aria-label={
                hasRating
                  ? `${displayedAverageRating} out of 5 stars`
                  : "No rating yet"
              }
            >
              {"★".repeat(Math.round(averageRating))}
              <span className="text-slate-200">
                {"★".repeat(5 - Math.round(averageRating))}
              </span>
            </span>
            <span>
              {hasRating ? `${displayedAverageRating} / 5` : "No rating yet"}
            </span>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <a className="text-slate-500 underline decoration-slate-300 underline-offset-[3px] hover:text-brand-600" href="#customer-reviews">{totalReviews} reviews</a>
          </div>

          <p className="my-6 max-w-[440px] text-[15px] leading-[1.75] text-slate-500">
            Discover this quality {safeCategory.toLowerCase()} product,
            selected to bring a little more ease to your everyday.
          </p>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_8px_28px_rgba(23,32,51,0.05)] sm:p-[22px]">
            <div className="flex flex-wrap items-baseline gap-2">
              {product.originalPrice && (
                <span className="text-sm text-slate-500 line-through">
                  {formatStoreCurrency(product.originalPrice, settings)}
                </span>
              )}

              <span className="text-[30px] font-bold tracking-[-0.04em] text-slate-900">
                {formatStoreCurrency(product.price, settings)}
              </span>

              {product.originalPrice && (
                <span className="rounded-full bg-red-700 px-2 py-1 text-[11px] font-bold text-white">
                  {Math.round(
                    ((product.originalPrice - product.price) /
                      product.originalPrice) *
                    100,
                  )}
                  % OFF
                </span>
              )}
            </div>

            {/* Product Variants Selector */}
            {hasVariants && (
              <div className="my-5 flex flex-col gap-4 border-y border-slate-100 py-4">
                {hasSizes && (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-[13px] font-semibold uppercase tracking-wide text-slate-700">
                      <span>Size</span>
                      {selectedSize && (
                        <span className="font-bold normal-case text-brand-600">{selectedSize}</span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {availableSizes.map((size) => {
                        const status = getSizeStatus(size);
                        const isSelected = selectedSize === size;
                        return (
                          <button
                            key={size}
                            type="button"
                            className={`relative inline-flex h-[38px] min-w-11 cursor-pointer items-center justify-center rounded-lg border-[1.5px] px-3.5 text-[13px] font-semibold transition-all duration-200 disabled:cursor-not-allowed ${isSelected ? "border-brand-600 bg-blue-50 font-bold text-blue-700 shadow-[0_0_0_1px_#2563eb]" : status === "unavailable" ? "cursor-not-allowed border-dashed border-slate-200 bg-slate-50 text-slate-600 line-through" : status === "out-of-stock" ? "border-slate-200 bg-neutral-50 text-slate-600 after:absolute after:top-1/2 after:left-[10%] after:right-[10%] after:h-[1.5px] after:-rotate-[15deg] after:bg-red-500 after:content-['']" : "border-slate-200 bg-white text-slate-800 hover:-translate-y-px hover:border-slate-400 hover:bg-slate-50"}`}
                            aria-pressed={isSelected}
                            onClick={() => setSelectedSize(isSelected ? "" : size)}
                            title={
                              status === "unavailable"
                                ? `Size ${size} unavailable with current options`
                                : status === "out-of-stock"
                                ? `Size ${size} is out of stock`
                                : `Select size ${size}`
                            }
                          >
                            {size}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {hasColors && (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-[13px] font-semibold uppercase tracking-wide text-slate-700">
                      <span>Color</span>
                      {selectedColor && (
                        <span className="font-bold normal-case text-brand-600">{selectedColor}</span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {availableColors.map((color) => {
                        const status = getColorStatus(color);
                        const isSelected = selectedColor === color;
                        return (
                          <button
                            key={color}
                            type="button"
                            className={`relative inline-flex h-[38px] min-w-11 cursor-pointer items-center justify-center rounded-lg border-[1.5px] px-3.5 text-[13px] font-semibold transition-all duration-200 disabled:cursor-not-allowed ${isSelected ? "border-brand-600 bg-blue-50 font-bold text-blue-700 shadow-[0_0_0_1px_#2563eb]" : status === "unavailable" ? "cursor-not-allowed border-dashed border-slate-200 bg-slate-50 text-slate-600 line-through" : status === "out-of-stock" ? "border-slate-200 bg-neutral-50 text-slate-600 after:absolute after:top-1/2 after:left-[10%] after:right-[10%] after:h-[1.5px] after:-rotate-[15deg] after:bg-red-500 after:content-['']" : "border-slate-200 bg-white text-slate-800 hover:-translate-y-px hover:border-slate-400 hover:bg-slate-50"}`}
                            aria-pressed={isSelected}
                            onClick={() => setSelectedColor(isSelected ? "" : color)}
                            title={
                              status === "unavailable"
                                ? `Color ${color} unavailable with current options`
                                : status === "out-of-stock"
                                ? `Color ${color} is out of stock`
                                : `Select color ${color}`
                            }
                          >
                            {color}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="my-3">
              {hasVariants ? (
                !isSelectionComplete ? (
                  <p className="m-0 flex items-center gap-1.5 text-[13px] font-medium text-amber-600">
                    ℹ Select {hasSizes && !selectedSize ? "Size" : ""}{hasSizes && !selectedSize && hasColors && !selectedColor ? " & " : ""}{hasColors && !selectedColor ? "Color" : ""} to view availability
                  </p>
                ) : selectedVariant ? (
                  remainingStock > 0 ? (
                    <p className="m-0 text-sm font-semibold text-emerald-700">In Stock: {remainingStock} available</p>
                  ) : currentMaxStock > 0 ? (
                    <p className="m-0 text-sm font-semibold text-red-700">
                      All available stock is already in your cart
                    </p>
                  ) : (
                    <p className="m-0 text-sm font-semibold text-red-700">
                      Out of Stock for this variant combination
                    </p>
                  )
                ) : (
                  <p className="m-0 text-sm font-semibold text-red-700">Unavailable: This combination is not available</p>
                )
              ) : remainingStock > 0 ? (
                <p className="m-0 text-sm font-semibold text-emerald-700">In Stock: {remainingStock} available</p>
              ) : currentMaxStock > 0 ? (
                <p className="m-0 text-sm font-semibold text-red-700">
                  All available stock is already in your cart
                </p>
              ) : (
                <p className="m-0 text-sm font-semibold text-red-700">Out of Stock</p>
              )}
            </div>
            <p className="mt-1 mb-[18px] text-xs text-slate-500">
              A lovely choice, at a great price.
            </p>
            <button
              type="button"
              className="my-0 flex w-full items-center justify-center gap-2.5 rounded-[10px] border-0 bg-brand-600 px-5 py-[15px] text-[15px] font-bold text-white transition-all duration-200 hover:-translate-y-px hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
              onClick={handleAddToCart}
              disabled={
                hasVariants
                  ? !isSelectionComplete || !selectedVariant || remainingStock === 0
                  : remainingStock === 0
              }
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
              >
                <circle cx="9" cy="21" r="1" />
                <circle cx="20" cy="21" r="1" />
                <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
              </svg>
              {hasVariants
                ? !isSelectionComplete
                  ? `Select ${hasSizes && !selectedSize ? "Size" : ""}${hasSizes && !selectedSize && hasColors && !selectedColor ? " & " : ""}${hasColors && !selectedColor ? "Color" : ""}`
                : !selectedVariant || currentMaxStock === 0
                  ? "Out of Stock"
                : remainingStock === 0
                ? "Limit Reached"
                  : "Add to Cart"
                : currentMaxStock === 0
                ? "Out of Stock"
                : remainingStock === 0
                ? "Limit Reached"
                : "Add to Cart"}
            </button>
            <button
                type="button"
                className={`mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-lg border px-4 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${isCompared ? "border-blue-200 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-700 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"}`}
                aria-pressed={isCompared}
                disabled={typeof comparisonContext?.addToCompare !== "function"}
                onClick={() => comparisonContext.addToCompare(product)}
            >
                {isCompared ? "Added to comparison" : "Add to comparison"}
            </button>
            <div className="mt-3 flex items-center justify-center gap-4">
              <button
                type="button"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-lg text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                aria-label="Decrease quantity"
                onClick={() =>
                  setQuantity((prev) =>
                    Math.max(1, Math.min(prev, quantityToAdd) - 1)
                  )
                }
                disabled={quantityToAdd <= 1}
              >
                -
              </button>

              <span className="min-w-6 text-center font-semibold">{quantityToAdd}</span>

              <button
                type="button"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-lg text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                aria-label="Increase quantity"
                onClick={() =>
                  setQuantity((prev) =>
                    Math.min(remainingStock, Math.min(prev, quantityToAdd) + 1)
                  )
                }
                disabled={
                  !isSelectionComplete ||
                  quantityToAdd >= remainingStock ||
                  remainingStock === 0
                }
              >
                +
              </button>
            </div>
            <p className="mt-3 mb-0 text-center text-[11px] leading-relaxed text-slate-500">
              Easy, secure checkout whenever you're ready.
            </p>
          </div>

          <Link className="mt-5 inline-flex items-center gap-2 text-[13px] font-semibold text-slate-500 transition-colors hover:text-brand-600" to="/products">
            <span className="text-[17px]" aria-hidden="true">←</span> Continue browsing
          </Link>
        </div>
      </section>

      <section className="mt-[54px] border-t border-slate-200 pt-8 min-[761px]:mt-[76px] min-[761px]:pt-[42px]" id="customer-reviews">
        <div className="mb-[22px] flex flex-col items-start justify-between gap-4 min-[761px]:flex-row min-[761px]:items-end min-[761px]:gap-6">
          <div>
            <p className="mb-2.5 text-[11px] leading-6 font-bold uppercase tracking-[0.12em] text-brand-600">A little feedback goes a long way</p>
            <h2 className="m-0 text-[clamp(24px,3vw,30px)] font-bold tracking-[-0.035em] text-slate-900">Customer reviews</h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              {hasRating
                ? `Rated ${displayedAverageRating} out of 5 from ${totalReviews} customer ${totalReviews === 1 ? "review" : "reviews"}.`
                : totalReviews > 0
                  ? `${totalReviews} customer ${totalReviews === 1 ? "review" : "reviews"}.`
                  : "Be the first to share what you think."}
            </p>
          </div>
          <div className="flex w-full items-center justify-between gap-2.5 text-[13px] text-slate-500 min-[481px]:w-auto min-[761px]:justify-start">
            <label htmlFor="rating-filter">Show</label>
            <select
              className="min-w-0 flex-1 rounded-[9px] border border-slate-200 bg-white px-3 py-2.5 text-slate-800 outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-100 min-[481px]:max-w-[210px] min-[761px]:min-w-[132px] min-[761px]:flex-none"
              id="rating-filter"
              value={selectedRating}
              onChange={(e) => setSelectedRating(e.target.value)}
            >
              <option value="All">All ratings</option>
              <option value="5">5 stars</option>
              <option value="4">4 stars</option>
              <option value="3">3 stars</option>
              <option value="2">2 stars</option>
              <option value="1">1 star</option>
            </select>
          </div>
        </div>

        <p className="mb-[14px] text-xs text-slate-500">
          Showing {filteredReviews.length} of {totalReviews} reviews
        </p>
        {reviewFeedback && (
          <p
            id="review-feedback"
            className={`mb-3 text-[13px] font-semibold ${reviewFeedback.type === "error" ? "text-red-700" : "text-green-700"}`}
            data-type={reviewFeedback.type}
            role={reviewFeedback.type === "error" ? "alert" : "status"}
            aria-live={reviewFeedback.type === "error" ? "assertive" : "polite"}
          >
            {reviewFeedback.message}
          </p>
        )}

        <div className="grid items-start gap-6 min-[761px]:grid-cols-[minmax(0,1.2fr)_minmax(280px,0.8fr)]">
          <div className="grid gap-3">
            {filteredReviews.length > 0 ? (
              filteredReviews.map((review) => (
                <article className="m-0 rounded-[14px] border border-slate-200 bg-white p-4 sm:p-5" key={review.id}>
                  <div className="flex justify-between gap-4">
                    <div>
                      <h3 className="m-0 text-sm text-slate-900">{review.name}</h3>
                      <p className="mt-[5px] mb-0 text-[11px] text-slate-500">{review.date}</p>
                    </div>
                    <span
                      className="shrink-0 text-[13px] tracking-wide text-amber-500"
                      aria-label={`${review.rating} out of 5 stars`}
                    >
                      {"★".repeat(review.rating)}
                      <span className="text-slate-500">
                        {"★".repeat(5 - review.rating)}
                      </span>
                    </span>
                  </div>
                  <p className="mt-3.5 mb-0 text-sm leading-[1.65] text-slate-500">{review.comment}</p>
                </article>
              ))
            ) : (
              <div className="rounded-[14px] border border-dashed border-slate-300 p-[30px_20px] text-center text-slate-500">
                <span className="mb-2 block text-[22px] text-brand-600" aria-hidden="true">✦</span>
                <p className="m-0 text-[13px]">
                  {totalReviews > 0
                    ? "No reviews match this rating yet."
                    : "No reviews yet. Your thoughts could be the first."}
                </p>
              </div>
            )}
          </div>
          {user ? (
            hasReviewed ? (
              <p>You have already reviewed this product.</p>
            ) :
              (<form className="grid gap-2.5 rounded-2xl border border-slate-200 bg-blue-50/60 p-4 sm:p-[22px]" onSubmit={handleReviewSubmit}>
                <h3 className="m-0 text-[17px] text-slate-900">Share your thoughts</h3>
                <p className="-mt-1 mb-[7px] text-xs leading-relaxed text-slate-500">Your feedback helps others find something they’ll love.</p>



                <label className="mt-[3px] text-xs font-semibold text-slate-600" htmlFor="review-rating">Your rating</label>
                <select
                  className="w-full rounded-[9px] border border-slate-200 bg-white px-3 py-[11px] text-[13px] text-slate-800 outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
                  id="review-rating"
                  name="rating"
                  value={newReview.rating}
                  onChange={handleReviewChange}
                  required
                  aria-describedby={reviewFeedback ? "review-feedback" : undefined}
                  aria-invalid={reviewFeedback?.type === "error"}
                >
                  <option value="5">5 - Excellent</option>
                  <option value="4">4 - Good</option>
                  <option value="3">3 - Average</option>
                  <option value="2">2 - Poor</option>
                  <option value="1">1 - Very poor</option>
                </select>

                <label className="mt-[3px] text-xs font-semibold text-slate-600" htmlFor="review-comment">Your review</label>
                <textarea
                  className="min-h-[116px] w-full resize-y rounded-[9px] border border-slate-200 bg-white px-3 py-[11px] text-[13px] text-slate-800 outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
                  id="review-comment"
                  name="comment"
                  placeholder="What did you think about it?"
                  value={newReview.comment}
                  onChange={handleReviewChange}
                  required
                  aria-describedby={reviewFeedback ? "review-feedback" : undefined}
                  aria-invalid={reviewFeedback?.type === "error"}
                />

                <button className="mt-1.5 rounded-[9px] border-0 bg-slate-900 px-4 py-3 text-[13px] font-semibold text-white transition-colors hover:bg-slate-700" type="submit">Post review</button>
              </form>
              )
          ) : (
            <p>
              Please <Link to="/login" state={{ from: `/products/${id}` }}>
                log in
              </Link> to write a review.
            </p>
          )}

        </div>
      </section>

      <section className="mt-8 rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_8px_24px_rgba(15,23,42,0.05)] sm:p-8">
        <h2 className="mb-5 text-2xl font-bold text-slate-900">Customer Questions & Answers</h2>
        {questionFeedback && (
          <p
            id="question-feedback"
            className={`mb-3 text-[13px] font-semibold ${questionFeedback.type === "error" ? "text-red-700" : "text-green-700"}`}
            data-type={questionFeedback.type}
            role={questionFeedback.type === "error" ? "alert" : "status"}
            aria-live={
              questionFeedback.type === "error" ? "assertive" : "polite"
            }
          >
            {questionFeedback.message}
          </p>
        )}

        <form className="mb-6 grid max-w-2xl gap-3" onSubmit={handleQuestionSubmit}>
          {user ? (
            <>
              <label className="text-xs font-semibold text-slate-600" htmlFor="product-question">Your question</label>
              <textarea
                className="min-h-28 resize-y rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                id="product-question"
                name="question"
                value={newQuestion}
                onChange={(e) => {
                  questionSubmissionLockRef.current = false;
                  setQuestionFeedback(null);
                  setNewQuestion(e.target.value);
                }}
                placeholder="Ask a question about this product..."
                required
                aria-describedby={
                  questionFeedback ? "question-feedback" : undefined
                }
                aria-invalid={questionFeedback?.type === "error"}
              />

              <button className="inline-flex h-12 items-center justify-center rounded-xl border-0 bg-brand-600 px-5 font-bold text-white shadow-lg shadow-blue-600/20 transition hover:bg-brand-700" type="submit">Submit Question</button>
            </>
          ) : (
            <p>
              Please <Link to="/login" state={{ from: `/products/${id}` }}>
                log in
              </Link> to ask a question.
            </p>
          )}
        </form>

        {productQuestions.length === 0 ? (
          <p className="text-slate-500">No questions yet. Be the first to ask!</p>
        ) : (
          productQuestions.map((question) => (
            <div key={question.id} className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-5">
              <p className="text-sm text-slate-700">
                <strong>{question.userName} asked about {product.name}:</strong>              </p>
              <p className="text-slate-700">{question.question}</p>
              <small className="text-xs text-slate-500">{question.date}</small>

              {question.answer ? (
                <div className="mt-4 border-t border-slate-200 pt-4 text-slate-700">
                  <strong className="text-slate-900">Admin answer:</strong>
                  <p>{question.answer}</p>
                </div>
              ) : (
                <p>Waiting for an answer...</p>
              )}
            </div>
          ))
        )}
      </section>

      <section className="mt-8 rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_8px_24px_rgba(15,23,42,0.05)] sm:p-8">
        <h2 className="mb-5 text-2xl font-bold text-slate-900">You May Also Like</h2>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {relatedProducts.slice(0, 4).map((item) => (
            <Link
              to={`/products/${item.id}`}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 text-slate-800 transition hover:-translate-y-1 hover:shadow-lg"
              key={item.id}
            >
              <div className="product-image-surface mb-3 flex h-40 w-full items-center justify-center overflow-hidden rounded-xl p-2">
                <ProductImage className="h-full w-full object-contain" src={item.image} alt={item.name} />
              </div>

              <h3 className="m-0 text-base font-semibold">{item.name}</h3>

              <p className="mb-0 font-bold text-brand-600">{formatStoreCurrency(item.price, settings)}</p>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}

export default ProductDetails;
