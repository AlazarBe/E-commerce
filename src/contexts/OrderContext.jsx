import { useState, useCallback, useRef, useContext } from "react";
import { OrderContext } from "./orderContext";
import { AuthContext } from "./authContext";
import { ProductContext } from "./productContext";
import { getInvoiceNumber } from "../utils/invoiceUtils";
import { loadStoreSettings } from "../utils/storeSettingsUtils";
import {
    readArrayFromStorage,
} from "../utils/storageUtils";
import useStorageSync from "../hooks/useStorageSync";
import { hasPermission, PERMISSIONS } from "../utils/rolePermissions";
import { isOrderOwnedByUser } from "../utils/customerUtils";
import {
    getKnownOrderStatus,
    isAllowedOrderStatusTransition,
} from "../utils/orderStatusUtils";
import {
    ACTIVITY_ACTIONS,
    ACTIVITY_ENTITY_TYPES,
    logActivity,
} from "../utils/activityLogUtils";

function OrderProvider({ children }) {
    const user = useContext(AuthContext)?.user;
    const restoreStockForOrder = useContext(ProductContext)?.restoreStockForOrder;
    const [initialOrders] = useState(() => {
        const read = readArrayFromStorage("orders", []);
        const records = read.value.filter(
            (order) =>
                order &&
                typeof order === "object" &&
                !Array.isArray(order) &&
                order.id != null
        );
        return {
            status: records.length === read.value.length ? read.status : "invalid",
            value: records,
            raw: read.raw,
        };
    });
    const [orders, setOrders] = useState(initialOrders.value);
    const ordersRef = useRef(orders);

    useStorageSync({
        key: "orders",
        value: orders,
        setValue: setOrders,
        initialSnapshot: initialOrders,
        fallback: [],
        normalize: (storedOrders) => {
            if (
                !Array.isArray(storedOrders) ||
                storedOrders.some(
                    (order) =>
                        !order ||
                        typeof order !== "object" ||
                        Array.isArray(order) ||
                        order.id == null
                )
            ) {
                throw new TypeError("Stored order data is not a valid order list.");
            }
            return storedOrders;
        },
        onRemoteState: (nextOrders) => {
            ordersRef.current = nextOrders;
        },
        getCurrentValue: () => ordersRef.current,
    });

    const addOrder = useCallback((order) => {
        const prefix = loadStoreSettings().invoicePrefix;
        const normalizedOrder = order?.invoiceNumber
            ? order
            : { ...order, invoiceNumber: getInvoiceNumber(order, prefix) };
        const updatedOrders = [normalizedOrder, ...ordersRef.current];
        ordersRef.current = updatedOrders;
        setOrders(updatedOrders);
    }, []);

    const updateOrderStatus = useCallback((orderId, newStatus) => {
        if (!hasPermission(user, PERMISSIONS.MANAGE_ORDERS)) return false;

        const targetOrder = ordersRef.current.find((order) => order.id === orderId);
        if (!targetOrder || newStatus === "Cancelled") return false;

        const previousStatus = getKnownOrderStatus(targetOrder.status);
        const normalizedNewStatus = getKnownOrderStatus(newStatus);
        if (
            !previousStatus ||
            !normalizedNewStatus ||
            normalizedNewStatus === "Cancelled" ||
            !isAllowedOrderStatusTransition(previousStatus, normalizedNewStatus)
        ) {
            return false;
        }
        const orderRef =
            targetOrder.invoiceNumber ||
            `#${String(targetOrder.id).slice(0, 8).toUpperCase()}`;

        const updatedOrders = ordersRef.current.map((order) =>
            order.id === orderId
                ? { ...order, status: normalizedNewStatus }
                : order
        );
        ordersRef.current = updatedOrders;
        setOrders(updatedOrders);

        logActivity({
            action: ACTIVITY_ACTIONS.ORDER_STATUS_CHANGED,
            entityType: ACTIVITY_ENTITY_TYPES.ORDER,
            entityId: targetOrder.id,
            entityName: orderRef,
            description: `Changed order ${orderRef} status from ${previousStatus} to ${normalizedNewStatus}`,
            metadata: {
                orderId: targetOrder.id,
                invoiceNumber: targetOrder.invoiceNumber || null,
                previousStatus,
                newStatus: normalizedNewStatus,
                orderTotal: targetOrder.total ?? null,
            },
        });
        return true;
    }, [user]);

    const cancelOrder = useCallback((orderId) => {
        const targetOrder = ordersRef.current.find((order) => order.id === orderId);
        if (!targetOrder) {
            return { success: false, reason: "Order not found." };
        }
        if (
            !isOrderOwnedByUser(targetOrder, user) &&
            !hasPermission(user, PERMISSIONS.MANAGE_ORDERS)
        ) {
            return {
                success: false,
                reason: "You are not authorized to cancel this order.",
            };
        }
        if (!isAllowedOrderStatusTransition(targetOrder.status, "Cancelled")) {
            return { success: false, reason: "Only pending orders can be cancelled." };
        }
        if (typeof restoreStockForOrder !== "function") {
            return {
                success: false,
                reason: "Inventory restoration is unavailable; the order was not cancelled.",
            };
        }

        const restoration = restoreStockForOrder(targetOrder.items);
        if (!restoration?.success) {
            return {
                success: false,
                reason:
                    restoration?.reason ||
                    "Inventory could not be restored; the order was not cancelled.",
            };
        }

        const previousStatus = getKnownOrderStatus(targetOrder.status);
        const orderRef =
            targetOrder.invoiceNumber ||
            `#${String(targetOrder.id).slice(0, 8).toUpperCase()}`;

        const cancelledOrder = { ...targetOrder, status: "Cancelled" };
        const updatedOrders = ordersRef.current.map((order) =>
            order.id === orderId &&
            isAllowedOrderStatusTransition(order.status, "Cancelled")
                ? cancelledOrder
                : order
        );
        ordersRef.current = updatedOrders;
        setOrders(updatedOrders);

        logActivity({
            action: ACTIVITY_ACTIONS.ORDER_CANCELLED,
            entityType: ACTIVITY_ENTITY_TYPES.ORDER,
            entityId: targetOrder.id,
            entityName: orderRef,
            description: `Cancelled order ${orderRef} (was ${previousStatus})`,
            metadata: {
                orderId: targetOrder.id,
                invoiceNumber: targetOrder.invoiceNumber || null,
                previousStatus,
                newStatus: "Cancelled",
                orderTotal: targetOrder.total ?? null,
            },
        });
        return { success: true, order: cancelledOrder };
    }, [restoreStockForOrder, user]);
    return (
        <OrderContext.Provider value={{ orders, addOrder, updateOrderStatus, cancelOrder }}>
            {children}
        </OrderContext.Provider>
    );
}

export default OrderProvider;
