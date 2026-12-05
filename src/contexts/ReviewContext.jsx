import { useState } from "react";
import { ReviewContext } from "./reviewContext";
import reviews from "../data/reviews";
import {
  readArrayFromStorage,
} from "../utils/storageUtils";
import useStorageSync from "../hooks/useStorageSync";

function ReviewProvider({ children }) {
  const [initialReviews] = useState(() => {
    const read = readArrayFromStorage("reviews", reviews);
    const records = read.value.filter(
      (review) => review && typeof review === "object" && !Array.isArray(review)
    );
    return {
      status: records.length === read.value.length ? read.status : "invalid",
      value: records,
      raw: read.raw,
    };
  });
  const [allReviews, setAllReviews] = useState(initialReviews.value);
  useStorageSync({
    key: "reviews",
    value: allReviews,
    setValue: setAllReviews,
    initialSnapshot: initialReviews,
    fallback: reviews,
    normalize: (storedReviews) => {
      if (
        !Array.isArray(storedReviews) ||
        storedReviews.some(
          (review) =>
            !review ||
            typeof review !== "object" ||
            Array.isArray(review)
        )
      ) {
        throw new TypeError("Stored reviews are not a valid review list.");
      }
      return storedReviews;
    },
  });

  return (
    <ReviewContext.Provider value={{ allReviews, setAllReviews }}>
      {children}
    </ReviewContext.Provider>
  );
}

export default ReviewProvider;
