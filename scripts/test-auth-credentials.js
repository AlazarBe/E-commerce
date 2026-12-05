import assert from "node:assert/strict";
import {
  hasStoredPasswordCredential,
  isLegacyFallbackAdmin,
  migrateLegacyUserCredentials,
  PASSWORD_CREDENTIALS_KEY,
  savePasswordCredential,
  verifyStoredPassword,
} from "../src/utils/authStorageUtils.js";
import { sanitizeUser } from "../src/utils/userManagementUtils.js";

function createMemoryStorage(
  initial = {},
  { failCredentialWrite = false, failUserWrite = false } = {}
) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      if (failCredentialWrite && key === PASSWORD_CREDENTIALS_KEY) {
        throw new Error("Credential storage unavailable.");
      }
      if (failUserWrite && key === "users") {
        throw new Error("Profile storage unavailable.");
      }
      values.set(key, String(value));
    },
    removeItem: (key) => values.delete(key),
  };
}

const password = "StrongTestPassword123";

{
  const storage = createMemoryStorage();
  await savePasswordCredential("alice@example.com", password, storage);
  const credentials = JSON.parse(storage.getItem(PASSWORD_CREDENTIALS_KEY));

  assert.equal(credentials.length, 1);
  assert.equal(credentials[0].algorithm, "PBKDF2");
  assert.equal(credentials[0].digest, "SHA-256");
  assert.ok(credentials[0].iterations >= 600_000);
  assert.notEqual(credentials[0].hash, password);
  assert.equal(await verifyStoredPassword("alice@example.com", password, storage), true);
  assert.equal(await verifyStoredPassword("alice@example.com", "wrong-password", storage), false);
  assert.equal(hasStoredPasswordCredential("alice@example.com", storage), true);

  const safeUser = sanitizeUser({
    email: "alice@example.com",
    passwordHash: credentials[0].hash,
    passwordSalt: credentials[0].salt,
    hash: credentials[0].hash,
    salt: credentials[0].salt,
    role: "customer",
  });
  assert.equal("passwordHash" in safeUser, false);
  assert.equal("passwordSalt" in safeUser, false);
  assert.equal("hash" in safeUser, false);
  assert.equal("salt" in safeUser, false);
  console.log("✅ Password credentials use salted PBKDF2 and verify without exposing hashes");
}

{
  const legacyUser = {
    id: "legacy-1",
    name: "Legacy User",
    email: "legacy@example.com",
    password,
    role: "customer",
    isActive: true,
  };
  const storage = createMemoryStorage({
    users: JSON.stringify([legacyUser]),
    currentUser: JSON.stringify(legacyUser),
  });

  const migrated = await migrateLegacyUserCredentials(storage);
  const storedUsers = JSON.parse(storage.getItem("users"));
  const storedCredentials = JSON.parse(storage.getItem(PASSWORD_CREDENTIALS_KEY));

  assert.equal(migrated.migratedCredentialCount, 1);
  assert.equal("password" in migrated.users[0], false);
  assert.equal("password" in storedUsers[0], false);
  assert.equal(
    "password" in JSON.parse(storage.getItem("currentUser")),
    false
  );
  assert.equal(JSON.stringify(storedCredentials).includes(password), false);
  assert.equal(await verifyStoredPassword(legacyUser.email, password, storage), true);

  const credentialsBeforeSecondMigration = storage.getItem(PASSWORD_CREDENTIALS_KEY);
  const repeated = await migrateLegacyUserCredentials(storage);
  assert.equal(repeated.migratedCredentialCount, 0);
  assert.equal(storage.getItem(PASSWORD_CREDENTIALS_KEY), credentialsBeforeSecondMigration);
  console.log("✅ Legacy plaintext accounts migrate once and profiles are cleaned");
}

{
  const fallbackAdmin = {
    name: "Admin",
    email: "admin@example.com",
    password: "Admin123",
    role: "super_admin",
    status: "Active",
    isActive: true,
    isPrimaryAdmin: true,
  };
  const legitimateAdmin = {
    ...fallbackAdmin,
    password: "CustomAdminPassword",
  };
  assert.equal(isLegacyFallbackAdmin(fallbackAdmin), true);
  assert.equal(isLegacyFallbackAdmin(legitimateAdmin), false);
  assert.equal(isLegacyFallbackAdmin({ ...legitimateAdmin, password: undefined }), false);

  const storage = createMemoryStorage({
    users: JSON.stringify([fallbackAdmin, legitimateAdmin]),
    currentUser: JSON.stringify(fallbackAdmin),
  });
  const migrated = await migrateLegacyUserCredentials(storage);
  const storedUsers = JSON.parse(storage.getItem("users"));
  const storedCredentials = storage.getItem(PASSWORD_CREDENTIALS_KEY);

  assert.equal(migrated.users.length, 1);
  assert.equal(storedUsers.length, 1);
  assert.equal(storedUsers[0].email, legitimateAdmin.email);
  assert.equal(storedUsers[0].role, "super_admin");
  assert.equal("password" in storedUsers[0], false);
  assert.equal(storage.getItem("currentUser"), null);
  assert.equal(
    await verifyStoredPassword(legitimateAdmin.email, legitimateAdmin.password, storage),
    true
  );
  assert.equal(
    await verifyStoredPassword(legitimateAdmin.email, fallbackAdmin.password, storage),
    false
  );

  const repeated = await migrateLegacyUserCredentials(storage);
  assert.equal(repeated.users.length, 1);
  assert.equal(repeated.migratedCredentialCount, 0);
  assert.deepEqual(JSON.parse(storage.getItem("users")), storedUsers);
  assert.equal(storage.getItem(PASSWORD_CREDENTIALS_KEY), storedCredentials);
  console.log("✅ Known fallback is removed while same-profile custom admin migrates once");
}

