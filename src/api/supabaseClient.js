import { supabase } from '@/lib/supabase';
import { DEFAULT_ADMIN } from './config';

const TABLE_MAP = {
  Datasheet: 'datasheets',
  Layout: 'layouts',
  User: 'user_profiles',
  Permission: 'permissions',
  Blacklist: 'blacklist',
  EmailRecipient: 'email_recipients',
};

function getTableName(entityName) {
  if (TABLE_MAP[entityName]) return TABLE_MAP[entityName];
  return entityName.toLowerCase();
}

// Convert File to base64 fallback
function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve('');
    if (typeof file === 'string') return resolve(file);
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
}

function createSupabaseRepo(entityName) {
  const tableName = getTableName(entityName);

  return {
    async list(sortField, limit) {
      if (!supabase) return [];
      let query = supabase.from(tableName).select('*');
      if (sortField) {
        const desc = sortField.startsWith('-');
        const field = desc ? sortField.slice(1) : sortField;
        query = query.order(field, { ascending: !desc });
      }
      if (typeof limit === 'number' && limit > 0) {
        query = query.limit(limit);
      }
      const { data, error } = await query;
      if (error) {
        console.warn(`[Supabase list error in ${tableName}]:`, error.message);
        return [];
      }
      return data || [];
    },

    async get(id) {
      if (!supabase) throw new Error("Supabase qoşulmayıb");
      const { data, error } = await supabase.from(tableName).select('*').eq('id', id).single();
      if (error) throw error;
      return data;
    },

    async filter(criteria = {}) {
      if (!supabase) return [];
      let query = supabase.from(tableName).select('*');
      for (const [k, v] of Object.entries(criteria)) {
        query = query.eq(k, v);
      }
      const { data, error } = await query;
      if (error) {
        console.warn(`[Supabase filter error in ${tableName}]:`, error.message);
        return [];
      }
      return data || [];
    },

    async create(record) {
      if (!supabase) throw new Error("Supabase qoşulmayıb");
      const now = new Date().toISOString();
      const id = record.id || `${entityName.toLowerCase()}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const payload = {
        ...record,
        id,
        created_date: now,
        updated_date: now,
      };
      const { data, error } = await supabase.from(tableName).insert([payload]).select().single();
      if (error) throw error;
      return data || payload;
    },

    async update(id, updates) {
      if (!supabase) throw new Error("Supabase qoşulmayıb");
      const payload = {
        ...updates,
        updated_date: new Date().toISOString(),
      };
      const { data, error } = await supabase.from(tableName).update(payload).eq('id', id).select().single();
      if (error) throw error;
      return data || { id, ...updates };
    },

    async delete(id) {
      if (!supabase) throw new Error("Supabase qoşulmayıb");
      const { error } = await supabase.from(tableName).delete().eq('id', id);
      if (error) throw error;
      return { success: true, id };
    },

    async deleteMany(criteria = {}) {
      if (!supabase) throw new Error("Supabase qoşulmayıb");
      let query = supabase.from(tableName).delete();
      if (Object.keys(criteria).length > 0) {
        for (const [k, v] of Object.entries(criteria)) {
          query = query.eq(k, v);
        }
      } else {
        query = query.neq('id', '___none___');
      }
      const { error } = await query;
      if (error) throw error;
      return { success: true };
    },

    async bulkCreate(items = []) {
      if (!supabase) throw new Error("Supabase qoşulmayıb");
      const now = new Date().toISOString();
      const payloads = items.map((r) => ({
        ...r,
        id: r.id || `${entityName.toLowerCase()}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        created_date: now,
        updated_date: now,
      }));
      const { data, error } = await supabase.from(tableName).insert(payloads).select();
      if (error) throw error;
      return data || payloads;
    },
  };
}

const entities = new Proxy(
  {},
  {
    get(target, prop) {
      if (typeof prop !== 'string') return undefined;
      if (!target[prop]) {
        target[prop] = createSupabaseRepo(prop);
      }
      return target[prop];
    },
  }
);

