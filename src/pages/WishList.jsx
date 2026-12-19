import { useContext } from "react";
import { WishListContext } from "../contexts/wishListContext";
import { CartContext } from "../contexts/cartContext";
import { ProductContext } from "../contexts/productContext";
import { StoreSettingsContext } from "../contexts/storeSettingsContext";
import { Link } from "react-router-dom";
import {
  computeProductStock,
  hasProductVariants,
} from "../utils/variantUtils";
import ProductImage from "../components/ProductImage";
import { formatStoreCurrency } from "../utils/storeSettingsUtils";

function WishList() {
  const { wishList, removeFromWishList } = useContext(WishListContext);
  const { addToCart } = useContext(CartContext);
  const { products } = useContext(ProductContext);
  const { settings } = useContext(StoreSettingsContext);
  return (
    <main className="mx-auto min-h-[60vh] w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <header className="mb-6 flex flex-col items-start gap-4 min-[601px]:mb-8 min-[601px]:flex-row min-[601px]:items-end min-[601px]:justify-between min-[601px]:gap-6">
        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.13em] text-primary">
            Saved for later
          </p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-text-primary sm:text-4xl">
            My Wishlist
          </h1>
          <p className="mt-2 text-[15px] leading-relaxed text-text-secondary">
            Keep the things you love in one place.
          </p>
        </div>
        {wishList.length > 0 && (
          <span className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-2 text-[13px] font-semibold text-slate-600">
            {wishList.length} {wishList.length === 1 ? "item" : "items"}
          </span>
        )}
      </header>

      {wishList.length === 0 ? (
        <section
          className="mt-8 flex min-h-[310px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-gradient-to-b from-blue-50/60 to-white px-5 py-8 text-center sm:min-h-[350px] sm:px-6 sm:py-11"
          aria-labelledby="empty-wishlist-title"
        >
          <span
            className="mb-[18px] grid h-16 w-16 place-items-center rounded-full border border-rose-100 bg-rose-50 text-4xl leading-none text-rose-600"
            aria-hidden="true"
          >
            ♡
          </span>
          <h2
            id="empty-wishlist-title"
            className="m-0 text-2xl font-black tracking-tight text-text-primary"
          >
            Nothing saved just yet
          </h2>
          <p className="mx-auto mt-2 mb-[22px] max-w-[390px] text-sm leading-[1.65] text-text-secondary">
            Browse the collection and tap the heart on anything you’d like to
            keep close.
          </p>
          <Link
            to="/products"
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-white no-underline transition hover:-translate-y-0.5 hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Explore products
          </Link>
        </section>
      ) : (
        <section
          className="mt-8 grid grid-cols-[repeat(auto-fill,minmax(min(100%,220px),1fr))] gap-4 min-[601px]:grid-cols-[repeat(auto-fill,minmax(min(100%,250px),1fr))] min-[601px]:gap-5"
          aria-labelledby="wishlist-grid-heading"
        >
          <h2 id="wishlist-grid-heading" className="sr-only">
            Saved products
          </h2>
          {wishList.map((savedProduct) => {
            const liveProduct = (Array.isArray(products) ? products : []).find(
              (item) => String(item.id) === String(savedProduct.id)
            );
            const displayProduct = liveProduct || savedProduct;
            const availableStock = computeProductStock(liveProduct);
            const hasVariants = hasProductVariants(liveProduct);

            return (
              <article
                className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card transition duration-200 hover:-translate-y-1 hover:border-brand-200 hover:shadow-card-hover"
                key={String(savedProduct.id)}
              >
                {liveProduct ? (
                  <Link
                    className="product-image-surface block h-[200px] overflow-hidden bg-slate-100 min-[601px]:h-[230px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    to={`/products/${liveProduct.id}`}
                  >
                    <ProductImage
                      src={liveProduct.image}
                      alt={liveProduct.name}
                      className="block h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.035]"
                    />
                  </Link>
                ) : (
                  <div className="product-image-surface block h-[200px] overflow-hidden bg-slate-100 min-[601px]:h-[230px]">
                    <ProductImage
                      src={displayProduct.image}
                      alt={displayProduct.name || "Unavailable product"}
                      className="block h-full w-full object-cover"
                    />
                  </div>
                )}
                <div className="flex min-h-[190px] flex-col items-start p-[18px]">
                  {liveProduct ? (
                    <Link
                      className="text-inherit no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      to={`/products/${liveProduct.id}`}
                    >
                      <h3 className="m-0 text-base font-bold leading-snug text-text-primary transition-colors hover:text-primary">
                        {liveProduct.name}
                      </h3>
                    </Link>
                  ) : (
                    <h3 className="m-0 text-base font-bold leading-snug text-text-primary">
                      {displayProduct.name || "Unavailable product"}
                    </h3>
                  )}
                  {liveProduct ? (
                    <>
                      <p className="mt-1.5 text-xs text-text-secondary">
                        {liveProduct.category}
                      </p>
                      <p className="mt-4 mb-5 text-xl font-bold tracking-tight text-text-primary">
                        {formatStoreCurrency(liveProduct.price, settings)}
                      </p>
                    </>
                  ) : (
                    <p className="mt-1.5 text-xs text-text-secondary">
                      Product unavailable
                    </p>
                  )}

                  <div className="mt-auto flex w-full gap-2">
                    {!liveProduct ? (
                      <button
                        type="button"
                        className="flex-1 rounded-lg border border-slate-200 bg-slate-200 px-3.5 py-2.5 text-[13px] font-semibold text-slate-700 opacity-100"
                        disabled
                      >
                        Unavailable
                      </button>
                    ) : hasVariants ? (
                      <Link
                        to={`/products/${liveProduct.id}`}
                        className="inline-flex min-h-[42px] flex-1 items-center justify-center rounded-lg border border-primary bg-primary px-3.5 py-2.5 text-[13px] font-semibold text-white no-underline transition hover:-translate-y-0.5 hover:border-primary-hover hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        View Options
                      </Link>
                    ) : (
                      <button
                        type="button"
                        className="flex-1 rounded-lg border border-primary bg-primary px-3.5 py-2.5 text-[13px] font-semibold text-white transition hover:-translate-y-0.5 hover:border-primary-hover hover:bg-primary-hover disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-200 disabled:text-slate-700 disabled:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                        disabled={availableStock <= 0}
                        onClick={() => {
                          const currentLiveProduct = (
                            Array.isArray(products) ? products : []
                          ).find(
                            (item) =>
                              String(item.id) === String(liveProduct.id)
                          );
                          if (
                            !currentLiveProduct ||
                            hasProductVariants(currentLiveProduct) ||
                            computeProductStock(currentLiveProduct) <= 0
                          ) {
                            return;
                          }
                          addToCart(currentLiveProduct);
                        }}
                      >
                        {availableStock > 0 ? "Add to Cart" : "Out of Stock"}
                      </button>
                    )}
                    <button
                      type="button"
                      className="rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-600 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      aria-label={`Remove ${displayProduct.name || "product"} from wishlist`}
                      onClick={() =>
                        removeFromWishList(liveProduct?.id ?? savedProduct.id)
                      }
                    >
                      Remove
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </main>
  );
}

export default WishList;
