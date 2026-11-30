# Ecolife Game — «Sözü tap» (iş qaydaları)

Ecolife-ın Google girişli hədiyyə oyunu: oyunçu kartları açıb gizli sözü tapır, hər tapılan hərf bal gətirir, ballar mağazada hədiyyəyə/promokoda dəyişilir. Gələcəkdə **ecolife.az/oyun** ünvanında açılacaq: ecolife.az reposundan (`ecolifehub/ecolife.az`) service binding ilə `/oyun/*` bu Worker-ə ötürüləcək. Repo `ecolifehub/ecolifegame` — DXF Constructor-dan tam ayrıdır (onun Worker-lərinə, D1-inə, route-larına toxunulmur).

## Ünsiyyət
- IT xidmətləri hesabı (`itservices`) — Azərbaycan dilində; CEO hesabı — rus dilində; bilinmirsə — istifadəçinin dilində.
- Commit mətnləri və PR təsvirləri Azərbaycan dilində.

## Dəyişiklik və deploy qaydası (məcburi)
1. Hər dəyişiklik ayrıca branch-da, PR ilə. `main`-ə birbaşa push yoxdur.
2. PR açılanda/yenilənəndə GitHub Actions (`.github/workflows/deploy.yml`) `npm test` işlədir və sınaq saytını yeniləyir: **https://ecolifegame-test.ecolife-lighting.workers.dev/oyun/**
3. Sınaq saytında yoxla (Playwright), sonra istifadəçiyə link + nəyin dəyişdiyini göstər.
4. **Canlı sayt hələ yoxdur.** `main`-də yalnız testlər işləyir. Merge yalnız istifadəçi «deploy et» / «merge et» deyəndə.

## Arxitektura
- Statik fayllar `public/oyun/` (`index.html`, `app.css`, `app.js` — vanilla JS modul, `shared.js` — Worker ilə ortaq: standart suallar/mövzular/ayarlar, `catalog.json` — ecolife.az kataloqu, sual generatoru üçün). React/Vite yoxdur, yeganə dependency `wrangler` (dev).
- Worker `worker/index.mjs` (marşrutlar, limitlər, mağaza, admin), `worker/game.mjs` (oyun qaydaları — prototipdən), `worker/auth.mjs` (sessiya cookie-si, Google ID token yoxlaması), `worker/db.mjs` (D1 sxemi, ayarların yoxlanması).
- Hər şey `BASE_PATH=/oyun` altındadır; `/` → 302 `/oyun/`. `run_worker_first: true`.
- **Oyun serverdədir:** söz və kartların düzülüşü oyun bitənə qədər brauzerə getmir; brauzer yalnız söz uzunluğunu, açılmış kartları, gediş sayını bilir.
- D1 (binding `DB`; sınaq: `ecolifegame-test`, `database_id`-siz — wrangler özü yaradır). Cədvəllər işləyərkən yaranır: `players`, `games` (bir aktiv oyun — unique index), `settings` (`game`, `questions`), `media` (şəkillər), `shop_items`, `redemptions`, `question_stats`, `adjustments`. Köhnə `entities`/`entity_chunks` cədvəllərinə toxunulmur.
- Bal qaydası: k-cı tapılan hərf k bal (1+2+3…) + «bal» jokeri; ballar hər açılışda dərhal yazılır (`commit` — `rev` yoxlaması ilə atomik). Mağazada alış: `UPDATE ... WHERE points >= ?` (mənfiyə düşmür).
- Limitlər (ayarlardan, standart): gündə 3 oyun (Bakı vaxtı, UTC+4) və oyunlar arasında 5 saat (yarımçıq oyunda başlama vaxtından). 24 saat toxunulmayan aktiv oyun «lost» olur. Admin limitsizdir; admin oyunçunun limitini sıfırlaya bilər. «Yenidən başla» (viktorinadan sonra) eyni oyun sayılır.
- Qələbədə qalibə avtomatik kod yaranır (`WIN-…`, hədiyyə jokerləri üçün `GIFT-…`) — kabinetdə görünür, admin «verildi» qeyd edir.

## API (`/oyun/api/...`)
- Açıq: `GET config`, `POST auth/google {credential}`, `POST auth/logout`, `POST auth/test {key,email,name}` (yalnız `TEST_LOGIN_KEY` olanda, yoxsa 404).
- Girişli (yoxsa 401): `GET me`, `POST game/start` (limitdə 429 + `nextAllowedAt`), `POST game/flip {gameId,index}`, `POST game/quiz {gameId,option}`, `POST game/quiz-choice {gameId,choice:"move"|"restart"}`, `GET shop`, `POST shop/redeem {itemId}`, `GET cabinet`, `GET media/<id>`.
- Admin (`ADMIN_EMAILS`, yoxsa 403): `GET/PUT admin/settings`, `GET/POST admin/shop`, `PUT/DELETE admin/shop/<id>`, `GET admin/players`, `POST admin/players/<id>/points {delta}`, `POST admin/players/<id>/reset-limits`, `POST admin/redemptions/<id>/issued`.
- POST/PUT yalnız `content-type: application/json` (CSRF). Şəkil ≤ 1,5 MB (data URL), ayarlar ≤ 8 MB.

## Secret-lər və dəyişənlər
- `vars` (wrangler.jsonc, hər iki env): `GOOGLE_CLIENT_ID` (açıqdır, `789120395709-…apps.googleusercontent.com`), `BASE_PATH=/oyun`.
- Secret-lər (Cloudflare panelində, Secret tipində, sonra «Deploy»): `SESSION_SECRET` (yoxdursa sayt 503), `ADMIN_EMAILS` (vergüllə), `TEST_LOGIN_KEY` — **yalnız sınaq Worker-ində** (bu açarla istənilən e-poçtla, admin də daxil, giriş olur). Claude secret yazmır: istifadəçiyə Name/Value cədvəli verir.
- Google Console-da OAuth client-in «Authorized JavaScript origins» siyahısında sınaq domeni (`https://ecolifegame-test.ecolife-lighting.workers.dev`) və sonra `https://ecolife.az` olmalıdır.
- GitHub secret-i: `CLOUDFLARE_API_TOKEN` (Workers Edit + D1 Edit). Cloudflare hesabı `2c70a60bc085fbfd87c84fb96be613da`. Claude cloud mühitindən `wrangler deploy` işləmir — deploy yalnız Actions ilə.

## Yoxlama
- `npm test` — `node --test tests/*.test.mjs` (Worker real kodu + `node:sqlite` ilə saxta D1).
- `npx wrangler deploy --env test --dry-run --outdir /tmp/og-dry` — konfiqurasiya.
- Lokal: `.dev.vars` (git-ə düşmür): `SESSION_SECRET=…`, `ADMIN_EMAILS=admin@example.com`, `TEST_LOGIN_KEY=dev`; `npm run dev` → `http://127.0.0.1:8787/oyun/`; brauzer yoxlaması `APP_URL=http://127.0.0.1:8787 TEST_KEY=dev node scripts/e2e-local.cjs` (oyun ayarlarını dəyişir — canlıda işlətmə).
- Yeni mətnlər `app.js`-də `I18N` (az/ru), admin mətnləri `L(az, ru)`. Standart dil — AZ.

## Açıq işlər
- Canlı Worker/domen və ecolife.az-dan service binding hələ qurulmayıb.
- Google girişi real hesabla hələ yoxlanmayıb (Client ID var; origin-lər Google Console-da yoxlanmalıdır).
