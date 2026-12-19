import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { AuthContext } from "./authContext";
import {
  getRoleLabel,
  hasPermission,
  isStaffRole,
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
import {
  readArrayFromStorage,
  safeReadArrayFromStorage,
} from "../utils/storageUtils";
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
  buildCustomerDirectory,
  canPermanentlyDeleteCustomer,
  CUSTOMER_LIFECYCLE_STATES,
  readCustomerLifecycleMap,
  writeCustomerLifecycleMap,
} from "../utils/customerUtils";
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
  const [customerLifecycle, setCustomerLifecycle] = useState(
    readCustomerLifecycleMap
  );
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
      setCustomerLifecycle(readCustomerLifecycleMap());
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

  const initializeFirstAdmin = useCallback(
    async ({ name: rawName, email: rawEmail, password: rawPassword } = {}) => {
      if (!authReady) {
        return {
          success: false,
          message:
            authInitializationError ||
            "Account credentials are still being prepared. Please try again.",
        };
      }

      if (authInitializationError) {
        return {
          success: false,
          message: authInitializationError,
        };
      }

      const storedUsers = readStoredUsers();
      if (storedUsers.some((u) => normalizeRole(u?.role) === ROLES.SUPER_ADMIN)) {
        return {
          success: false,
          message: "Administrator setup has already been completed.",
        };
      }

      const normalizedEmail = normalizeUserEmail(rawEmail);
      const name = typeof rawName === "string" ? rawName.trim() : "";
      const password = typeof rawPassword === "string" ? rawPassword : "";

      if (!name || !isValidUserEmail(normalizedEmail) || password.length < 8) {
        return {
          success: false,
          message:
            "Please provide a name, valid email, and password of at least 8 characters.",
        };
      }

      const emailExists = storedUsers.some(
        (u) => normalizeUserEmail(u?.email) === normalizedEmail
      );
      if (emailExists || pendingAccountEmails.current.has(normalizedEmail)) {
        return {
          success: false,
          message: "An account with this email already exists.",
        };
      }

      pendingAccountEmails.current.add(normalizedEmail);
      const firstAdminRecord = {
        id:
          typeof crypto !== "undefined" && crypto.randomUUID
            ? crypto.randomUUID()
            : `admin_${Date.now()}`,
        name,
        email: normalizedEmail,
        role: ROLES.SUPER_ADMIN,
        status: "Active",
        isActive: true,
        isPrimaryAdmin: true,
        createdAt: new Date().toISOString(),
      };

      let rollbackCredential = null;
      try {
        rollbackCredential = await savePasswordCredential(
          normalizedEmail,
          password
        );
        persistUsers([...storedUsers, firstAdminRecord]);
      } catch {
        rollbackCredentials(rollbackCredential, "initializing the first Super Admin");
        return {
          success: false,
          message: "Super Admin account could not be saved. Please try again.",
        };
      } finally {
        pendingAccountEmails.current.delete(normalizedEmail);
      }

      const safeAdmin = sanitizeUser(firstAdminRecord);
      logActivity({
        actor: safeAdmin,
        action: ACTIVITY_ACTIONS.STAFF_CREATED,
        entityType: ACTIVITY_ENTITY_TYPES.STAFF,
        entityId: safeAdmin.id || safeAdmin.email,
        entityName: safeAdmin.name || safeAdmin.email,
        description: `Initialized first Super Admin account ${safeAdmin.name} (${safeAdmin.email})`,
        metadata: {
          staffEmail: safeAdmin.email,
          role: ROLES.SUPER_ADMIN,
          firstRunSetup: true,
        },
      });

      return {
        success: true,
        message: "Super Admin account initialized. Please sign in to continue.",
        user: safeAdmin,
      };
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

  const persistCustomerLifecycle = useCallback((nextMap) => {
    writeCustomerLifecycleMap(nextMap);
    setCustomerLifecycle(nextMap);
  }, []);

  const updateCustomerLifecycle = useCallback(
    (customerEmail, actionType) => {
      if (!authReady) {
        return {
          success: false,
          message:
            authInitializationError ||
            "Account credentials are still being prepared. Please try again.",
        };
      }
      if (!hasPermission(user, PERMISSIONS.MANAGE_CUSTOMERS)) {
        return {
          success: false,
          message: "Unauthorized: you do not have permission to manage customers.",
        };
      }

      const normalizedTarget = normalizeUserEmail(customerEmail);
      if (!normalizedTarget) {
        return { success: false, message: "Customer identifier is invalid." };
      }

      const storedUsers = readStoredUsers();
      const targetIndex = storedUsers.findIndex(
        (u) => normalizeUserEmail(u?.email) === normalizedTarget
      );
      const targetUser = targetIndex >= 0 ? storedUsers[targetIndex] : null;

      if (targetUser && isStaffRole(targetUser.role)) {
        return {
          success: false,
          message: "Staff accounts must be managed under Staff & Roles.",
        };
      }

      const now = new Date().toISOString();
      const currentLifecycle = readCustomerLifecycleMap();
      const nextLifecycle = { ...currentLifecycle };

      if (targetUser) {
        let updatedRecord;
        let logAction;
        let description;

        if (actionType === "deactivate") {
          updatedRecord = {
            ...targetUser,
            isActive: false,
            status: "Deactivated",
            deactivatedAt: now,
          };
          logAction = ACTIVITY_ACTIONS.CUSTOMER_DEACTIVATED;
          description = `Deactivated customer account ${targetUser.name || normalizedTarget} (${normalizedTarget})`;
        } else if (actionType === "reactivate") {
          updatedRecord = {
            ...targetUser,
            isActive: true,
            status: targetUser.isArchived ? "Archived" : "Active",
            deactivatedAt: null,
          };
          logAction = ACTIVITY_ACTIONS.CUSTOMER_REACTIVATED;
          description = `Reactivated customer account ${targetUser.name || normalizedTarget} (${normalizedTarget})`;
        } else if (actionType === "archive") {
          updatedRecord = {
            ...targetUser,
            isArchived: true,
            archivedAt: now,
            status: "Archived",
          };
          logAction = ACTIVITY_ACTIONS.CUSTOMER_ARCHIVED;
          description = `Archived customer ${targetUser.name || normalizedTarget} (${normalizedTarget})`;
        } else if (actionType === "restore") {
          const restoredActive = targetUser.isActive !== false;
          updatedRecord = {
            ...targetUser,
            isArchived: false,
            archivedAt: null,
            status: restoredActive ? "Active" : "Deactivated",
          };
          logAction = ACTIVITY_ACTIONS.CUSTOMER_RESTORED;
          description = `Restored customer ${targetUser.name || normalizedTarget} (${normalizedTarget})`;
        } else {
          return { success: false, message: "Unsupported customer lifecycle action." };
        }

        const updatedUsers = [...storedUsers];
        updatedUsers[targetIndex] = updatedRecord;
        persistUsers(updatedUsers);
        delete nextLifecycle[normalizedTarget];
        persistCustomerLifecycle(nextLifecycle);

        logActivity({
          actor: user,
          action: logAction,
          entityType: ACTIVITY_ENTITY_TYPES.CUSTOMER,
          entityId: targetUser.id || normalizedTarget,
          entityName: targetUser.name || normalizedTarget,
          description,
          metadata: {
            customerEmail: normalizedTarget,
            lifecycleAction: actionType,
          },
        });

        return {
          success: true,
          message: description,
        };
      }

      // Guest customer lifecycle override
      let logAction;
      let description;
      if (actionType === "deactivate") {
        nextLifecycle[normalizedTarget] = {
          lifecycleStatus: CUSTOMER_LIFECYCLE_STATES.DEACTIVATED,
          deactivatedAt: now,
          archivedAt: null,
        };
        logAction = ACTIVITY_ACTIONS.CUSTOMER_DEACTIVATED;
        description = `Deactivated guest customer ${normalizedTarget}`;
      } else if (actionType === "archive") {
        nextLifecycle[normalizedTarget] = {
          lifecycleStatus: CUSTOMER_LIFECYCLE_STATES.ARCHIVED,
          archivedAt: now,
        };
        logAction = ACTIVITY_ACTIONS.CUSTOMER_ARCHIVED;
        description = `Archived guest customer ${normalizedTarget}`;
      } else if (actionType === "reactivate" || actionType === "restore") {
        delete nextLifecycle[normalizedTarget];
        logAction =
          actionType === "reactivate"
            ? ACTIVITY_ACTIONS.CUSTOMER_REACTIVATED
            : ACTIVITY_ACTIONS.CUSTOMER_RESTORED;
        description =
          actionType === "reactivate"
            ? `Reactivated guest customer ${normalizedTarget}`
            : `Restored guest customer ${normalizedTarget}`;
      } else {
        return { success: false, message: "Unsupported customer lifecycle action." };
      }

      persistCustomerLifecycle(nextLifecycle);
      logActivity({
        actor: user,
        action: logAction,
        entityType: ACTIVITY_ENTITY_TYPES.CUSTOMER,
        entityId: normalizedTarget,
        entityName: normalizedTarget,
        description,
        metadata: {
          customerEmail: normalizedTarget,
          lifecycleAction: actionType,
          guestCustomer: true,
        },
      });

      return { success: true, message: description };
    },
    [authInitializationError, authReady, user, persistUsers, persistCustomerLifecycle]
  );

  const deactivateCustomer = useCallback(
    (email) => updateCustomerLifecycle(email, "deactivate"),
    [updateCustomerLifecycle]
  );
  const reactivateCustomer = useCallback(
    (email) => updateCustomerLifecycle(email, "reactivate"),
    [updateCustomerLifecycle]
  );
  const archiveCustomer = useCallback(
    (email) => updateCustomerLifecycle(email, "archive"),
    [updateCustomerLifecycle]
  );
  const restoreCustomer = useCallback(
    (email) => updateCustomerLifecycle(email, "restore"),
    [updateCustomerLifecycle]
  );

  const deleteCustomer = useCallback(
    (customerEmail, related = {}) => {
      if (!authReady) {
        return {
          success: false,
          message:
            authInitializationError ||
            "Account credentials are still being prepared. Please try again.",
        };
      }
      if (!hasPermission(user, PERMISSIONS.DELETE_CUSTOMERS)) {
        return {
          success: false,
          message:
            "Unauthorized: only Super Admins can permanently delete customers.",
        };
      }

      const resolveRelatedRecords = (key, explicitValue) => {
        if (explicitValue !== undefined) {
          if (!Array.isArray(explicitValue)) {
            return { valid: false, records: [] };
          }
          return { valid: true, records: explicitValue };
        }
        const read = readArrayFromStorage(key, []);
        if (read.status === "invalid" || read.status === "unavailable") {
          return { valid: false, records: [] };
        }
        return { valid: true, records: read.value };
      };

      const ordersResolution = resolveRelatedRecords("orders", related?.orders);
      const reviewsResolution = resolveRelatedRecords("reviews", related?.reviews);
      const questionsResolution = resolveRelatedRecords(
        "questions",
        related?.questions
      );

      if (
        !ordersResolution.valid ||
        !reviewsResolution.valid ||
        !questionsResolution.valid
      ) {
        return {
          success: false,
          message:
            "Permanent deletion is blocked because customer order, review, or question records could not be verified.",
        };
      }

      const orders = ordersResolution.records;
      const reviews = reviewsResolution.records;
      const questions = questionsResolution.records;

      const normalizedTarget = normalizeUserEmail(customerEmail);
      const storedUsers = readStoredUsers();
      const targetUser = storedUsers.find(
        (u) => normalizeUserEmail(u?.email) === normalizedTarget
      );

      if (targetUser && isStaffRole(targetUser.role)) {
        return {
          success: false,
          message: "Staff accounts cannot be deleted through customer management.",
        };
      }

      const directory = buildCustomerDirectory(
        storedUsers,
        orders,
        readCustomerLifecycleMap()
      );
      const customerRecord = directory.find((c) => c.email === normalizedTarget);

      if (!customerRecord) {
        return {
          success: false,
          message: "Customer record not found.",
        };
      }

      const guard = canPermanentlyDeleteCustomer(customerRecord, orders, {
        reviews,
        questions,
      });
      if (!guard.allowed) {
        return {
          success: false,
          message: guard.reason,
        };
      }

      let rollbackCredential = null;
      try {
        rollbackCredential = removePasswordCredential(normalizedTarget);
        const remainingUsers = storedUsers.filter(
          (u) => normalizeUserEmail(u?.email) !== normalizedTarget
        );
        persistUsers(remainingUsers);
        const nextLifecycle = { ...readCustomerLifecycleMap() };
        delete nextLifecycle[normalizedTarget];
        persistCustomerLifecycle(nextLifecycle);
      } catch {
        rollbackCredentials(rollbackCredential, "deleting a customer account");
        return {
          success: false,
          message: "Customer account could not be deleted. Please try again.",
        };
      }

      logActivity({
        actor: user,
        action: ACTIVITY_ACTIONS.CUSTOMER_DELETED,
        entityType: ACTIVITY_ENTITY_TYPES.CUSTOMER,
        entityId: customerRecord.id || normalizedTarget,
        entityName: customerRecord.name || normalizedTarget,
        description: `Permanently deleted customer ${customerRecord.name || normalizedTarget} (${normalizedTarget})`,
        metadata: {
          customerEmail: normalizedTarget,
        },
      });

      return {
        success: true,
        message: `Permanently deleted customer ${customerRecord.name || normalizedTarget}.`,
      };
    },
    [
      authInitializationError,
      authReady,
      user,
      persistUsers,
      persistCustomerLifecycle,
    ]
  );

  const isAuthenticated = Boolean(user);

  const needsAdminSetup = useMemo(
    () =>
      authReady &&
      !authInitializationError &&
      !users.some((u) => normalizeRole(u?.role) === ROLES.SUPER_ADMIN),
    [authReady, authInitializationError, users]
  );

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
        customerLifecycle,
        authReady,
        authInitializationError,
        needsAdminSetup,
        register,
        initializeFirstAdmin,
        login,
        logout,
        createStaffUser,
        updateStaffUser,
        changeStaffRole,
        toggleStaffStatus,
        deleteStaffUser,
        deactivateCustomer,
        reactivateCustomer,
        archiveCustomer,
        restoreCustomer,
        deleteCustomer,
        isAuthenticated,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export default AuthProvider;
