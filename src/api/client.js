import { isSupabaseConfigured } from '@/lib/supabase';
import { supabaseClient } from './supabaseClient';
import { localClient } from './localClient';
import { DEFAULT_ADMIN } from './config';

// Automatically choose between Supabase and Local Storage
export const activeClient = isSupabaseConfigured ? supabaseClient : localClient;

export const base44 = activeClient;
export const apiClient = activeClient;
export { DEFAULT_ADMIN, isSupabaseConfigured };

export default activeClient;
