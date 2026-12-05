import { ORDER_STATUSES, normalizeOrderStatus } from "./analyticsUtils.js";

const ORDER_STATUS_TRANSITIONS = {
  Pending: ["Processing", "Cancelled"],
  Processing: ["Shipped"],
  Shipped: ["Delivered"],
  Delivered: [],
  Cancelled: [],
};

export const getKnownOrderStatus = (status) => {
  if (
    status == null ||
    (typeof status === "string" && status.trim() === "")
  ) {
    return "Pending";
  }
  if (typeof status !== "string") return null;

  const normalizedStatus = normalizeOrderStatus(status);
  return ORDER_STATUSES.includes(normalizedStatus) ? normalizedStatus : null;
};

export const getAvailableOrderStatusTransitions = (status) => {
  const normalizedStatus = getKnownOrderStatus(status);
  if (!normalizedStatus) return [];
  return ORDER_STATUS_TRANSITIONS[normalizedStatus].filter(
    (nextStatus) => nextStatus !== "Cancelled"
  );
};

export const isAllowedOrderStatusTransition = (currentStatus, nextStatus) => {
  const normalizedNextStatus = getKnownOrderStatus(nextStatus);
  const normalizedCurrentStatus = getKnownOrderStatus(currentStatus);
  if (!normalizedCurrentStatus || !normalizedNextStatus) return false;
  return (
    ORDER_STATUS_TRANSITIONS[normalizedCurrentStatus]?.includes(
      normalizedNextStatus
    ) === true
  );
};
