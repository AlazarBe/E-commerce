import { getRoleLabel, normalizeRole } from "./rolePermissions.js";
import { DEFAULT_STORE_SETTINGS, formatStoreDate } from "./storeSettingsUtils.js";
import {
  reportStorageSyncConflict,
  writeJsonWithConflictCheck,
} from "./storageSyncUtils.js";

export const ACTIVITY_LOG_STORAGE_KEY = "activityLogs";
export const MAX_ACTIVITY_LOGS = 1000;
export const ACTIVITY_LOG_UPDATED_EVENT = "activity-logs-updated";

export const ACTIVITY_ENTITY_TYPES = {
  PRODUCT: "product",
  INVENTORY: "inventory",
  ORDER: "order",
  STAFF: "staff",
  CUSTOMER: "customer",
  SETTINGS: "settings",
  AUTHENTICATION: "authentication",
};

export const ACTIVITY_ACTIONS = {
  // Products
  PRODUCT_CREATED: "product_created",
  PRODUCT_UPDATED: "product_updated",
  PRODUCT_DELETED: "product_deleted",
  PRODUCT_CATALOG_RESET: "product_catalog_reset",
  PRODUCTS_BULK_DELETED: "products_bulk_deleted",

  // Inventory
  STOCK_INCREASED: "stock_increased",
  STOCK_DECREASED: "stock_decreased",
  INVENTORY_ADJUSTED: "inventory_adjusted",
  INVENTORY_CSV_IMPORTED: "inventory_csv_imported",
  INVENTORY_BULK_UPDATED: "inventory_bulk_updated",

  // Orders
  ORDER_STATUS_CHANGED: "order_status_changed",
  ORDER_CANCELLED: "order_cancelled",

  // Staff Management
  STAFF_CREATED: "staff_created",
  STAFF_UPDATED: "staff_updated",
  STAFF_ROLE_CHANGED: "staff_role_changed",
  STAFF_ACTIVATED: "staff_activated",
  STAFF_DEACTIVATED: "staff_deactivated",
  STAFF_DELETED: "staff_deleted",

  // Customer Lifecycle
  CUSTOMER_DEACTIVATED: "customer_deactivated",
  CUSTOMER_REACTIVATED: "customer_reactivated",
  CUSTOMER_ARCHIVED: "customer_archived",
  CUSTOMER_RESTORED: "customer_restored",
  CUSTOMER_DELETED: "customer_deleted",

  // Store Settings
  SETTINGS_UPDATED: "settings_updated",
  SETTINGS_RESET: "settings_reset",

  // Authentication
  LOGIN: "login",
  LOGOUT: "logout",
};

export const ENTITY_TYPE_LABELS = {
  [ACTIVITY_ENTITY_TYPES.PRODUCT]: "Product",
  [ACTIVITY_ENTITY_TYPES.INVENTORY]: "Inventory",
  [ACTIVITY_ENTITY_TYPES.ORDER]: "Order",
  [ACTIVITY_ENTITY_TYPES.STAFF]: "Staff",
  [ACTIVITY_ENTITY_TYPES.CUSTOMER]: "Customer",
  [ACTIVITY_ENTITY_TYPES.SETTINGS]: "Settings",
  [ACTIVITY_ENTITY_TYPES.AUTHENTICATION]: "Authentication",
};

