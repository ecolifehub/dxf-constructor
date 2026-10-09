/**
 * Pre-defined configuration for Vercel deployment and local environments.
 * Allows custom pre-configured admin credentials via environment variables or built-in defaults.
 */

const envFirstName = import.meta.env.VITE_DEFAULT_ADMIN_FIRST_NAME || "Admin";
const envLastName = import.meta.env.VITE_DEFAULT_ADMIN_LAST_NAME || "Ecolife";
const envEmail = (import.meta.env.VITE_DEFAULT_ADMIN_EMAIL || "admin@ecolife.az").trim().toLowerCase();
const envPassword = import.meta.env.VITE_DEFAULT_ADMIN_PASSWORD || "admin";
const envPhone = import.meta.env.VITE_DEFAULT_ADMIN_PHONE || "+994 50 000 00 00";

export const DEFAULT_ADMIN = {
  id: "user_admin_001",
  email: envEmail,
  password: envPassword,
  first_name: envFirstName,
  last_name: envLastName,
  full_name: `${envFirstName} ${envLastName}`.trim(),
  phone: envPhone,
  role: "admin",
  access_confirmed: true,
  created_date: new Date().toISOString(),
  updated_date: new Date().toISOString(),
};

export default DEFAULT_ADMIN;
