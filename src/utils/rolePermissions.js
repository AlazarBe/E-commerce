export const ROLES = {
  SUPER_ADMIN: "super_admin",
  MANAGER: "manager",
  INVENTORY_STAFF: "inventory_staff",
  CUSTOMER: "customer",
};

export const STAFF_ROLES = [
  ROLES.SUPER_ADMIN,
  ROLES.MANAGER,
  ROLES.INVENTORY_STAFF,
];

export const ROLE_LABELS = {
  [ROLES.SUPER_ADMIN]: "Super Admin",
  [ROLES.MANAGER]: "Manager",
  [ROLES.INVENTORY_STAFF]: "Inventory Staff",
  [ROLES.CUSTOMER]: "Customer",
};

export const ROLE_DESCRIPTIONS = {
  [ROLES.SUPER_ADMIN]:
    "Full access to all admin pages, store settings, and staff user/role management.",
  [ROLES.MANAGER]:
    "Access to dashboard, products, inventory, orders, customers, analytics, and reports.",
  [ROLES.INVENTORY_STAFF]:
    "Access to product catalog and inventory stock management.",
};

export const PERMISSIONS = {
  VIEW_DASHBOARD: "view_dashboard",
  VIEW_ANALYTICS: "view_analytics",
  EXPORT_REPORTS: "export_reports",
  MANAGE_PRODUCTS: "manage_products",
  MANAGE_INVENTORY: "manage_inventory",
  VIEW_ORDERS: "view_orders",
  MANAGE_ORDERS: "manage_orders",
  VIEW_INVOICES: "view_invoices",
  VIEW_CUSTOMERS: "view_customers",
  MANAGE_CUSTOMERS: "manage_customers",
  DELETE_CUSTOMERS: "delete_customers",
  MANAGE_QUESTIONS: "manage_questions",
  MANAGE_REVIEWS: "manage_reviews",
  MANAGE_SETTINGS: "manage_settings",
  MANAGE_USERS: "manage_users",
  VIEW_ACTIVITY_LOGS: "view_activity_logs",
};

export const ROLE_PERMISSIONS = {
  [ROLES.SUPER_ADMIN]: [
    PERMISSIONS.VIEW_DASHBOARD,
    PERMISSIONS.VIEW_ANALYTICS,
    PERMISSIONS.EXPORT_REPORTS,
    PERMISSIONS.MANAGE_PRODUCTS,
    PERMISSIONS.MANAGE_INVENTORY,
    PERMISSIONS.VIEW_ORDERS,
    PERMISSIONS.MANAGE_ORDERS,
    PERMISSIONS.VIEW_INVOICES,
    PERMISSIONS.VIEW_CUSTOMERS,
    PERMISSIONS.MANAGE_CUSTOMERS,
    PERMISSIONS.DELETE_CUSTOMERS,
    PERMISSIONS.MANAGE_QUESTIONS,
    PERMISSIONS.MANAGE_REVIEWS,
    PERMISSIONS.MANAGE_SETTINGS,
    PERMISSIONS.MANAGE_USERS,
    PERMISSIONS.VIEW_ACTIVITY_LOGS,
  ],
  [ROLES.MANAGER]: [
    PERMISSIONS.VIEW_DASHBOARD,
    PERMISSIONS.VIEW_ANALYTICS,
    PERMISSIONS.EXPORT_REPORTS,
    PERMISSIONS.MANAGE_PRODUCTS,
    PERMISSIONS.MANAGE_INVENTORY,
    PERMISSIONS.VIEW_ORDERS,
    PERMISSIONS.MANAGE_ORDERS,
    PERMISSIONS.VIEW_INVOICES,
    PERMISSIONS.VIEW_CUSTOMERS,
    PERMISSIONS.MANAGE_CUSTOMERS,
    PERMISSIONS.MANAGE_QUESTIONS,
    PERMISSIONS.MANAGE_REVIEWS,
  ],
  [ROLES.INVENTORY_STAFF]: [
    PERMISSIONS.MANAGE_PRODUCTS,
    PERMISSIONS.MANAGE_INVENTORY,
  ],
  [ROLES.CUSTOMER]: [],
};

/**
 * Normalizes role strings, mapping legacy `"admin"` to `ROLES.SUPER_ADMIN`.
 *
 * @param {string|null|undefined} role
 * @returns {string}
 */
