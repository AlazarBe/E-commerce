import { useState, useContext, useMemo, useCallback } from "react";
import { ComparisonContext } from "./comparisonContext";
import { ProductContext } from "./productContext";
import {
  readArrayFromStorage,
} from "../utils/storageUtils";
import useStorageSync from "../hooks/useStorageSync";

function ComparisonProvider({ children }) {
  const { products } = useContext(ProductContext);
  const [initialCompareList] = useState(() => {
    const read = readArrayFromStorage("compareList", []);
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
  const [compareList, setCompareList] = useState(initialCompareList.value);
  useStorageSync({
    key: "compareList",
    value: compareList,
    setValue: setCompareList,
    initialSnapshot: initialCompareList,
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
        throw new TypeError("Stored comparison data is not a valid product list.");
      }
      return storedList;
    },
  });

  const activeCompareList = useMemo(() => {
    const safeProducts = Array.isArray(products) ? products : [];
    const productsById = new Map();
    for (const product of safeProducts) {
      if (product && product.id != null) {
        productsById.set(String(product.id), product);
      }
    }

    const seen = new Set();
    const hydrated = [];
    for (const item of compareList) {
      if (!item || item.id == null) continue;
      const key = String(item.id);
      if (seen.has(key)) continue;
      const liveProduct = productsById.get(key);
      if (liveProduct) {
        seen.add(key);
        hydrated.push(liveProduct);
      }
      if (hydrated.length >= 3) break;
    }

    return hydrated;
  }, [compareList, products]);

  const addToCompare = useCallback(
    (product) => {
      if (!product || product.id == null) return;
      const safeProducts = Array.isArray(products) ? products : [];
      const liveIdSet = new Set(
        safeProducts.filter((p) => p && p.id != null).map((p) => String(p.id))
      );
      const targetKey = String(product.id);

      setCompareList((prevList) => {
        const activePrev = prevList.filter(
          (item) => item && item.id != null && liveIdSet.has(String(item.id))
        );
        const alreadyExists = activePrev.some(
          (item) => String(item.id) === targetKey
        );

        if (alreadyExists) return activePrev;

        if (activePrev.length >= 3) {
          if (typeof alert === "function") {
            alert("You can compare a maximum of 3 products.");
          }
          return activePrev;
        }

        return [...activePrev, product];
      });
    },
    [products]
  );

  const removeFromCompare = useCallback((productId) => {
    if (productId == null) return;
    const targetKey = String(productId);
    setCompareList((prevList) =>
      prevList.filter((item) => item && item.id != null && String(item.id) !== targetKey)
    );
  }, []);

  const isInCompare = useCallback(
    (productId) => {
      if (productId == null) return false;
      const targetKey = String(productId);
      return activeCompareList.some((item) => String(item.id) === targetKey);
    },
    [activeCompareList]
  );

  const clearCompare = useCallback(() => {
    setCompareList([]);
  }, []);

  return (
    <ComparisonContext.Provider
      value={{
        compareList: activeCompareList,
        addToCompare,
        removeFromCompare,
        isInCompare,
        clearCompare,
      }}
    >
      {children}
    </ComparisonContext.Provider>
  );
}

export default ComparisonProvider;
