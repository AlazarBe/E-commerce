import { useState, useContext, useMemo } from "react";
import { WishListContext } from "./wishListContext";
import { ProductContext } from "./productContext";
import {
  readArrayFromStorage,
} from "../utils/storageUtils";
import useStorageSync from "../hooks/useStorageSync";
function WishListProvider({ children }) {
  const { products } = useContext(ProductContext)
  const [initialWishList] = useState(() => {
    const read = readArrayFromStorage("wishList", []);
    const records = read.value.filter(
      (item) =>
        item &&
        typeof item === "object" &&
        !Array.isArray(item) &&
        item.id != null
    );
    return {
      status: records.length === read.value.length ? read.status : "invalid",
      value: records,
      raw: read.raw,
    };
  });
  const [wishList, setWishList] = useState(initialWishList.value);

  const activeWishList = useMemo(() => {
    const productsById = new Map(
      (Array.isArray(products) ? products : [])
        .filter((product) => product && product.id != null)
        .map((product) => [product.id, product])
    );

    return wishList.flatMap((item) => {
      if (!item || item.id == null) return [];
      const product = productsById.get(item.id);
      return product ? [product] : [];
    });
  }, [products, wishList]);

  useStorageSync({
    key: "wishList",
    value: wishList,
    setValue: setWishList,
    initialSnapshot: initialWishList,
    fallback: [],
    normalize: (storedList) => {
      if (
        !Array.isArray(storedList) ||
        storedList.some(
          (item) =>
            !item ||
            typeof item !== "object" ||
            Array.isArray(item) ||
            item.id == null
        )
      ) {
        throw new TypeError("Stored wishlist data is not a valid product list.");
      }
      return storedList;
    },
    serialize: (items) => {
      const currentProductsById = new Map(
        (Array.isArray(products) ? products : [])
          .filter((product) => product && product.id != null)
          .map((product) => [product.id, product])
      );
      return JSON.stringify(
        items.flatMap((item) => {
          const product = currentProductsById.get(item.id);
          return product ? [product] : [];
        })
      );
    },
  });

  const addToWishList = (product) => {
    setWishList((prevWishList) => {
      const alreadyExist = prevWishList.some((item) => item.id === product.id);
      if (alreadyExist) {
        return prevWishList;
      }

      return [...prevWishList, product];
    });
  };

  const removeFromWishList = (productid) => {
    setWishList((prevWishList) =>
      prevWishList.filter((item) => item.id !== productid),
    );
  };

  const isInWishList = (productId) => {
    return activeWishList.some((item) => item.id === productId);
  };
  return (
    <WishListContext.Provider
      value={{
        wishList: activeWishList,
        setWishList,
        addToWishList,
        removeFromWishList,
        isInWishList,
      }}
    >
      {children}
    </WishListContext.Provider>
  );
}

export default WishListProvider;
