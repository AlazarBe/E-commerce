import { normalizeUserEmail, PRIMARY_ADMIN_EMAIL } from "./userManagementUtils.js";

export const PASSWORD_CREDENTIALS_KEY = "passwordCredentials";

const CREDENTIAL_VERSION = 1;
const HASH_ALGORITHM = "PBKDF2";
const DIGEST_ALGORITHM = "SHA-256";
const PBKDF2_ITERATIONS = 600_000;
const HASH_LENGTH_BITS = 256;
const SALT_LENGTH_BYTES = 16;
const LEGACY_FALLBACK_ADMIN_PASSWORD = "Admin123";
const USER_CREDENTIAL_FIELDS = [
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
];

const getStorage = (storage) => {
  const resolved = storage ?? globalThis.localStorage;
  if (!resolved) throw new Error("Browser storage is unavailable.");
  return resolved;
};

const persistCredentialRecords = (records, storage) => {
  const previousValue = storage.getItem(PASSWORD_CREDENTIALS_KEY);
  storage.setItem(PASSWORD_CREDENTIALS_KEY, JSON.stringify(records));
  return () => {
    if (previousValue === null) {
      storage.removeItem(PASSWORD_CREDENTIALS_KEY);
    } else {
      storage.setItem(PASSWORD_CREDENTIALS_KEY, previousValue);
    }
  };
};

const getWebCrypto = () => {
  if (
    !globalThis.crypto?.subtle ||
    typeof globalThis.crypto.getRandomValues !== "function"
  ) {
    throw new Error("Web Crypto is unavailable in this browser context.");
  }
  return globalThis.crypto;
};

const toBase64 = (bytes) => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

const fromBase64 = (value) => {
  if (typeof value !== "string" || !value) {
    throw new Error("Stored password credential is malformed.");
  }
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
};

const derivePasswordHash = async (password, salt, iterations) => {
  const webCrypto = getWebCrypto();
  const key = await webCrypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await webCrypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: DIGEST_ALGORITHM,
      salt,
      iterations,
    },
    key,
    HASH_LENGTH_BITS
  );
  return new Uint8Array(bits);
};

const createCredential = async (email, password) => {
  const webCrypto = getWebCrypto();
  const salt = webCrypto.getRandomValues(new Uint8Array(SALT_LENGTH_BYTES));
  const hash = await derivePasswordHash(password, salt, PBKDF2_ITERATIONS);

  return {
    email: normalizeUserEmail(email),
    version: CREDENTIAL_VERSION,
    algorithm: HASH_ALGORITHM,
    digest: DIGEST_ALGORITHM,
    iterations: PBKDF2_ITERATIONS,
    salt: toBase64(salt),
    hash: toBase64(hash),
  };
};

const passwordMatchesCredential = async (password, credential) => {
  const actualHash = await derivePasswordHash(
    password,
    fromBase64(credential.salt),
    credential.iterations
  );
  return bytesMatch(actualHash, fromBase64(credential.hash));
};

const validateCredential = (credential) => {
  if (!credential || typeof credential !== "object" || Array.isArray(credential)) {
    return false;
  }
  if (!normalizeUserEmail(credential.email)) return false;
  if (credential.version !== CREDENTIAL_VERSION) return false;
  if (credential.algorithm !== HASH_ALGORITHM) return false;
  if (credential.digest !== DIGEST_ALGORITHM) return false;
  if (
    !Number.isSafeInteger(credential.iterations) ||
    credential.iterations < PBKDF2_ITERATIONS ||
    credential.iterations > 2_000_000
  ) {
    return false;
  }

  try {
    return (
      fromBase64(credential.salt).length === SALT_LENGTH_BYTES &&
      fromBase64(credential.hash).length === HASH_LENGTH_BITS / 8
    );
  } catch {
    return false;
  }
};

const readCredentials = (storage) => {
  const resolvedStorage = getStorage(storage);
  const raw = resolvedStorage.getItem(PASSWORD_CREDENTIALS_KEY);
  if (!raw) return [];

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Stored password credentials could not be read.");
  }
  if (!Array.isArray(parsed) || !parsed.every(validateCredential)) {
    throw new Error("Stored password credentials are invalid.");
  }

  const seenEmails = new Set();
  for (const credential of parsed) {
    const email = normalizeUserEmail(credential.email);
    if (seenEmails.has(email)) {
      throw new Error("Duplicate stored password credentials were found.");
    }
    seenEmails.add(email);
  }
  return parsed;
};

const bytesMatch = (left, right) => {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left[index] ^ right[index];
  }
  return difference === 0;
};

export const stripUserCredentials = (user) => {
  if (!user || typeof user !== "object" || Array.isArray(user)) return user;
  const profile = { ...user };
  for (const field of USER_CREDENTIAL_FIELDS) delete profile[field];
  return profile;
};

// Match the old bootstrap credential only to delete it, never to authenticate.
export const isLegacyFallbackAdmin = (user) =>
  normalizeUserEmail(user?.email) === PRIMARY_ADMIN_EMAIL &&
  user?.isPrimaryAdmin === true &&
  !user?.id &&
  user?.name === "Admin" &&
  user?.password === LEGACY_FALLBACK_ADMIN_PASSWORD;

