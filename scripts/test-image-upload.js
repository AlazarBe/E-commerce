/* global global, process */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildStoredImageRef,
  clearProductImageCache,
  deleteProductImage,
  deleteProductImageIfUnreferenced,
  getProductImage,
  isStoredImageRef,
  MAX_IMAGE_FILE_SIZE_BYTES,
  processProductImageFile,
  resolveProductImageUrl,
  saveProductImage,
  validateProductImageFile,
} from "../src/utils/imageStorageUtils.js";
import { DEFAULT_PRODUCT_IMAGE } from "../src/utils/variantUtils.js";

const require = createRequire(import.meta.url);
const { createServer } = await import(require.resolve("vite"));
const React = (await import(require.resolve("react"))).default;

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptsDir, "..");

function createMockIndexedDB({ failOpen = false } = {}) {
  const stores = new Map();

  const getStoreMap = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name);
  };

  return {
    stores,
    open: () => {
      const request = {
        result: null,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      };

      queueMicrotask(() => {
        if (failOpen) {
          request.error = new Error("IndexedDB unavailable");
          request.onerror?.({ target: request });
          return;
        }

        const db = {
          objectStoreNames: {
            contains: (name) => stores.has(name),
          },
          createObjectStore: (name) => {
            getStoreMap(name);
            return {};
          },
          transaction: (storeName) => {
            const map = getStoreMap(storeName);
            const tx = {
              error: null,
              oncomplete: null,
              onerror: null,
              onabort: null,
              objectStore: () => ({
                put: (record) => {
                  map.set(record.id, record);
                  queueMicrotask(() => tx.oncomplete?.());
                },
                get: (id) => {
                  const req = { result: undefined, onsuccess: null, onerror: null };
                  queueMicrotask(() => {
                    req.result = map.get(id);
                    req.onsuccess?.({ target: req });
                  });
                  return req;
                },
                delete: (id) => {
                  map.delete(id);
                  queueMicrotask(() => tx.oncomplete?.());
                },
              }),
            };
            return tx;
          },
          close: () => {},
        };

        request.result = db;
        request.onupgradeneeded?.({ target: request });
        request.onsuccess?.({ target: request });
      });

      return request;
    },
  };
}