export const normalizeRole = (role) => {
  if (typeof role !== "string" || !role.trim()) {
    return ROLES.CUSTOMER;
  }
  const normalized = role.trim().toLowerCase();
  if (normalized === "admin" || normalized === ROLES.SUPER_ADMIN) {
    return ROLES.SUPER_ADMIN;
  }
  if (normalized === ROLES.MANAGER) {
    return ROLES.MANAGER;
  }
  if (normalized === ROLES.INVENTORY_STAFF) {
    return ROLES.INVENTORY_STAFF;
  }
  if (normalized === ROLES.CUSTOMER) {
    return ROLES.CUSTOMER;
  }
  return ROLES.CUSTOMER;
};

/**
 * Checks if a role is one of the admin staff roles.
 *
 * @param {string|null|undefined} role
 * @returns {boolean}
 */
export const isStaffRole = (role) => {
  const canonical = normalizeRole(role);
  return STAFF_ROLES.includes(canonical);
};

/**
 * Returns human-readable label for a role.
 *
 * @param {string|null|undefined} role
 * @returns {string}
 */
export const getRoleLabel = (role) => {
  const canonical = normalizeRole(role);
  return ROLE_LABELS[canonical] || "Customer";
};

/**
 * Checks whether a user account is active (defaults to active when status is omitted).
 *
 * @param {Object|null|undefined} user
 * @returns {boolean}
 */
export const isUserActive = (user) => {
  if (!user || typeof user !== "object") return false;
  if (user.isActive === false || user.isArchived === true) return false;
  const normalizedStatus =
    typeof user.status === "string" ? user.status.trim().toLowerCase() : "";
  if (
    normalizedStatus === "inactive" ||
    normalizedStatus === "deactivated" ||
    normalizedStatus === "archived"
  ) {
    return false;
  }
  return true;
};

/**
 * Checks whether an active user holds one of the specified roles.
 *
 * @param {Object|null|undefined} user
 * @param {string|Array<string>} allowedRoles
 * @returns {boolean}
 */
export const hasRole = (user, allowedRoles) => {
  if (!isUserActive(user)) return false;
  const userRole = normalizeRole(user.role);
  const targets = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
  return targets.some((target) => normalizeRole(target) === userRole);
};

/**
 * Checks whether an active user has a specific centralized permission.
 *
 * @param {Object|null|undefined} user
 * @param {string} permission
 * @returns {boolean}
 */
export const hasPermission = (user, permission) => {
  if (!isUserActive(user) || !permission) return false;
  const userRole = normalizeRole(user.role);
  const perms = ROLE_PERMISSIONS[userRole] || [];
  return perms.includes(permission);
};

export const ADMIN_NAV_ITEMS = [
  {
    to: "/admin",
    label: "Dashboard",
    end: true,
    permission: PERMISSIONS.VIEW_DASHBOARD,
  },
  {
    to: "/admin/products",
    label: "Products",
    permission: PERMISSIONS.MANAGE_PRODUCTS,
  },
  {
    to: "/admin/orders",
    label: "Orders",
    permission: PERMISSIONS.VIEW_ORDERS,
  },
  {
    to: "/admin/customers",
    label: "Customers",
    permission: PERMISSIONS.VIEW_CUSTOMERS,
  },
  {
    to: "/admin/questions",
    label: "Questions",
    permission: PERMISSIONS.MANAGE_QUESTIONS,
  },
  {
    to: "/admin/reviews",
    label: "Reviews",
    permission: PERMISSIONS.MANAGE_REVIEWS,
  },
  {
    to: "/admin/users",
    label: "Staff & Roles",
    permission: PERMISSIONS.MANAGE_USERS,
  },
  {
    to: "/admin/activity-logs",
    label: "Activity Logs",
    permission: PERMISSIONS.VIEW_ACTIVITY_LOGS,
  },
  {
    to: "/admin/settings",
    label: "Settings",
    permission: PERMISSIONS.MANAGE_SETTINGS,
  },
];

/**
 * Returns admin sidebar navigation items visible to the given user.
 *
 * @param {Object|null|undefined} user
 * @returns {Array}
 */
export const getPermittedNavItems = (user) => {
  return ADMIN_NAV_ITEMS.filter((item) => hasPermission(user, item.permission));
};

/**
 * Returns the default landing route for a logged-in user.
 *
 * @param {Object|null|undefined} user
 * @returns {string}
 */