export const migrateLegacyUserCredentials = async (storage) => {
  const resolvedStorage = getStorage(storage);
  const rawUsers = resolvedStorage.getItem("users");
  let users = [];
  if (rawUsers) {
    try {
      const parsed = JSON.parse(rawUsers);
      if (!Array.isArray(parsed)) {
        throw new Error("Stored user profiles are not a valid array.");
      }
      users = parsed;
    } catch {
      throw new Error("Stored user profiles could not be read.");
    }
  }

  const credentials = readCredentials(resolvedStorage);
  const credentialsByEmail = new Map(
    credentials.map((credential) => [
      normalizeUserEmail(credential.email),
      credential,
    ])
  );
  const seenEmails = new Set();
  const migratedUsers = [];
  let credentialsChanged = false;
  let profilesChanged = false;

  for (const storedUser of users) {
    if (!storedUser || typeof storedUser !== "object" || Array.isArray(storedUser)) {
      migratedUsers.push(storedUser);
      continue;
    }
    if (isLegacyFallbackAdmin(storedUser)) {
      profilesChanged = true;
      continue;
    }

    const email = normalizeUserEmail(storedUser.email);
    if (email && seenEmails.has(email)) {
      throw new Error("Duplicate normalized user emails prevent safe credential migration.");
    }
    if (email) seenEmails.add(email);

    const password =
      typeof storedUser.password === "string" ? storedUser.password : "";
    if (password && email) {
      const existingCredential = credentialsByEmail.get(email);
      if (existingCredential) {
        if (!(await passwordMatchesCredential(password, existingCredential))) {
          throw new Error(
            "Stored password credential conflicts with a legacy user profile."
          );
        }
      } else {
        const credential = await createCredential(email, password);
        credentialsByEmail.set(email, credential);
        credentialsChanged = true;
      }
    }

    const profile = stripUserCredentials(storedUser);
    if (
      Object.keys(storedUser).some((field) => USER_CREDENTIAL_FIELDS.includes(field))
    ) {
      profilesChanged = true;
    }
    migratedUsers.push(profile);
  }

  if (credentialsChanged) {
    resolvedStorage.setItem(
      PASSWORD_CREDENTIALS_KEY,
      JSON.stringify([...credentialsByEmail.values()])
    );
  }
  if (profilesChanged) {
    resolvedStorage.setItem("users", JSON.stringify(migratedUsers));
  }

  const rawCurrentUser = resolvedStorage.getItem("currentUser");
  if (rawCurrentUser) {
    const currentUser = (() => {
      try {
        return JSON.parse(rawCurrentUser);
      } catch {
        return null;
      }
    })();

    if (isLegacyFallbackAdmin(currentUser)) {
      resolvedStorage.removeItem("currentUser");
    } else if (
      currentUser &&
      typeof currentUser === "object" &&
      !Array.isArray(currentUser) &&
      Object.keys(currentUser).some((field) =>
        USER_CREDENTIAL_FIELDS.includes(field)
      )
    ) {
      resolvedStorage.setItem(
        "currentUser",
        JSON.stringify(stripUserCredentials(currentUser))
      );
    }
  }

  return {
    users: migratedUsers,
    migratedCredentialCount: credentialsChanged
      ? [...credentialsByEmail.keys()].filter((email) => !credentials.some(
          (credential) => normalizeUserEmail(credential.email) === email
        )).length
      : 0,
  };
};

export const verifyStoredPassword = async (email, password, storage) => {
  if (typeof password !== "string" || !password) return false;
  const normalizedEmail = normalizeUserEmail(email);
  const credentials = readCredentials(storage);
  const credential = credentials.find(
    (entry) => normalizeUserEmail(entry.email) === normalizedEmail
  );
  if (!credential) return false;

  return passwordMatchesCredential(password, credential);
};

export const hasStoredPasswordCredential = (email, storage) => {
  const normalizedEmail = normalizeUserEmail(email);
  return readCredentials(storage).some(
    (credential) => normalizeUserEmail(credential.email) === normalizedEmail
  );
};

export const savePasswordCredential = async (email, password, storage) => {
  const resolvedStorage = getStorage(storage);
  const normalizedEmail = normalizeUserEmail(email);
  if (!normalizedEmail || typeof password !== "string" || password.length < 8) {
    throw new Error("A valid email and password are required.");
  }

  const credentials = readCredentials(resolvedStorage);
  const replacement = await createCredential(normalizedEmail, password);
  const updated = credentials.filter(
    (entry) => normalizeUserEmail(entry.email) !== normalizedEmail
  );
  updated.push(replacement);
  return persistCredentialRecords(updated, resolvedStorage);
};

export const movePasswordCredential = (oldEmail, newEmail, storage) => {
  const resolvedStorage = getStorage(storage);
  const oldNormalized = normalizeUserEmail(oldEmail);
  const newNormalized = normalizeUserEmail(newEmail);
  const credentials = readCredentials(resolvedStorage);
  const credential = credentials.find(
    (entry) => normalizeUserEmail(entry.email) === oldNormalized
  );
  if (!credential) return false;
  if (oldNormalized === newNormalized) return true;
  if (
    credentials.some(
      (entry) => normalizeUserEmail(entry.email) === newNormalized
    )
  ) {
    throw new Error("A password credential already exists for the new email.");
  }

  const updated = credentials.filter(
    (entry) => normalizeUserEmail(entry.email) !== oldNormalized
  );
  updated.push({ ...credential, email: newNormalized });
  return persistCredentialRecords(updated, resolvedStorage);
};

export const removePasswordCredential = (email, storage) => {
  const resolvedStorage = getStorage(storage);
  const normalizedEmail = normalizeUserEmail(email);
  const credentials = readCredentials(resolvedStorage);
  const updated = credentials.filter(
    (entry) => normalizeUserEmail(entry.email) !== normalizedEmail
  );
  if (updated.length === credentials.length) return false;
  return persistCredentialRecords(updated, resolvedStorage);
};