async function runTests() {
  const originalCreateImageBitmap = global.createImageBitmap;
  const originalCreateObjectURL = global.URL?.createObjectURL;
  const originalRevokeObjectURL = global.URL?.revokeObjectURL;

  const mockIndexedDB = createMockIndexedDB();
  let urlCounter = 0;

  global.URL.createObjectURL = () => `blob:mock-url-${++urlCounter}`;
  global.URL.revokeObjectURL = () => {};

  try {
    // 1. Valid image types
    for (const [name, type] of [
      ["photo.jpg", "image/jpeg"],
      ["photo.png", "image/png"],
      ["photo.webp", "image/webp"],
    ]) {
      const file = new Blob(["fake-image-bytes"], { type });
      file.name = name;
      const res = validateProductImageFile(file);
      assert.equal(res.valid, true, `${type} should be valid`);
    }
    console.log("✅ Scenario 1: Valid JPG, PNG, and WebP files pass validation");

    // 2. Unsupported file types
    for (const [name, type] of [
      ["anim.gif", "image/gif"],
      ["vector.svg", "image/svg+xml"],
      ["doc.pdf", "application/pdf"],
    ]) {
      const badFile = new Blob(["bad"], { type });
      badFile.name = name;
      const res = validateProductImageFile(badFile);
      assert.equal(res.valid, false);
      assert.match(res.error, /Unsupported image format/i);
    }
    console.log("✅ Scenario 2: Unsupported file types are rejected with message");

    // 3. Oversized and empty files
    const oversized = {
      name: "huge.jpg",
      type: "image/jpeg",
      size: MAX_IMAGE_FILE_SIZE_BYTES + 1,
    };
    const overRes = validateProductImageFile(oversized);
    assert.equal(overRes.valid, false);
    assert.match(overRes.error, /5 MB/i);

    const emptyFile = { name: "empty.png", type: "image/png", size: 0 };
    assert.equal(validateProductImageFile(emptyFile).valid, false);
    console.log("✅ Scenario 3: Oversized (>5 MB) and empty files are rejected");

    // 4. Corrupted / unreadable image handling
    global.createImageBitmap = async () => {
      throw new Error("Decode error");
    };
    const corruptBlob = new Blob(["corrupt"], { type: "image/png" });
    corruptBlob.name = "corrupt.png";
    const corruptRes = await processProductImageFile(corruptBlob);
    assert.equal(corruptRes.success, false);
    assert.match(corruptRes.error, /corrupted or unreadable/i);
    console.log("✅ Scenario 4: Corrupted/unreadable images fail safely");

    // 5. Image processing & IndexedDB persistence across refresh (cache clear)
    global.createImageBitmap = async () => ({
      width: 2400,
      height: 1200,
      close: () => {},
    });
    const validBlob = new Blob(["valid-image-data"], { type: "image/jpeg" });
    validBlob.name = "camera.jpg";
    const processed = await processProductImageFile(validBlob);
    assert.equal(processed.success, true);
    assert.equal(processed.width, 1200);
    assert.equal(processed.height, 600);

    const saved = await saveProductImage(processed.blob, {
      mimeType: processed.mimeType,
      width: processed.width,
      height: processed.height,
      fileName: "camera.jpg",
      indexedDB: mockIndexedDB,
    });
    assert.equal(saved.success, true);
    assert.equal(isStoredImageRef(saved.ref), true);

    const resolved1 = await resolveProductImageUrl(saved.ref, {
      indexedDB: mockIndexedDB,
    });
    assert.ok(resolved1.startsWith("blob:mock-url-"));

    // Simulate page refresh by clearing in-memory URL cache
    clearProductImageCache();
    const resolvedAfterRefresh = await resolveProductImageUrl(saved.ref, {
      indexedDB: mockIndexedDB,
    });
    assert.ok(resolvedAfterRefresh.startsWith("blob:mock-url-"));
    assert.notEqual(resolvedAfterRefresh, DEFAULT_PRODUCT_IMAGE);
    console.log("✅ Scenario 5: Image processing, IndexedDB save, and persistence after refresh verified");

    // 6. Existing URL compatibility & ProductImage rendering
    const externalUrl = "https://images.unsplash.com/photo-1546435770-a3e426bf472b?auto=format&fit=crop&w=800&q=80";
    assert.equal(
      await resolveProductImageUrl(externalUrl, { indexedDB: mockIndexedDB }),
      externalUrl
    );

    const vite = await createServer({
      root: projectRoot,
      server: { middlewareMode: true },
      appType: "custom",
      logLevel: "silent",
    });
    try {
      const { renderToStaticMarkup } = await import(
        require.resolve("react-dom/server")
      );
      const { default: ProductImage } = await vite.ssrLoadModule(
        "/src/components/ProductImage.jsx"
      );
      const htmlUrl = renderToStaticMarkup(
        React.createElement(ProductImage, { src: externalUrl, alt: "Headphones" })
      );
      assert.ok(htmlUrl.includes("photo-1546435770-a3e426bf472b"));
      const htmlMissing = renderToStaticMarkup(
        React.createElement(ProductImage, {
          src: buildStoredImageRef("nonexistent"),
          alt: "Missing",
        })
      );
      assert.ok(htmlMissing.includes("photo-1505740420928-5e560c06d30e"));
    } finally {
      await vite.close();
    }
    console.log("✅ Scenario 6: Existing URLs and ProductImage component verified");

    // 7. Safe deletion & shared reference protection
    const productsWithSharedRef = [
      { id: 1, name: "P1", image: saved.ref },
      { id: 2, name: "P2", image: saved.ref },
    ];
    const kept = await deleteProductImageIfUnreferenced(
      saved.ref,
      productsWithSharedRef.slice(1),
      { indexedDB: mockIndexedDB }
    );
    assert.equal(kept, false);
    assert.ok(
      await getProductImage(saved.ref, { indexedDB: mockIndexedDB }),
      "Shared image must not be deleted while another product references it"
    );

    const deleted = await deleteProductImageIfUnreferenced(saved.ref, [], {
      indexedDB: mockIndexedDB,
    });
    assert.equal(deleted, true);
    assert.equal(
      await getProductImage(saved.ref, { indexedDB: mockIndexedDB }),
      null
    );
    console.log("✅ Scenario 7: Safe image deletion and shared-reference protection verified");

    // 8. Missing image recovery
    const missingResolved = await resolveProductImageUrl(
      buildStoredImageRef("missing-id"),
      { indexedDB: mockIndexedDB }
    );
    assert.equal(missingResolved, DEFAULT_PRODUCT_IMAGE);
    console.log("✅ Scenario 8: Missing image record falls back safely to default image");

    // 9. IndexedDB failure handling
    const failingDB = createMockIndexedDB({ failOpen: true });
    const failedSave = await saveProductImage(validBlob, { indexedDB: failingDB });
    assert.equal(failedSave.success, false);
    assert.ok(failedSave.error);

    const failedRead = await getProductImage(buildStoredImageRef("any"), {
      indexedDB: failingDB,
    });
    assert.equal(failedRead, null);

    const failedDelete = await deleteProductImage(buildStoredImageRef("any"), {
      indexedDB: failingDB,
    });
    assert.equal(failedDelete, false);
    console.log("✅ Scenario 9: IndexedDB failures handled gracefully without crashing");
  } finally {
    global.createImageBitmap = originalCreateImageBitmap;
    if (originalCreateObjectURL) global.URL.createObjectURL = originalCreateObjectURL;
    if (originalRevokeObjectURL) global.URL.revokeObjectURL = originalRevokeObjectURL;
    clearProductImageCache();
  }
}

runTests().catch((err) => {
  console.error("Image upload test failed:", err);
  process.exitCode = 1;
});
