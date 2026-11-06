/**
 * Local Standalone Client for LightSpec DXF Constructor
 * Replaces Base44 cloud dependency with a fully functional local storage provider.
 * Entities live in localStorage; sign-in is handled by the server (server/auth.mjs).
 */

import { appUrl } from "@/lib/appUrl";

const STORAGE_PREFIX = "dxf_entities_";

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

// Authentication API: the session lives in an HttpOnly cookie set by the server.
const auth = {
  async me() {
    const res = await fetch(appUrl("/api/me"), { headers: { Accept: "application/json" } });
    if (res.status === 401) {
      window.location.replace(appUrl("/login"));
      return new Promise(() => {}); // the page is navigating away
    }
    if (!res.ok) throw new Error(`/api/me: ${res.status}`);
    const { username, role } = await res.json();
    return { id: `user_${username}`, email: username, full_name: username, role, access_confirmed: true };
  },

  async logout() {
    await fetch(appUrl("/logout"), { method: "POST" }).catch(() => {});
    window.location.href = appUrl("/login");
  },

  redirectToLogin() {
    window.location.href = appUrl("/login");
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
};

export default localClient;
