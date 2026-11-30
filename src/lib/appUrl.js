// Tətbiq BASE_URL altında işləyir (indi kök: /): serverə gedən bütün ünvanlar bu köməkçidən keçir.
export const BASE_URL = import.meta.env.BASE_URL;

export const appUrl = (path) => `${BASE_URL}${path.replace(/^\/+/, "")}`;
