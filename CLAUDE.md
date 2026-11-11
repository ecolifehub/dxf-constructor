# DXF Konstruktor — iş qaydaları

## Ünsiyyət
- Repo ilə **iki nəfər** işləyir. Hər biri öz dilində yazır: kim azərbaycanca yazırsa, ona azərbaycanca, kim rusca yazırsa, ona rusca cavab ver. / Отвечай на том языке, на котором пишет пользователь (азербайджанский или русский).
- Commit mətnləri və PR təsvirləri Azərbaycan dilindədir.

## Birgə iş: konfliktsiz qaydalar (məcburi)
İki nəfər paralel olaraq öz Claude sessiyalarında dəyişiklik edib GitHub-a göndərir. Konflikt yaranmasın deyə:
1. **Həmişə təzə `main`-dən başla:** işə başlamazdan əvvəl `git fetch origin main`. Sessiyanın branch-ı köhnədirsə və ya artıq merge olunubsa, onu `origin/main`-dən yenidən başlat.
2. **Hər push-dan əvvəl `main`-i birləşdir:** `git fetch origin main && git merge origin/main`. Sonra `npm ci` (paketlər dəyişə bilər), `npm test`, `npm run lint`, `npm run build`. Rebase və force-push etmə.
3. **Konflikt olarsa, hər iki tərəfi saxla.** Digər insanın işini silmə və ya geri qaytarma. Mənasını anlamırsansa, istifadəçidən soruş. `package-lock.json`-da konflikt olarsa, `main`-in versiyasını götür və `npm install` işlət.
4. **PR-ları kiçik və qısaömürlü saxla:** bir PR — bir mövzu. Hazır olanda istifadəçiyə «deploy et» deməyi təklif et. Uzun yaşayan PR konflikt yığır.
5. **Başqasının branch-ına və PR-ına toxunma** (push, merge, bağlama). Onları yalnız oxumaq olar.
6. **Bu faylda vəziyyət və tarixçə yazma** (tarix, PR siyahısı, test sayı, «görülmüş işlər»). Hamı eyni sətirləri dəyişəndə konflikt yaranır. Vəziyyət GitHub-dadır: açıq PR-lar, Actions və `git log origin/main`. Görülən işlər PR təsvirinə yazılır. Bura yalnız qaydalar və modul xəritəsi yazılır: yeni modul üçün uyğun bölməyə bir sətir əlavə et.
7. **Tərcümələr** (`src/lib/i18nAz.js`) git-də `merge=union` ilə birləşir (`.gitattributes`): iki tərəfin əlavə etdiyi sətirlər avtomatik qalır. Təkrarlanan açarları `tests/i18n.test.mjs` tutur.
8. **Testlər** `tests/*.test.mjs` maskası ilə avtomatik tapılır. Yeni test faylı üçün `package.json`-u dəyişmək lazım deyil.
9. **Sınaq saytı ortaqdır:** hər PR-ın push-u onu öz versiyası ilə əvəz edir. Playwright yoxlamasından əvvəl əmin ol ki, son uğurlu deploy sənin PR-ının son commit-inə aiddir (GitHub Actions → `deploy` job, `head_sha`). Əks halda yoxlama başqasının kodunu göstərir. Deploy-lar növbə ilə gedir, eyni anda işləmir.

## Dəyişiklik və deploy qaydası (məcburi)
1. Hər dəyişiklik ayrıca branch-da edilir və PR açılır. `main`-ə birbaşa push edilmir.
2. PR açılanda və ya yenilənəndə GitHub Actions (`.github/workflows/deploy.yml`) testləri işlədir və **sınaq saytını** yeniləyir:
   https://ecolife-dxf-test.ecolife-lighting.workers.dev/dxf/
3. Sınaq saytında özün yoxla (Playwright ilə), sonra istifadəçiyə linki və nəyin dəyişdiyini təqdim et.
4. **Canlı sayta yalnız istifadəçi "deploy et" deyəndə** göndərilir: PR `main`-ə merge olunur, workflow canlı saytı avtomatik yeniləyir. Bu sözü deməyibsə, PR merge edilmir.
5. Merge-dən sonra canlı saytın açıldığını yoxla (`https://ecolife.az/dxf/login`, `https://dxf.ecolife.az/dxf/login`).