export const ACTION_TYPE_LABELS = {
  [ACTIVITY_ACTIONS.PRODUCT_CREATED]: "Product Created",
  [ACTIVITY_ACTIONS.PRODUCT_UPDATED]: "Product Updated",
  [ACTIVITY_ACTIONS.PRODUCT_DELETED]: "Product Deleted",
  [ACTIVITY_ACTIONS.PRODUCT_CATALOG_RESET]: "Product Catalog Reset",
  [ACTIVITY_ACTIONS.PRODUCTS_BULK_DELETED]: "Bulk Products Deleted",
  [ACTIVITY_ACTIONS.STOCK_INCREASED]: "Stock Increased",
  [ACTIVITY_ACTIONS.STOCK_DECREASED]: "Stock Decreased",
  [ACTIVITY_ACTIONS.INVENTORY_ADJUSTED]: "Inventory Adjusted",
  [ACTIVITY_ACTIONS.INVENTORY_CSV_IMPORTED]: "CSV Inventory Imported",
  [ACTIVITY_ACTIONS.INVENTORY_BULK_UPDATED]: "Bulk Inventory Operation",
  [ACTIVITY_ACTIONS.ORDER_STATUS_CHANGED]: "Order Status Changed",
  [ACTIVITY_ACTIONS.ORDER_CANCELLED]: "Order Cancelled",
  [ACTIVITY_ACTIONS.STAFF_CREATED]: "Staff Created",
  [ACTIVITY_ACTIONS.STAFF_UPDATED]: "Staff Details Updated",
  [ACTIVITY_ACTIONS.STAFF_ROLE_CHANGED]: "Staff Role Changed",
  [ACTIVITY_ACTIONS.STAFF_ACTIVATED]: "Staff Activated",
  [ACTIVITY_ACTIONS.STAFF_DEACTIVATED]: "Staff Deactivated",
  [ACTIVITY_ACTIONS.STAFF_DELETED]: "Staff Deleted",
  [ACTIVITY_ACTIONS.CUSTOMER_DEACTIVATED]: "Customer Deactivated",
  [ACTIVITY_ACTIONS.CUSTOMER_REACTIVATED]: "Customer Reactivated",
  [ACTIVITY_ACTIONS.CUSTOMER_ARCHIVED]: "Customer Archived",
  [ACTIVITY_ACTIONS.CUSTOMER_RESTORED]: "Customer Restored",
  [ACTIVITY_ACTIONS.CUSTOMER_DELETED]: "Customer Permanently Deleted",
  [ACTIVITY_ACTIONS.SETTINGS_UPDATED]: "Store Settings Updated",
  [ACTIVITY_ACTIONS.SETTINGS_RESET]: "Store Settings Reset",
  [ACTIVITY_ACTIONS.LOGIN]: "Login",
  [ACTIVITY_ACTIONS.LOGOUT]: "Logout",
};

const SENSITIVE_KEY_PATTERN =
  /(pass(word)?|hash|salt|verifier|token|secret|auth(orization)?|credential|cookie|session|creditcard|cardnumber|cvv|pin|ssn|customerobject|fullcustomer)/i;

const VALID_ENTITY_TYPES = new Set(Object.values(ACTIVITY_ENTITY_TYPES));
const DEDUPE_WINDOW_MS = 120;

