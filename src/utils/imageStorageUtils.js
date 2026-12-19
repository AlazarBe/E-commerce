import { DEFAULT_PRODUCT_IMAGE, getSafeImage } from "./variantUtils.js";

export const PRODUCT_IMAGE_REF_PREFIX = "idb://product-images/";
export const IMAGE_DB_NAME = "ecommerce-media-db";
export const IMAGE_DB_VERSION = 1;
export const IMAGE_STORE_NAME = "productImages";
export const MAX_IMAGE_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_IMAGE_DIMENSION = 1200;

export const SUPPORTED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
];

const SUPPORTED_IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];

const objectUrlCache = new Map();
const pendingResolutions = new Map();

export const isStoredImageRef = (value) =>
  typeof value === "string" &&
  value.trim().startsWith(PRODUCT_IMAGE_REF_PREFIX);

export const extractStoredImageId = (ref) => {
  if (!isStoredImageRef(ref)) return "";
  return ref.trim().slice(PRODUCT_IMAGE_REF_PREFIX.length);
};

export const buildStoredImageRef = (id) => `${PRODUCT_IMAGE_REF_PREFIX}${id}`;

export const getCachedProductImageUrl = (ref) => {
  if (!isStoredImageRef(ref)) return null;
  return objectUrlCache.get(ref.trim()) || null;
};

export const clearProductImageCache = (ref) => {
  if (typeof ref === "string" && ref.trim()) {
    const key = ref.trim();
    const cachedUrl = objectUrlCache.get(key);
    if (cachedUrl && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
      try {
        URL.revokeObjectURL(cachedUrl);
      } catch {
        // Ignore revoke errors
      }
    }
    objectUrlCache.delete(key);
    pendingResolutions.delete(key);
    return;
  }

  for (const cachedUrl of objectUrlCache.values()) {
    if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
      try {
        URL.revokeObjectURL(cachedUrl);
      } catch {
        // Ignore revoke errors
      }
    }
  }
  objectUrlCache.clear();
  pendingResolutions.clear();
};

const inferMimeTypeFromName = (name) => {
  if (typeof name !== "string") return "";
  const lower = name.trim().toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  return "";
};

/**
 * Validates an uploaded image file for format and size before processing.
 *
 * @param {File|Blob|null|undefined} file
 * @returns {{ valid: boolean, error?: string, mimeType?: string }}
 */
export const validateProductImageFile = (file) => {
  if (!file || typeof file !== "object") {
    return { valid: false, error: "Please select an image file to upload." };
  }

  const rawType = typeof file.type === "string" ? file.type.trim().toLowerCase() : "";
  const normalizedType =
    rawType === "image/jpg"
      ? "image/jpeg"
      : rawType || inferMimeTypeFromName(file.name);

  const hasValidExtension =
    typeof file.name === "string"
      ? SUPPORTED_IMAGE_EXTENSIONS.some((ext) =>
          file.name.trim().toLowerCase().endsWith(ext)
        )
      : true;

  if (!SUPPORTED_IMAGE_MIME_TYPES.includes(normalizedType) || (!rawType && !hasValidExtension)) {
    return {
      valid: false,
      error: "Unsupported image format. Please upload a JPG, PNG, or WebP image.",
    };
  }

  const size = Number(file.size);
  if (!Number.isFinite(size) || size <= 0) {
    return {
      valid: false,
      error: "The selected image file is empty or unreadable.",
    };
  }

  if (size > MAX_IMAGE_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: "Image file is too large. Maximum allowed size is 5 MB.",
    };
  }

  return { valid: true, mimeType: normalizedType };
};

const decodeImageDimensions = async (file) => {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file);
    try {
      return {
        width: bitmap.width,
        height: bitmap.height,
        source: bitmap,
        cleanup: () => bitmap.close?.(),
      };
    } catch (error) {
      bitmap.close?.();
      throw error;
    }
  }

  if (
    typeof Image === "undefined" ||
    typeof URL === "undefined" ||
    typeof URL.createObjectURL !== "function"
  ) {
    throw new Error("Image decoding is unavailable in this environment.");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("Corrupted or unreadable image."));
      element.src = objectUrl;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      source: img,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
};

/**
 * Validates, decodes, resizes (preserving aspect ratio), and compresses an uploaded image.
 *
 * @param {File|Blob} file
 * @param {{ maxDimension?: number, quality?: number }} [options]
 * @returns {Promise<{ success: boolean, blob?: Blob, mimeType?: string, width?: number, height?: number, size?: number, error?: string }>}
 */
