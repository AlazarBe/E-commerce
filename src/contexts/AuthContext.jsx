import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { AuthContext } from "./authContext";
import {
  getRoleLabel,
  hasPermission,
  isUserActive,
  normalizeRole,
  PERMISSIONS,
  ROLES,
} from "../utils/rolePermissions";
import {
  ACTIVITY_ACTIONS,
  ACTIVITY_ENTITY_TYPES,
  logActivity,
} from "../utils/activityLogUtils";
import { safeReadArrayFromStorage } from "../utils/storageUtils";
import {
  hasStoredPasswordCredential,
  isLegacyFallbackAdmin,
  migrateLegacyUserCredentials,
  movePasswordCredential,
  removePasswordCredential,
  savePasswordCredential,
  stripUserCredentials,
  verifyStoredPassword,
} from "../utils/authStorageUtils";
import {
  canChangeStaffRole,
  canDeleteStaffUser,
  canToggleStaffStatus,
  canUpdateStaffUser,
  getStaffUsers,
  isValidUserEmail,
  isPrimaryAdminAccount,
  normalizeUserEmail,
  PRIMARY_ADMIN_EMAIL,
  sanitizeUser,
  validateStaffInput,
} from "../utils/userManagementUtils";

const readStoredUsers = () => {
  const parsedList = safeReadArrayFromStorage("users", []);
  return parsedList.filter(
    (u) =>
      u &&
      typeof u === "object" &&
      !Array.isArray(u) &&
      !isLegacyFallbackAdmin(u)
  ).map(stripUserCredentials);
};

const isValidStoredUser = (user) => {
  if (!user || typeof user !== "object" || Array.isArray(user)) return false;
  if (typeof user.name !== "string" || !user.name.trim()) return false;
  if (!isValidUserEmail(user.email)) return false;

  const role =
    typeof user.role === "string" ? user.role.trim().toLowerCase() : "";
  return (
    role === "admin" ||
    role === ROLES.SUPER_ADMIN ||
    role === ROLES.MANAGER ||
    role === ROLES.INVENTORY_STAFF ||
    role === ROLES.CUSTOMER
  );
};

const reconcileSessionUser = (sessionUser, latestUsers = []) => {
  if (!sessionUser || typeof sessionUser !== "object" || Array.isArray(sessionUser)) {
    return null;
  }

  const targetEmail = normalizeUserEmail(sessionUser.email);
  if (!targetEmail) return null;

  const matched = (Array.isArray(latestUsers) ? latestUsers : []).find(
    (u) => normalizeUserEmail(u?.email) === targetEmail
  );
  if (!isValidStoredUser(matched) || !isUserActive(matched)) {
    return null;
  }
  try {
    if (!hasStoredPasswordCredential(targetEmail)) return null;
  } catch {
    return null;
  }

  return sanitizeUser(matched);
};

const readAndReconcileCurrentUser = (latestUsers = []) => {
  try {
    const savedUser = localStorage.getItem("currentUser");
    if (!savedUser) return null;

    const parsed = JSON.parse(savedUser);
    return reconcileSessionUser(parsed, latestUsers);
  } catch {
    return null;
  }
};

const rollbackCredentials = (rollback, action) => {
  if (typeof rollback !== "function") return;
  try {
    rollback();
  } catch (error) {
    console.error(`Credential rollback failed while ${action}.`, error);
  }
};