{
  const fallbackAdmin = {
    name: "Admin",
    email: "admin@example.com",
    password: "Admin123",
    role: "super_admin",
    isActive: true,
    isPrimaryAdmin: true,
  };
  const legitimateAdmin = {
    ...fallbackAdmin,
    password: "CustomAdminPassword",
  };
  const credentialSource = createMemoryStorage();
  await savePasswordCredential(
    legitimateAdmin.email,
    fallbackAdmin.password,
    credentialSource
  );
  const existingCredentials = credentialSource.getItem(PASSWORD_CREDENTIALS_KEY);
  const originalUsers = [fallbackAdmin, legitimateAdmin];
  const storage = createMemoryStorage({
    users: JSON.stringify(originalUsers),
    [PASSWORD_CREDENTIALS_KEY]: existingCredentials,
  });

  await assert.rejects(
    migrateLegacyUserCredentials(storage),
    /conflicts with a legacy user profile/
  );
  assert.deepEqual(JSON.parse(storage.getItem("users")), originalUsers);
  assert.equal(storage.getItem(PASSWORD_CREDENTIALS_KEY), existingCredentials);
  console.log("✅ Ambiguous existing account credentials fail without deleting either profile");
}

{
  const legacyUser = {
    name: "Legacy User",
    email: "legacy@example.com",
    password,
    role: "customer",
  };
  const storage = createMemoryStorage(
    { users: JSON.stringify([legacyUser]) },
    { failCredentialWrite: true }
  );

  await assert.rejects(migrateLegacyUserCredentials(storage));
  assert.deepEqual(JSON.parse(storage.getItem("users")), [legacyUser]);
  assert.equal(storage.getItem(PASSWORD_CREDENTIALS_KEY), null);
  console.log("✅ Failed migration preserves legacy data and cannot silently authenticate");
}

{
  const legacyUser = {
    name: "Legacy User",
    email: "legacy@example.com",
    password,
    role: "customer",
  };
  const storage = createMemoryStorage(
    {
      users: JSON.stringify([legacyUser]),
      currentUser: JSON.stringify(legacyUser),
    },
    { failUserWrite: true }
  );

  await assert.rejects(migrateLegacyUserCredentials(storage));
  assert.deepEqual(JSON.parse(storage.getItem("users")), [legacyUser]);
  assert.ok(storage.getItem(PASSWORD_CREDENTIALS_KEY));
  assert.deepEqual(JSON.parse(storage.getItem("currentUser")), legacyUser);
  console.log("✅ Profile cleanup failures leave the provider to fail closed");
}

{
  const firstUser = {
    name: "First",
    email: "person@example.com",
    password,
    role: "customer",
  };
  const duplicateUser = {
    name: "Duplicate",
    email: " PERSON@example.com ",
    password: "AnotherPassword123",
    role: "customer",
  };
  const originalUsers = [firstUser, duplicateUser];
  const storage = createMemoryStorage({
    users: JSON.stringify(originalUsers),
  });

  await assert.rejects(migrateLegacyUserCredentials(storage), /Duplicate normalized/);
  assert.deepEqual(JSON.parse(storage.getItem("users")), originalUsers);
  assert.equal(storage.getItem(PASSWORD_CREDENTIALS_KEY), null);
  console.log("✅ Conflicting normalized accounts fail migration without partial writes");
}

{
  const malformedUsers = "{broken-user-records";
  const storage = createMemoryStorage({ users: malformedUsers });

  await assert.rejects(migrateLegacyUserCredentials(storage), /could not be read/);
  assert.equal(storage.getItem("users"), malformedUsers);
  assert.equal(storage.getItem(PASSWORD_CREDENTIALS_KEY), null);
  console.log("✅ Malformed user storage fails closed without rewriting legacy data");
}

{
  const legacyUser = {
    name: "Legacy User",
    email: "legacy@example.com",
    password,
    role: "customer",
  };
  const malformedCredentialData = "not-valid-json";
  const storage = createMemoryStorage({
    users: JSON.stringify([legacyUser]),
    [PASSWORD_CREDENTIALS_KEY]: malformedCredentialData,
  });

  await assert.rejects(migrateLegacyUserCredentials(storage), /could not be read/);
  assert.deepEqual(JSON.parse(storage.getItem("users")), [legacyUser]);
  assert.equal(storage.getItem(PASSWORD_CREDENTIALS_KEY), malformedCredentialData);
  console.log("✅ Malformed credential storage fails migration without changing user data");
}

console.log("\nPassed 9/9 authentication credential scenarios.");
