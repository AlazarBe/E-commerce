import {
  getRoleLabel,
  hasPermission,
  isStaffRole,
  isUserActive,
  normalizeRole,
  PERMISSIONS,
  ROLES,
  STAFF_ROLES,
} from "./rolePermissions.js";

export const PRIMARY_ADMIN_EMAIL = "admin@example.com";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const normalizeUserEmail = (email) =>
  typeof email === "string" ? email.trim().toLowerCase() : "";

export const isValidUserEmail = (email) =>
  EMAIL_REGEX.test(normalizeUserEmail(email));

/**
 * Checks whether a user record represents the protected primary admin account.
 *
 * @param {Object|null|undefined} user
 * @returns {boolean}
 */
export const isPrimaryAdminAccount = (user) => {
  if (!user) return false;
  return (
    Boolean(user.isPrimaryAdmin) ||
    normalizeUserEmail(user.email) === PRIMARY_ADMIN_EMAIL
  );
};

/**
 * Strips sensitive fields (such as password) and normalizes role & status.
 *
 * @param {Object|null|undefined} user
 * @returns {Object|null}
 */
export const sanitizeUser = (user) => {
  if (!user || typeof user !== "object") return null;
  const safeUser = { ...user };
  for (const field of [
    "password",
    "confirmPassword",
    "passwordConfirmation",
    "passwordHash",
    "passwordSalt",
    "passwordResetToken",
    "resetToken",
    "verificationToken",
    "credential",
    "credentials",
    "credentialHash",
    "credentialSalt",
    "authCredentials",
    "hash",
    "salt",
    "accessToken",
    "refreshToken",
  ]) {
    delete safeUser[field];
  }

  const role = normalizeRole(user.role);
  const active = isUserActive(user);

  return {
    ...safeUser,
    email: normalizeUserEmail(user.email),
    name: typeof user.name === "string" ? user.name.trim() : "",
    role,
    roleLabel: getRoleLabel(role),
    status: active ? "Active" : "Inactive",
    isActive: active,
    isPrimaryAdmin: isPrimaryAdminAccount(user),
    createdAt: user.createdAt || user.registeredAt || null,
  };
};

/**
 * Extracts sanitized staff accounts from a users list.
 *
 * @param {Array} users
 * @returns {Array<Object>}
 */
export const getStaffUsers = (users = []) => {
  const safeUsers = Array.isArray(users) ? users : [];
  return safeUsers
    .filter((u) => isStaffRole(u?.role))
    .map(sanitizeUser)
    .filter(Boolean);
};

/**
 * Counts active Super Admin accounts in the user directory.
 *
 * @param {Array} users
 * @returns {number}
 */
export const countActiveSuperAdmins = (users = []) => {
  const safeUsers = Array.isArray(users) ? users : [];
  return safeUsers.filter(
    (u) => normalizeRole(u?.role) === ROLES.SUPER_ADMIN && isUserActive(u)
  ).length;
};

/**
 * Validates staff creation or edit form fields against existing users.
 *
 * @param {Object} input
 * @param {Array} existingUsers
 * @param {{ isEdit?: boolean, originalEmail?: string }} [options]
 * @returns {{ valid: boolean, errors: Record<string, string> }}
 */