## Yeni sessiya / hesab dəyişəndə (əvvəlcə oxu)
İstifadəçi əlavə izah verməyəcək — vəziyyət və alətlər buradadır.
- **Vəziyyət:** `main` canlıdadır. Açıq işlər — GitHub-dakı açıq PR-lar (kimin olduğuna bax, yuxarıdakı 5-ci qayda). Kod, testlər, skriptlər və sənədlər hamısı repodadır.
- **İş axını:** təzə `main`-dən branch aç, dəyişiklik et, `main`-i birləşdir, `npm test` + `npm run lint` + `npm run build`, PR aç, sınaq saytı yenilənəndən sonra `node scripts/sinaq-yoxlama.cjs` (AI dəyişibsə həm də `node scripts/sinaq-yoxlama.cjs ai`) işlət, nəticəni istifadəçiyə göstər, "deploy et"-i gözlə.
- **Sınaq saytına giriş:** istifadəçi adı `ehtibar` (sınaq Worker-inin `DXF_USERS`-ində; skript susmaya görə bu adla girir). Parol repoda saxlanmır — lazım olanda istifadəçidən bir dəfə soruş və skriptə `DXF_PASS` mühit dəyişəni kimi ver. Canlı saytın parolu Claude-da yoxdur: canlı yoxlama `/dxf/login` 200 cavabı və Cloudflare-dəki aktiv versiya ilədir.
- **Yeni hesabın cloud mühitində bir dəfə lazım olanlar:**
  - GitHub: `ecolifehub/dxf-constructor` reposuna giriş (PR, Actions logları, merge).
  - Cloudflare API token `api.cloudflare.com` üçün network credential kimi: `request_credential` ilə istə (dəyər çatda yox, formada daxil edilir). İcazələri: Workers Edit + **D1 Edit**; GitHub-dakı `CLOUDFLARE_API_TOKEN` ilə eyni tokendir. Wrangler-i `CLOUDFLARE_API_TOKEN=proxy-injected npx wrangler ...` ilə işlət (proksi əsl tokeni qoyur). Bu token diaqnostika üçündür: `wrangler tail ecolife-dxf-test --format json`, `wrangler versions list [--env test]`, `wrangler deployments list`, D1. Deploy yalnız GitHub Actions ilədir.
- **Secret-lər:** Claude secret yazmır. İstifadəçiyə Cloudflare panelində dəqiq Name/Value cədvəli ver, "Deploy" (Save version yox) basmağı xatırlat, sonra yoxla: girişli `GET /dxf/api/ai/status` (`model`, `style`, `host`) və `wrangler versions list`.
- **Açıq qalan işlər:**
  1. E-poçt: Resend qurulmayıb. İstifadəçi `RESEND_API_KEY`, `EMAIL_FROM` secret-lərini yazıb `ecolife.az` domenini Resend-də təsdiqləyəndə işləyəcək; kod hazırdır.
  2. İxrac fayl adları (kirill hərfli) real Windows-da yoxlanmayıb; headless Chromium-da "download" kimi düşür.
  3. `typecheck` xətaları və köhnə Supabase kodu (~130 KB: `src/lib/supabase.js`, `src/api/supabaseClient.js`, Login/Register/UserManagement səhifələri) — istifadəçi qərar verməyib.