const auth = {
  async me() {
    if (!supabase) return DEFAULT_ADMIN;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) {
        // Return default pre-configured admin for immediate access
        return DEFAULT_ADMIN;
      }
      const { data: profile } = await supabase
        .from('user_profiles')
        .select('*')
        .eq('id', session.user.id)
        .single();

      if (profile) return profile;

      return {
        id: session.user.id,
        email: session.user.email,
        role: session.user.user_metadata?.role || 'user',
        first_name: session.user.user_metadata?.first_name || '',
        last_name: session.user.user_metadata?.last_name || '',
        full_name: session.user.user_metadata?.full_name || session.user.email,
        phone: session.user.user_metadata?.phone || '',
        access_confirmed: session.user.user_metadata?.access_confirmed ?? true,
      };
    } catch (e) {
      console.warn('[Supabase auth.me error]:', e);
      return DEFAULT_ADMIN;
    }
  },

  async loginViaEmailPassword(email, password) {
    if (!supabase) throw new Error("Supabase qoşulmayıb");
    const normalized = (email || '').trim().toLowerCase();

    // Check if it's the pre-configured admin
    if (normalized === DEFAULT_ADMIN.email.toLowerCase() && password === DEFAULT_ADMIN.password) {
      return DEFAULT_ADMIN;
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: normalized,
      password,
    });
    if (error) {
      throw new Error(error.message || "İstifadəçi adı və ya şifrə yanlışdır");
    }

    const { data: profile } = await supabase
      .from('user_profiles')
      .select('*')
      .eq('id', data.user.id)
      .single();

    return profile || {
      id: data.user.id,
      email: data.user.email,
      role: data.user.user_metadata?.role || 'user',
      access_confirmed: true,
    };
  },

  async register({ email, password, first_name, last_name, phone, role = 'user' }) {
    if (!supabase) throw new Error("Supabase qoşulmayıb");
    const normalized = (email || '').trim().toLowerCase();
    const fullName = `${first_name || ''} ${last_name || ''}`.trim() || normalized;

    const { data, error } = await supabase.auth.signUp({
      email: normalized,
      password,
      options: {
        data: {
          first_name: first_name || '',
          last_name: last_name || '',
          full_name: fullName,
          phone: phone || '',
          role: role || 'user',
          access_confirmed: true,
        },
      },
    });

    if (error) {
      throw new Error(error.message || "Qeydiyyat zamanı xəta baş verdi");
    }

    if (data.user) {
      // Upsert user_profiles
      const now = new Date().toISOString();
      const profile = {
        id: data.user.id,
        email: normalized,
        first_name: first_name || '',
        last_name: last_name || '',
        full_name: fullName,
        phone: phone || '',
        role: role || 'user',
        access_confirmed: true,
        created_date: now,
        updated_date: now,
      };
      await supabase.from('user_profiles').upsert(profile).catch((err) => {
        console.warn('[user_profiles upsert error]:', err);
      });
      return profile;
    }

    return { email: normalized, role, access_confirmed: true };
  },

  async updateMe(updates) {
    if (!supabase) return updates;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return updates;

    const payload = { ...updates, updated_date: new Date().toISOString() };
    await supabase.from('user_profiles').update(payload).eq('id', user.id).catch(() => {});
    return payload;
  },

  async logout(redirectUrl) {
    if (supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    if (typeof window !== 'undefined') {
      localStorage.removeItem('dxf_auth_current_user');
      if (redirectUrl) {
        window.location.href = redirectUrl;
      }
    }
  },

  redirectToLogin() {
    if (typeof window !== 'undefined') {
      window.location.href = '/login';
    }
  },

  setToken() {},
  async resetPasswordRequest(email) {
    if (!supabase) return { success: true };
    await supabase.auth.resetPasswordForEmail(email);
    return { success: true };
  },
  async resetPassword({ newPassword }) {
    if (!supabase) return { success: true };
    await supabase.auth.updateUser({ password: newPassword });
    return { success: true };
  },
};

const integrations = {
  Core: {
    async UploadFile({ file }) {
      if (!supabase) {
        const file_url = await fileToDataUrl(file);
        return { file_url };
      }
      try {
        const fileExt = file.name ? file.name.split('.').pop() : 'png';
        const fileName = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${fileExt}`;
        const filePath = `uploads/${fileName}`;

        const { error: uploadError } = await supabase.storage.from('dxf-files').upload(filePath, file);
        if (uploadError) {
          // Fallback to Data URL
          const file_url = await fileToDataUrl(file);
          return { file_url };
        }
        const { data } = supabase.storage.from('dxf-files').getPublicUrl(filePath);
        return { file_url: data.publicUrl };
      } catch {
        const file_url = await fileToDataUrl(file);
        return { file_url };
      }
    },
    async UploadPublicFile({ file }) {
      return this.UploadFile({ file });
    },
    async SendEmail({ to, subject }) {
      console.log(`[Supabase/App] Email notification: to=${to}, subject=${subject}`);
      return { success: true };
    },
  },
};

export const supabaseClient = {
  auth,
  entities,
  integrations,
  DEFAULT_ADMIN,
};

export default supabaseClient;