export const getDefaultAdminRoute = (user) => {
  if (!isUserActive(user) || !isStaffRole(user?.role)) {
    return "/";
  }
  if (hasPermission(user, PERMISSIONS.VIEW_DASHBOARD)) {
    return "/admin";
  }
  if (hasPermission(user, PERMISSIONS.MANAGE_PRODUCTS)) {
    return "/admin/products";
  }
  return "/";
};

const extractTargetLocation = (from) => {
  if (!from) return null;

  let pathname;
  let search;
  let hash;

  if (typeof from === "string") {
    const trimmed = from.trim();
    if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
      return null;
    }
    const hashIdx = trimmed.indexOf("#");
    const beforeHash = hashIdx !== -1 ? trimmed.slice(0, hashIdx) : trimmed;
    hash = hashIdx !== -1 ? trimmed.slice(hashIdx) : "";
    const searchIdx = beforeHash.indexOf("?");
    pathname = searchIdx !== -1 ? beforeHash.slice(0, searchIdx) : beforeHash;
    search = searchIdx !== -1 ? beforeHash.slice(searchIdx) : "";
  } else if (typeof from === "object" && typeof from.pathname === "string") {
    if (!from.pathname.startsWith("/") || from.pathname.startsWith("//")) {
      return null;
    }
    pathname = from.pathname;
    search = typeof from.search === "string" ? from.search : "";
    hash = typeof from.hash === "string" ? from.hash : "";
  } else {
    return null;
  }

  return {
    pathname,
    fullPath: `${pathname}${search}${hash}`,
  };
};

/**
 * Checks whether an authenticated user has permission to access a given route path.
 *
 * @param {Object|null|undefined} user
 * @param {string} pathname
 * @returns {boolean}
 */
export const canUserAccessPath = (user, pathname) => {
  if (!isUserActive(user) || typeof pathname !== "string" || !pathname.startsWith("/")) {
    return false;
  }

  if (pathname === "/login" || pathname === "/register") {
    return false;
  }

  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    if (!isStaffRole(user.role)) return false;

    const cleanPath = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;

    if (cleanPath === "/admin") {
      return hasPermission(user, PERMISSIONS.VIEW_DASHBOARD);
    }
    if (cleanPath === "/admin/products") {
      return hasPermission(user, PERMISSIONS.MANAGE_PRODUCTS);
    }
    if (cleanPath.startsWith("/admin/orders/") && cleanPath.endsWith("/invoice")) {
      return hasPermission(user, PERMISSIONS.VIEW_INVOICES);
    }
    if (cleanPath === "/admin/orders" || cleanPath.startsWith("/admin/orders/")) {
      return hasPermission(user, PERMISSIONS.VIEW_ORDERS);
    }
    if (cleanPath === "/admin/customers" || cleanPath.startsWith("/admin/customers/")) {
      return hasPermission(user, PERMISSIONS.VIEW_CUSTOMERS);
    }
    if (cleanPath === "/admin/questions") {
      return hasPermission(user, PERMISSIONS.MANAGE_QUESTIONS);
    }
    if (cleanPath === "/admin/users") {
      return hasPermission(user, PERMISSIONS.MANAGE_USERS);
    }
    if (cleanPath === "/admin/activity-logs") {
      return hasPermission(user, PERMISSIONS.VIEW_ACTIVITY_LOGS);
    }
    if (cleanPath === "/admin/settings") {
      return hasPermission(user, PERMISSIONS.MANAGE_SETTINGS);
    }
    return false;
  }

  return true;
};

/**
 * Resolves the post-login destination based on the user's role and optional return URL.
 * Preserves permitted return URLs, blocks unauthorized ones, and falls back to the
 * role's default landing route without rendering storefront Home unnecessarily for staff.
 *
 * @param {Object|null|undefined} user
 * @param {string|Object|null|undefined} from
 * @returns {string}
 */
export const getPostLoginRedirect = (user, from = null) => {
  const defaultRoute = getDefaultAdminRoute(user);
  const parsed = extractTargetLocation(from);

  if (!parsed) {
    return defaultRoute;
  }

  // If staff came from "/" (generic storefront) or auth routes, land on their admin route
  if (
    parsed.pathname === "/" ||
    parsed.pathname === "/login" ||
    parsed.pathname === "/register"
  ) {
    return defaultRoute;
  }

  if (canUserAccessPath(user, parsed.pathname)) {
    return parsed.fullPath;
  }

  return defaultRoute;
};
