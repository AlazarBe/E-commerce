import { useState, useEffect, useCallback, useRef } from "react";
import { CartContext } from "./cartContext";
import {
  readArrayFromStorage,
} from "../utils/storageUtils";
import useStorageSync from "../hooks/useStorageSync";

function CartProvider({ children }) {
  const [initialCart] = useState(() => {
    const read = readArrayFromStorage("cart", []);
    const records = read.value.filter(
      (item) =>
        item &&
        typeof item === "object" &&
        !Array.isArray(item) &&
        item.id != null
    );
    const hasInvalidRecords = records.length !== read.value.length;
    return {
      status: hasInvalidRecords ? "invalid" : read.status,
      raw: read.raw,
      value: records.map((item) => ({
        ...item,
        cartItemId:
          item.cartItemId ||
          (item.selectedVariant
            ? `${item.id}-${item.selectedVariant.id}`
            : String(item.id)),
      })),
    };
  });
  const [cart, setCart] = useState(initialCart.value);
  const cartRef = useRef(cart);
  useStorageSync({
    key: "cart",
    value: cart,
    setValue: setCart,
    initialSnapshot: initialCart,
    fallback: [],
    normalize: (storedCart) => {
      if (
        !Array.isArray(storedCart) ||
        storedCart.some(
          (item) =>
            !item ||
            typeof item !== "object" ||
            Array.isArray(item) ||
            item.id == null
        )
      ) {
        throw new TypeError("Stored cart data is not a valid cart list.");
      }
      return storedCart.map((item) => ({
        ...item,
        cartItemId:
          item.cartItemId ||
          (item.selectedVariant
            ? `${item.id}-${item.selectedVariant.id}`
            : String(item.id)),
      }));
    },
    onRemoteState: (nextCart) => {
      cartRef.current = nextCart;
    },
  });

  const addToCart = useCallback(
    (product, quantity = 1, selectedVariant = null, options = {}) => {
      const suppressAlert = Boolean(options?.suppressAlert);
      const notify = (msg) => {
        if (!suppressAlert && typeof alert === "function") {
          alert(msg);
        }
      };

      if (!product || product.id == null) {
        const message = "This product is unavailable.";
        notify(message);
        return { success: false, message };
      }

      const variant = selectedVariant || product.selectedVariant || null;
      const hasVariants =
        Array.isArray(product.variants) && product.variants.length > 0;

      // Prevent adding products with variants if none was selected
      if (hasVariants && !variant) {
        const message =
          "Please select product options (e.g. Size / Color) before adding to cart!";
        notify(message);
        return { success: false, message };
      }

      // Ensure selected variant exists on the product when variants are configured
      let resolvedVariant = variant;
      if (hasVariants && variant) {
        const matchedVariant = product.variants.find(
          (v) => String(v.id) === String(variant.id)
        );
        if (!matchedVariant) {
          const message = "The selected product option is no longer available.";
          notify(message);
          return { success: false, message };
        }
        resolvedVariant = matchedVariant;
      }

      const maxStock = resolvedVariant
        ? Number(resolvedVariant.stock)
        : Number(product.stock);
      if (!Number.isFinite(maxStock) || maxStock <= 0) {
        const message = "This item is currently out of stock!";
        notify(message);
        return { success: false, message };
      }

      const cartItemId =
        resolvedVariant && resolvedVariant.id
          ? `${product.id}-${resolvedVariant.id}`
          : String(product.id);

      const parsedQty = Math.max(1, parseInt(quantity, 10) || 1);
      const currentCart = Array.isArray(cartRef.current) ? cartRef.current : [];

      const existingItem = currentCart.find((item) => {
        const itemKey =
          item.cartItemId ||
          (item.selectedVariant
            ? `${item.id}-${item.selectedVariant.id}`
            : String(item.id));
        return itemKey === cartItemId;
      });

      const currentQuantity = existingItem ? existingItem.quantity : 0;

      if (currentQuantity + parsedQty > maxStock) {
        const message = `Not enough stock available! You already have ${currentQuantity} in your cart, and only ${maxStock} are available.`;
        notify(message);
        return { success: false, message };
      }

      const normalizedVariant = resolvedVariant
        ? {
            id: resolvedVariant.id,
            size: resolvedVariant.size || null,
            color: resolvedVariant.color || null,
            stock: maxStock,
          }
        : null;

      let nextCart;
      if (existingItem) {
        nextCart = currentCart.map((item) => {
          const itemKey =
            item.cartItemId ||
            (item.selectedVariant
              ? `${item.id}-${item.selectedVariant.id}`
              : String(item.id));
          return itemKey === cartItemId
            ? {
                ...item,
                name: product.name ?? item.name,
                price: product.price ?? item.price,
                image: product.image ?? item.image,
                category: product.category ?? item.category,
                selectedVariant: normalizedVariant ?? item.selectedVariant,
                stock: maxStock,
                quantity: item.quantity + parsedQty,
              }
            : item;
        });
      } else {
        const newCartItem = {
          ...product,
          cartItemId,
          selectedVariant: normalizedVariant,
          variantId: resolvedVariant?.id || null,
          size: resolvedVariant?.size || null,
          color: resolvedVariant?.color || null,
          stock: maxStock,
          quantity: parsedQty,
        };
        nextCart = [...currentCart, newCartItem];
      }

      cartRef.current = nextCart;
      setCart(nextCart);
      return { success: true, cartItemId };
    },
    []
  );

  const removeFromCart = useCallback((identifier) => {
    setCart((prevCart) =>
      prevCart.filter((item) => {
        const itemKey =
          item.cartItemId ||
          (item.selectedVariant
            ? `${item.id}-${item.selectedVariant.id}`
            : String(item.id));
        if (itemKey === String(identifier)) return false;
        // Backwards compatibility for non-variant legacy items
        if (!item.selectedVariant && String(item.id) === String(identifier)) return false;
        return true;
      })
    );
  }, []);

  const increaseQuantity = useCallback((identifier) => {
    setCart((prevCart) =>
      prevCart.map((item) => {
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
          if (!Number.isFinite(maxStock) || maxStock <= 0 || item.quantity >= maxStock) {
            const safeMax = Number.isFinite(maxStock) && maxStock > 0 ? maxStock : 0;
            alert(`Maximum stock reached for this item (${safeMax} units)!`);
            return item;
          }

          return {
            ...item,
            quantity: item.quantity + 1,
          };
        }

        return item;
      })
    );
  }, []);

  const decreaseQuantity = useCallback((identifier) => {
    setCart((prevCart) =>
      prevCart.map((item) => {
        const itemKey =
          item.cartItemId ||
          (item.selectedVariant
            ? `${item.id}-${item.selectedVariant.id}`
            : String(item.id));
        const isMatch =
          itemKey === String(identifier) ||
          (!item.selectedVariant && String(item.id) === String(identifier));

        if (isMatch && item.quantity > 1) {
          return {
            ...item,
            quantity: item.quantity - 1,
          };
        }

        return item;
      })
    );
  }, []);

  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);

  return (
    <CartContext.Provider
      value={{
        cart,
        setCart,
        addToCart,
        removeFromCart,
        increaseQuantity,
        decreaseQuantity,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export default CartProvider;
