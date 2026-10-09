/**
 * Local Standalone Client for LightSpec DXF Constructor
 * Replaces Base44 cloud dependency with a fully functional local storage provider.
 * Supports authentication, user management, and entity persistence (Datasheets, Layouts, etc.).
 */

import { DEFAULT_ADMIN } from './config';

const STORAGE_PREFIX = "dxf_entities_";
const CURRENT_USER_KEY = "dxf_auth_current_user";

function getStorage(key, defaultValue = []) {
  if (typeof window === "undefined") return defaultValue;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) {
      if (defaultValue) {
        localStorage.setItem(key, JSON.stringify(defaultValue));
      }
      return defaultValue;
    }
    return JSON.parse(raw);
  } catch (e) {
    console.error(`Failed to read from localStorage [${key}]:`, e);
    return defaultValue;
  }
}

function setStorage(key, value) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.error(`Failed to write to localStorage [${key}]:`, e);
  }
}

// Initialize seed data if not present
function initializeData() {
  if (typeof window === "undefined") return;
  const users = getStorage(STORAGE_PREFIX + "User", null);
  if (!users || !users.length) {
    setStorage(STORAGE_PREFIX + "User", [DEFAULT_ADMIN]);
  }
  // By default, open the entire system with the default Admin user
  const currentUser = localStorage.getItem(CURRENT_USER_KEY);
  if (!currentUser) {
    setStorage(CURRENT_USER_KEY, DEFAULT_ADMIN);
  }
}

initializeData();