## Layihə
- Cloudflare Worker `ecolife-dxf`: `ecolife.az/dxf*`, `www.ecolife.az/dxf*`, `dxf.ecolife.az/*` (`wrangler.jsonc`, `worker/`).
- Sınaq Worker-i: `ecolife-dxf-test` (`env.test`, workers.dev). Cloudflare hesabı: `2c70a60bc085fbfd87c84fb96be613da`.
- Secret-lər: `DXF_USERS`, `SESSION_SECRET`, `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`; e-poçt üçün `RESEND_API_KEY`, `EMAIL_FROM`. Həmişə **Secret** tipində olmalıdır: "Text" dəyişənlərini hər `wrangler deploy` silir. Dashboard-da dəyişəndən sonra "Deploy" basılmalıdır.
- GitHub repo secret-i: `CLOUDFLARE_API_TOKEN` (workflow deploy üçün).
- Claude cloud mühitindən birbaşa `wrangler deploy` işləmir: proksi statik faylların yüklənmə açarını əvəz edir və 401 alınır. Deploy yalnız GitHub Actions ilə edilir.
- Testlər `tests/` qovluğundadır: `npm test` (`tests/*.test.mjs`). Sınaq saytının brauzerlə yoxlanması: `scripts/sinaq-yoxlama.cjs`. Həmçinin `npm run lint`, `npm run build`. `npm run typecheck` əvvəldən çoxlu xəta verir, CI-da yoxlanılmır.
- Lokal işə salma: `npm run dev` → `http://localhost:5173/dxf/`. Giriş `data/users.txt`, AI isə `data/ai.env` faylındandır (git-ə düşmür).
- Ofis Windows serveri (`deploy/windows`) silinib, sayt yalnız Cloudflare-dədir.
- Ortaq saxlama: `server/storage.mjs` (D1, binding `DB`: canlı `ecolife-dxf`, sınaq `ecolife-dxf-test`, `wrangler.jsonc`-da). Binding yoxdursa brauzer `localStorage`-dan istifadə edir (`src/api/localClient.js`). E-poçt: `server/email.mjs` (Resend).
- Sənədlər (vərəqlər): hər sənəd ayrıca lövhə və iş sahəsidir. Məntiq `src/pages/DatasheetConstructor.jsx`-də (`captureDocument`/`restoreDocument`), köməkçilər `src/lib/documents.js`, vərəq zolağı `src/components/datasheet/DocumentTabs.jsx`. Aktiv olmayan sənədlər yaddaşda snapshot kimi saxlanılır (səhifə yenilənəndə itir).
- Dialoqlar və bildirişlər: `src/lib/dialogs.jsx` (`confirmDialog`, `promptDialog`, `notify`). Brauzerin `alert/confirm/prompt`-u işlədilmir.
- Yeni mətnlər `tr("...")` ilə yazılır və tərcüməsi `src/lib/i18nAz.js`-ə əlavə olunur. Susmaya görə dil Azərbaycan dilidir.

## AI köməkçi
- Prompt: `server/aiPrompt.mjs`. Action-ların yoxlanması və icrası: `src/lib/aiActions.js`. Server: `server/ai.mjs` (OpenAI-uyğun endpoint).
- Yeni action əlavə edəndə dördünü birlikdə dəyiş: `cleanAction`, `describeAction`, `applyOne`, prompt. Test də yaz (`tests/ai.test.mjs`).
- Model: canlı və sınaq Worker-lərində Amazon Bedrock **Kimi K3.1** (`AI_MODEL=us.moonshotai.kimi-k3.1`, `AI_BASE_URL` — `bedrock-runtime.us-east-1.amazonaws.com`, Bedrock API açarı). Şəkilləri qəbul edir.
- Model adları ünvana görə fərqlidir: `bedrock-mantle` ünvanında K3/K3.1 yoxdur. Mövcud modelləri görmək üçün administrator `GET /dxf/api/ai/models` açır; xəta mətni Worker loglarında (`wrangler tail`) görünür.

## Modul xəritəsi (rəsm rejimi və digərləri)
- Rəsm alətləri dartmaqla (düzbucaqlı, dairə, ellips, çoxbucaqlı, 3 nöqtəli qövs): `src/lib/drawShapes.js`. Toolbar: `src/components/datasheet/ContourDrawToolbar.jsx`.
- Trim: `src/lib/drawTrim.js`. Boolean Union: `src/lib/shapeUnion.js` (ümumi nüvə `src/lib/polygonDifference.js`). Hissələrə bölmə: `src/lib/drawDividers.js`.
- Ağıllı bələdçilər və «Düzləndirmə» paneli: `src/lib/drawAlign.js`. «Modelə tətbiq et»: `src/lib/drawToModel.js`.
- Rəsm obyektləri və seqmentlər: `src/lib/drawObjects.js`, `src/lib/drawSegments.js`. Rəsmdə geri al (Ctrl+Z): `drawHistoryRef` (`DatasheetConstructor.jsx`).
- AI rəsmdə (`draw_*`): `src/lib/aiDraw.js`. AI-yə şəkil/PDF/CAD əlavələri: `src/lib/aiAttachments.js` (`pdfjs-dist`).
- Dil seçimi AZ/RU: `src/lib/i18n.js` (`dxf_lang` cookie). Dil dəyişəndə aktiv sənəd `sessionStorage` vasitəsilə saxlanılır.
- DXF qövslərinin bərpası: `src/lib/fitArcs.js`. Yerləşdirmə (yeni fiqur boş yerə): `src/lib/placement.js`.
- E-poçt: Resend qurulmayıb (bax «Açıq qalan işlər»).
