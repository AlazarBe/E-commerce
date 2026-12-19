import { useEffect, useState } from "react";
import { DEFAULT_PRODUCT_IMAGE, getSafeImage } from "../utils/variantUtils";
import {
  getCachedProductImageUrl,
  isStoredImageRef,
  resolveProductImageUrl,
} from "../utils/imageStorageUtils";

function ProductImage({
  src,
  alt = "",
  fallbackSrc = DEFAULT_PRODUCT_IMAGE,
  onError,
  ...imgProps
}) {
  const isStoredRef = isStoredImageRef(src);
  const cachedUrl = isStoredRef ? getCachedProductImageUrl(src) : null;
  const [resolvedEntry, setResolvedEntry] = useState(null);
  const [failedSrc, setFailedSrc] = useState(null);

  useEffect(() => {
    if (!isStoredRef || cachedUrl) {
      return undefined;
    }

    let active = true;
    resolveProductImageUrl(src).then((url) => {
      if (active) {
        setResolvedEntry({ ref: src, url: url || fallbackSrc });
      }
    });

    return () => {
      active = false;
    };
  }, [src, isStoredRef, cachedUrl, fallbackSrc]);

  const currentSrc =
    failedSrc === src
      ? fallbackSrc
      : !isStoredRef
        ? getSafeImage(src)
        : cachedUrl ||
          (resolvedEntry?.ref === src ? resolvedEntry.url : fallbackSrc);

  const handleError = (event) => {
    if (currentSrc !== fallbackSrc) {
      setFailedSrc(src);
    }
    onError?.(event);
  };

  return <img src={currentSrc} alt={alt} onError={handleError} {...imgProps} />;
}

export default ProductImage;
