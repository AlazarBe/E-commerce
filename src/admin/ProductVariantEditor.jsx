import { useState } from "react";
import {
    ADMIN_ACTION_BUTTON_CLASSES,
    ADMIN_ACTION_DELETE_CLASSES,
    ADMIN_PRIMARY_BUTTON_CLASSES,
    ADMIN_SECONDARY_BUTTON_CLASSES,
} from "./adminButtonClasses";
import {
    isValidNonNegativeWholeStock,
    validateVariantStocks,
} from "../utils/variantUtils";

const COMMON_SIZES = ["XS", "S", "M", "L", "XL", "XXL"];
const COMMON_COLORS = ["Black", "White", "Blue", "Red", "Green", "Gray", "Navy", "Yellow"];
const VARIANT_TYPE_BUTTON_CLASSES =
    "cursor-pointer rounded-lg border border-slate-300 bg-white px-[14px] py-[7px] text-[13px] font-semibold text-slate-600 transition-all hover:border-slate-400 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600";
const VARIANT_CHIP_CLASSES =
    "cursor-pointer rounded-md border border-slate-300 bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600";
const VARIANT_INPUT_CLASSES =
    "min-w-0 rounded-md border border-slate-300 bg-white px-3 py-[7px] text-[13px] text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-500";

function generateVariantId() {
    return "var_" + Math.random().toString(36).substring(2, 9) + "_" + Date.now().toString(36);
}

