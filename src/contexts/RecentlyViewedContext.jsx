import { useState, useCallback, useContext, useMemo } from "react";
import { RecentlyViewedContext } from "./recentlyViewedContext";
import { ProductContext } from "./productContext";
import {
  readArrayFromStorage,
} from "../utils/storageUtils";
import useStorageSync from "../hooks/useStorageSync";

function RecentlyViewedProvider({ children }) {
  const { products } = useContext(ProductContext)
  const [initialRecentlyViewed] = useState(() => {
    const read = readArrayFromStorage("recentlyViewed", []);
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
  const [recentlyViewed, setRecentlyViewed] = useState(
    initialRecentlyViewed.value
  );

  const activeRecentlyViewed = useMemo(() => {
    const productsById = new Map(
      (Array.isArray(products) ? products : [])
        .filter((product) => product && product.id != null)
        .map((product) => [product.id, product])
    );

    return recentlyViewed.flatMap((item) => {
      if (!item || item.id == null) return [];
      const product = productsById.get(item.id);
      return product ? [product] : [];
    });
  }, [products, recentlyViewed]);

  useStorageSync({
    key: "recentlyViewed",
    value: recentlyViewed,
    setValue: setRecentlyViewed,
    initialSnapshot: initialRecentlyViewed,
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
        throw new TypeError("Stored recently viewed data is not a valid product list.");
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
  const addToRecentlyViewed = useCallback((product) => {
    setRecentlyViewed((prevProducts) => {
      const updateProducts = [
        product,
        ...prevProducts.filter((item) => item.id !== product.id),
      ];
      return updateProducts.slice(0, 8);
    });
  }, []);

  const removeFromRecentlyViewed = useCallback((productId) => {
    setRecentlyViewed((prevProducts) =>
      prevProducts.filter((item) => item.id !== productId)
    );
  }, []);

  const clearRecentlyViewed = useCallback(() => {
    setRecentlyViewed([]);
  }, []);

  return (
    <RecentlyViewedContext.Provider
      value={{
        recentlyViewed: activeRecentlyViewed,
        addToRecentlyViewed,
        removeFromRecentlyViewed,
        clearRecentlyViewed,
      }}
    >
      {children}
    </RecentlyViewedContext.Provider>
  );
}

export default RecentlyViewedProvider;