export const validateStaffInput = (
  input = {},
  existingUsers = [],
  { isEdit = false, originalEmail = "" } = {}
) => {
  const errors = {};
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const email = normalizeUserEmail(input.email);
  const role = typeof input.role === "string" ? input.role.trim().toLowerCase() : "";
  const password = typeof input.password === "string" ? input.password : "";
  const normalizedOrig = normalizeUserEmail(originalEmail);

  if (!name) {
    errors.name = "Full name is required.";
  }

  if (!email) {
    errors.email = "Email address is required.";
  } else if (!isValidUserEmail(email)) {
    errors.email = "Please enter a valid email address.";
  } else {
    const duplicate = (Array.isArray(existingUsers) ? existingUsers : []).some(
      (u) => {
        const uEmail = normalizeUserEmail(u?.email);
        if (isEdit && uEmail === normalizedOrig) return false;
        return uEmail === email;
      }
    );
    if (duplicate) {
      errors.email = "An account with this email already exists.";
    }
  }

  if (!STAFF_ROLES.includes(role)) {
    errors.role = "Please select a valid staff role.";
  }

  if (!isEdit) {
    if (!password) {
      errors.password = "Password is required.";
    } else if (password.length < 8) {
      errors.password = "Password must be at least 8 characters.";
    }
  } else if (password && password.length < 8) {
    errors.password = "New password must be at least 8 characters.";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
};

const getStaffTargetFailure = (actingUser, targetUser, action) => {
  if (!hasPermission(actingUser, PERMISSIONS.MANAGE_USERS)) {
    return `Only Super Admins can ${action} staff accounts.`;
  }
  if (!targetUser) {
    return "Staff account not found.";
  }
  if (!isStaffRole(targetUser.role)) {
    return "Target account is not a staff account.";
  }
  return null;
};

const isSameUser = (actingUser, targetUser) =>
  normalizeUserEmail(actingUser?.email) === normalizeUserEmail(targetUser?.email);

const isProtectedStaffTarget = (targetUser) =>
  normalizeRole(targetUser?.role) === ROLES.SUPER_ADMIN ||
  isPrimaryAdminAccount(targetUser);

const getProtectedTargetFailure = (targetUser, allUsers, action) => {
  const isActiveSuperAdmin =
    normalizeRole(targetUser?.role) === ROLES.SUPER_ADMIN &&
    isUserActive(targetUser);
  if (isActiveSuperAdmin && countActiveSuperAdmins(allUsers) <= 1) {
    return `Cannot ${action} the last active Super Admin.`;
  }
  if (isProtectedStaffTarget(targetUser)) {
    return "Super Admin accounts cannot be changed through staff management.";
  }
  return null;
};

/**
 * Checks whether an acting user may update a target staff account.
 *
 * @param {Object} actingUser
 * @param {Object} targetUser
 * @returns {{ allowed: boolean, reason?: string }}
 */
export const canUpdateStaffUser = (actingUser, targetUser, allUsers = []) => {
  const failure = getStaffTargetFailure(actingUser, targetUser, "update");
  if (failure) return { allowed: false, reason: failure };
  const usersForProtectionCheck =
    Array.isArray(allUsers) && allUsers.length > 0 ? allUsers : [targetUser];
  const protectedTargetFailure = getProtectedTargetFailure(
    targetUser,
    usersForProtectionCheck,
    "update"
  );
  if (protectedTargetFailure) {
    return {
      allowed: false,
      reason: protectedTargetFailure,
    };
  }
  return { allowed: true };
};

/**
 * Checks whether an acting user is permitted to change a target staff user's role.
 *
 * @param {Object} actingUser
 * @param {Object} targetUser
 * @param {string} nextRole
 * @param {Array} allUsers
 * @returns {{ allowed: boolean, reason?: string }}
 */
export const canChangeStaffRole = (
  actingUser,
  targetUser,
  nextRole,
  allUsers = []
) => {
  const failure = getStaffTargetFailure(actingUser, targetUser, "change roles for");
  if (failure) return { allowed: false, reason: failure };
  if (!STAFF_ROLES.includes(nextRole)) {
    return { allowed: false, reason: "Invalid staff role specified." };
  }

  if (isSameUser(actingUser, targetUser)) {
    return { allowed: false, reason: "You cannot change your own role." };
  }
  const protectedTargetFailure = getProtectedTargetFailure(
    targetUser,
    allUsers,
    "change"
  );
  if (protectedTargetFailure) {
    return {
      allowed: false,
      reason: protectedTargetFailure,
    };
  }

  return { allowed: true };
};

/**
 * Checks whether an acting user is permitted to activate or deactivate a target staff user.
 *
 * @param {Object} actingUser
 * @param {Object} targetUser
 * @param {Array} allUsers
 * @returns {{ allowed: boolean, reason?: string }}
 */
export const canToggleStaffStatus = (actingUser, targetUser, allUsers = []) => {
  const failure = getStaffTargetFailure(actingUser, targetUser, "change status for");
  if (failure) return { allowed: false, reason: failure };
  if (isSameUser(actingUser, targetUser)) {
    return { allowed: false, reason: "You cannot deactivate your own account." };
  }
  const protectedTargetFailure = getProtectedTargetFailure(
    targetUser,
    allUsers,
    "deactivate"
  );
  if (protectedTargetFailure) {
    return {
      allowed: false,
      reason: protectedTargetFailure,
    };
  }

  const targetActive = isUserActive(targetUser);
  if (!targetActive) {
    return { allowed: true };
  }

  return { allowed: true };
};

/**
 * Checks whether an acting user is permitted to delete a target staff user.
 *
 * @param {Object} actingUser
 * @param {Object} targetUser
 * @param {Array} allUsers
 * @returns {{ allowed: boolean, reason?: string }}
 */
export const canDeleteStaffUser = (actingUser, targetUser, allUsers = []) => {
  const failure = getStaffTargetFailure(actingUser, targetUser, "delete");
  if (failure) return { allowed: false, reason: failure };
  if (isSameUser(actingUser, targetUser)) {
    return { allowed: false, reason: "You cannot delete your own account." };
  }
  const protectedTargetFailure = getProtectedTargetFailure(
    targetUser,
    allUsers,
    "delete"
  );
  if (protectedTargetFailure) {
    return {
      allowed: false,
      reason: protectedTargetFailure,
    };
  }

  return { allowed: true };
};

/**
 * Filters and sorts sanitized staff list by search query, role, and status.
 *
 * @param {Array} staffList
 * @param {{ searchQuery?: string, roleFilter?: string, statusFilter?: string }} [filters]
 * @returns {Array<Object>}
 */
export const filterStaffUsers = (
  staffList = [],
  { searchQuery = "", roleFilter = "all", statusFilter = "all" } = {}
) => {
  const safeList = Array.isArray(staffList) ? staffList : [];
  const q = searchQuery.trim().toLowerCase();

  return safeList
    .filter((staff) => {
      if (q) {
        const nameMatch = (staff.name || "").toLowerCase().includes(q);
        const emailMatch = (staff.email || "").toLowerCase().includes(q);
        if (!nameMatch && !emailMatch) return false;
      }

      if (roleFilter !== "all" && normalizeRole(staff.role) !== roleFilter) {
        return false;
      }

      if (statusFilter === "active" && !staff.isActive) return false;
      if (statusFilter === "inactive" && staff.isActive) return false;

      return true;
    })
    .sort((a, b) => {
      if (a.isPrimaryAdmin !== b.isPrimaryAdmin) {
        return a.isPrimaryAdmin ? -1 : 1;
      }
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      if (timeB !== timeA) return timeB - timeA;
      return (a.name || "").localeCompare(b.name || "");
    });
};
