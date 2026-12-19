import { useState, useMemo, useContext, useRef } from "react";
import {
    ADMIN_ACTION_BUTTON_CLASSES,
    ADMIN_ACTION_DELETE_CLASSES,
    ADMIN_ACTION_VIEW_CLASSES,
    ADMIN_CLEAR_FILTERS_BUTTON_CLASSES,
    ADMIN_CLEAR_SEARCH_BUTTON_CLASSES,
    ADMIN_CLOSE_BUTTON_CLASSES,
    ADMIN_RESET_BUTTON_CLASSES,
    ADMIN_PRIMARY_BUTTON_CLASSES,
    ADMIN_SECONDARY_BUTTON_CLASSES,
    ADMIN_TOGGLE_BUTTON_CLASSES,
} from "./adminButtonClasses";
import { Link } from "react-router-dom";
import productsData from "../data/products";
import { ProductContext } from "../contexts/productContext";
import { AuthContext } from "../contexts/authContext";
import { StoreSettingsContext } from "../contexts/storeSettingsContext";
import {
    computeProductStock,
    DEFAULT_PRODUCT_IMAGE,
    hasProductVariants,
    isValidNonNegativeWholeStock,
    validateVariantStocks,
} from "../utils/variantUtils";
import ProductImage from "../components/ProductImage";
import {
    deleteProductImageIfUnreferenced,
    isStoredImageRef,
    processProductImageFile,
    saveProductImage,
} from "../utils/imageStorageUtils";
import {
    planBulkProductEdit,
    planInventoryCsvImport,
} from "../utils/inventoryUtils";
import {
    DEFAULT_STORE_SETTINGS,
    formatStoreCurrency,
    normalizeStoreSettings,
} from "../utils/storeSettingsUtils";
import {
    ACTIVITY_ACTIONS,
    ACTIVITY_ENTITY_TYPES,
    logActivity,
} from "../utils/activityLogUtils";
import ProductVariantEditor from "./ProductVariantEditor";

const EMPTY_PRODUCT_FORM = {
    name: "",
    price: "",
    category: "",
    image: "",
    stock: "",
};
const ADMIN_FORM_GRID_CLASSES =
    "grid grid-cols-1 gap-5 [&_.form-group]:flex [&_.form-group]:flex-col [&_.form-group]:gap-2 [&_.form-group_label]:text-[13px] [&_.form-group_label]:font-bold [&_.form-group_label]:text-gray-700 [&_.form-group_input]:box-border [&_.form-group_input]:w-full [&_.form-group_input]:rounded-[10px] [&_.form-group_input]:border-[1.5px] [&_.form-group_input]:border-gray-300 [&_.form-group_input]:bg-white [&_.form-group_input]:px-[14px] [&_.form-group_input]:py-[11px] [&_.form-group_input]:text-sm [&_.form-group_input]:text-gray-900 [&_.form-group_input]:transition-all [&_.form-group_input:hover]:border-gray-400 [&_.form-group_input:focus]:border-blue-600 [&_.form-group_input:focus]:outline-none [&_.form-group_input:focus]:shadow-[0_0_0_3px_rgba(37,99,235,0.15)] [&_.form-group-full]:col-span-1 [&_.input-prefix]:pointer-events-none [&_.input-prefix]:absolute [&_.input-prefix]:left-3 [&_.input-prefix]:text-[13px] [&_.input-prefix]:font-bold [&_.input-prefix]:text-gray-500 [&_.input-with-affix]:relative [&_.input-with-affix]:flex [&_.input-with-affix]:items-center [&_.input-with-affix_input]:pl-[50px] min-[901px]:grid-cols-2 min-[901px]:[&_.form-group-full]:col-span-2";

function parseValidProductPrice(rawPrice) {
    if (rawPrice === null || rawPrice === undefined || typeof rawPrice === "boolean") {
        return { valid: false, value: null };
    }

    const normalized = typeof rawPrice === "string" ? rawPrice.trim() : rawPrice;
    if (normalized === "" || (typeof normalized !== "string" && typeof normalized !== "number")) {
        return { valid: false, value: null };
    }

    const parsed = Number(normalized);
    if (!Number.isFinite(parsed) || parsed < 0) {
        return { valid: false, value: null };
    }

    return {
        valid: true,
        value: parsed === 0 ? 0 : parsed,
    };
}