export const processProductImageFile = async (file, options = {}) => {
  const validation = validateProductImageFile(file);
  if (!validation.valid) {
    return { success: false, error: validation.error };
  }

  const maxDimension = options.maxDimension ?? MAX_IMAGE_DIMENSION;
  const quality = options.quality ?? 0.82;

  let decoded;
  try {
    decoded = await decodeImageDimensions(file);
  } catch {
    return {
      success: false,
      error: "The selected image is corrupted or unreadable. Please choose another file.",
    };
  }

  try {
    const { width, height, source } = decoded;
    if (!width || !height || width <= 0 || height <= 0) {
      return {
        success: false,
        error: "The selected image has invalid dimensions.",
      };
    }

    const scale = Math.min(1, maxDimension / Math.max(width, height));
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));
    const needsResize = scale < 1;
    const isAlreadyCompact = !needsResize && file.size <= 350 * 1024;

    if (isAlreadyCompact || typeof document === "undefined") {
      return {
        success: true,
        blob: file,
        mimeType: validation.mimeType,
        width: targetWidth,
        height: targetHeight,
        size: file.size,
      };
    }

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return {
        success: true,
        blob: file,
        mimeType: validation.mimeType,
        width,
        height,
        size: file.size,
      };
    }

    ctx.drawImage(source, 0, 0, targetWidth, targetHeight);
    const outputMime =
      validation.mimeType === "image/png" ? "image/webp" : validation.mimeType;

    const compressedBlob = await new Promise((resolve) => {
      canvas.toBlob(
        (blob) => resolve(blob || null),
        outputMime,
        quality
      );
    });

    if (!compressedBlob || (!needsResize && compressedBlob.size >= file.size)) {
      return {
        success: true,
        blob: file,
        mimeType: validation.mimeType,
        width,
        height,
        size: file.size,
      };
    }

    return {
      success: true,
      blob: compressedBlob,
      mimeType: compressedBlob.type || outputMime,
      width: targetWidth,
      height: targetHeight,
      size: compressedBlob.size,
    };
  } finally {
    decoded.cleanup?.();
  }
};

const openImageDatabase = (idbFactory = globalThis.indexedDB) => {
  if (!idbFactory || typeof idbFactory.open !== "function") {
    return Promise.reject(new Error("IndexedDB is unavailable in this browser."));
  }

  return new Promise((resolve, reject) => {
    const request = idbFactory.open(IMAGE_DB_NAME, IMAGE_DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(IMAGE_STORE_NAME)) {
        db.createObjectStore(IMAGE_STORE_NAME, { keyPath: "id" });
      }
    };

    request.onsuccess = (event) => resolve(event.target.result);
    request.onerror = () =>
      reject(request.error || new Error("Could not open IndexedDB image store."));
    request.onblocked = () =>
      reject(new Error("IndexedDB image store is blocked."));
  });
};

const createImageId = () =>
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `img_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

/**
 * Stores a processed image Blob and metadata in IndexedDB and returns its stable `idb://` reference.
 *
 * @param {Blob} blob
 * @param {{ id?: string, mimeType?: string, width?: number, height?: number, fileName?: string, indexedDB?: IDBFactory }} [metadata]
 * @returns {Promise<{ success: boolean, ref?: string, id?: string, error?: string }>}
 */
export const saveProductImage = async (blob, metadata = {}) => {
  if (!blob || typeof blob !== "object") {
    return { success: false, error: "No image data to save." };
  }

  const id = metadata.id || createImageId();
  const record = {
    id,
    blob,
    mimeType: metadata.mimeType || blob.type || "image/webp",
    size: Number(blob.size) || 0,
    width: metadata.width ?? null,
    height: metadata.height ?? null,
    fileName: typeof metadata.fileName === "string" ? metadata.fileName : "upload",
    createdAt: new Date().toISOString(),
  };

  let db;
  try {
    db = await openImageDatabase(metadata.indexedDB);
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IMAGE_STORE_NAME, "readwrite");
      const store = tx.objectStore(IMAGE_STORE_NAME);
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error || new Error("Failed to write image to IndexedDB."));
      tx.onabort = () =>
        reject(tx.error || new Error("Image write transaction aborted."));
    });
    return { success: true, id, ref: buildStoredImageRef(id) };
  } catch (error) {
    console.error("Failed to save product image in IndexedDB.", error);
    return {
      success: false,
      error: "Could not save the uploaded image to browser storage.",
    };
  } finally {
    db?.close?.();
  }
};

