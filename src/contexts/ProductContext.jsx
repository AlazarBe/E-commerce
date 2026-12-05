import { useState, useCallback, useRef } from "react";
import { ProductContext } from "./productContext";
import productsData from "../data/products";
import { computeProductStock } from "../utils/variantUtils";
import {
    applyAtomicOrderStockDeduction,
    applyOrderStockRestoration,
} from "../utils/checkoutUtils";
import {
    readArrayFromStorage,
} from "../utils/storageUtils";
import useStorageSync from "../hooks/useStorageSync";

function ProductProvider({ children }) {
    const [initialProducts] = useState(() => {
        const read = readArrayFromStorage("products", productsData);
        const records = read.value.filter(
            (product) =>
                product &&
                typeof product === "object" &&
                !Array.isArray(product) &&
                product.id != null
        );
        const hasInvalidRecords = records.length !== read.value.length;
        const safeRecords =
            hasInvalidRecords && records.length === 0 && read.value.length > 0
                ? productsData
                : records;
        const normalizedProducts = safeRecords.map((product) => {
            if (Array.isArray(product.variants) && product.variants.length > 0) {
                return { ...product, stock: computeProductStock(product) };
            }
            return product;
        });

        return {
            status: hasInvalidRecords ? "invalid" : read.status,
            value: normalizedProducts,
            raw: read.raw,
        };
    });
    const [products, setProductsState] = useState(initialProducts.value);
    const productsRef = useRef(products);

    const [initialStockMovements] = useState(() => {
        const read = readArrayFromStorage("stockMovements", []);
        const records = read.value.filter(
            (movement) =>
                movement &&
                typeof movement === "object" &&
                !Array.isArray(movement)
        );
        return {
            status: records.length === read.value.length ? read.status : "invalid",
            value: records,
            raw: read.raw,
        };
    });
    const [stockMovements, setStockMovements] = useState(
        initialStockMovements.value
    );

    useStorageSync({
        key: "products",
        value: products,
        setValue: setProductsState,
        initialSnapshot: initialProducts,
        fallback: productsData,
        normalize: (storedProducts) => {
            if (
                !Array.isArray(storedProducts) ||
                storedProducts.some(
                    (product) =>
                        !product ||
                        typeof product !== "object" ||
                        Array.isArray(product) ||
                        product.id == null
                )
            ) {
                throw new TypeError("Stored product data is not a valid product list.");
            }
            return storedProducts.map((product) =>
                Array.isArray(product.variants) && product.variants.length > 0
                    ? { ...product, stock: computeProductStock(product) }
                    : product
            );
        },
        onRemoteState: (nextProducts) => {
            productsRef.current = nextProducts;
        },
        getCurrentValue: () => productsRef.current,
    });
    useStorageSync({
        key: "stockMovements",
        value: stockMovements,
        setValue: setStockMovements,
        initialSnapshot: initialStockMovements,
        fallback: [],
        normalize: (storedMovements) => {
            if (
                !Array.isArray(storedMovements) ||
                storedMovements.some(
                    (movement) =>
                        !movement ||
                        typeof movement !== "object" ||
                        Array.isArray(movement)
                )
            ) {
                throw new TypeError("Stored stock movements are not a valid list.");
            }
            return storedMovements;
        },
    });

    const setProducts = useCallback((updater) => {
        const nextProducts =
            typeof updater === "function" ? updater(productsRef.current) : updater;
        productsRef.current = nextProducts;
        setProductsState(nextProducts);
    }, []);

    const addStockMovement = useCallback((movement) => {
        if (!movement) return;
        setStockMovements((prev) => [movement, ...prev]);
    }, []);

    // Deduct stock atomically when an order is placed (pure state updates; movements added separately)
    const deductStockForOrder = useCallback((orderItems) => {
        const result = applyAtomicOrderStockDeduction(productsRef.current, orderItems);
        if (!result.success) {
            return result;
        }

        productsRef.current = result.updatedProducts;
        setProductsState(result.updatedProducts);
        result.movements.forEach((movement) => addStockMovement(movement));

        return result;
    }, [addStockMovement]);

    // Restore stock when an order is cancelled (pure state updates; movements added separately)
    const restoreStockForOrder = useCallback((orderItems) => {
        const result = applyOrderStockRestoration(productsRef.current, orderItems);
        if (!result.success) return result;

        if (result.changed) {
            productsRef.current = result.updatedProducts;
            setProductsState(result.updatedProducts);
            result.movements.forEach((movement) => addStockMovement(movement));
        }
        return result;
    }, [addStockMovement]);

    return (
        <ProductContext.Provider
            value={{
                products,
                setProducts,
                stockMovements,
                addStockMovement,
                deductStockForOrder,
                restoreStockForOrder,
                computeProductStock,
            }}
        >
            {children}
        </ProductContext.Provider>
    );
}

export default ProductProvider;
