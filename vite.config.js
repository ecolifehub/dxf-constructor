import path from 'path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { createAi } from './server/ai.mjs';
import { BASE_PATH, createAuth } from './server/auth.mjs';
import { ciStageEnv } from './server/ciStage.mjs';

// İnkişaf serveri də Worker kimi giriş tələb edir; hesablar data/ qovluğundan oxunur.
function officeAuth() {
  const attach = (server) => {
    const auth = createAuth();
    const ai = createAi();
    server.middlewares.use((req, res, next) => {
      auth.handle(req, res)
        .then((handled) => handled || (req.user ? ai.handle(req, res, req.user) : false))
        .then((handled) => { if (!handled) next(); })
        .catch(next);
    });
  };
  return { name: 'office-auth', configureServer: attach, configurePreviewServer: attach };
}

// https://vite.dev/config/
export default defineConfig(async () => {
  // Cloudflare yığımında sınaq saytının nişanı (src/lib/siteStage.js).
  Object.assign(process.env, await ciStageEnv());
  return {
    base: `${BASE_PATH}/`,
    plugins: [officeAuth(), react()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      port: 5173,
      open: false,
    },
  };
});