function AdminProducts() {
    const { user: currentUser } = useContext(AuthContext);
    const storeSettingsContext = useContext(StoreSettingsContext);
    const settings = normalizeStoreSettings(
        storeSettingsContext?.settings || DEFAULT_STORE_SETTINGS
    );
    const currencySymbol = settings.currencySymbol;
    const currencyCode = settings.currencyCode;
    const {
        products: productList = [],
        setProducts: setProductList,
        addStockMovement,
    } = useContext(ProductContext);
    const importFileRef = useRef(null);
    const imageFileInputRef = useRef(null);

    const [newProduct, setNewProduct] = useState(EMPTY_PRODUCT_FORM);
    const [editingProductId, setEditingProductId] = useState(null);
    const [pendingUploadedImage, setPendingUploadedImage] = useState(null);
    const [imageUploadError, setImageUploadError] = useState("");
    const [isProcessingImage, setIsProcessingImage] = useState(false);
    const [isSavingProduct, setIsSavingProduct] = useState(false);
    const [variantType, setVariantType] = useState("none");
    const [variants, setVariants] = useState([]);
    const [variantError, setVariantError] = useState(null);
    const [expandedProductVariants, setExpandedProductVariants] = useState({});
    const [restockVariantId, setRestockVariantId] = useState("");
    const [adjustmentVariantId, setAdjustmentVariantId] = useState("");

    const [selectedProductIds, setSelectedProductIds] = useState([]);
    const [bulkCategory, setBulkCategory] = useState("");

    const [bulkPriceDirection, setBulkPriceDirection] = useState("increase");
    const [bulkPriceType, setBulkPriceType] = useState("amount");
    const [bulkPriceValue, setBulkPriceValue] = useState("");

    const [bulkStockDirection, setBulkStockDirection] = useState("add");
    const [bulkStockQuantity, setBulkStockQuantity] = useState("");

    const [showAddForm, setShowAddForm] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [categoryFilter, setCategoryFilter] = useState("all");
    const [stockFilter, setStockFilter] = useState("all");
    const [notification, setNotification] = useState(null);
    const [restockProductId, setRestockProductId] = useState(null);
    const [restockQuantity, setRestockQuantity] = useState("");
    const [adjustmentProductId, setAdjustmentProductId] = useState(null);
    const [adjustmentQuantity, setAdjustmentQuantity] = useState("");
    const [adjustmentReason, setAdjustmentReason] = useState("Damaged");

    const normalizedQuery = searchQuery.trim().toLowerCase();
    const filteredProducts = useMemo(() => {
        return productList.filter((product) => {
            const matchesSearch =
                !normalizedQuery ||
                product.name.toLowerCase().includes(normalizedQuery) ||
                product.category.toLowerCase().includes(normalizedQuery) ||
                String(product.id).includes(normalizedQuery);

            const matchesCategory =
                categoryFilter === "all" || product.category === categoryFilter;

            let matchesStock = true;
            const stock = product.stock || 0;
            if (stockFilter === "in-stock") matchesStock = stock > 5;
            if (stockFilter === "low-stock") matchesStock = stock > 0 && stock <= 5;
            if (stockFilter === "out-of-stock") matchesStock = stock === 0;

            return matchesSearch && matchesCategory && matchesStock;
        });
    }, [productList, normalizedQuery, categoryFilter, stockFilter]);
    const variantStockValidation = validateVariantStocks(variants);

    const showToast = (message, type = "success") => {
        setNotification({ message, type });
        setTimeout(() => {
            setNotification((current) => (current?.message === message ? null : current));
        }, 3500);
    };

    const handleChange = (e) => {
        const { name, value } = e.target;
        setNewProduct((prev) => ({
            ...prev,
            [name]: value,
        }));
    };

    const clearPendingUploadedImage = () => {
        setPendingUploadedImage((prev) => {
            if (prev?.previewUrl && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
                try {
                    URL.revokeObjectURL(prev.previewUrl);
                } catch {
                    // Ignore revoke errors
                }
            }
            return null;
        });
        setImageUploadError("");
        setIsProcessingImage(false);
        if (imageFileInputRef.current) {
            imageFileInputRef.current.value = "";
        }
    };

    const handleImageFileChange = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setIsProcessingImage(true);
        setImageUploadError("");

        try {
            const processed = await processProductImageFile(file);
            if (!processed.success) {
                setImageUploadError(processed.error || "Invalid image file.");
                showToast(processed.error || "Invalid image file.", "error");
                if (imageFileInputRef.current) {
                    imageFileInputRef.current.value = "";
                }
                return;
            }

            const previewUrl =
                typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
                    ? URL.createObjectURL(processed.blob)
                    : "";

            setPendingUploadedImage((prev) => {
                if (prev?.previewUrl && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
                    try {
                        URL.revokeObjectURL(prev.previewUrl);
                    } catch {
                        // Ignore revoke errors
                    }
                }
                return {
                    ...processed,
                    fileName: file.name || "uploaded-image",
                    previewUrl,
                };
            });
            setImageUploadError("");
        } finally {
            setIsProcessingImage(false);
        }
    };

    const handleRemoveSelectedImage = () => {
        clearPendingUploadedImage();
        setNewProduct((prev) => ({
            ...prev,
            image: "",
        }));
    };

    const resetProductFormState = () => {
        setEditingProductId(null);
        setNewProduct(EMPTY_PRODUCT_FORM);
        setVariantType("none");
        setVariants([]);
        setVariantError(null);
        clearPendingUploadedImage();
    };

    const handleOpenAddForm = () => {
        resetProductFormState();
        setShowAddForm(true);
    };

    const handleCancelEdit = () => {
        resetProductFormState();
        setShowAddForm(false);
    };

    const handleAddProduct = async (e) => {
        e.preventDefault();

        if (isProcessingImage || isSavingProduct) {
            return;
        }

        if (!newProduct.name.trim()) {
            showToast("Please enter a product name.", "error");
            return;
        }

        const priceValidation = parseValidProductPrice(newProduct.price);
        if (!priceValidation.valid) {
            showToast("Please enter a valid price.", "error");
            return;
        }
        const validatedPrice = priceValidation.value;

        let productVariants = [];
        let finalStock;

        if (variantType !== "none") {
            if (!variants || variants.length === 0) {
                setVariantError("Please add at least one variant combination or select 'No Variants'.");
                showToast("Please add at least one variant combination.", "error");
                return;
            }

            // Check for duplicate combinations
            const seen = new Set();
            for (const v of variants) {
                const key = `${(v.size || "").trim().toLowerCase()}___${(v.color || "").trim().toLowerCase()}`;
                if (seen.has(key)) {
                    setVariantError(`Duplicate variant combination detected: ${[v.size, v.color].filter(Boolean).join(" / ")}`);
                    showToast("Duplicate variant combination detected.", "error");
                    return;
                }
                seen.add(key);

            }

            if (!variantStockValidation.valid) {
                setVariantError(
                    "All variants must have non-negative whole-number stock values."
                );
                showToast(
                    "All variants must have valid whole-number stock values.",
                    "error"
                );
                return;
            }

            productVariants = variantStockValidation.variants.map((v, idx) => ({
                ...v,
                id: v.id || `var_${Date.now()}_${idx}`,
                size: v.size ? v.size.trim() : null,
                color: v.color ? v.color.trim() : null,
            }));

            finalStock = variantStockValidation.totalStock;
        } else {
            finalStock = Math.max(0, parseInt(newProduct.stock, 10) || 0);
        }

        let finalImage = newProduct.image.trim() || DEFAULT_PRODUCT_IMAGE;
        if (pendingUploadedImage) {
            setIsSavingProduct(true);
            try {
                const saveResult = await saveProductImage(pendingUploadedImage.blob, {
                    mimeType: pendingUploadedImage.mimeType,
                    width: pendingUploadedImage.width,
                    height: pendingUploadedImage.height,
                    fileName: pendingUploadedImage.fileName,
                });
                if (!saveResult.success) {
                    const msg =
                        saveResult.error ||
                        "Could not save uploaded image. Please try again.";
                    setImageUploadError(msg);
                    showToast(msg, "error");
                    return;
                }
                finalImage = saveResult.ref;
            } finally {
                setIsSavingProduct(false);
            }
        }

        const createdProduct = {
            id: Date.now(),
            name: newProduct.name.trim(),
            price: validatedPrice,
            category: newProduct.category || "Electronics",
            image: finalImage,
            stock: finalStock,
            variants: productVariants,
            featured: false,
            rating: 5.0,
            reviews: 0,
            isnew: true,
        };

        setProductList((prev) => [createdProduct, ...prev]);

        logActivity({
            actor: currentUser,
            action: ACTIVITY_ACTIONS.PRODUCT_CREATED,
            entityType: ACTIVITY_ENTITY_TYPES.PRODUCT,
            entityId: createdProduct.id,
            entityName: createdProduct.name,
            description: `Created product "${createdProduct.name}" (${createdProduct.category}, ${formatStoreCurrency(createdProduct.price, settings)}, ${createdProduct.stock} units)`,
            metadata: {
                category: createdProduct.category,
                price: createdProduct.price,
                stock: createdProduct.stock,
                variantCount: createdProduct.variants.length,
            },
        });

        handleCancelEdit();
        showToast(`"${createdProduct.name}" added successfully!`, "success");
    };

    const handleEditProduct = (product) => {
        setEditingProductId(product.id);

        setNewProduct({
            name: product.name ?? "",
            price: product.price ?? "",
            category: product.category ?? "",
            image: product.image || "",
            stock: product.stock ?? "",
        });

        if (Array.isArray(product.variants) && product.variants.length > 0) {
            setVariants(product.variants.map((v) => ({ ...v })));
            const hasSizes = product.variants.some((v) => v.size);
            const hasColors = product.variants.some((v) => v.color);
            if (hasSizes && hasColors) {
                setVariantType("both");
            } else if (hasSizes) {
                setVariantType("sizes");
            } else if (hasColors) {
                setVariantType("colors");
            } else {
                setVariantType("both");
            }
        } else {
            setVariants([]);
            setVariantType("none");
        }
        setVariantError(null);
        clearPendingUploadedImage();

        setShowAddForm(true);
    };

    const handleUpdateProduct = async (e) => {
        e.preventDefault();

        if (editingProductId === null || isProcessingImage || isSavingProduct) {
            return;
        }

        if (!newProduct.name.trim()) {
            showToast("Please enter a product name.", "error");
            return;
        }

        const priceValidation = parseValidProductPrice(newProduct.price);
        if (!priceValidation.valid) {
            showToast("Please enter a valid price.", "error");
            return;
        }
        const updatedPrice = priceValidation.value;

        let productVariants = [];
        let finalStock;

        if (variantType !== "none") {
            if (!variants || variants.length === 0) {
                setVariantError("Please add at least one variant combination or select 'No Variants'.");
                showToast("Please add at least one variant combination.", "error");
                return;
            }

            // Check duplicate combinations
            const seen = new Set();
            for (const v of variants) {
                const key = `${(v.size || "").trim().toLowerCase()}___${(v.color || "").trim().toLowerCase()}`;
                if (seen.has(key)) {
                    setVariantError(`Duplicate variant combination detected: ${[v.size, v.color].filter(Boolean).join(" / ")}`);
                    showToast("Duplicate variant combination detected.", "error");
                    return;
                }
                seen.add(key);

            }

            if (!variantStockValidation.valid) {
                setVariantError(
                    "All variants must have non-negative whole-number stock values."
                );
                showToast(
                    "All variants must have valid whole-number stock values.",
                    "error"
                );
                return;
            }

            productVariants = variantStockValidation.variants.map((v, idx) => ({
                ...v,
                id: v.id || `var_${Date.now()}_${idx}`,
                size: v.size ? v.size.trim() : null,
                color: v.color ? v.color.trim() : null,
            }));

            finalStock = variantStockValidation.totalStock;
        } else {
            finalStock = Math.max(0, Number(newProduct.stock) || 0);
        }

        const targetProductId = editingProductId;
        const existingProduct = productList.find(
            (product) => product.id === targetProductId
        );
        const updatedName = newProduct.name.trim();
        const updatedCategory = newProduct.category || existingProduct?.category || "Electronics";

        let finalImage = newProduct.image.trim() || DEFAULT_PRODUCT_IMAGE;
        if (pendingUploadedImage) {
            setIsSavingProduct(true);
            try {
                const saveResult = await saveProductImage(pendingUploadedImage.blob, {
                    mimeType: pendingUploadedImage.mimeType,
                    width: pendingUploadedImage.width,
                    height: pendingUploadedImage.height,
                    fileName: pendingUploadedImage.fileName,
                });
                if (!saveResult.success) {
                    const msg =
                        saveResult.error ||
                        "Could not save uploaded image. Please try again.";
                    setImageUploadError(msg);
                    showToast(msg, "error");
                    return;
                }
                finalImage = saveResult.ref;
            } finally {
                setIsSavingProduct(false);
            }
        }

        const updatedProducts = productList.map((product) =>
            product.id === targetProductId
                ? {
                    ...product,
                    name: updatedName,
                    price: updatedPrice,
                    category: updatedCategory,
                    image: finalImage,
                    stock: finalStock,
                    variants: productVariants,
                }
                : product
        );

        setProductList(updatedProducts);

        if (
            existingProduct?.image &&
            isStoredImageRef(existingProduct.image) &&
            existingProduct.image !== finalImage
        ) {
            void deleteProductImageIfUnreferenced(
                existingProduct.image,
                updatedProducts
            );
        }

        logActivity({
            actor: currentUser,
            action: ACTIVITY_ACTIONS.PRODUCT_UPDATED,
            entityType: ACTIVITY_ENTITY_TYPES.PRODUCT,
            entityId: targetProductId,
            entityName: updatedName,
            description: `Updated product "${updatedName}" (${updatedCategory}, ${formatStoreCurrency(updatedPrice, settings)}, ${finalStock} units)`,
            metadata: {
                previousName: existingProduct?.name ?? null,
                newName: updatedName,
                previousCategory: existingProduct?.category ?? null,
                newCategory: updatedCategory,
                previousPrice: existingProduct?.price ?? null,
                newPrice: updatedPrice,
                previousStock: existingProduct?.stock ?? null,
                newStock: finalStock,
                variantCount: productVariants.length,
            },
        });

        handleCancelEdit();
        showToast("Product updated successfully!", "success");
    };

    const handleDeleteProduct = (id, name) => {
        if (window.confirm(`Are you sure you want to remove "${name}" from the store?`)) {
            const targetProduct = productList.find((product) => product.id === id);
            const remainingProducts = productList.filter((product) => product.id !== id);
            setProductList(remainingProducts);
            if (targetProduct?.image && isStoredImageRef(targetProduct.image)) {
                void deleteProductImageIfUnreferenced(
                    targetProduct.image,
                    remainingProducts
                );
            }
            if (editingProductId === id) {
                handleCancelEdit();
            }

            logActivity({
                actor: currentUser,
                action: ACTIVITY_ACTIONS.PRODUCT_DELETED,
                entityType: ACTIVITY_ENTITY_TYPES.PRODUCT,
                entityId: id,
                entityName: name,
                description: `Deleted product "${name}"`,
                metadata: {
                    category: targetProduct?.category ?? null,
                    price: targetProduct?.price ?? null,
                    stock: targetProduct?.stock ?? null,
                },
            });

            showToast(`"${name}" was removed from the catalog.`, "info");
        }
    };
    const handleSelectProduct = (productId, checked) => {
        setSelectedProductIds((prev) =>
            checked
                ? [...prev, productId]
                : prev.filter((id) => id !== productId)
        );
    };

    const handleSelectAll = (checked) => {
        if (checked) {
            setSelectedProductIds((prev) => [
                ...new Set([
                    ...prev,
                    ...filteredProducts.map((product) => product.id),
                ]),
            ]);
        } else {
            const visibleIds = filteredProducts.map((product) => product.id);

            setSelectedProductIds((prev) =>
                prev.filter((id) => !visibleIds.includes(id))
            );
        }
    };

    const handleBulkDelete = () => {
        if (selectedProductIds.length === 0) {
            showToast("Please select products to delete.", "error");
            return;
        }

        const confirmed = window.confirm(
            `Are you sure you want to delete ${selectedProductIds.length} selected products?`
        );

        if (!confirmed) return;

        const targetProducts = productList.filter((product) =>
            selectedProductIds.includes(product.id)
        );
        const remainingProducts = productList.filter(
            (product) => !selectedProductIds.includes(product.id)
        );

        setProductList(remainingProducts);

        for (const deletedProduct of targetProducts) {
            if (deletedProduct?.image && isStoredImageRef(deletedProduct.image)) {
                void deleteProductImageIfUnreferenced(
                    deletedProduct.image,
                    remainingProducts
                );
            }
        }

        const deletedCount = selectedProductIds.length;

        logActivity({
            actor: currentUser,
            action: ACTIVITY_ACTIONS.PRODUCTS_BULK_DELETED,
            entityType: ACTIVITY_ENTITY_TYPES.PRODUCT,
            entityId: "bulk_delete",
            entityName: `${deletedCount} products`,
            description: `Bulk deleted ${deletedCount} products`,
            metadata: {
                deletedCount,
                productNames: targetProducts.map((product) => product.name),
            },
        });

        setSelectedProductIds([]);
        if (editingProductId !== null && selectedProductIds.includes(editingProductId)) {
            handleCancelEdit();
        }

        showToast(
            `${deletedCount} products deleted successfully!`,
            "success"
        );
    };
    const handleBulkEdit = () => {
        const plan = planBulkProductEdit({
            productList,
            selectedProductIds,
            bulkCategory,
            bulkPriceDirection,
            bulkPriceType,
            bulkPriceValue,
            bulkStockDirection,
            bulkStockQuantity,
            currencySettings: settings,
        });

        if (!plan.ok) {
            showToast(plan.message, plan.toastType || "error");
            return;
        }

        const updatedById = new Map(
            plan.updatedProductsList.map((product) => [product.id, product])
        );

        // Update selected products cleanly (variant stock stays untouched)
        setProductList((prevProducts) =>
            prevProducts.map((product) => updatedById.get(product.id) || product)
        );

        plan.movements.forEach((movement) => addStockMovement(movement));

        logActivity({
            actor: currentUser,
            action: ACTIVITY_ACTIONS.INVENTORY_BULK_UPDATED,
            entityType: ACTIVITY_ENTITY_TYPES.INVENTORY,
            entityId: "bulk_operation",
            entityName: plan.activity.entityName,
            description: plan.activity.description,
            metadata: plan.activity.metadata,
        });

        // Reset bulk editor
        setSelectedProductIds([]);
        setBulkCategory("");
        setBulkPriceDirection("increase");
        setBulkPriceType("amount");
        setBulkPriceValue("");
        setBulkStockDirection("add");
        setBulkStockQuantity("");

        showToast(plan.message, plan.toastType || "success");
    };
    const handleRestock = (e, productId) => {
        e.preventDefault();

        const quantity = Number(restockQuantity);

        if (!Number.isSafeInteger(quantity) || quantity <= 0) {
            showToast("Enter a valid quantity greater than zero.", "error");
            return;
        }

        const product = productList.find((p) => p.id === productId);

        if (!product) return;

        if (Array.isArray(product.variants) && product.variants.length > 0) {
            if (!restockVariantId) {
                showToast("Please select a variant to restock.", "error");
                return;
            }

            const variantIndex = product.variants.findIndex((v) => v.id === restockVariantId);
            if (variantIndex === -1) {
                showToast("Selected variant not found.", "error");
                return;
            }

            const targetVariant = product.variants[variantIndex];
            if (!isValidNonNegativeWholeStock(targetVariant.stock)) {
                showToast(
                    "This variant has invalid stock. Correct its stock value before restocking.",
                    "error"
                );
                return;
            }
            const previousStock = Number(targetVariant.stock);
            const newStock = previousStock + quantity;
            if (!Number.isSafeInteger(newStock)) {
                showToast("The resulting variant stock exceeds the supported range.", "error");
                return;
            }

            const updatedVariants = [...product.variants];
            updatedVariants[variantIndex] = { ...targetVariant, stock: newStock };

            const updatedProduct = {
                ...product,
                variants: updatedVariants,
                stock: computeProductStock({ ...product, variants: updatedVariants }),
            };

            setProductList((prevProducts) =>
                prevProducts.map((p) => (p.id === productId ? updatedProduct : p))
            );

            const variantDesc = [
                targetVariant.size && `Size: ${targetVariant.size}`,
                targetVariant.color && `Color: ${targetVariant.color}`,
            ]
                .filter(Boolean)
                .join(" / ");

            addStockMovement({
                id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
                productId,
                productName: product.name,
                productImage: product.image || "",
                movementType: "Restock",
                variantId: targetVariant.id,
                variantInfo: variantDesc,
                previousStock,
                quantityAdded: quantity,
                newStock,
                date: new Date().toISOString(),
            });

            logActivity({
                actor: currentUser,
                action: ACTIVITY_ACTIONS.STOCK_INCREASED,
                entityType: ACTIVITY_ENTITY_TYPES.INVENTORY,
                entityId: product.id,
                entityName: product.name,
                description: `Increased stock for "${product.name}" (${variantDesc || "variant"}) by +${quantity} (${previousStock} -> ${newStock})`,
                metadata: {
                    productId: product.id,
                    productName: product.name,
                    variantId: targetVariant.id,
                    variantInfo: variantDesc,
                    previousStock,
                    quantityAdded: quantity,
                    newStock,
                    productTotalStock: updatedProduct.stock,
                },
            });

            setRestockProductId(null);
            setRestockQuantity("");
            setRestockVariantId("");

            showToast(`${quantity} units added to ${variantDesc || "variant"}!`, "success");
            return;
        }

        const previousStock = Number(product.stock) || 0;
        const newStock = previousStock + quantity;

        setProductList((prevProducts) =>
            prevProducts.map((p) =>
                p.id === productId
                    ? { ...p, stock: newStock }
                    : p
            )
        );

        addStockMovement({
            id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
            productId,
            productName: product.name,
            productImage: product.image || "",
            movementType: "Restock",
            previousStock,
            quantityAdded: quantity,
            newStock,
            date: new Date().toISOString(),
        });

        logActivity({
            actor: currentUser,
            action: ACTIVITY_ACTIONS.STOCK_INCREASED,
            entityType: ACTIVITY_ENTITY_TYPES.INVENTORY,
            entityId: product.id,
            entityName: product.name,
            description: `Increased stock for "${product.name}" by +${quantity} (${previousStock} -> ${newStock})`,
            metadata: {
                productId: product.id,
                productName: product.name,
                previousStock,
                quantityAdded: quantity,
                newStock,
            },
        });

        setRestockProductId(null);
        setRestockQuantity("");

        showToast(`${quantity} units added successfully!`, "success");
    };

    const handleStockAdjustment = (e, productId) => {
        e.preventDefault();

        const quantity = Number(adjustmentQuantity);

        if (!Number.isSafeInteger(quantity) || quantity <= 0) {
            showToast("Enter a valid quantity greater than zero.", "error");
            return;
        }

        const product = productList.find((p) => p.id === productId);

        if (!product) return;

        if (Array.isArray(product.variants) && product.variants.length > 0) {
            if (!adjustmentVariantId) {
                showToast("Please select a variant to adjust.", "error");
                return;
            }

            const variantIndex = product.variants.findIndex((v) => v.id === adjustmentVariantId);
            if (variantIndex === -1) {
                showToast("Selected variant not found.", "error");
                return;
            }

            const targetVariant = product.variants[variantIndex];
            if (!isValidNonNegativeWholeStock(targetVariant.stock)) {
                showToast(
                    "This variant has invalid stock. Correct its stock value before adjusting inventory.",
                    "error"
                );
                return;
            }
            const previousStock = Number(targetVariant.stock);

            if (quantity > previousStock) {
                showToast("You cannot remove more stock than available for this variant.", "error");
                return;
            }

            const newStock = previousStock - quantity;
            const updatedVariants = [...product.variants];
            updatedVariants[variantIndex] = { ...targetVariant, stock: newStock };

            const updatedProduct = {
                ...product,
                variants: updatedVariants,
                stock: computeProductStock({ ...product, variants: updatedVariants }),
            };

            setProductList((prevProducts) =>
                prevProducts.map((p) => (p.id === productId ? updatedProduct : p))
            );

            const variantDesc = [
                targetVariant.size && `Size: ${targetVariant.size}`,
                targetVariant.color && `Color: ${targetVariant.color}`,
            ]
                .filter(Boolean)
                .join(" / ");

            addStockMovement({
                id: crypto.randomUUID(),
                productId,
                productName: product.name,
                movementType: "Adjustment",
                variantId: targetVariant.id,
                variantInfo: variantDesc,
                previousStock,
                quantityChanged: quantity,
                newStock,
                reason: adjustmentReason,
                date: new Date().toISOString(),
            });

            logActivity({
                actor: currentUser,
                action:
                    adjustmentReason === "Manual correction"
                        ? ACTIVITY_ACTIONS.INVENTORY_ADJUSTED
                        : ACTIVITY_ACTIONS.STOCK_DECREASED,
                entityType: ACTIVITY_ENTITY_TYPES.INVENTORY,
                entityId: product.id,
                entityName: product.name,
                description: `Adjusted stock for "${product.name}" (${variantDesc || "variant"}) by -${quantity} (${previousStock} -> ${newStock}, Reason: ${adjustmentReason})`,
                metadata: {
                    productId: product.id,
                    productName: product.name,
                    variantId: targetVariant.id,
                    variantInfo: variantDesc,
                    previousStock,
                    quantityRemoved: quantity,
                    newStock,
                    reason: adjustmentReason,
                    productTotalStock: updatedProduct.stock,
                },
            });

            setAdjustmentProductId(null);
            setAdjustmentQuantity("");
            setAdjustmentReason("Damaged");
            setAdjustmentVariantId("");

            showToast(`${quantity} units removed from ${product.name} (${variantDesc || "variant"}).`, "success");
            return;
        }

        const previousStock = Number(product.stock) || 0;

        if (quantity > previousStock) {
            showToast("You cannot remove more stock than available.", "error");
            return;
        }

        const newStock = previousStock - quantity;

        setProductList((prevProducts) =>
            prevProducts.map((p) =>
                p.id === productId
                    ? { ...p, stock: newStock }
                    : p
            )
        );

        addStockMovement({
            id: crypto.randomUUID(),
            productId,
            productName: product.name,
            movementType: "Adjustment",
            previousStock,
            quantityChanged: quantity,
            newStock,
            reason: adjustmentReason,
            date: new Date().toISOString(),
        });

        logActivity({
            actor: currentUser,
            action:
                adjustmentReason === "Manual correction"
                    ? ACTIVITY_ACTIONS.INVENTORY_ADJUSTED
                    : ACTIVITY_ACTIONS.STOCK_DECREASED,
            entityType: ACTIVITY_ENTITY_TYPES.INVENTORY,
            entityId: product.id,
            entityName: product.name,
            description: `Adjusted stock for "${product.name}" by -${quantity} (${previousStock} -> ${newStock}, Reason: ${adjustmentReason})`,
            metadata: {
                productId: product.id,
                productName: product.name,
                previousStock,
                quantityRemoved: quantity,
                newStock,
                reason: adjustmentReason,
            },
        });

        setAdjustmentProductId(null);
        setAdjustmentQuantity("");
        setAdjustmentReason("Damaged");

        showToast(`${quantity} units removed from ${product.name}.`, "success");
    };
    const handleResetCatalog = () => {
        const confirmed = window.confirm(
            "Reset the product catalog to the demo catalog? This will replace all current catalog changes."
        );
        if (!confirmed) return;

        const demoCatalog = productsData.map((product) =>
            Array.isArray(product.variants) && product.variants.length > 0
                ? { ...product, stock: computeProductStock(product) }
                : product
        );
        setProductList(demoCatalog);
        setSelectedProductIds([]);
        if (editingProductId !== null) {
            handleCancelEdit();
        }

        const variantProductCount = demoCatalog.filter(
            (product) => Array.isArray(product.variants) && product.variants.length > 0
        ).length;
        logActivity({
            actor: currentUser,
            action: ACTIVITY_ACTIONS.PRODUCT_CATALOG_RESET,
            entityType: ACTIVITY_ENTITY_TYPES.PRODUCT,
            entityId: "demo_catalog",
            entityName: "Demo Product Catalog",
            description: `Reset product catalog to demo data (${demoCatalog.length} products)`,
            metadata: {
                productCount: demoCatalog.length,
                variantProductCount,
            },
        });

        showToast("Product catalog restored to demo data.", "success");
    };
    const handleImportInventory = (e) => {
        const file = e.target.files[0];

        if (!file) return;

        if (!file.name.toLowerCase().endsWith(".csv")) {
            showToast("Please select a CSV file.", "error");
            e.target.value = "";
            return;
        }

        const reader = new FileReader();

        reader.onload = (event) => {
            const text = event.target.result;
            const plan = planInventoryCsvImport(text, productList);

            if (!plan.ok) {
                showToast(plan.message, plan.toastType || "error");
                return;
            }

            const updatedById = new Map(
                plan.matchedProducts.map(({ product, newStock }) => [
                    product.id,
                    { ...product, stock: newStock },
                ])
            );

            // Update regular product stock cleanly (variant products are skipped)
            setProductList((prevProducts) =>
                prevProducts.map((product) => updatedById.get(product.id) || product)
            );

            // Record each imported stock change outside state updater
            plan.movements.forEach((movement) => addStockMovement(movement));

            logActivity({
                actor: currentUser,
                action: ACTIVITY_ACTIONS.INVENTORY_CSV_IMPORTED,
                entityType: ACTIVITY_ENTITY_TYPES.INVENTORY,
                entityId: file.name,
                entityName: file.name,
                description: `Imported CSV inventory "${file.name}": updated ${plan.updatedCount} products${plan.activitySummary.descriptionSuffix}`,
                metadata: {
                    fileName: file.name,
                    updatedCount: plan.updatedCount,
                    skippedVariantCount: plan.skippedVariantCount,
                    skippedVariantNames: plan.activitySummary.skippedVariantNames,
                    unmatchedCount: plan.unmatchedCount,
                    invalidRowCount: plan.invalidRowCount,
                    updatedProducts: plan.activitySummary.updatedProducts,
                },
            });

            showToast(plan.message, plan.toastType || "success");
        }

        reader.readAsText(file);
        e.target.value = "";
    };

    // Quick Stats
    // Inventory Statistics
    const LOW_STOCK_LIMIT = 5;

    const totalProducts = productList.length;

    const inStockCount = productList.filter(
        (p) => p.stock > LOW_STOCK_LIMIT
    ).length;

    const lowStockCount = productList.filter(
        (p) => p.stock > 0 && p.stock <= LOW_STOCK_LIMIT
    ).length;

    const outOfStockCount = productList.filter(
        (p) => p.stock === 0
    ).length;

    const hasActiveFilters =
        searchQuery.trim() !== "" ||
        categoryFilter !== "all" ||
        stockFilter !== "all";

    const clearFilters = () => {
        setSearchQuery("");
        setCategoryFilter("all");
        setStockFilter("all");
    };

    const getStockStatus = (stock) => {
        const qty = Number(stock) || 0;

        if (qty === 0) {
            return { label: "Out of Stock", className: "status-out-of-stock" };
        }

        if (qty <= LOW_STOCK_LIMIT) {
            return { label: "Low Stock", className: "status-low-stock" };
        }

        return { label: "In Stock", className: "status-in-stock" };
    };

    const getCategoryClass = (category) => {
        switch (category) {
            case "Electronics":
                return "border-blue-100 bg-blue-50 text-blue-700";
            case "Fashion":
                return "border-purple-100 bg-purple-50 text-purple-700";
            case "Accessories":
                return "border-amber-200 bg-amber-50 text-amber-800";
            case "Home & Living":
                return "border-green-100 bg-green-50 text-green-700";
            default:
                return "border-gray-200 bg-gray-100 text-gray-600";
        }
    };

    const isEditing = editingProductId !== null;

    return (
        <div className="admin-products relative w-full min-w-0">
            {/* Toast Notification */}
            {notification && (
                <div
                    className={`admin-toast fixed right-6 top-6 z-[1000] flex items-center gap-3 rounded-xl px-5 py-[14px] text-sm font-semibold shadow-[0_10px_25px_-5px_rgba(0,0,0,0.15),0_8px_10px_-6px_rgba(0,0,0,0.1)] animate-[toastSlideIn_0.28s_cubic-bezier(0.16,1,0.3,1)] ${
                        notification.type === "success"
                            ? "border border-emerald-700 bg-emerald-800 text-white"
                            : notification.type === "error"
                                ? "border border-red-700 bg-red-800 text-white"
                                : "border border-blue-600 bg-blue-900 text-white"
                    }`}
                    role="alert"
                >
                    <span className="toast-icon flex h-[22px] w-[22px] items-center justify-center rounded-full bg-white/20 text-base font-extrabold" aria-hidden="true">
                        {notification.type === "success" && "✓"}
                        {notification.type === "error" && "✕"}
                        {notification.type === "info" && "ℹ"}
                    </span>
                    <span className="toast-message flex-1">{notification.message}</span>
                    <button
                        type="button"
                        className="toast-close rounded border-0 bg-transparent px-1.5 py-0.5 text-[13px] text-white/80 transition-colors hover:bg-white/25 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                        onClick={() => setNotification(null)}
                        aria-label="Dismiss notification"
                    >
                        ✕
                    </button>
                </div>
            )}

            {/* Page Header */}
            <div className="admin-products-header mb-7 flex flex-wrap items-start justify-between gap-5 max-[768px]:flex-col max-[768px]:items-stretch">
                <div className="header-text-group min-w-0 flex-1">
                    <h1 className="m-0 mb-1.5 text-[28px] font-extrabold tracking-[-0.02em] text-gray-900">Product Management</h1>
                    <p className="m-0 text-sm text-gray-500">Manage store catalog, track inventory levels, and add new products.</p>
                </div>

                <div className="header-actions-group flex flex-wrap items-center gap-3 max-[768px]:w-full max-[768px]:justify-between">
                    <input
                        type="file"
                        accept=".csv"
                        ref={importFileRef}
                        onChange={handleImportInventory}
                        style={{ display: "none" }}
                    />

                    <button
                        type="button"
                        className={`admin-btn-secondary ${ADMIN_SECONDARY_BUTTON_CLASSES}`}
                        onClick={() => importFileRef.current.click()}
                    >
                        Import Inventory CSV
                    </button>
                    <button
                        type="button"
                        className={`reset-demo-btn ${ADMIN_RESET_BUTTON_CLASSES}`}
                        onClick={handleResetCatalog}
                        title="Reset to default demo products"
                    >
                        ↻ Reset Demo Data
                    </button>

                    <button
                        type="button"
                        className={`admin-toggle-form-btn ${ADMIN_TOGGLE_BUTTON_CLASSES} ${showAddForm ? "bg-gray-600 border-gray-600 shadow-none hover:bg-gray-700 hover:border-gray-700" : ""}`}
                        aria-expanded={showAddForm}
                        onClick={showAddForm ? handleCancelEdit : handleOpenAddForm}
                    >
                        {showAddForm ? (
                            <>
                                <span aria-hidden="true">✕</span> Close Form
                            </>
                        ) : (
                            <>
                                <span aria-hidden="true">+</span> Add New Product
                            </>
                        )}
                    </button>
                </div>
            </div>

            {/* Inventory Stats Bar */}
            <div className="mb-8 grid grid-cols-1 gap-3.5 min-[481px]:grid-cols-2 min-[769px]:gap-5 min-[1025px]:grid-cols-4">
                <div className="flex items-center gap-4 rounded-xl border border-gray-200 bg-white px-[22px] py-5 shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)]">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-xl font-extrabold text-blue-600" aria-hidden="true">
                        📦
                    </div>
                    <div>
                        <h3 className="m-0 mb-1 text-[13px] font-semibold uppercase tracking-[0.03em] text-gray-500">Total Catalog</h3>
                        <h2 className="m-0 text-[26px] font-extrabold text-gray-900">{totalProducts}</h2>
                    </div>
                </div>

                <div className="flex items-center gap-4 rounded-xl border border-gray-200 bg-white px-[22px] py-5 shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)]">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-xl font-extrabold text-emerald-600" aria-hidden="true">
                        ✓
                    </div>
                    <div>
                        <h3 className="m-0 mb-1 text-[13px] font-semibold uppercase tracking-[0.03em] text-gray-500">In Stock</h3>
                        <h2 className="m-0 text-[26px] font-extrabold text-gray-900">{inStockCount}</h2>
                    </div>
                </div>

                <div className="flex items-center gap-4 rounded-xl border border-gray-200 bg-white px-[22px] py-5 shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)]">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-xl font-extrabold text-amber-600" aria-hidden="true">
                        ⚡
                    </div>
                    <div>
                        <h3 className="m-0 mb-1 text-[13px] font-semibold uppercase tracking-[0.03em] text-gray-500">Low Stock (≤ 5)</h3>
                        <h2 className="m-0 text-[26px] font-extrabold text-gray-900">{lowStockCount}</h2>
                    </div>
                </div>

                <div className="flex items-center gap-4 rounded-xl border border-gray-200 bg-white px-[22px] py-5 shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)]">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-xl font-extrabold text-red-600" aria-hidden="true">
                        ✕
                    </div>
                    <div>
                        <h3 className="m-0 mb-1 text-[13px] font-semibold uppercase tracking-[0.03em] text-gray-500">Out of Stock</h3>
                        <h2 className="m-0 text-[26px] font-extrabold text-gray-900">{outOfStockCount}</h2>
                    </div>
                </div>
            </div>

            {/* Add / Edit Product Collapsible Form Card */}
            {showAddForm && (
                <section className="product-form-card mb-8 animate-[slideDownForm_0.25s_ease-out] rounded-2xl border border-gray-200 bg-white px-8 py-7 shadow-[0_4px_20px_-2px_rgba(0,0,0,0.05)] max-[768px]:px-5 max-[768px]:py-[22px]" aria-label={isEditing ? "Edit Product" : "Add New Product"}>
                    <div className="product-form-header mb-6 flex items-start justify-between border-b border-slate-100 pb-[18px]">
                        <div>
                            <h2 className="m-0 mb-1 text-lg font-extrabold text-gray-900">{isEditing ? "Edit Product" : "Add New Product"}</h2>
                            <p className="product-form-subtitle m-0 text-[13px] text-gray-500">
                                {isEditing
                                    ? "Update product specifications, pricing, and inventory settings."
                                    : "Enter product specifications and details to publish to your store."}
                            </p>
                        </div>
                        <button
                            type="button"
                            className={`product-form-close-btn ${ADMIN_CLOSE_BUTTON_CLASSES}`}
                            onClick={handleCancelEdit}
                            aria-label={isEditing ? "Close edit product form" : "Close add product form"}
                        >
                            ✕
                        </button>
                    </div>

                    <form className="product-form" onSubmit={isEditing ? handleUpdateProduct : handleAddProduct}>
                        <div className={`form-grid ${ADMIN_FORM_GRID_CLASSES}`}>
                            {/* Product Name */}
                            <div className="form-group form-group-full">
                                <label htmlFor="product-name">
                                    Product Name <span className="field-required ml-0.5 text-red-600">*</span>
                                </label>
                                <input
                                    id="product-name"
                                    name="name"
                                    type="text"
                                    placeholder="e.g. Premium Noise-Cancelling Headphones"
                                    value={newProduct.name}
                                    onChange={handleChange}
                                    required
                                />
                            </div>

                            {/* Category */}
                            <div className="form-group">
                                <label htmlFor="product-category">
                                    Category <span className="field-required ml-0.5 text-red-600">*</span>
                                </label>
                                <div className="select-wrapper">
                                    <select
                                        id="product-category"
                                        name="category"
                                        value={newProduct.category}
                                        onChange={handleChange}
                                        required
                                    >
                                        <option value="">Select Category</option>
                                        <option value="Electronics">Electronics</option>
                                        <option value="Fashion">Fashion</option>
                                        <option value="Accessories">Accessories</option>
                                        <option value="Home & Living">Home & Living</option>
                                    </select>
                                </div>
                            </div>

                            {/* Price */}
                            <div className="form-group">
                                <label htmlFor="product-price">
                                    Price ({currencySymbol}) <span className="field-required ml-0.5 text-red-600">*</span>
                                </label>
                                <div className="input-with-affix">
                                    <span className="input-prefix" aria-hidden="true">
                                        {currencyCode}
                                    </span>
                                    <input
                                        id="product-price"
                                        name="price"
                                        type="number"
                                        min="0"
                                        step="1"
                                        placeholder="e.g. 1500"
                                        value={newProduct.price}
                                        onChange={handleChange}
                                        required
                                    />
                                </div>
                            </div>

                            {/* Stock Quantity */}
                            <div className="form-group">
                                <label htmlFor="product-stock">
                                    Stock Units <span className="field-required ml-0.5 text-red-600">*</span>
                                    {variantType !== "none" && (
                                        <span className="field-optional ml-1 text-xs font-normal text-slate-500"> (Calculated from variants)</span>
                                    )}
                                </label>
                                <input
                                    id="product-stock"
                                    name="stock"
                                    type="number"
                                    min="0"
                                    step="1"
                                    placeholder={variantType !== "none" ? "Auto-computed from variants" : "e.g. 25"}
                                    value={
                                        variantType !== "none"
                                            ? variantStockValidation.valid
                                                ? variantStockValidation.totalStock
                                                : ""
                                            : newProduct.stock
                                    }
                                    onChange={handleChange}
                                    disabled={variantType !== "none"}
                                    required={variantType === "none"}
                                />
                            </div>

                            {/* Image URL & Device Upload */}
                            <div className="form-group form-group-full">
                                <label htmlFor="product-image">
                                    Product Image <span className="field-optional ml-1 text-xs font-normal text-slate-500">(URL or upload from device, optional)</span>
                                </label>
                                <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                                    <input
                                        id="product-image"
                                        name="image"
                                        type="url"
                                        placeholder="https://images.unsplash.com/... (or upload below)"
                                        value={isStoredImageRef(newProduct.image) ? "" : newProduct.image}
                                        onChange={(e) => {
                                            clearPendingUploadedImage();
                                            handleChange(e);
                                        }}
                                    />
                                    <div className="flex flex-wrap items-center gap-2">
                                        <input
                                            ref={imageFileInputRef}
                                            id="product-image-upload"
                                            type="file"
                                            accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                                            className="sr-only"
                                            onChange={handleImageFileChange}
                                        />
                                        <button
                                            type="button"
                                            className={`admin-btn-secondary ${ADMIN_SECONDARY_BUTTON_CLASSES}`}
                                            disabled={isProcessingImage}
                                            onClick={() => imageFileInputRef.current?.click()}
                                        >
                                            {isProcessingImage
                                                ? "Processing..."
                                                : pendingUploadedImage || isStoredImageRef(newProduct.image)
                                                  ? "Replace Image"
                                                  : "Upload from Device"}
                                        </button>
                                        {(pendingUploadedImage || (newProduct.image && newProduct.image.trim())) && (
                                            <button
                                                type="button"
                                                className={`admin-action-btn ${ADMIN_ACTION_BUTTON_CLASSES} ${ADMIN_ACTION_DELETE_CLASSES}`}
                                                onClick={handleRemoveSelectedImage}
                                            >
                                                Remove Image
                                            </button>
                                        )}
                                    </div>
                                </div>
                                <p className="mt-1.5 text-xs text-slate-500">
                                    Supports JPG, PNG, or WebP up to 5 MB. Large images are automatically resized and compressed in browser storage.
                                </p>
                                {imageUploadError && (
                                    <p role="alert" className="mt-1.5 text-xs font-semibold text-red-600">
                                        {imageUploadError}
                                    </p>
                                )}
                            </div>

                            {/* Variant Editor Component */}
                            <div className="form-group form-group-full">
                                <ProductVariantEditor
                                    variantType={variantType}
                                    setVariantType={setVariantType}
                                    variants={variants}
                                    setVariants={setVariants}
                                    error={variantError}
                                    setError={setVariantError}
                                />
                            </div>
                        </div>

                        {/* Live Image Preview */}
                        {pendingUploadedImage?.previewUrl || (newProduct.image && newProduct.image.trim()) ? (
                            <div className="form-image-preview mt-[18px] flex flex-wrap items-center gap-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-[18px] py-[14px]">
                                <span className="preview-label text-[13px] font-semibold text-gray-600">Image Preview:</span>
                                <div className="preview-thumb-box product-image-surface h-[68px] w-[68px] overflow-hidden rounded-lg border border-slate-200 bg-white">
                                    {pendingUploadedImage?.previewUrl ? (
                                        <img
                                            className="h-full w-full object-cover"
                                            src={pendingUploadedImage.previewUrl}
                                            alt="Uploaded product preview"
                                        />
                                    ) : (
                                        <ProductImage
                                            className="h-full w-full object-cover"
                                            src={newProduct.image}
                                            alt="Preview"
                                        />
                                    )}
                                </div>
                                <div className="min-w-0 flex-1 text-xs text-slate-600">
                                    {pendingUploadedImage ? (
                                        <>
                                            <p className="m-0 font-semibold text-slate-800">{pendingUploadedImage.fileName}</p>
                                            <p className="m-0 mt-0.5 text-slate-500">
                                                {pendingUploadedImage.width}×{pendingUploadedImage.height}px · {Math.max(1, Math.round(pendingUploadedImage.size / 1024))} KB ready to save
                                            </p>
                                        </>
                                    ) : isStoredImageRef(newProduct.image) ? (
                                        <p className="m-0 font-semibold text-slate-700">Uploaded device image (stored in IndexedDB)</p>
                                    ) : (
                                        <p className="m-0 truncate text-slate-500">{newProduct.image}</p>
                                    )}
                                </div>
                            </div>
                        ) : null}

                        <div className="product-form-actions mt-6 flex items-center justify-end gap-3 border-t border-slate-100 pt-5">
                            <button
                                type="button"
                                className={`admin-btn-secondary ${ADMIN_SECONDARY_BUTTON_CLASSES}`}
                                onClick={() => {
                                    clearPendingUploadedImage();
                                    setNewProduct(EMPTY_PRODUCT_FORM);
                                }}
                            >
                                Clear Fields
                            </button>

                            <button
                                type="submit"
                                className={`admin-btn-primary ${ADMIN_PRIMARY_BUTTON_CLASSES}`}
                                disabled={isProcessingImage || isSavingProduct}
                            >
                                {isSavingProduct
                                    ? "Saving..."
                                    : isEditing
                                      ? "✓ Save Changes"
                                      : "✓ Add Product to Catalog"}
                            </button>
                            <button type="button" className={ADMIN_SECONDARY_BUTTON_CLASSES} onClick={handleCancelEdit}>
                                Cancel
                            </button>
                        </div>
                    </form>
                </section>
            )}

            {/* Main Products Table Card */}
            <section className="products-table-card overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-[0_4px_20px_-2px_rgba(0,0,0,0.04)] transition-colors hover:border-gray-300">
                {/* Table Header & Controls Bar */}
                <div className="products-table-header flex flex-col gap-[18px] border-b border-slate-100 px-7 py-[22px] max-[768px]:px-5 max-[768px]:py-[18px]">
                    <div className="table-title-wrap flex flex-wrap items-center justify-between gap-3">
                        <h2 className="m-0 text-lg font-extrabold tracking-[-0.02em] text-gray-900">Product Catalog</h2>
                        <span className="table-count-badge rounded-full border border-gray-200 bg-gray-100 px-3 py-[5px] text-xs font-semibold text-gray-600">
                            Showing {filteredProducts.length} of {totalProducts} products
                        </span>
                    </div>

                    {/* Search & Filter Toolbar */}
                    <div className="products-toolbar flex flex-wrap items-center gap-3 max-[768px]:flex-col max-[768px]:items-stretch">
                        {/* Search Input */}
                        <div className="toolbar-search-wrap relative flex min-w-[220px] flex-1 items-center max-[768px]:w-full max-[768px]:min-w-0">
                            <span className="search-icon pointer-events-none absolute left-3 text-sm text-slate-500" aria-hidden="true">
                                🔍
                            </span>
                            <input
                                type="text"
                                className="toolbar-search-input w-full rounded-[10px] border-[1.5px] border-gray-200 bg-gray-50 py-[9px] pr-[34px] pl-9 text-[13px] text-gray-900 transition-all focus:border-blue-600 focus:bg-white focus:outline-none focus:shadow-[0_0_0_3px_rgba(37,99,235,0.12)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-500"
                                placeholder="Search products by name or ID..."
                                aria-label="Search products by name or ID"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    className={`clear-search-btn ${ADMIN_CLEAR_SEARCH_BUTTON_CLASSES}`}
                                    onClick={() => setSearchQuery("")}
                                    title="Clear search"
                                >
                                    ✕
                                </button>
                            )}
                        </div>

                        {/* Category Filter */}
                        <div className="toolbar-filter-group flex items-center max-[768px]:w-full">
                            <select
                                className="toolbar-select cursor-pointer rounded-[10px] border-[1.5px] border-gray-200 bg-gray-50 px-[14px] py-[9px] text-[13px] font-semibold text-gray-700 transition-all hover:border-slate-300 hover:bg-white focus:border-blue-600 focus:bg-white focus:outline-none focus:shadow-[0_0_0_3px_rgba(37,99,235,0.12)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-500 max-[768px]:w-full"
                                value={categoryFilter}
                                onChange={(e) => setCategoryFilter(e.target.value)}
                                aria-label="Filter by Category"
                            >
                                <option value="all">All Categories</option>
                                <option value="Electronics">Electronics</option>
                                <option value="Fashion">Fashion</option>
                                <option value="Accessories">Accessories</option>
                                <option value="Home & Living">Home & Living</option>
                            </select>
                        </div>

                        {/* Stock Filter */}
                        <div className="toolbar-filter-group flex items-center max-[768px]:w-full">
                            <select
                                className="toolbar-select cursor-pointer rounded-[10px] border-[1.5px] border-gray-200 bg-gray-50 px-[14px] py-[9px] text-[13px] font-semibold text-gray-700 transition-all hover:border-slate-300 hover:bg-white focus:border-blue-600 focus:bg-white focus:outline-none focus:shadow-[0_0_0_3px_rgba(37,99,235,0.12)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-500 max-[768px]:w-full"
                                value={stockFilter}
                                onChange={(e) => setStockFilter(e.target.value)}
                                aria-label="Filter by Stock Status"
                            >
                                <option value="all">All Stock Statuses</option>
                                <option value="in-stock">In Stock (&gt; 5)</option>
                                <option value="low-stock">Low Stock (1 - 5)</option>
                                <option value="out-of-stock">Out of Stock (0)</option>
                            </select>
                        </div>

                        {/* Reset Filters Button */}
                        {hasActiveFilters && (
                            <button
                                type="button"
                                className={`clear-filters-btn ${ADMIN_CLEAR_FILTERS_BUTTON_CLASSES}`}
                                onClick={clearFilters}
                                title="Reset all search and filters"
                            >
                                ✕ Clear Filters
                            </button>
                        )}
                        {selectedProductIds.length > 0 && (
                            <button
                                type="button"
                                className={`admin-action-btn delete-btn ${ADMIN_ACTION_BUTTON_CLASSES} ${ADMIN_ACTION_DELETE_CLASSES}`}
                                onClick={handleBulkDelete}
                            >
                                Delete Selected ({selectedProductIds.length})
                            </button>
                        )}
                    </div>
                </div>
                {/* Bulk Edit Panel */}
                {selectedProductIds.length > 0 && (
                    <div className="bulk-edit-panel m-5 rounded-[10px] border border-slate-200 bg-slate-50 p-[22px]">
                        <div className="bulk-edit-header mb-5">
                            <div>
                                <h3 className="m-0 mb-1.5 text-slate-800">Bulk Edit Products</h3>
                                <p className="m-0 text-sm text-slate-500">
                                    {selectedProductIds.length} products selected.
                                    Leave fields unchanged if you don't want to modify them.
                                    {productList.some(
                                        (p) =>
                                            selectedProductIds.includes(p.id) &&
                                            hasProductVariants(p)
                                    ) &&
                                        " Note: bulk stock changes skip variant products (manage variant stock individually)."}
                                </p>
                            </div>
                        </div>

                        <div className="bulk-edit-grid grid grid-cols-1 gap-[18px] min-[551px]:grid-cols-2 min-[901px]:grid-cols-3">

                            {/* Category */}
                            <div className="bulk-edit-field flex flex-col gap-1.5">
                                <label className="text-[13px] font-semibold text-slate-600" htmlFor="bulk-category">Change Category</label>

                                <select
                                    className="rounded-md border border-slate-300 bg-white px-3 py-2 text-[13px] text-slate-800 focus-visible:outline-2 focus-visible:outline-blue-500"
                                    id="bulk-category"
                                    value={bulkCategory}
                                    onChange={(e) => setBulkCategory(e.target.value)}
                                >
                                    <option value="">Keep Current Category</option>
                                    <option value="Electronics">Electronics</option>
                                    <option value="Fashion">Fashion</option>
                                    <option value="Accessories">Accessories</option>
                                    <option value="Home & Living">Home & Living</option>
                                </select>
                            </div>

                            {/* Price Direction */}
                            <div className="bulk-edit-field flex flex-col gap-1.5">
                                <label className="text-[13px] font-semibold text-slate-600" htmlFor="bulk-price-action">Price Action</label>

                                <select
                                    className="rounded-md border border-slate-300 bg-white px-3 py-2 text-[13px] text-slate-800 focus-visible:outline-2 focus-visible:outline-blue-500"
                                    id="bulk-price-action"
                                    value={bulkPriceDirection}
                                    onChange={(e) => setBulkPriceDirection(e.target.value)}
                                >
                                    <option value="increase">Increase Price</option>
                                    <option value="decrease">Decrease Price</option>
                                </select>
                            </div>

                            {/* Price Type */}
                            <div className="bulk-edit-field flex flex-col gap-1.5">
                                <label className="text-[13px] font-semibold text-slate-600" htmlFor="bulk-price-type">Price Adjustment Type</label>

                                <select
                                    className="rounded-md border border-slate-300 bg-white px-3 py-2 text-[13px] text-slate-800 focus-visible:outline-2 focus-visible:outline-blue-500"
                                    id="bulk-price-type"
                                    value={bulkPriceType}
                                    onChange={(e) => setBulkPriceType(e.target.value)}
                                >
                                    <option value="amount">Fixed Amount ({currencySymbol})</option>
                                    <option value="percentage">Percentage (%)</option>
                                </select>
                            </div>

                            {/* Price Value */}
                            <div className="bulk-edit-field flex flex-col gap-1.5">
                                <label className="text-[13px] font-semibold text-slate-600" htmlFor="bulk-price-value">Price Adjustment Value</label>

                                <input
                                    className="rounded-md border border-slate-300 bg-white px-3 py-2 text-[13px] text-slate-800 focus-visible:outline-2 focus-visible:outline-blue-500"
                                    id="bulk-price-value"
                                    type="number"
                                    min="0"
                                    step="any"
                                    placeholder={
                                        bulkPriceType === "amount"
                                            ? `Enter ${currencySymbol} amount`
                                            : "Enter percentage"
                                    }
                                    value={bulkPriceValue}
                                    onChange={(e) => setBulkPriceValue(e.target.value)}
                                />
                            </div>

                            {/* Stock Direction */}
                            <div className="bulk-edit-field flex flex-col gap-1.5">
                                <label className="text-[13px] font-semibold text-slate-600" htmlFor="bulk-stock-action">Stock Action</label>

                                <select
                                    className="rounded-md border border-slate-300 bg-white px-3 py-2 text-[13px] text-slate-800 focus-visible:outline-2 focus-visible:outline-blue-500"
                                    id="bulk-stock-action"
                                    value={bulkStockDirection}
                                    onChange={(e) => setBulkStockDirection(e.target.value)}
                                >
                                    <option value="add">Add Stock</option>
                                    <option value="remove">Remove Stock</option>
                                </select>
                            </div>

                            {/* Stock Quantity */}
                            <div className="bulk-edit-field flex flex-col gap-1.5">
                                <label className="text-[13px] font-semibold text-slate-600" htmlFor="bulk-stock-quantity">Stock Quantity</label>

                                <input
                                    className="rounded-md border border-slate-300 bg-white px-3 py-2 text-[13px] text-slate-800 focus-visible:outline-2 focus-visible:outline-blue-500"
                                    id="bulk-stock-quantity"
                                    type="number"
                                    min="1"
                                    step="1"
                                    placeholder="Enter quantity"
                                    value={bulkStockQuantity}
                                    onChange={(e) => setBulkStockQuantity(e.target.value)}
                                />
                            </div>

                        </div>

                        <div className="bulk-edit-actions mt-[22px] flex flex-wrap items-center justify-end gap-3 max-[550px]:flex-col max-[550px]:[&_button]:w-full">
                            <button
                                type="button"
                                className={`admin-btn-secondary ${ADMIN_SECONDARY_BUTTON_CLASSES}`}
                                onClick={() => {
                                    setBulkCategory("");
                                    setBulkPriceDirection("increase");
                                    setBulkPriceType("amount");
                                    setBulkPriceValue("");
                                    setBulkStockDirection("add");
                                    setBulkStockQuantity("");
                                }}
                            >
                                Clear Changes
                            </button>

                            <button
                                type="button"
                                className={`admin-btn-primary ${ADMIN_PRIMARY_BUTTON_CLASSES}`}
                                onClick={handleBulkEdit}
                            >
                                Apply Changes to {selectedProductIds.length} Products
                            </button>
                        </div>
                    </div>
                )}


                {/* Products Table Content */}
                {filteredProducts.length === 0 ? (
                    <div className="admin-empty-products px-6 py-[60px] text-center">
                        <span className="admin-empty-icon mb-[14px] inline-block text-[42px]" aria-hidden="true">
                            🔍
                        </span>
                        <h3 className="m-0 mb-1.5 text-[17px] font-bold text-gray-900">No products found</h3>
                        <p className="mx-auto mb-4 mt-0 max-w-[440px] text-sm leading-6 text-gray-500">
                            {hasActiveFilters
                                ? "No products match your current search or filter criteria."
                                : "Your store catalog is currently empty. Click 'Add New Product' above to list an item."}
                        </p>
                        {hasActiveFilters && (
                            <button
                                type="button"
                                className={`admin-btn-secondary ${ADMIN_SECONDARY_BUTTON_CLASSES} empty-reset-btn mt-1`}
                                onClick={clearFilters}
                            >
                                Reset Filters
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="products-table-wrapper w-full max-w-full overflow-x-auto [&_table]:w-full [&_table]:border-collapse [&_table]:text-left [&_thead_th]:whitespace-nowrap [&_thead_th]:border-b [&_thead_th]:border-slate-200 [&_thead_th]:bg-slate-50 [&_thead_th]:px-[22px] [&_thead_th]:py-[14px] [&_thead_th]:text-[11px] [&_thead_th]:font-bold [&_thead_th]:uppercase [&_thead_th]:tracking-[0.05em] [&_thead_th]:text-slate-500 [&_tbody_td]:border-b [&_tbody_td]:border-slate-100 [&_tbody_td]:px-[22px] [&_tbody_td]:py-4 [&_tbody_td]:align-middle [&_tbody_td]:text-sm [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-slate-50 max-[768px]:[&_thead_th]:px-[14px] max-[768px]:[&_tbody_td]:px-[14px] max-[768px]:[&_thead_th]:py-3 max-[768px]:[&_tbody_td]:py-3">
                        <table>
                            <thead>
                                <tr>
                                    <th>
                                        <input
                                            type="checkbox"
                                            className="h-[17px] w-[17px] cursor-pointer accent-blue-600"
                                            checked={
                                                filteredProducts.length > 0 &&
                                                filteredProducts.every((product) =>
                                                    selectedProductIds.includes(product.id)
                                                )
                                            }
                                            onChange={(e) => handleSelectAll(e.target.checked)}
                                            aria-label="Select all visible products"
                                        />
                                    </th>
                                    <th>Product</th>
                                    <th>Category</th>
                                    <th>Price</th>
                                    <th>Stock Level</th>
                                    <th>Status</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>

                            <tbody>
                                {filteredProducts.map((product) => {
                                    const stockStatus = getStockStatus(product.stock);
                                    const isOutOfStock = (product.stock || 0) === 0;
                                    const isLowStock =
                                        (product.stock || 0) > 0 && product.stock <= 5;

                                    return (
                                        <tr
                                            key={product.id}
                                            className={isOutOfStock ? "row-out-of-stock" : ""}
                                        >
                                            <td>
                                                <input
                                                    type="checkbox"
                                                    className="h-[17px] w-[17px] cursor-pointer accent-blue-600"
                                                    checked={selectedProductIds.includes(product.id)}
                                                    onChange={(e) =>
                                                        handleSelectProduct(product.id, e.target.checked)
                                                    }
                                                    aria-label={`Select ${product.name}`}
                                                />
                                            </td>

                                            {/* Product Thumbnail & Meta */}
                                            <td>
                                                <div className="product-table-cell flex min-w-[220px] items-center gap-3.5">
                                                    <div className="product-thumb-wrap product-image-surface relative h-12 w-12 shrink-0 overflow-hidden rounded-[10px] border border-slate-200 bg-slate-100 shadow-[0_1px_4px_rgba(0,0,0,0.04)]">
                                                        <ProductImage
                                                            src={product.image}
                                                            alt={product.name}
                                                            className="product-table-thumb block h-full w-full object-cover"
                                                        />
                                                        {product.isnew && (
                                                            <span className="thumb-new-tag absolute bottom-0.5 left-0.5 rounded bg-blue-600 px-1 py-px text-[9px] font-extrabold tracking-[0.04em] text-white">NEW</span>
                                                        )}
                                                    </div>
                                                    <div className="product-cell-meta flex flex-col gap-0.5">
                                                        <span className="product-cell-name text-sm font-bold leading-[1.35] text-gray-900">
                                                            {product.name}
                                                        </span>
                                                        <span className="product-cell-id font-mono text-[11px] font-semibold text-slate-500">
                                                            ID: #{String(product.id).slice(-6)}
                                                        </span>
                                                    </div>
                                                </div>
                                            </td>

                                            {/* Category Badge */}
                                            <td>
                                                <span
                                                    className={`category-pill inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold ${getCategoryClass(
                                                        product.category
                                                    )}`}
                                                >
                                                    {product.category}
                                                </span>
                                            </td>

                                            {/* Price */}
                                            <td>
                                                <div className="price-cell flex flex-col gap-0.5">
                                                    <span className="price-current text-sm font-bold text-gray-900">
                                                        {formatStoreCurrency(product.price, settings)}
                                                    </span>
                                                    {product.originalPrice && (
                                                        <span className="price-original text-[11px] text-slate-500 line-through">
                                                            {formatStoreCurrency(product.originalPrice, settings)}
                                                        </span>
                                                    )}
                                                </div>
                                            </td>

                                            {/* Stock Quantity */}
                                            <td>
                                                <div className="stock-quantity-cell">
                                                    <span
                                                        className={`stock-badge inline-flex items-center whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-semibold ${isOutOfStock
                                                            ? "border-red-200 bg-red-50 text-red-800"
                                                            : isLowStock
                                                                ? "border-amber-200 bg-amber-50 text-amber-900"
                                                                : "border-emerald-200 bg-emerald-50 text-emerald-800"
                                                            }`}
                                                    >
                                                        {product.stock || 0}{" "}
                                                        {product.stock === 1 ? "unit" : "units"}
                                                    </span>
                                                    {product.variants && product.variants.length > 0 && (
                                                        <div className="product-variants-preview mt-1.5">
                                                            <button
                                                                type="button"
                                                                className="toggle-variants-btn cursor-pointer border-0 bg-transparent px-0 py-0.5 text-[11px] font-semibold text-blue-600 underline hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                                                                aria-expanded={Boolean(expandedProductVariants[product.id])}
                                                                onClick={() =>
                                                                    setExpandedProductVariants((prev) => ({
                                                                        ...prev,
                                                                        [product.id]: !prev[product.id],
                                                                    }))
                                                                }
                                                            >
                                                                {expandedProductVariants[product.id]
                                                                    ? "Hide Variants ▲"
                                                                    : `${product.variants.length} Variants ▼`}
                                                            </button>
                                                            {expandedProductVariants[product.id] && (
                                                                <div className="variants-dropdown-list mt-1.5 flex max-h-[140px] min-w-[170px] flex-col gap-1 overflow-y-auto rounded-md border border-slate-200 bg-slate-50 p-2 text-[11px]">
                                                                    {product.variants.map((v) => (
                                                                        <div key={v.id} className="variant-preview-item flex justify-between gap-2 border-b border-dashed border-slate-200 py-0.5 text-slate-700 [&:last-child]:border-b-0">
                                                                            <span className="variant-preview-name font-semibold">
                                                                                {[v.size && `Size: ${v.size}`, v.color && `Color: ${v.color}`].filter(Boolean).join(" / ")}
                                                                            </span>
                                                                            <span className="variant-preview-stock font-medium text-emerald-600">
                                                                                {v.stock} in stock
                                                                            </span>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            </td>

                                            {/* Status */}
                                            <td>
                                                <span
                                                    className={`status-badge ${stockStatus.className}`}
                                                >
                                                    <span
                                                        className="status-badge-dot"
                                                        aria-hidden="true"
                                                    ></span>
                                                    {stockStatus.label}
                                                </span>
                                            </td>

                                            {/* Actions */}
                                            <td>
                                                <div className="product-actions-cell flex items-center gap-2 whitespace-nowrap">
                                                    <Link
                                                        to={`/products/${product.id}`}
                                                        className={`admin-action-btn view-btn ${ADMIN_ACTION_BUTTON_CLASSES} ${ADMIN_ACTION_VIEW_CLASSES}`}
                                                        title="Preview product in storefront"
                                                    >
                                                        <span aria-hidden="true">👁️</span> View
                                                    </Link>

                                                    <button
                                                        type="button"
                                                        className={`admin-action-btn delete-btn ${ADMIN_ACTION_BUTTON_CLASSES} ${ADMIN_ACTION_DELETE_CLASSES}`}
                                                        onClick={() =>
                                                            handleDeleteProduct(product.id, product.name)
                                                        }
                                                        title="Delete product"
                                                    >
                                                        <span aria-hidden="true">🗑️</span> Delete
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className={`admin-action-btn view-btn ${ADMIN_ACTION_BUTTON_CLASSES} ${ADMIN_ACTION_VIEW_CLASSES}`}
                                                        onClick={() => handleEditProduct(product)}
                                                    >
                                                        Edit
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className={`admin-action-btn ${ADMIN_ACTION_BUTTON_CLASSES} border-gray-200 bg-white text-gray-700 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-600 hover:-translate-y-px`}
                                                        onClick={() => {
                                                            setRestockProductId(
                                                                restockProductId === product.id ? null : product.id
                                                            );
                                                            setRestockQuantity("");
                                                            setRestockVariantId("");
                                                        }}
                                                    >
                                                        Restock
                                                    </button>

                                                    {restockProductId === product.id && (
                                                        <form
                                                            onSubmit={(e) => handleRestock(e, product.id)}
                                                            className="restock-form mt-2 flex flex-wrap gap-1.5"
                                                        >
                                                            {Array.isArray(product.variants) && product.variants.length > 0 && (
                                                                <select
                                                                    className="rounded-[5px] border border-slate-300 bg-white px-2 py-[7px] text-xs focus-visible:outline-2 focus-visible:outline-blue-500"
                                                                    value={restockVariantId}
                                                                    aria-label={`Variant to restock for ${product.name}`}
                                                                    onChange={(e) => setRestockVariantId(e.target.value)}
                                                                    required
                                                                >
                                                                    <option value="">Select Variant to Restock</option>
                                                                    {product.variants.map((v) => (
                                                                        <option key={v.id} value={v.id}>
                                                                            {[v.size && `Size: ${v.size}`, v.color && `Color: ${v.color}`].filter(Boolean).join(" / ")} (Current Stock: {v.stock})
                                                                        </option>
                                                                    ))}
                                                                </select>
                                                            )}
                                                            <input
                                                                className="w-[90px] min-w-0 rounded-[5px] border border-slate-300 p-[7px] text-xs"
                                                                type="number"
                                                                min="1"
                                                                step="1"
                                                                placeholder="Quantity"
                                                                aria-label={`Quantity to restock for ${product.name}`}
                                                                value={restockQuantity}
                                                                onChange={(e) => setRestockQuantity(e.target.value)}
                                                                required
                                                            />

                                                            <button type="submit" className="cursor-pointer rounded-[5px] border-0 bg-blue-600 px-2.5 py-[7px] text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-blue-600">
                                                                Add Stock
                                                            </button>

                                                            <button
                                                                type="button"
                                                                className="cursor-pointer rounded-[5px] border-0 bg-slate-500 px-2.5 py-[7px] text-white hover:bg-slate-600 focus-visible:outline-2 focus-visible:outline-slate-600"
                                                                onClick={() => {
                                                                    setRestockProductId(null);
                                                                    setRestockQuantity("");
                                                                    setRestockVariantId("");
                                                                }}
                                                            >
                                                                Cancel
                                                            </button>
                                                        </form>
                                                    )}
                                                    <button
                                                        type="button"
                                                        className={`admin-action-btn ${ADMIN_ACTION_BUTTON_CLASSES} border-gray-200 bg-white text-gray-700 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-600 hover:-translate-y-px`}
                                                        onClick={() => {
                                                            setAdjustmentProductId(
                                                                adjustmentProductId === product.id ? null : product.id
                                                            );
                                                            setAdjustmentQuantity("");
                                                            setAdjustmentReason("Damaged");
                                                            setAdjustmentVariantId("");
                                                        }}
                                                    >
                                                        Adjust Stock
                                                    </button>

                                                    {adjustmentProductId === product.id && (
                                                        <form
                                                            className="restock-form mt-2 flex flex-wrap gap-1.5"
                                                            onSubmit={(e) => handleStockAdjustment(e, product.id)}
                                                        >
                                                            {Array.isArray(product.variants) && product.variants.length > 0 && (
                                                                <select
                                                                    className="rounded-[5px] border border-slate-300 bg-white px-2 py-[7px] text-xs focus-visible:outline-2 focus-visible:outline-blue-500"
                                                                    value={adjustmentVariantId}
                                                                    aria-label={`Variant for stock adjustment of ${product.name}`}
                                                                    onChange={(e) => setAdjustmentVariantId(e.target.value)}
                                                                    required
                                                                >
                                                                    <option value="">Select Variant to Adjust</option>
                                                                    {product.variants.map((v) => (
                                                                        <option key={v.id} value={v.id}>
                                                                            {[v.size && `Size: ${v.size}`, v.color && `Color: ${v.color}`].filter(Boolean).join(" / ")} (Current Stock: {v.stock})
                                                                        </option>
                                                                    ))}
                                                                </select>
                                                            )}
                                                            <input
                                                                className="w-[90px] min-w-0 rounded-[5px] border border-slate-300 p-[7px] text-xs"
                                                                type="number"
                                                                min="1"
                                                                step="1"
                                                                placeholder="Quantity to remove"
                                                                aria-label={`Quantity to remove from ${product.name}`}
                                                                value={adjustmentQuantity}
                                                                onChange={(e) => setAdjustmentQuantity(e.target.value)}
                                                                required
                                                            />

                                                            <select
                                                                className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800 outline-none focus:border-blue-500"
                                                                value={adjustmentReason}
                                                                aria-label={`Reason for stock adjustment of ${product.name}`}
                                                                onChange={(e) => setAdjustmentReason(e.target.value)}
                                                            >
                                                                <option value="Damaged">Damaged</option>
                                                                <option value="Lost">Lost</option>
                                                                <option value="Manual correction">Manual correction</option>
                                                            </select>

                                                            <button type="submit" className="cursor-pointer rounded-[5px] border-0 bg-blue-600 px-2.5 py-[7px] text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-blue-600">Confirm Adjustment</button>

                                                            <button
                                                                type="button"
                                                                className="cursor-pointer rounded-[5px] border-0 bg-slate-500 px-2.5 py-[7px] text-white hover:bg-slate-600 focus-visible:outline-2 focus-visible:outline-slate-600"
                                                                onClick={() => {
                                                                    setAdjustmentProductId(null);
                                                                    setAdjustmentVariantId("");
                                                                }}
                                                            >
                                                                Cancel
                                                            </button>
                                                        </form>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </div>
    );
}

export default AdminProducts;