function ProductVariantEditor({
    variantType,
    setVariantType,
    variants,
    setVariants,
    error,
    setError,
}) {
    const [sizeInput, setSizeInput] = useState("");
    const [colorInput, setColorInput] = useState("");
    const [selectedSizes, setSelectedSizes] = useState(["S", "M", "L"]);
    const [selectedColors, setSelectedColors] = useState(["Black", "White"]);
    const [defaultStock, setDefaultStock] = useState(10);

    // Manual combination addition state
    const [manualSize, setManualSize] = useState("");
    const [manualColor, setManualColor] = useState("");
    const [manualStock, setManualStock] = useState(10);

    const handleTypeChange = (newType) => {
        setVariantType(newType);
        if (setError) setError(null);
        if (newType === "none") {
            setVariants([]);
        }
    };

    const addSizeTag = (size) => {
        const trimmed = (size || sizeInput).trim();
        if (!trimmed) return;
        if (!selectedSizes.includes(trimmed)) {
            setSelectedSizes([...selectedSizes, trimmed]);
        }
        setSizeInput("");
    };

    const removeSizeTag = (sizeToRemove) => {
        setSelectedSizes(selectedSizes.filter((s) => s !== sizeToRemove));
    };

    const addColorTag = (color) => {
        const trimmed = (color || colorInput).trim();
        if (!trimmed) return;
        if (!selectedColors.includes(trimmed)) {
            setSelectedColors([...selectedColors, trimmed]);
        }
        setColorInput("");
    };

    const removeColorTag = (colorToRemove) => {
        setSelectedColors(selectedColors.filter((c) => c !== colorToRemove));
    };

    const handleGenerateCombinations = () => {
        if (setError) setError(null);
        if (!isValidNonNegativeWholeStock(defaultStock)) {
            if (setError) setError("Default stock must be a non-negative whole number.");
            return;
        }
        const parsedStock = Number(defaultStock);
        let newCombos = [];

        if (variantType === "sizes") {
            if (selectedSizes.length === 0) {
                if (setError) setError("Please add at least one size before generating combinations.");
                return;
            }
            newCombos = selectedSizes.map((size) => {
                const existing = variants.find((v) => v.size?.toLowerCase() === size.toLowerCase());
                return {
                    id: existing?.id || generateVariantId(),
                    size,
                    color: null,
                    stock: existing ? existing.stock : parsedStock,
                };
            });
        } else if (variantType === "colors") {
            if (selectedColors.length === 0) {
                if (setError) setError("Please add at least one color before generating combinations.");
                return;
            }
            newCombos = selectedColors.map((color) => {
                const existing = variants.find((v) => v.color?.toLowerCase() === color.toLowerCase());
                return {
                    id: existing?.id || generateVariantId(),
                    size: null,
                    color,
                    stock: existing ? existing.stock : parsedStock,
                };
            });
        } else if (variantType === "both") {
            if (selectedSizes.length === 0 || selectedColors.length === 0) {
                if (setError) setError("Please add at least one size and one color before generating combinations.");
                return;
            }
            selectedSizes.forEach((size) => {
                selectedColors.forEach((color) => {
                    const existing = variants.find(
                        (v) =>
                            v.size?.toLowerCase() === size.toLowerCase() &&
                            v.color?.toLowerCase() === color.toLowerCase()
                    );
                    newCombos.push({
                        id: existing?.id || generateVariantId(),
                        size,
                        color,
                        stock: existing ? existing.stock : parsedStock,
                    });
                });
            });
        }

        setVariants(newCombos);
    };

    const handleAddManualCombination = (e) => {
        e.preventDefault();
        if (setError) setError(null);

        if (!isValidNonNegativeWholeStock(manualStock)) {
            if (setError) setError("Variant stock must be a non-negative whole number.");
            return;
        }
        const stockNum = Number(manualStock);

        if (variantType === "sizes") {
            const size = manualSize.trim();
            if (!size) {
                if (setError) setError("Please provide a size for the variant.");
                return;
            }
            const exists = variants.some((v) => v.size?.toLowerCase() === size.toLowerCase());
            if (exists) {
                if (setError) setError(`Variant with size "${size}" already exists.`);
                return;
            }
            setVariants([
                ...variants,
                { id: generateVariantId(), size, color: null, stock: stockNum },
            ]);
            setManualSize("");
        } else if (variantType === "colors") {
            const color = manualColor.trim();
            if (!color) {
                if (setError) setError("Please provide a color for the variant.");
                return;
            }
            const exists = variants.some((v) => v.color?.toLowerCase() === color.toLowerCase());
            if (exists) {
                if (setError) setError(`Variant with color "${color}" already exists.`);
                return;
            }
            setVariants([
                ...variants,
                { id: generateVariantId(), size: null, color, stock: stockNum },
            ]);
            setManualColor("");
        } else if (variantType === "both") {
            const size = manualSize.trim();
            const color = manualColor.trim();
            if (!size || !color) {
                if (setError) setError("Please provide both size and color for this combination.");
                return;
            }
            const exists = variants.some(
                (v) =>
                    v.size?.toLowerCase() === size.toLowerCase() &&
                    v.color?.toLowerCase() === color.toLowerCase()
            );
            if (exists) {
                if (setError) setError(`Variant combination "${size} / ${color}" already exists.`);
                return;
            }
            setVariants([
                ...variants,
                { id: generateVariantId(), size, color, stock: stockNum },
            ]);
            setManualSize("");
            setManualColor("");
        }
    };

    const handleStockChange = (variantId, newStockStr) => {
        if (setError) setError(null);

        setVariants(
            variants.map((v) =>
                v.id === variantId ? { ...v, stock: newStockStr } : v
            )
        );
    };

    const handleRemoveVariant = (variantId) => {
        setVariants(variants.filter((v) => v.id !== variantId));
    };

    const stockValidation = validateVariantStocks(variants);
    const totalCalculatedStock = stockValidation.valid
        ? stockValidation.totalStock
        : "Invalid";

    return (
        <div className="product-variant-editor mt-6 w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-5">
            <div className="variant-editor-header">
                <h3 className="m-0 mb-1.5 text-base font-bold text-slate-800">Product Variants Configuration</h3>
                <p className="variant-editor-desc mb-4 mt-0 text-[13px] text-slate-500">
                    Configure sizes, colors, or both. Each combination will have its own independent stock.
                </p>
            </div>

            {/* Variant Type Selection */}
            <div className="variant-type-selector mb-5 flex flex-wrap items-center gap-3">
                <label className="variant-type-label text-sm font-semibold text-slate-700">Variant Type:</label>
                <div className="variant-type-options flex flex-wrap gap-2">
                    <button
                        type="button"
                        className={`variant-type-btn ${VARIANT_TYPE_BUTTON_CLASSES} ${variantType === "none" ? "active border-blue-600 bg-blue-600 text-white shadow-[0_2px_6px_rgba(37,99,235,0.25)]" : ""}`}
                        aria-pressed={variantType === "none"}
                        onClick={() => handleTypeChange("none")}
                    >
                        No Variants
                    </button>
                    <button
                        type="button"
                        className={`variant-type-btn ${VARIANT_TYPE_BUTTON_CLASSES} ${variantType === "sizes" ? "active border-blue-600 bg-blue-600 text-white shadow-[0_2px_6px_rgba(37,99,235,0.25)]" : ""}`}
                        aria-pressed={variantType === "sizes"}
                        onClick={() => handleTypeChange("sizes")}
                    >
                        Sizes Only
                    </button>
                    <button
                        type="button"
                        className={`variant-type-btn ${VARIANT_TYPE_BUTTON_CLASSES} ${variantType === "colors" ? "active border-blue-600 bg-blue-600 text-white shadow-[0_2px_6px_rgba(37,99,235,0.25)]" : ""}`}
                        aria-pressed={variantType === "colors"}
                        onClick={() => handleTypeChange("colors")}
                    >
                        Colors Only
                    </button>
                    <button
                        type="button"
                        className={`variant-type-btn ${VARIANT_TYPE_BUTTON_CLASSES} ${variantType === "both" ? "active border-blue-600 bg-blue-600 text-white shadow-[0_2px_6px_rgba(37,99,235,0.25)]" : ""}`}
                        aria-pressed={variantType === "both"}
                        onClick={() => handleTypeChange("both")}
                    >
                        Sizes & Colors
                    </button>
                </div>
            </div>

            {variantType !== "none" && (
                <div className="variant-builder-container flex flex-col gap-[18px]">
                    {/* Size and Color Options Configurator */}
                    <div className="variant-options-grid grid grid-cols-[repeat(auto-fit,minmax(min(100%,280px),1fr))] gap-4">
                        {(variantType === "sizes" || variantType === "both") && (
                            <div className="variant-option-box rounded-[10px] border border-slate-200 bg-white p-4">
                                <label className="option-box-title mb-2.5 block text-[13px] font-bold uppercase tracking-[0.5px] text-slate-800">Sizes Options</label>
                                <div className="preset-chips mb-3 flex flex-wrap gap-1.5">
                                    {COMMON_SIZES.map((size) => (
                                        <button
                                            key={size}
                                            type="button"
                                            className={`chip-btn ${VARIANT_CHIP_CLASSES} ${selectedSizes.includes(size) ? "selected border-blue-300 bg-blue-100 text-blue-700" : ""}`}
                                            aria-pressed={selectedSizes.includes(size)}
                                            onClick={() =>
                                                selectedSizes.includes(size)
                                                    ? removeSizeTag(size)
                                                    : addSizeTag(size)
                                            }
                                        >
                                            {size} {selectedSizes.includes(size) ? "✓" : "+"}
                                        </button>
                                    ))}
                                </div>
                                <div className="custom-input-row mb-3 flex gap-2">
                                    <input
                                        className={`flex-1 ${VARIANT_INPUT_CLASSES}`}
                                        type="text"
                                        placeholder="Add custom size (e.g. 3XL, 32, 34)"
                                        aria-label="Add custom size"
                                        value={sizeInput}
                                        onChange={(e) => setSizeInput(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                                e.preventDefault();
                                                addSizeTag();
                                            }
                                        }}
                                    />
                                    <button
                                        type="button"
                                        className={`admin-btn-secondary ${ADMIN_SECONDARY_BUTTON_CLASSES}`}
                                        onClick={() => addSizeTag()}
                                    >
                                        Add
                                    </button>
                                </div>
                                <div className="active-tags-list flex flex-wrap gap-1.5">
                                    {selectedSizes.map((size) => (
                                        <span key={size} className="variant-tag inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
                                            {size}
                                            <button
                                                className="cursor-pointer border-0 bg-transparent p-0 text-[11px] font-bold text-red-500 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-red-500"
                                                type="button"
                                                onClick={() => removeSizeTag(size)}
                                                title="Remove size"
                                            >
                                                ✕
                                            </button>
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}

                        {(variantType === "colors" || variantType === "both") && (
                            <div className="variant-option-box rounded-[10px] border border-slate-200 bg-white p-4">
                                <label className="option-box-title mb-2.5 block text-[13px] font-bold uppercase tracking-[0.5px] text-slate-800">Colors Options</label>
                                <div className="preset-chips mb-3 flex flex-wrap gap-1.5">
                                    {COMMON_COLORS.map((color) => (
                                        <button
                                            key={color}
                                            type="button"
                                            className={`chip-btn ${VARIANT_CHIP_CLASSES} ${selectedColors.includes(color) ? "selected border-blue-300 bg-blue-100 text-blue-700" : ""}`}
                                            aria-pressed={selectedColors.includes(color)}
                                            onClick={() =>
                                                selectedColors.includes(color)
                                                    ? removeColorTag(color)
                                                    : addColorTag(color)
                                            }
                                        >
                                            {color} {selectedColors.includes(color) ? "✓" : "+"}
                                        </button>
                                    ))}
                                </div>
                                <div className="custom-input-row mb-3 flex gap-2">
                                    <input
                                        className={`flex-1 ${VARIANT_INPUT_CLASSES}`}
                                        type="text"
                                        placeholder="Add custom color (e.g. Olive, Coral)"
                                        aria-label="Add custom color"
                                        value={colorInput}
                                        onChange={(e) => setColorInput(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                                e.preventDefault();
                                                addColorTag();
                                            }
                                        }}
                                    />
                                    <button
                                        type="button"
                                        className={`admin-btn-secondary ${ADMIN_SECONDARY_BUTTON_CLASSES}`}
                                        onClick={() => addColorTag()}
                                    >
                                        Add
                                    </button>
                                </div>
                                <div className="active-tags-list flex flex-wrap gap-1.5">
                                    {selectedColors.map((color) => (
                                        <span key={color} className="variant-tag inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
                                            {color}
                                            <button
                                                className="cursor-pointer border-0 bg-transparent p-0 text-[11px] font-bold text-red-500 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-red-500"
                                                type="button"
                                                onClick={() => removeColorTag(color)}
                                                title="Remove color"
                                            >
                                                ✕
                                            </button>
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Generator Toolbar */}
                    <div className="variant-generator-toolbar flex flex-wrap items-center justify-between gap-4 rounded-[10px] border border-dashed border-slate-300 bg-white px-4 py-3">
                        <div className="default-stock-wrap flex items-center gap-2 text-[13px] text-slate-600">
                            <label htmlFor="gen-default-stock">Default stock for new combos:</label>
                            <input
                                className={`w-[75px] ${VARIANT_INPUT_CLASSES}`}
                                id="gen-default-stock"
                                type="number"
                                min="0"
                                step="1"
                                value={defaultStock}
                                onChange={(e) => setDefaultStock(e.target.value)}
                            />
                        </div>
                        <button
                            type="button"
                            className={`admin-btn-secondary generate-combos-btn bg-slate-50 font-bold ${ADMIN_SECONDARY_BUTTON_CLASSES}`}
                            onClick={handleGenerateCombinations}
                        >
                            ⚡ Generate Combinations Table
                        </button>
                    </div>

                    {/* Manual Combination Adder */}
                    <div className="manual-combination-adder rounded-[10px] border border-slate-200 bg-white px-4 py-[14px]">
                        <h4 className="m-0 mb-2.5 text-[13px] font-semibold text-slate-700">Add Individual Variant Combination:</h4>
                        <div className="manual-adder-inputs flex flex-wrap gap-2.5">
                            {(variantType === "sizes" || variantType === "both") && (
                                <input
                                    className={`min-w-[120px] flex-1 ${VARIANT_INPUT_CLASSES}`}
                                    type="text"
                                    placeholder="Size (e.g. S, M, L)"
                                    aria-label="Variant size"
                                    value={manualSize}
                                    onChange={(e) => setManualSize(e.target.value)}
                                />
                            )}
                            {(variantType === "colors" || variantType === "both") && (
                                <input
                                    className={`min-w-[120px] flex-1 ${VARIANT_INPUT_CLASSES}`}
                                    type="text"
                                    placeholder="Color (e.g. Black, White)"
                                    aria-label="Variant color"
                                    value={manualColor}
                                    onChange={(e) => setManualColor(e.target.value)}
                                />
                            )}
                            <input
                                className={`min-w-[120px] flex-1 ${VARIANT_INPUT_CLASSES}`}
                                type="number"
                                min="0"
                                step="1"
                                placeholder="Stock"
                                aria-label="Variant stock"
                                value={manualStock}
                                onChange={(e) => setManualStock(e.target.value)}
                            />
                            <button
                                type="button"
                                className={`admin-btn-primary ${ADMIN_PRIMARY_BUTTON_CLASSES}`}
                                onClick={handleAddManualCombination}
                            >
                                + Add Variant
                            </button>
                        </div>
                    </div>

                    {/* Error Display */}
                    {error && (
                        <div className="variant-error-alert rounded-lg border border-red-200 bg-red-50 px-[14px] py-2.5 text-[13px] font-medium text-red-700" role="alert">
                            ⚠️ {error}
                        </div>
                    )}

                    {/* Combinations Table */}
                    <div className="variant-table-container rounded-[10px] border border-slate-200 bg-white p-4">
                        <div className="variant-table-header-info mb-[14px] flex flex-wrap items-center justify-between gap-2.5">
                            <h4 className="m-0 text-sm font-bold text-slate-800">Configured Variants ({variants.length})</h4>
                            <span className="total-stock-badge rounded-md border border-teal-100 bg-teal-50 px-2.5 py-1 text-[13px] text-teal-700">
                                Total Variant Stock: <strong>{totalCalculatedStock}</strong> units
                            </span>
                        </div>

                        {variants.length === 0 ? (
                            <div className="empty-variants-message rounded-lg bg-slate-50 p-6 text-center text-[13px] italic text-slate-600">
                                No variant combinations configured yet. Click "Generate Combinations Table" or add individual variants above.
                            </div>
                        ) : (
                            <div className="variant-table-wrapper overflow-x-auto">
                                <table className="admin-variants-table w-full border-collapse text-left text-[13px] [&_th]:border-b [&_th]:border-slate-200 [&_th]:bg-slate-50 [&_th]:px-3 [&_th]:py-2.5 [&_th]:font-semibold [&_th]:text-slate-600 [&_td]:border-b [&_td]:border-slate-100 [&_td]:px-3 [&_td]:py-2.5 [&_td]:align-middle">
                                    <thead>
                                        <tr>
                                            <th>Variant ID</th>
                                            {(variantType === "sizes" || variantType === "both") && <th>Size</th>}
                                            {(variantType === "colors" || variantType === "both") && <th>Color</th>}
                                            <th>Stock Quantity</th>
                                            <th>Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {variants.map((v, idx) => (
                                            <tr key={v.id || idx}>
                                                <td className="variant-id-cell">
                                                    <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-500">{v.id || `var-${idx}`}</code>
                                                </td>
                                                {(variantType === "sizes" || variantType === "both") && (
                                                    <td className="variant-size-cell">
                                                        <span className="spec-badge inline-block rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-800">{v.size || "—"}</span>
                                                    </td>
                                                )}
                                                {(variantType === "colors" || variantType === "both") && (
                                                    <td className="variant-color-cell">
                                                        <span className="spec-badge inline-block rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-800">{v.color || "—"}</span>
                                                    </td>
                                                )}
                                                <td className="variant-stock-cell">
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        step="1"
                                                        className="variant-stock-input w-[90px] rounded-md border border-slate-300 px-2.5 py-1.5 text-[13px] focus-visible:outline-2 focus-visible:outline-blue-500"
                                                        aria-label={`Stock for ${[
                                                            v.size && `size ${v.size}`,
                                                            v.color && `color ${v.color}`,
                                                        ].filter(Boolean).join(", ") || `variant ${idx + 1}`}`}
                                                        value={v.stock ?? ""}
                                                        onChange={(e) => handleStockChange(v.id, e.target.value)}
                                                    />
                                                </td>
                                                <td className="variant-actions-cell w-20">
                                                    <button
                                                        type="button"
                                                        className={`admin-action-btn delete-btn ${ADMIN_ACTION_BUTTON_CLASSES} ${ADMIN_ACTION_DELETE_CLASSES}`}
                                                        onClick={() => handleRemoveVariant(v.id)}
                                                        title="Remove variant"
                                                    >
                                                        ✕ Remove
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}

export default ProductVariantEditor;