/**
 * Retrieves an image record from IndexedDB by `idb://` reference or raw ID.
 *
 * @param {string} refOrId
 * @param {{ indexedDB?: IDBFactory }} [options]
 * @returns {Promise<Object|null>}
 */
export const getProductImage = async (refOrId, options = {}) => {
  const id = isStoredImageRef(refOrId)
    ? extractStoredImageId(refOrId)
    : typeof refOrId === "string"
      ? refOrId.trim()
      : "";
  if (!id) return null;

  let db;
  try {
    db = await openImageDatabase(options.indexedDB);
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IMAGE_STORE_NAME, "readonly");
      const store = tx.objectStore(IMAGE_STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () =>
        reject(req.error || new Error("Failed to read image from IndexedDB."));
    });
  } catch (error) {
    console.error("Failed to read product image from IndexedDB.", error);
    return null;
  } finally {
    db?.close?.();
  }
};

/**
 * Deletes an image record from IndexedDB by `idb://` reference or raw ID.
 *
 * @param {string} refOrId
 * @param {{ indexedDB?: IDBFactory }} [options]
 * @returns {Promise<boolean>}
 */
export const deleteProductImage = async (refOrId, options = {}) => {
  const ref = isStoredImageRef(refOrId)
    ? refOrId.trim()
    : typeof refOrId === "string" && refOrId.trim()
      ? buildStoredImageRef(refOrId.trim())
      : "";
  const id = extractStoredImageId(ref);
  if (!id) return false;

  clearProductImageCache(ref);

  let db;
  try {
    db = await openImageDatabase(options.indexedDB);
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IMAGE_STORE_NAME, "readwrite");
      const store = tx.objectStore(IMAGE_STORE_NAME);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error || new Error("Failed to delete image from IndexedDB."));
    });
    return true;
  } catch (error) {
    console.error("Failed to delete product image from IndexedDB.", error);
    return false;
  } finally {
    db?.close?.();
  }
};

/**
 * Deletes an `idb://` image only when no remaining product (or optional extra items) references it.
 *
 * @param {string} imageRef
 * @param {Array<Object>} [remainingProducts=[]]
 * @param {{ indexedDB?: IDBFactory, extraReferences?: Array<string> }} [options]
 * @returns {Promise<boolean>}
 */
export const deleteProductImageIfUnreferenced = async (
  imageRef,
  remainingProducts = [],
  options = {}
) => {
  if (!isStoredImageRef(imageRef)) return false;
  const targetRef = imageRef.trim();

  const referencedByProduct = (
    Array.isArray(remainingProducts) ? remainingProducts : []
  ).some((product) => product?.image?.trim?.() === targetRef);

  if (referencedByProduct) return false;

  const extraRefs = Array.isArray(options.extraReferences)
    ? options.extraReferences
    : [];
  if (extraRefs.some((ref) => typeof ref === "string" && ref.trim() === targetRef)) {
    return false;
  }

  return deleteProductImage(targetRef, options);
};

/**
 * Resolves any product image string (external URL or `idb://` reference) to a renderable `src` URL.
 * Falls back to `DEFAULT_PRODUCT_IMAGE` if missing or unreadable.
 *
 * @param {string|null|undefined} imageRef
 * @param {{ indexedDB?: IDBFactory }} [options]
 * @returns {Promise<string>}
 */
export const resolveProductImageUrl = async (imageRef, options = {}) => {
  if (!isStoredImageRef(imageRef)) {
    return getSafeImage(imageRef);
  }

  const key = imageRef.trim();
  const cached = objectUrlCache.get(key);
  if (cached) return cached;

  if (pendingResolutions.has(key)) {
    return pendingResolutions.get(key);
  }

  const promise = (async () => {
    const record = await getProductImage(key, options);
    if (
      !record?.blob ||
      typeof URL === "undefined" ||
      typeof URL.createObjectURL !== "function"
    ) {
      return DEFAULT_PRODUCT_IMAGE;
    }

    try {
      const objectUrl = URL.createObjectURL(record.blob);
      objectUrlCache.set(key, objectUrl);
      return objectUrl;
    } catch {
      return DEFAULT_PRODUCT_IMAGE;
    }
  })().finally(() => {
    pendingResolutions.delete(key);
  });

  pendingResolutions.set(key, promise);
  return promise;
};