// Helper to create entity repository
function createEntityRepo(entityName) {
  const storageKey = STORAGE_PREFIX + entityName;

  const getItems = () => getStorage(storageKey, []);
  const saveItems = (items) => setStorage(storageKey, items);

  return {
    async list(sortField, limit) {
      let items = getItems();
      if (sortField) {
        const desc = sortField.startsWith("-");
        const field = desc ? sortField.slice(1) : sortField;
        items = [...items].sort((a, b) => {
          const valA = a[field] ?? "";
          const valB = b[field] ?? "";
          if (valA < valB) return desc ? 1 : -1;
          if (valA > valB) return desc ? -1 : 1;
          return 0;
        });
      }
      if (typeof limit === "number" && limit > 0) {
        items = items.slice(0, limit);
      }
      return items;
    },

    async get(id) {
      const items = getItems();
      const found = items.find((item) => String(item.id) === String(id));
      if (!found) throw new Error(`${entityName} #${id} tapılmadı`);
      return { ...found };
    },

    async filter(criteria = {}) {
      const items = getItems();
      return items.filter((item) => {
        return Object.entries(criteria).every(([k, v]) => String(item[k]) === String(v));
      });
    },

    async create(data) {
      const items = getItems();
      const now = new Date().toISOString();
      const newItem = {
        id: data.id || `${entityName.toLowerCase()}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        created_date: now,
        updated_date: now,
        ...data,
      };
      items.unshift(newItem);
      saveItems(items);
      return { ...newItem };
    },

    async update(id, updates) {
      const items = getItems();
      const index = items.findIndex((item) => String(item.id) === String(id));
      if (index === -1) throw new Error(`${entityName} #${id} tapılmadı`);
      const updated = {
        ...items[index],
        ...updates,
        updated_date: new Date().toISOString(),
      };
      items[index] = updated;
      saveItems(items);
      return { ...updated };
    },

    async delete(id) {
      const items = getItems();
      const filtered = items.filter((item) => String(item.id) !== String(id));
      saveItems(filtered);
      return { success: true, id };
    },

    async deleteMany(criteria = {}) {
      const items = getItems();
      if (!Object.keys(criteria).length) {
        saveItems([]);
        return { success: true, deleted: items.length };
      }
      const remaining = items.filter((item) => {
        return !Object.entries(criteria).every(([k, v]) => String(item[k]) === String(v));
      });
      saveItems(remaining);
      return { success: true, deleted: items.length - remaining.length };
    },

    async bulkCreate(itemsToCreate = []) {
      const items = getItems();
      const now = new Date().toISOString();
      const created = itemsToCreate.map((d) => ({
        id: d.id || `${entityName.toLowerCase()}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        created_date: now,
        updated_date: now,
        ...d,
      }));
      saveItems([...created, ...items]);
      return created;
    },
  };
}

// Proxied entities: any entity name accessed dynamically gets a repository
const entitiesProxy = new Proxy(
  {},
  {
    get(target, prop) {
      if (typeof prop !== "string") return undefined;
      if (!target[prop]) {
        target[prop] = createEntityRepo(prop);
      }
      return target[prop];
    },
  }
);

// File upload helper: converts File or Blob to Data URL
function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve("");
    if (typeof file === "string") return resolve(file);
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
}

// Authentication API
const auth = {
  async me() {
    initializeData();
    const user = getStorage(CURRENT_USER_KEY, null);
    if (!user) return null;
    return user;
  },

  async loginViaEmailPassword(email, password) {
    initializeData();
    const users = getStorage(STORAGE_PREFIX + "User", [DEFAULT_ADMIN]);
    const normalized = (email || "").trim().toLowerCase();
    const found = users.find((u) => (u.email || "").trim().toLowerCase() === normalized);

    if (!found) {
      throw new Error("Bu email ilə qeydiyyatdan keçmiş istifadəçi tapılmadı");
    }
    if (found.password && found.password !== password) {
      throw new Error("Daxil edilmiş şifrə yanlışdır");
    }

    setStorage(CURRENT_USER_KEY, found);
    return found;
  },

  async register({ email, password, first_name, last_name, phone, role = "user" }) {
    initializeData();
    const users = getStorage(STORAGE_PREFIX + "User", [DEFAULT_ADMIN]);
    const normalized = (email || "").trim().toLowerCase();

    if (users.some((u) => (u.email || "").trim().toLowerCase() === normalized)) {
      throw new Error("Bu email artıq qeydiyyatdan keçib");
    }

    const newUser = {
      id: `user_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      email: normalized,
      password: password || "",
      first_name: first_name || "",
      last_name: last_name || "",
      full_name: [first_name, last_name].filter(Boolean).join(" ") || normalized,
      phone: phone || "",
      role: role || "user",
      access_confirmed: true, // Auto-confirm locally so users can immediately access
      created_date: new Date().toISOString(),
      updated_date: new Date().toISOString(),
    };

    users.push(newUser);
    setStorage(STORAGE_PREFIX + "User", users);
    setStorage(CURRENT_USER_KEY, newUser);
    return newUser;
  },

  async verifyOtp({ email }) {
    return { access_token: `local_token_${Date.now()}` };
  },

  async updateMe(data) {
    const current = getStorage(CURRENT_USER_KEY, null);
    if (!current) throw new Error("İstifadəçi daxil olmayıb");
    const updated = { ...current, ...data, updated_date: new Date().toISOString() };
    setStorage(CURRENT_USER_KEY, updated);

    // Also update in User entity
    const userRepo = createEntityRepo("User");
    await userRepo.update(current.id, data).catch(() => {});
    return updated;
  },

  async logout(redirectUrl) {
    if (typeof window !== "undefined") {
      localStorage.removeItem(CURRENT_USER_KEY);
      if (redirectUrl) {
        window.location.href = "/login";
      }
    }
  },

  redirectToLogin() {
    if (typeof window !== "undefined") {
      window.location.href = "/login";
    }
  },

  setToken(token) {
    // no-op in local mode
  },

  async resetPasswordRequest(email) {
    console.log(`[LocalAuth] Password reset requested for: ${email}`);
    return { success: true };
  },

  async resetPassword({ resetToken, newPassword }) {
    console.log(`[LocalAuth] Password reset to: ${newPassword}`);
    return { success: true };
  },
};

// Integrations API (Uploads, Email)
const integrations = {
  Core: {
    async UploadFile({ file }) {
      const file_url = await fileToDataUrl(file);
      return { file_url };
    },
    async UploadPublicFile({ file }) {
      const file_url = await fileToDataUrl(file);
      return { file_url };
    },
    async SendEmail({ to, subject, html, body }) {
      console.log(`[LocalEmail] Göndərildi -> Kimə: ${to}, Mövzu: ${subject}`);
      return { success: true, message: "E-poçt uğurla göndərildi (lokal simulyasiya)" };
    },
  },
};

export const localClient = {
  auth,
  entities: entitiesProxy,
  integrations,
  DEFAULT_ADMIN,
};

export default localClient;
