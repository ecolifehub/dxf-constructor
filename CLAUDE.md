# DXF Konstruktor — iş qaydaları

## Ünsiyyət
- İstifadəçi ilə həmişə **Azərbaycan dilində** danış.
- Commit mətnləri və PR təsvirləri də Azərbaycan dilindədir.

## Dəyişiklik və deploy qaydası (məcburi)
1. Hər dəyişiklik ayrıca branch-da edilir və PR açılır. `main`-ə birbaşa push edilmir.
2. PR açılanda və ya yenilənəndə GitHub Actions (`.github/workflows/deploy.yml`) testləri işlədir və **sınaq saytını** yeniləyir:
   https://ecolife-dxf-test.ecolife-lighting.workers.dev/dxf/
3. Sınaq saytında özün yoxla (Playwright ilə), sonra istifadəçiyə linki və nəyin dəyişdiyini təqdim et.
4. **Canlı sayta yalnız istifadəçi "deploy et" deyəndə** göndərilir: PR `main`-ə merge olunur, workflow canlı saytı avtomatik yeniləyir. Bu sözü deməyibsə, PR merge edilmir.
5. Merge-dən sonra canlı saytın açıldığını yoxla (`https://ecolife.az/dxf/login`, `https://dxf.ecolife.az/dxf/login`).

## Layihə
- Cloudflare Worker `ecolife-dxf`: `ecolife.az/dxf*`, `www.ecolife.az/dxf*`, `dxf.ecolife.az/*` (`wrangler.jsonc`, `worker/`).
- Sınaq Worker-i: `ecolife-dxf-test` (`env.test`, workers.dev). Cloudflare hesabı: `2c70a60bc085fbfd87c84fb96be613da`.
- Secret-lər: `DXF_USERS`, `SESSION_SECRET`, `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`; e-poçt üçün `RESEND_API_KEY`, `EMAIL_FROM`. Həmişə **Secret** tipində olmalıdır: "Text" dəyişənlərini hər `wrangler deploy` silir. Dashboard-da dəyişəndən sonra "Deploy" basılmalıdır.
- GitHub repo secret-i: `CLOUDFLARE_API_TOKEN` (workflow deploy üçün).
- Claude cloud mühitindən birbaşa `wrangler deploy` işləmir: proksi statik faylların yüklənmə açarını əvəz edir və 401 alınır. Deploy yalnız GitHub Actions ilə edilir.
- Testlər `tests/` qovluğundadır: `npm test`. Həmçinin `npm run lint`, `npm run build`. `npm run typecheck` əvvəldən çoxlu xəta verir, CI-da yoxlanılmır.
- Lokal işə salma: `npm run dev` → `http://localhost:5173/dxf/`. Giriş `data/users.txt`, AI isə `data/ai.env` faylındandır (git-ə düşmür).
- Ofis Windows serveri (`deploy/windows`) silinib, sayt yalnız Cloudflare-dədir.
- Ortaq saxlama: `server/storage.mjs` (D1, binding `DB`: canlı `ecolife-dxf`, sınaq `ecolife-dxf-test`, `wrangler.jsonc`-da). Binding yoxdursa brauzer `localStorage`-dan istifadə edir (`src/api/localClient.js`). E-poçt: `server/email.mjs` (Resend).
- Dialoqlar və bildirişlər: `src/lib/dialogs.jsx` (`confirmDialog`, `promptDialog`, `notify`). Brauzerin `alert/confirm/prompt`-u işlədilmir.
- Yeni mətnlər `tr("...")` ilə yazılır və tərcüməsi `src/lib/i18nAz.js`-ə əlavə olunur. Susmaya görə dil Azərbaycan dilidir.

## AI köməkçi
- Prompt: `server/aiPrompt.mjs`. Action-ların yoxlanması və icrası: `src/lib/aiActions.js`. Server: `server/ai.mjs` (OpenAI-uyğun endpoint).
- Yeni action əlavə edəndə dördünü birlikdə dəyiş: `cleanAction`, `describeAction`, `applyOne`, prompt. Test də yaz (`tests/ai.test.mjs`).
- Model: canlı və sınaq Worker-lərində Amazon Bedrock **Kimi K3.1** (`AI_MODEL=us.moonshotai.kimi-k3.1`, `AI_BASE_URL` — `bedrock-runtime.us-east-1.amazonaws.com`, Bedrock API açarı). 12 tapşırıqlıq testdə 12/12 düzgün, cavab 3–6 s. Canlıya 2026-11-09-da keçirilib.
- Model adları ünvana görə fərqlidir: `bedrock-mantle` ünvanında K3/K3.1 yoxdur. Mövcud modelləri görmək üçün administrator `GET /dxf/api/ai/models` açır; xəta mətni Worker loglarında (`wrangler tail`) görünür.

## Görülmüş işlər (son)
- **PR #4** (2026-11-09, canlıdadır): rəsm qorunur və geri al (Ctrl+Z); tətbiq dialoqları; layihənin bütöv saxlanması; yeni fiqur boş yerə düşür; ortaq şablonlar (D1); real e-poçt (Resend, hələ qurulmayıb); AI: 429 idarəsi, `cut_hole`, `split_figure parts`, Bedrock dəstəyi, `/api/ai/models`; ~6500 sətir istifadəsiz kod silindi, JS paketi −27%.
- **PR #3** (2026-11-09, canlıdadır):
  - Rəsm toolbar-ı: tək alət seçimi, sürüşdürülə bilən panel (mövqe yadda qalır), "Объединить" düyməsi.
  - Sol panelin eni dəyişdirilir. AI çatı panelin içində qalır.
  - "Обрезать" kliklə CAD Trim edir (`src/lib/drawTrim.js`), qövslər qövs qalır.
  - Boolean Union: `src/lib/shapeUnion.js`, ümumi nüvə `src/lib/polygonDifference.js`.
  - "Hissələrə böl": simmetrik bölmənin mərkəzi düzəldi. Seçim yoxdursa bir ümumi xətt çəkilir.
  - AI: `union_figures` action-u, kontekstdə fiqurların `bounds`-u, yerləşdirmə və kəsişmə qaydaları, nümunə. Rəsm rejimində AI nəticəsi dərhal görünür.
  - GitHub Actions ilə avtomatik test və deploy.
  - Ofis serveri silindi.