function AuthProvider({ children }) {
  const [users, setUsers] = useState(readStoredUsers);
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [authInitializationError, setAuthInitializationError] = useState("");
  const pendingAccountEmails = useRef(new Set());

  useEffect(() => {
    let active = true;
    const initializeAuthentication = async () => {
      try {
        const migration = await migrateLegacyUserCredentials();
        const migratedUsers = migration.users
          .filter(
            (storedUser) =>
              storedUser &&
              typeof storedUser === "object" &&
              !Array.isArray(storedUser) &&
              !isLegacyFallbackAdmin(storedUser)
          )
          .map(stripUserCredentials);
        if (!active) return;
        setUsers(migratedUsers);
        setUser(readAndReconcileCurrentUser(migratedUsers));
        setAuthInitializationError("");
        setAuthReady(true);
      } catch (error) {
        console.error("Authentication initialization failed.", error);
        if (!active) return;
        setUser(null);
        setAuthInitializationError(
          "Account credentials could not be prepared. Sign-in is disabled."
        );
      }
    };

    void initializeAuthentication();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (user) {
      localStorage.setItem("currentUser", JSON.stringify(sanitizeUser(user)));
    } else {
      localStorage.removeItem("currentUser");
    }
  }, [user, authReady]);

  useEffect(() => {
    if (!authReady) return undefined;
    const syncUsers = () => {
      const latestUsers = readStoredUsers();
      setUsers(latestUsers);
      setUser((prevUser) => reconcileSessionUser(prevUser, latestUsers));
    };
    window.addEventListener("storage", syncUsers);
    window.addEventListener("focus", syncUsers);
    return () => {
      window.removeEventListener("storage", syncUsers);
      window.removeEventListener("focus", syncUsers);
    };
  }, [authReady]);

  const persistUsers = useCallback((updatedUsers) => {
    const safeUsers = updatedUsers.map(stripUserCredentials);
    localStorage.setItem("users", JSON.stringify(safeUsers));
    setUsers(safeUsers);
  }, []);

  const register = useCallback(
    async (newUser) => {
      if (!authReady) {
        return {
          success: false,
          message:
            authInitializationError ||
            "Account credentials are still being prepared. Please try again.",
        };
      }

      const storedUsers = readStoredUsers();
      const normalizedEmail = normalizeUserEmail(newUser?.email);
      const name =
        typeof newUser?.name === "string" ? newUser.name.trim() : "";
      const password =
        typeof newUser?.password === "string" ? newUser.password : "";

      if (!name || !isValidUserEmail(normalizedEmail) || password.length < 8) {
        return {
          success: false,
          message: "Please provide a name, valid email, and password of at least 8 characters.",
        };
      }

      if (normalizedEmail === PRIMARY_ADMIN_EMAIL) {
        return {
          success: false,
          message: "This email address is reserved for administrator provisioning.",
        };
      }

      const emailExists = storedUsers.some(
        (u) => normalizeUserEmail(u?.email) === normalizedEmail
      );

      if (emailExists) {
        return { success: false, message: "Email already registered." };
      }

      if (pendingAccountEmails.current.has(normalizedEmail)) {
        return { success: false, message: "Email already registered." };
      }
      pendingAccountEmails.current.add(normalizedEmail);

      const enrichedUser = {
        name,
        email: normalizedEmail,
        role: ROLES.CUSTOMER,
        status: "Active",
        isActive: true,
        createdAt:
          newUser?.createdAt ||
          newUser?.registeredAt ||
          new Date().toISOString(),
      };

      let rollbackCredential = null;
      try {
        rollbackCredential = await savePasswordCredential(
          normalizedEmail,
          password
        );
        persistUsers([...storedUsers, enrichedUser]);
        return { success: true, message: "Registration successful!" };
      } catch {
        rollbackCredentials(rollbackCredential, "registering an account");
        return {
          success: false,
          message: "Registration could not be saved. Please try again.",
        };
      } finally {
        pendingAccountEmails.current.delete(normalizedEmail);
      }
    },
    [authInitializationError, authReady, persistUsers]
  );

  const login = useCallback(
    async (email, password) => {
      if (!authReady) {
        return {
          success: false,
          message:
            authInitializationError ||
            "Account credentials are still being prepared. Please try again.",
        };
      }

      const normalizedEmail = normalizeUserEmail(email);
      if (
        !isValidUserEmail(normalizedEmail) ||
        typeof password !== "string" ||
        !password
      ) {
        return { success: false, message: "Invalid email or password." };
      }

      const foundUser = readStoredUsers().find(
        (storedUser) =>
          isValidStoredUser(storedUser) &&
          normalizeUserEmail(storedUser.email) === normalizedEmail
      );
      if (!foundUser) {
        return { success: false, message: "Invalid email or password." };
      }
      if (!isUserActive(foundUser)) {
        return {
          success: false,
          message:
            "This account has been deactivated. Please contact a Super Admin.",
        };
      }

      try {
        if (!(await verifyStoredPassword(normalizedEmail, password))) {
          return { success: false, message: "Invalid email or password." };
        }
      } catch {
        return {
          success: false,
          message: "Authentication data is unavailable. Please try again later.",
        };
      }

      const safeSessionUser = sanitizeUser(foundUser);
      setUser(safeSessionUser);

      logActivity({
        actor: safeSessionUser,
        action: ACTIVITY_ACTIONS.LOGIN,
        entityType: ACTIVITY_ENTITY_TYPES.AUTHENTICATION,
        entityId: safeSessionUser.id || safeSessionUser.email,
        entityName: safeSessionUser.name || safeSessionUser.email,
        description: `${safeSessionUser.name || safeSessionUser.email} signed in (${getRoleLabel(safeSessionUser.role)})`,
        metadata: {
          role: safeSessionUser.role,
        },
      });

      return {
        success: true,
        message: "Login successful!",
        user: safeSessionUser,
      };
    },
    [authInitializationError, authReady]
  );

  const logout = useCallback(() => {
    const signingOutUser = user;
    setUser(null);

    if (signingOutUser) {
      logActivity({
        actor: signingOutUser,
        action: ACTIVITY_ACTIONS.LOGOUT,
        entityType: ACTIVITY_ENTITY_TYPES.AUTHENTICATION,
        entityId: signingOutUser.id || signingOutUser.email,
        entityName: signingOutUser.name || signingOutUser.email,
        description: `${signingOutUser.name || signingOutUser.email} signed out (${getRoleLabel(signingOutUser.role)})`,
        metadata: {
          role: normalizeRole(signingOutUser.role),
        },
      });
    }
  }, [user]);

  const createStaffUser = useCallback(
    async (staffInput) => {
      if (!authReady) {
        return {
          success: false,
          errors: {},
          message:
            authInitializationError ||
            "Account credentials are still being prepared. Please try again.",
        };
      }
      if (!hasPermission(user, PERMISSIONS.MANAGE_USERS)) {
        return {
          success: false,
          errors: {},
          message: "Unauthorized: only Super Admins can create staff accounts.",
        };
      }

      const storedUsers = readStoredUsers();
      const validation = validateStaffInput(staffInput, storedUsers, {
        isEdit: false,
      });

      if (!validation.valid) {
        return {
          success: false,
          errors: validation.errors,
          message: "Please fix the highlighted validation errors.",
        };
      }

      const email = normalizeUserEmail(staffInput.email);
      if (pendingAccountEmails.current.has(email)) {
        return {
          success: false,
          errors: { email: "An account with this email already exists." },
          message: "Please fix the highlighted validation errors.",
        };
      }
      pendingAccountEmails.current.add(email);

      const newStaffRecord = {
        id:
          typeof crypto !== "undefined" && crypto.randomUUID
            ? crypto.randomUUID()
            : `staff_${Date.now()}`,
        name: staffInput.name.trim(),
        email,
        role: normalizeRole(staffInput.role),
        status: staffInput.isActive === false ? "Inactive" : "Active",
        isActive: staffInput.isActive !== false,
        isPrimaryAdmin: false,
        createdAt: new Date().toISOString(),
      };

      let rollbackCredential = null;
      try {
        rollbackCredential = await savePasswordCredential(
          email,
          staffInput.password
        );
        persistUsers([...storedUsers, newStaffRecord]);
      } catch {
        rollbackCredentials(rollbackCredential, "creating a staff account");
        return {
          success: false,
          errors: {},
          message: "Staff account could not be saved. Please try again.",
        };
      } finally {
        pendingAccountEmails.current.delete(email);
      }

      const safeCreatedUser = sanitizeUser(newStaffRecord);
      logActivity({
        actor: user,
        action: ACTIVITY_ACTIONS.STAFF_CREATED,
        entityType: ACTIVITY_ENTITY_TYPES.STAFF,
        entityId: safeCreatedUser.id || safeCreatedUser.email,
        entityName: safeCreatedUser.name,
        description: `Created staff account for ${safeCreatedUser.name} (${getRoleLabel(safeCreatedUser.role)})`,
        metadata: {
          staffEmail: safeCreatedUser.email,
          assignedRole: safeCreatedUser.role,
          status: safeCreatedUser.status,
        },
      });

      return {
        success: true,
        errors: {},
        user: safeCreatedUser,
        message: `Staff account created for ${newStaffRecord.name}.`,
      };
    },
    [authInitializationError, authReady, user, persistUsers]
  );

  const updateStaffUser = useCallback(
    async (targetEmail, updates) => {
      if (!authReady) {
        return {
          success: false,
          errors: {},
          message:
            authInitializationError ||
            "Account credentials are still being prepared. Please try again.",
        };
      }
      if (!hasPermission(user, PERMISSIONS.MANAGE_USERS)) {
        return {
          success: false,
          errors: {},
          message: "Unauthorized: only Super Admins can edit staff accounts.",
        };
      }

      const storedUsers = readStoredUsers();
      const normalizedTarget = normalizeUserEmail(targetEmail);
      const targetIndex = storedUsers.findIndex(
        (u) => normalizeUserEmail(u?.email) === normalizedTarget
      );

      if (targetIndex === -1) {
        return {
          success: false,
          errors: {},
          message: "Staff account not found.",
        };
      }

      const targetUser = storedUsers[targetIndex];
      const targetGuard = canUpdateStaffUser(user, targetUser, storedUsers);
      if (!targetGuard.allowed) {
        return {
          success: false,
          errors: {},
          message: targetGuard.reason,
        };
      }

      const nextRole = normalizeRole(updates?.role || targetUser.role);

      const validation = validateStaffInput(
        { ...updates, role: nextRole },
        storedUsers,
        { isEdit: true, originalEmail: targetUser.email }
      );

      if (!validation.valid) {
        return {
          success: false,
          errors: validation.errors,
          message: "Please fix the highlighted validation errors.",
        };
      }

      if (nextRole !== normalizeRole(targetUser.role)) {
        const roleGuard = canChangeStaffRole(
          user,
          targetUser,
          nextRole,
          storedUsers
        );
        if (!roleGuard.allowed) {
          return {
            success: false,
            errors: { role: roleGuard.reason },
            message: roleGuard.reason,
          };
        }
      }

      const nextEmail = isPrimaryAdminAccount(targetUser)
        ? normalizeUserEmail(targetUser.email)
        : normalizeUserEmail(updates.email);
      const passwordChanged =
        typeof updates.password === "string" && updates.password.length >= 8;
      const emailChanged =
        normalizeUserEmail(targetUser.email) !== nextEmail;

      const updatedRecord = {
        ...targetUser,
        name: updates.name.trim(),
        email: nextEmail,
        role: nextRole,
      };

      const updatedUsers = [...storedUsers];
      updatedUsers[targetIndex] = updatedRecord;
      let rollbackCredential = null;
      try {
        if (passwordChanged) {
          rollbackCredential = await savePasswordCredential(
            nextEmail,
            updates.password
          );
        } else if (emailChanged) {
          rollbackCredential = movePasswordCredential(
            targetUser.email,
            nextEmail
          );
          if (!rollbackCredential) {
            return {
              success: false,
              errors: { password: "Set a new password before changing this account email." },
              message: "Please fix the highlighted validation errors.",
            };
          }
        }
        persistUsers(updatedUsers);
      } catch {
        rollbackCredentials(rollbackCredential, "updating a staff account");
        return {
          success: false,
          errors: {},
          message: "Staff account could not be updated. Please try again.",
        };
      }

      if (passwordChanged && emailChanged) {
        try {
          removePasswordCredential(targetUser.email);
        } catch (error) {
          console.error("Could not remove the previous account credential.", error);
        }
      }

      if (normalizeUserEmail(user?.email) === normalizedTarget) {
        setUser(sanitizeUser(updatedRecord));
      }

      const previousRole = normalizeRole(targetUser.role);
      const roleChanged = nextRole !== previousRole;
      const changedFields = [];
      if (targetUser.name !== updatedRecord.name) changedFields.push("name");
      if (normalizeUserEmail(targetUser.email) !== updatedRecord.email) {
        changedFields.push("email");
      }
      if (roleChanged) changedFields.push("role");
      if (passwordChanged) changedFields.push("passwordUpdated");

      const safeUpdatedUser = sanitizeUser(updatedRecord);
      logActivity({
        actor: user,
        action: ACTIVITY_ACTIONS.STAFF_UPDATED,
        entityType: ACTIVITY_ENTITY_TYPES.STAFF,
        entityId: safeUpdatedUser.id || safeUpdatedUser.email,
        entityName: safeUpdatedUser.name,
        description: `Updated staff details for ${safeUpdatedUser.name}${changedFields.length > 0 ? ` (${changedFields.join(", ")})` : ""}`,
        metadata: {
          staffEmail: safeUpdatedUser.email,
          previousEmail: normalizeUserEmail(targetUser.email),
          changedFields,
          ...(roleChanged
            ? {
                previousRole,
                newRole: nextRole,
              }
            : {}),
          ...(passwordChanged ? { passwordUpdated: true } : {}),
        },
      });

      return {
        success: true,
        errors: {},
        user: safeUpdatedUser,
        message: `Updated ${updatedRecord.name}.`,
      };
    },
    [authInitializationError, authReady, user, persistUsers]
  );

  const changeStaffRole = useCallback(
    (targetEmail, nextRole) => {
      const storedUsers = readStoredUsers();
      const normalizedTarget = normalizeUserEmail(targetEmail);
      const targetIndex = storedUsers.findIndex(
        (u) => normalizeUserEmail(u?.email) === normalizedTarget
      );
      const targetUser = targetIndex !== -1 ? storedUsers[targetIndex] : null;
      const canonicalNextRole = normalizeRole(nextRole);

      const guard = canChangeStaffRole(
        user,
        targetUser,
        canonicalNextRole,
        storedUsers
      );
      if (!guard.allowed) {
        return { success: false, message: guard.reason };
      }

      const updatedRecord = {
        ...targetUser,
        role: canonicalNextRole,
      };
      const updatedUsers = [...storedUsers];
      updatedUsers[targetIndex] = updatedRecord;
      persistUsers(updatedUsers);

      const previousRole = normalizeRole(targetUser.role);
      const safeUpdatedUser = sanitizeUser(updatedRecord);
      logActivity({
        actor: user,
        action: ACTIVITY_ACTIONS.STAFF_ROLE_CHANGED,
        entityType: ACTIVITY_ENTITY_TYPES.STAFF,
        entityId: safeUpdatedUser.id || safeUpdatedUser.email,
        entityName: safeUpdatedUser.name,
        description: `Changed role for ${safeUpdatedUser.name} from ${getRoleLabel(previousRole)} to ${getRoleLabel(canonicalNextRole)}`,
        metadata: {
          staffEmail: safeUpdatedUser.email,
          previousRole,
          newRole: canonicalNextRole,
        },
      });

      return {
        success: true,
        user: safeUpdatedUser,
        message: `Role updated for ${updatedRecord.name}.`,
      };
    },
    [user, persistUsers]
  );

  const toggleStaffStatus = useCallback(
    (targetEmail) => {
      const storedUsers = readStoredUsers();
      const normalizedTarget = normalizeUserEmail(targetEmail);
      const targetIndex = storedUsers.findIndex(
        (u) => normalizeUserEmail(u?.email) === normalizedTarget
      );
      const targetUser = targetIndex !== -1 ? storedUsers[targetIndex] : null;

      const guard = canToggleStaffStatus(user, targetUser, storedUsers);
      if (!guard.allowed) {
        return { success: false, message: guard.reason };
      }

      const nextActive = !isUserActive(targetUser);
      const updatedRecord = {
        ...targetUser,
        isActive: nextActive,
        status: nextActive ? "Active" : "Inactive",
      };
      const updatedUsers = [...storedUsers];
      updatedUsers[targetIndex] = updatedRecord;
      persistUsers(updatedUsers);

      const safeUpdatedUser = sanitizeUser(updatedRecord);
      logActivity({
        actor: user,
        action: nextActive
          ? ACTIVITY_ACTIONS.STAFF_ACTIVATED
          : ACTIVITY_ACTIONS.STAFF_DEACTIVATED,
        entityType: ACTIVITY_ENTITY_TYPES.STAFF,
        entityId: safeUpdatedUser.id || safeUpdatedUser.email,
        entityName: safeUpdatedUser.name,
        description: `${nextActive ? "Activated" : "Deactivated"} staff account ${safeUpdatedUser.name}`,
        metadata: {
          staffEmail: safeUpdatedUser.email,
          previousStatus: nextActive ? "Inactive" : "Active",
          newStatus: safeUpdatedUser.status,
          role: safeUpdatedUser.role,
        },
      });

      return {
        success: true,
        user: safeUpdatedUser,
        message: `${updatedRecord.name} is now ${updatedRecord.status}.`,
      };
    },
    [user, persistUsers]
  );

  const deleteStaffUser = useCallback(
    async (targetEmail) => {
      if (!authReady) {
        return {
          success: false,
          message:
            authInitializationError ||
            "Account credentials are still being prepared. Please try again.",
        };
      }
      const storedUsers = readStoredUsers();
      const normalizedTarget = normalizeUserEmail(targetEmail);
      const targetUser = storedUsers.find(
        (u) => normalizeUserEmail(u?.email) === normalizedTarget
      );

      const guard = canDeleteStaffUser(user, targetUser, storedUsers);
      if (!guard.allowed) {
        return { success: false, message: guard.reason };
      }

      const updatedUsers = storedUsers.filter(
        (u) => normalizeUserEmail(u?.email) !== normalizedTarget
      );
      let rollbackCredential = null;
      try {
        rollbackCredential = removePasswordCredential(normalizedTarget);
        persistUsers(updatedUsers);
      } catch {
        rollbackCredentials(rollbackCredential, "deleting a staff account");
        return {
          success: false,
          message: "Staff account could not be deleted. Please try again.",
        };
      }

      const deletedRole = normalizeRole(targetUser.role);
      logActivity({
        actor: user,
        action: ACTIVITY_ACTIONS.STAFF_DELETED,
        entityType: ACTIVITY_ENTITY_TYPES.STAFF,
        entityId: targetUser.id || normalizeUserEmail(targetUser.email),
        entityName: targetUser.name || normalizeUserEmail(targetUser.email),
        description: `Deleted staff account ${targetUser.name} (${getRoleLabel(deletedRole)})`,
        metadata: {
          staffEmail: normalizeUserEmail(targetUser.email),
          deletedRole,
        },
      });

      return {
        success: true,
        message: `Removed staff account ${targetUser.name}.`,
      };
    },
    [authInitializationError, authReady, user, persistUsers]
  );

  const isAuthenticated = Boolean(user);

  const safeUsers = useMemo(
    () => users.map(sanitizeUser).filter(Boolean),
    [users]
  );

  const staffUsers = useMemo(() => getStaffUsers(users), [users]);

  return (
    <AuthContext.Provider
      value={{
        user,
        users: safeUsers,
        staffUsers,
        authReady,
        authInitializationError,
        register,
        login,
        logout,
        createStaffUser,
        updateStaffUser,
        changeStaffRole,
        toggleStaffStatus,
        deleteStaffUser,
        isAuthenticated,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export default AuthProvider;