const getDefaultStorage = () => {
  try {
    if (typeof globalThis !== "undefined" && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
};

const createLogId = () => {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return `act_${crypto.randomUUID()}`;
    }
  } catch {
    // fallback below
  }
  return `act_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
};

export const getActionLabel = (action) => {
  if (!action || typeof action !== "string") return "Unknown Action";
  if (ACTION_TYPE_LABELS[action]) return ACTION_TYPE_LABELS[action];
  return action
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
};

export const getEntityTypeLabel = (entityType) => {
  if (!entityType || typeof entityType !== "string") return "General";
  return ENTITY_TYPE_LABELS[entityType] || entityType;
};

/**
 * Recursively strips sensitive credentials/tokens/customer blobs from metadata
 * and truncates overly long strings (such as base64 image data).
 */
export const sanitizeMetadata = (value, depth = 0) => {
  if (value === null || value === undefined) return undefined;
  if (depth > 4) return "[truncated]";

  if (typeof value === "string") {
    if (value.startsWith("data:image/")) {
      return "[uploaded image data]";
    }
    return value.length > 300 ? `${value.slice(0, 297)}...` : value;
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }

  if (typeof value === "boolean") {
    return value;
  }

  if (Array.isArray(value)) {
    const cleaned = value
      .slice(0, 25)
      .map((item) => sanitizeMetadata(item, depth + 1))
      .filter((item) => item !== undefined);
    if (value.length > 25) {
      cleaned.push(`...and ${value.length - 25} more`);
    }
    return cleaned;
  }

  if (typeof value === "object") {
    const cleanObj = {};
    for (const [key, entry] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        continue;
      }
      // Also avoid storing raw full user/customer records inside metadata
      if (
        (key === "customer" || key === "user" || key === "actor") &&
        entry &&
        typeof entry === "object" &&
        !Array.isArray(entry)
      ) {
        continue;
      }
      const sanitizedEntry = sanitizeMetadata(entry, depth + 1);
      if (sanitizedEntry !== undefined) {
        cleanObj[key] = sanitizedEntry;
      }
    }
    return Object.keys(cleanObj).length > 0 ? cleanObj : undefined;
  }

  return undefined;
};

/**
 * Resolves a safe, immutable historical actor snapshot.
 * Uses provided actor first; otherwise reads currentUser from storage cleanly.
 */
export const resolveActorSnapshot = (actor = null, storage = getDefaultStorage()) => {
  let source = actor;

  if (!source && storage) {
    try {
      const rawCurrentUser = storage.getItem("currentUser");
      if (rawCurrentUser) {
        source = JSON.parse(rawCurrentUser);
      }
    } catch {
      source = null;
    }
  }

  if (!source || typeof source !== "object") {
    return {
      actorId: null,
      actorName: "System / Unknown",
      actorEmail: "",
      actorRole: "system",
      actorRoleLabel: "System",
    };
  }

  const normalizedEmail =
    typeof source.email === "string" ? source.email.trim().toLowerCase() : "";
  const rawName = typeof source.name === "string" ? source.name.trim() : "";
  const canonicalRole = source.role ? normalizeRole(source.role) : "system";
  const roleLabel =
    canonicalRole === "system" ? "System" : getRoleLabel(canonicalRole);

  return {
    actorId: source.id ?? source._id ?? (normalizedEmail || null),
    actorName: rawName || normalizedEmail || "Staff User",
    actorEmail: normalizedEmail,
    actorRole: canonicalRole,
    actorRoleLabel: roleLabel,
  };
};

const isValidActivityRecord = (record) => {
  if (!record || typeof record !== "object" || Array.isArray(record)) return false;
  if (typeof record.id !== "string" || !record.id.trim()) return false;
  if (typeof record.action !== "string" || !record.action.trim()) return false;
  if (typeof record.entityType !== "string" || !record.entityType.trim()) return false;
  if (typeof record.description !== "string" || !record.description.trim()) return false;
  if (typeof record.timestamp !== "string" || isNaN(new Date(record.timestamp).getTime())) {
    return false;
  }
  return true;
};

const readActivityLogState = (storage = getDefaultStorage()) => {
  if (!storage) return { status: "unavailable", raw: null, logs: [] };
  let raw;
  try {
    raw = storage.getItem(ACTIVITY_LOG_STORAGE_KEY);
  } catch {
    return { status: "unavailable", raw: null, logs: [] };
  }
  if (raw === null || raw === undefined) {
    return { status: "missing", raw: null, logs: [] };
  }
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return { status: "invalid", raw, logs: [] };
    }
    const records = parsed.filter(isValidActivityRecord);
    const sanitized = records.map((record) => {
      const { metadata, ...safeRecord } = record;
      const safeMetadata = sanitizeMetadata(metadata);
      return safeMetadata ? { ...safeRecord, metadata: safeMetadata } : safeRecord;
    });
    return { status: "valid", raw, records, logs: sanitized };
  } catch {
    return { status: "invalid", raw, logs: [] };
  }
};

const normalizeActivityLogs = (logs) =>
  Array.isArray(logs)
    ? logs
        .filter(isValidActivityRecord)
        .slice(0, MAX_ACTIVITY_LOGS)
        .map((record) => {
          const { metadata, ...safeRecord } = record;
          const safeMetadata = sanitizeMetadata(metadata);
          return safeMetadata
            ? { ...safeRecord, metadata: safeMetadata }
            : safeRecord;
        })
    : [];

const notifyActivityLogsUpdated = () => {
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    try {
      window.dispatchEvent(new Event(ACTIVITY_LOG_UPDATED_EVENT));
    } catch (error) {
      console.error("Could not dispatch the activity log update notification.", error);
    }
  }
};

export const loadActivityLogs = (storage = getDefaultStorage()) => {
  const snapshot = readActivityLogState(storage);
  if (snapshot.status !== "valid") return [];

  if (JSON.stringify(snapshot.records) !== JSON.stringify(snapshot.logs)) {
    const result = writeJsonWithConflictCheck(
      ACTIVITY_LOG_STORAGE_KEY,
      snapshot.logs,
      snapshot.raw,
      storage
    );
    if (result.status === "conflict") {
      reportStorageSyncConflict(ACTIVITY_LOG_STORAGE_KEY);
    } else if (result.status === "saved") {
      notifyActivityLogsUpdated();
    } else if (result.status === "unavailable" || result.status === "invalid") {
      console.error("Could not sanitize persisted activity logs.", result.error);
    }
  }

  return snapshot.logs.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
};

const trySaveActivityLogs = (
  logs,
  storage = getDefaultStorage(),
  expectedRaw
) => {
  if (!storage) return { saved: false, logs: [] };
  const snapshot =
    expectedRaw === undefined ? readActivityLogState(storage) : null;
  const baseline = snapshot ? snapshot.raw : expectedRaw;
  if (
    snapshot &&
    snapshot.status !== "valid" &&
    snapshot.status !== "missing"
  ) {
    return { saved: false, logs: [] };
  }

  const valid = normalizeActivityLogs(logs);
  const result = writeJsonWithConflictCheck(
    ACTIVITY_LOG_STORAGE_KEY,
    valid,
    baseline,
    storage
  );
  if (result.status === "conflict") {
    reportStorageSyncConflict(ACTIVITY_LOG_STORAGE_KEY);
    return { saved: false, logs: [] };
  }
  if (result.status !== "saved" && result.status !== "unchanged") {
    console.error("Could not persist activity logs.", result.error);
    return { saved: false, logs: [] };
  }
  if (result.status === "saved") notifyActivityLogsUpdated();
  return { saved: true, logs: valid };
};

export const saveActivityLogs = (logs, storage = getDefaultStorage()) => {
  return trySaveActivityLogs(logs, storage).logs;
};

/**
 * Creates and persists one audit trail record after a business operation succeeds.
 * Never throws so logging issues cannot interrupt store or admin workflows.
 */
export const logActivity = (input, options = {}) => {
  try {
    if (!input || typeof input !== "object") {
      return { success: false, reason: "Invalid activity payload." };
    }

    const action = typeof input.action === "string" ? input.action.trim() : "";
    const rawEntityType =
      typeof input.entityType === "string" ? input.entityType.trim().toLowerCase() : "";
    const description =
      typeof input.description === "string" ? input.description.trim() : "";

    if (!action || !VALID_ENTITY_TYPES.has(rawEntityType) || !description) {
      return {
        success: false,
        reason: "Activity log requires valid action, entityType, and description.",
      };
    }

    const storage = options.storage !== undefined ? options.storage : getDefaultStorage();
    const actorSnapshot = resolveActorSnapshot(input.actor, storage);
    const sanitizedMeta = sanitizeMetadata(input.metadata);
    const nowIso =
      input.timestamp && !isNaN(new Date(input.timestamp).getTime())
        ? new Date(input.timestamp).toISOString()
        : new Date().toISOString();

    const entityId =
      input.entityId !== undefined && input.entityId !== null && String(input.entityId).trim() !== ""
        ? String(input.entityId).trim()
        : null;
    const entityName =
      typeof input.entityName === "string" && input.entityName.trim()
        ? input.entityName.trim()
        : entityId || getEntityTypeLabel(rawEntityType);

    const record = {
      id: createLogId(),
      actorId: actorSnapshot.actorId,
      actorName: actorSnapshot.actorName,
      actorEmail: actorSnapshot.actorEmail,
      actorRole: actorSnapshot.actorRole,
      actorRoleLabel: actorSnapshot.actorRoleLabel,
      action,
      entityType: rawEntityType,
      entityId,
      entityName,
      description,
      timestamp: nowIso,
      ...(sanitizedMeta ? { metadata: sanitizedMeta } : {}),
    };

    const snapshot = readActivityLogState(storage);
    if (snapshot.status !== "valid" && snapshot.status !== "missing") {
      return { success: false, reason: "Existing activity logs could not be read safely." };
    }
    const existingLogs = snapshot.logs.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );

    // Prevent accidental immediate duplicate entries with identical signature
    if (options.allowDuplicate !== true && existingLogs.length > 0) {
      const latest = existingLogs[0];
      const timeDiff = Math.abs(
        new Date(record.timestamp).getTime() - new Date(latest.timestamp).getTime()
      );
      const sameCore =
        latest.action === record.action &&
        latest.entityType === record.entityType &&
        (latest.entityId || null) === (record.entityId || null) &&
        latest.actorEmail === record.actorEmail &&
        latest.description === record.description &&
        JSON.stringify(latest.metadata || null) === JSON.stringify(record.metadata || null);

      if (sameCore && timeDiff <= DEDUPE_WINDOW_MS) {
        return { success: true, deduplicated: true, record: latest };
      }
    }

    const updatedLogs = [record, ...existingLogs].slice(0, MAX_ACTIVITY_LOGS);
    const { saved } = trySaveActivityLogs(updatedLogs, storage, snapshot.raw);
    if (!saved) {
      return { success: false, reason: "Failed to persist activity log." };
    }

    return { success: true, deduplicated: false, record };
  } catch {
    return { success: false, reason: "Failed to persist activity log." };
  }
};

const parseLocalDateBoundary = (dateStr, endOfDay = false) => {
  if (!dateStr || typeof dateStr !== "string") return null;
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isInteger(n))) return null;
  const [year, month, day] = parts;
  if (endOfDay) {
    return new Date(year, month - 1, day, 23, 59, 59, 999);
  }
  return new Date(year, month - 1, day, 0, 0, 0, 0);
};

export const filterActivityLogs = (
  logs = [],
  {
    searchQuery = "",
    actorFilter = "all",
    actionFilter = "all",
    entityTypeFilter = "all",
    startDate = "",
    endDate = "",
  } = {}
) => {
  if (!Array.isArray(logs)) return [];

  const q = String(searchQuery || "").trim().toLowerCase();
  const startBound = parseLocalDateBoundary(startDate, false);
  const endBound = parseLocalDateBoundary(endDate, true);

  return logs
    .filter((log) => {
      if (!isValidActivityRecord(log)) return false;

      if (entityTypeFilter && entityTypeFilter !== "all") {
        if (log.entityType !== entityTypeFilter) return false;
      }

      if (actionFilter && actionFilter !== "all") {
        if (log.action !== actionFilter) return false;
      }

      if (actorFilter && actorFilter !== "all") {
        const actorKey = log.actorEmail || log.actorName || "";
        if (actorKey !== actorFilter) return false;
      }

      if (startBound || endBound) {
        const logTime = new Date(log.timestamp);
        if (isNaN(logTime.getTime())) return false;
        if (startBound && logTime < startBound) return false;
        if (endBound && logTime > endBound) return false;
      }

      if (q) {
        const haystack = [
          log.actorName,
          log.actorEmail,
          log.actorRoleLabel,
          log.action,
          getActionLabel(log.action),
          log.entityType,
          getEntityTypeLabel(log.entityType),
          log.entityId,
          log.entityName,
          log.description,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();

        if (!haystack.includes(q)) return false;
      }

      return true;
    })
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
};

export const getActivityFilterOptions = (logs = []) => {
  const actorMap = new Map();
  const actionSet = new Set();
  const entitySet = new Set();

  (Array.isArray(logs) ? logs : []).forEach((log) => {
    if (!isValidActivityRecord(log)) return;
    const actorValue = log.actorEmail || log.actorName;
    if (actorValue && !actorMap.has(actorValue)) {
      actorMap.set(actorValue, {
        value: actorValue,
        label: log.actorEmail
          ? `${log.actorName} (${log.actorEmail})`
          : log.actorName,
      });
    }
    if (log.action) actionSet.add(log.action);
    if (log.entityType) entitySet.add(log.entityType);
  });

  const actors = Array.from(actorMap.values()).sort((a, b) =>
    a.label.localeCompare(b.label)
  );
  const actions = Array.from(actionSet).sort((a, b) =>
    getActionLabel(a).localeCompare(getActionLabel(b))
  );
  const entityTypes = Array.from(entitySet).sort((a, b) =>
    getEntityTypeLabel(a).localeCompare(getEntityTypeLabel(b))
  );

  return { actors, actions, entityTypes };
};

export const formatActivityTimestamp = (isoTimestamp, settings = DEFAULT_STORE_SETTINGS) => {
  if (!isoTimestamp) return { date: "N/A", time: "" };
  const dateObj = new Date(isoTimestamp);
  if (isNaN(dateObj.getTime())) return { date: "N/A", time: "" };

  const date = formatStoreDate(isoTimestamp, settings, "N/A");
  let time;
  try {
    time = dateObj.toLocaleTimeString(settings?.locale || "en-US", {
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    });
  } catch {
    time = dateObj.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  }

  return { date, time };
};
