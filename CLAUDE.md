# DXF Konstruktor — iş qaydaları

## Ünsiyyət
- Dil hesaba görədir (2026-11-20):
  - **IT xidmətləri hesabı** (`itservices`) — **Azərbaycan dilində** danış.
  - **CEO hesabı** — **rus dilində** danış və düşün. / С CEO общайся **на русском языке**.
  - Hesab bilinmirsə — istifadəçinin yazdığı dildə.
- Commit mətnləri və PR təsvirləri Azərbaycan dilində qalır.

## Dəyişiklik və deploy qaydası (məcburi)
1. Hər dəyişiklik ayrıca branch-da edilir və PR açılır. `main`-ə birbaşa push edilmir.
2. PR açılanda və ya yenilənəndə GitHub Actions (`.github/workflows/deploy.yml`) testləri işlədir və **sınaq saytını** yeniləyir:
   https://ecolife-dxf-test.ecolife-lighting.workers.dev/dxf/
3. Sınaq saytında özün yoxla (Playwright ilə), sonra istifadəçiyə linki və nəyin dəyişdiyini təqdim et.
4. **Canlı sayta yalnız istifadəçi "deploy et" deyəndə** göndərilir: PR `main`-ə merge olunur, workflow canlı saytı avtomatik yeniləyir. Bu sözü deməyibsə, PR merge edilmir.
5. Merge-dən sonra canlı saytın açıldığını yoxla (`https://ecolife.az/dxf/login`, `https://dxf.ecolife.az/dxf/login`).

## Yeni sessiya / hesab dəyişəndə (əvvəlcə oxu)
İstifadəçi əlavə izah verməyəcək — vəziyyət və alətlər buradadır.
- **İndiki vəziyyət (2026-12-02, PR #34-dən sonra):** `main` canlıdadır (PR #3, #4, #5, #7, #8, #10, #11, #12, #13, #14, #15, #16, #17, #19, #21, #22, #23, #24, #26, #27, #28, #29, #30, #31, #32, #33, #34). Açıq PR: #25 (helper agents, başqa sessiya). Kod, testlər, skriptlər və sənədlər hamısı repodadır; repodan kənarda saxlanan iş yoxdur.
- **İş axını:** `main`-dən branch aç (sessiyaya verilən branch artıq merge olunubsa, onu `main`-dən yenidən başlat), dəyişiklik et, `npm test` + `npm run lint` + `npm run build`, PR aç, sınaq saytı yenilənəndən sonra `node scripts/sinaq-yoxlama.cjs` (AI dəyişibsə həm də `node scripts/sinaq-yoxlama.cjs ai`) işlət, nəticəni istifadəçiyə göstər, "deploy et"-i gözlə.
- **Sınaq saytına giriş:** istifadəçi adı `sinaq` (yalnız sınaq Worker-inin `DXF_USERS`-ində). Parol repoda saxlanmır — lazım olanda istifadəçidən bir dəfə soruş və skriptə `DXF_PASS` mühit dəyişəni kimi ver. Canlı saytın parolu Claude-da yoxdur: canlı yoxlama `/dxf/login` 200 cavabı və Cloudflare-dəki aktiv versiya ilədir.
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
- Testlər `tests/` qovluğundadır: `npm test` (166 test). Sınaq saytının brauzerlə yoxlanması: `scripts/sinaq-yoxlama.cjs`. Həmçinin `npm run lint`, `npm run build`. `npm run typecheck` əvvəldən çoxlu xəta verir, CI-da yoxlanılmır.
- Lokal işə salma: `npm run dev` → `http://localhost:5173/dxf/`. Giriş `data/users.txt`, AI isə `data/ai.env` faylındandır (git-ə düşmür).
- Giriş səhifəsində «Məni yadda saxla» (`remember`, susmaya görə seçilib): seçiləndə sessiya cookie-si 30 gün (`REMEMBER_SECONDS`), seçilməyəndə brauzer bağlananda silinir və token 1 gün etibarlıdır (`server/auth.mjs`).
- Ofis Windows serveri (`deploy/windows`) silinib, sayt yalnız Cloudflare-dədir.
- Ortaq saxlama: `server/storage.mjs` (D1, binding `DB`: canlı `ecolife-dxf`, sınaq `ecolife-dxf-test`, `wrangler.jsonc`-da). Binding yoxdursa brauzer `localStorage`-dan istifadə edir (`src/api/localClient.js`). E-poçt: `server/email.mjs` (Resend).
- Saxlama həddi: bir obyekt ~90 MB-dək (`MAX_ITEM_BYTES`); 500 min simvoldan böyük obyekt `entity_chunks` cədvəlində hissələrlə saxlanır (D1 sətri ≤ 2 MB). Worker sorğusu ≤ 95 MB. İş yerinin böyük şəkilləri brauzerin IndexedDB-sindədir (`src/lib/imageStash.js`), localStorage-da yalnız işarə; şəkillər qayıdana qədər avtomatik saxlama gözləyir.
- Sınaq saytının nişanı (`src/lib/siteStage.js`): favicon-da rəngli zolaq və PR nömrəsi, vərəqə adında `#N TEST`, başlıqda «Тест #N»; rəng `stageColor(N)` — emoji kvadratı ilə eynidir. PR açanda sessiyanın adını `<emoji> #N · <ad>` et (`set_session_title`), ki Claude siyahısı ilə sınaq saytı uyğun gəlsin.
- Açıq konturlu DXF: `importDxf` açıq/budaqlı xətlərdə xəta vermir, `open: true, drawPaths` qaytarır (qövslər bulge ilə, `entityDrawPath`), çertyoj «Рисование»-də açılır. «Замкнуть и сгладить» aləti (`src/lib/drawCloseSmooth.js`: `joinPaths`, `smoothPoints`, `closeAndSmoothPaths`): dözüm daxilində ucları birləşdirir (qövs yerində qalır, düz xətt sürüşür), qalan boşluğu düz parça ilə qapadır, dairə üzərindəki nöqtələri bütöv qövsə çevirir. DWG hələ dəstəklənmir (GPL kitabxanası lazımdır).
- İdxal xəta vermir: sıfır sahəli konturlar atılır; açıq, kəsişən/toxunan konturlar və ya 10 000-dən çox nöqtə (`MODEL_POINTS`, hədd `MAX_IMPORT_POINTS` = 300 000) olanda DXF/PLT «Рисование»-də açılır (`openDrawResult`, `reason` pəncərədə göstərilir).
- «Объединить» paneli iki rejimlidir: «Объединить контуры» (`unionDrawObjects`, daxili xətlər silinir) və «Убрать наложения» (`src/lib/drawDedupe.js` `removeOverlaps`: eyni düz xətt üzərindəki üst-üstə düşən parçalar bir xəttə birləşir, eyni qövslər silinir, nəticə `joinPaths` ilə zəncirlərə yığılır — kəsim üçün).
- «Готовые шаблоны»: «Загрузить DXF» (bir neçə fayl, hər biri ayrıca şablon; şablonda bir neçə qapalı kontur ola bilər), «Из рисунка» (rəsmin qapalı konturlarından yeni şablon), qələm nişanı «Изменить форму» — şablon yeni vərəqədə «Рисование»-də açılır, üstdə «Сохранить шаблон» (istifadəçi şablonu yenilənir; daxili şablon öz şablonun olur, daxili gizlədilir — «восстановить» ilə qayıdır). Kod: `templateRecord`, `importTemplateFiles`, `templateFromDrawing`, `editTemplate`/`saveTemplateEdit` (`DatasheetConstructor.jsx`).
- «Заполнить» (yalnız model/DXF; rəsmdə düymə yoxdur — istifadəçinin qərarı 2026-11-15): `NestPanel.jsx` paneli (modal deyil), rollar — «Что» (mavi dairə) və «Куда» (bənövşəyi dairə), «← выделенные» düymələri; açılanda seçilmişlər «Что», negativlər (`isReverse`, «Реверс»-dən sonra) avtomatik «Куда», negativ yoxdursa ən böyük seçilməmiş fiqur; **növbə ilə**: düzülüşdən sonra panel açıq qalır, «Куда» saxlanılır, «Что» götürülür, panel açıqkən lövhəyə əlavə olunan yeni model avtomatik «Что» olur, əvvəlki surətlər maneədir; `prepTarget` (kəsiklərin qabarit qutuları + tillər torda) çoxlu maneə ilə sürətli yoxlama; hər «Что» üçün say (boş — nə qədər yerləşsə), bir neçə əsas ardıcıl dolur. Nüvə `nestRegions` (`src/lib/autoNest.js`): 6 variant (0°/90°/hər ikisi × böyüklər/kiçiklər əvvəl), ən çox sahə tutanı seçilir; tor ilə toqquşma. Tapşırıq: `src/lib/nestFill.js` (`modelNestJob`; əsasın içindəki digər fiqurlar maneədir). Dairələr: `nestMarks` → `ModelViewer3D` ayrıca `nestGroup`. 500 həddi yoxdur (xəbərdarlıq `NEST_WARN_COUNT`).
- «Раскраска» (rəsm aləti, `src/lib/cutTools.js`): tillər dəzgah alətləri üzrə rənglənir — `point.tool` (t1 Резка/CUT/ACI 1/qələm 1, t2 Гравировка/ENGRAVE/5/2, t3 Надрез/SCORE/3/3, t4 Разметка/MARK/2/4, t5, t6); klik — til, Shift+klik — bütün kontur, «Покрасить выделенные». DXF-də hər alət öz layı + rəng 62 (`splitByTool`, lay adları `dxf.toolLayers`-də dəyişdirilir), PLT-də öz qələmi. `copyContourPoint` `tool`-u saxlayır.
- DXF (model) rejimində «Инструменты» paneli (`CutToolsPanel.jsx`): seçilmiş fiqurların xarici konturu / kəsikləri / deşikləri üçün alət — `data.cut_tools = { outer, inner, holes }`; DXF görünüşlərində konturlar alət rəngindədir; «Порядок резки» (alətlərin ardıcıllığı `dxf.toolOrder`, «сначала вырезы» `dxf.innerFirst`) — `orderCutEntities`, `setToolPrefs`; `buildDxfMulti`/`buildDxf` lay + rəng 62, PLT qələmi rəngə görə.
- «Все DXF»-də rəsm paneli «Рисование»-dəki ilə eynidir. Düzbucaqlı/dairə/ellips/çoxbucaqlı dartmaqla dərhal yeni fiqur olur (`createFigureShape`). Digər alətlər (düyünlər, kəsmə, «Раскраска», qövs…) fiqurların konturlarını rəsm obyektləri kimi açır (`linkObjects` qatı, `src/lib/dxfLink.js`: `figureLinkObjects`, `syncLinkedFigures`): hər dəyişiklik dərhal fiqura yazılır, fiqurun ayarları (deşiklər, bölmə, alətlər, rəng) qalır, qövslər (bulge) və til alətləri (`point.tool`) saxlanır. Vərəqin öz rəsmi `rawDrawObjects`-dədir; `setDrawObjects` aktiv qata yazır. Til alətləri DXF görünüşündə rəngli, DXF-də öz layı + rəng 62, PLT-də qələm (`hasEdgeTools`); rənglənmiş dairə CIRCLE yox, kontur kimi yazılır.
- Deşiklər «Вдоль контура» (`HoleSettings.jsx`, `holeParams(es)` → `generateHoles` `dxfHoles.js`/`customContourHoles.js`): «Контур» Оба/Внешний/Внутренний (`holeSide`), «Шаг»/«Количество» (`holeMode`, `holeCount` — hər kontura N bərabər), əlavə sıralar xarici kənardan (`holeRows`: edgeOffset, mode, step/count, diameter); dəyən deşik qoyulmur.
- Çoxbucaqlının ölçü sahələri: «Грань», «Ширина», «Высота» bağlıdır (`polygonUnit`), «Поворот, °» sahəsi (düzbucaqlıda da); mərkəzdən dartanda bucaq üfüqi/şaquli vəziyyətlərə yapışır (`snapShapeEnd`, Ctrl — söndür).
- «С чего начать» → «Круг» → «Усечённый»: «Часть» — kəsr (`1/2`, `3/4`) və ya bucaq (`180`, `120°`), `parseCirclePart`; `truncatedCircle` bir qövslə (bulge) custom kontur qurur: doldurulmuş — sektor (yarımdairə mərkəz nöqtəsiz), W ilə — qövs-halqa (`src/lib/startShapes.js`). «Скруглить углы» (radius): uclardakı künclər qövslə (`truncatedCircle(R, sweep, w, round)`), halqada radius ≥ W/2 — tam dairəvi uclar, sektorda mərkəz küncü də. Qövs-halqanın ucları susmaya görə düzdür; «Скруглить углы» açılanda radius W/2 təklif olunur (dairəvi uclar); ayrıca «Круглые концы» seçimi yoxdur (2026-12-02).
- Mobil versiya (`isMobile`, `DatasheetConstructor.jsx` mobil bloku): yuxarı panel `MobileTopBar.jsx` (kitabın vərəqləri + yeni vərəq, avtomatik saxlama nöqtəsi, geri/irəli, «AI» — `AiAssistant openRef`, üzən düymə yoxdur); rəsm paneli kompakt (`drawToolsBlock(true)`, `ContourDrawToolbar compact` — yalnız nişanlar, sürüşür, mövqe `dxf.drawToolbarPosMobile`); boş vərəqdə «С чего начать» (`startOverlay`); «Заполнить» və «Инструменты станка» panelləri mobil `main`-də; aşağı menyuda «Экспорт» — seçim qutuları ilə (DXF, PLT, PDF, Excel, kitab faylı; `ExportMenu inline`, model rejimində `exportReadyRef` ilə); rəsmdə model alətləri (`MobileToolRail/Panel`) gizlənir.
- «Свойства» (rəsm panelində «i», «Все DXF» və «Рисование», telefonda da): `PropertiesPanel.jsx` + `src/lib/objectInfo.js` (`objectsInfo`: qabarit, sahə — iç-içə konturlar kəsik sayılır, perimetr, təpələr, bucaqlar `ringAngles`, qövs radiusları). Redaktə: mərkəz X/Y (vərəqin mərkəzindən — mərkəzi oxların kəsişməsi, X sağa, Y yuxarı, DXF kimi; plan koordinatları), en/hündürlük mütənasib (fiqurda kontur `objectsToPolygons`/`polygonToContour` ilə custom olur, qövslər qalır), fırlatma (fiqurda `transform.angle`, obyektlərdə «Повернуть на»), fiqurun adı, kontur boyu deşiklər (aktiv, kənardan, addım, Ø, say). «Залить» / «Ширина рамки, W» (`src/lib/figureFill.js`: çoxbucaqlı/ellips/yumurta — `filled`+`width_mm`, dairə — `width_mm`, custom — W qədər içəri ofset daxili kontur (`offsetObjectPoints`, qövslər qalır), «Залить» kəsikləri silir; lent dəyişmir). «Скругление углов, R» (parametrik fiqurda `corner_radius_mm`, custom-da `filletAll`/`unfilletAll`, 0 — iti künclər). Künclər yumrulanmış da sayılır («Углов: 12 (скруглено 6)»). Panel başlıqdan dartılır (`dxf.propsPanelPos`, iki klik — yerinə). Bütün fiqurlar test olunur (`tests/geometry.test.mjs` «bütün fiqurlarda»): dairə (2 nöqtə + qövs) kontur sayılır, ziqzaq/ilan lentinin iki açıq kənarı bir qapalı kontura yığılır (`figureLinkObjects` → `closeBand`), hamar əyrinin nöqtələri (|180°−bucaq| < 5°) künc sayılmır; fiqurun miqyası və öz yumrulanma parametri olmayan tiplərin yumrulanması `figureAsCustom` ilə (`PARAM_ROUNDING`).
- «С чего начать» → «Многоугольник» → «Вписать в окружность»: «Сторона» əvəzinə «Диаметр окружности», tərəf = D·sin(π/n) (`inscribedSide`, `buildShape` `inscribe`/`cd`); dairənin özü yaradılmır.
- Çoxrəngli model ixracı (`src/lib/colorLayers.js`): fiqurların (rəsmdə obyektlərin) rəngi birdən çoxdursa və ya fiqur rənglənibsə (`f.color` var; tək fiqurda `splitOpts.color` ilə `buildDxf`-ə ötürülür), alətsiz konturlar rəng layına düşür — `COL_BLUE`, `COL_RED`… (palitra adları, başqa rəng — `COL_RRGGBB`) + yaxın ACI rəngi (62); alət layı (CUT…) üstündür; rəngsiz (susmaya görə) fiqurlar — lay 0. PLT: hər `COL_` layı öz qələmi (görünmə sırası ilə, alətlər varsa onların qələmlərindən sonra; `dxfToHpgl`, `layerName`).
- Başlıqda «+ Фигура» (`AddFigureMenu.jsx`, rəsmdə gizlidir): «С чего начать» fiqurları + «Нарисовать контур» və «Форма из панелей (3D)»; fiqur vərəqdə boş yerə düşür (`addShapeFigure`). Başlıqda alt yazı yalnız ≥1536 px ekranda.
- Başlıqda «+ Новый» menyudur (telefonda aşağıdakı «Новый» də): «Новый лист» (`addSheet`, bu kitabda yeni vərəq) və «Этот лист заново» (`clearThisSheet`, təsdiqlə: fiqurlar və rəsm silinir; müstəvi ölçüsü, qeydlər, şəkillər qalır).
- Vərəqin mərkəzi oxları (narıncı punktir, iş müstəvisinin ortasından): sağ yuxarıdakı panel­də «+» nişanlı düymə (`showAxes`, `dxf.centerAxes`, susmaya görə açıq) — `ModelViewer3D` `axesGroup`.
- Bütöv dairə rəsmdə düyünsüz seçilir; hamarlamada bir dairənin qonşu qövsləri birləşir, qapalı belə kontur bütöv dairə olur (`mergeSameArcs`).
- Rəsmdə düyünlər və tutacaqlar ekranda sabit ölçüdədir (`screenSized(mesh, px, r0)`, miqyas hər kadrda `animate`-də yenilənir) — yaxınlaşdıranda konturu örtmür.
- DXF faylı AutoCAD R12 kimi tam quruluşdadır (`dxfFile`): HEADER ($ACADVER, $INSBASE, $EXTMIN/$EXTMAX, $LIMMIN/$LIMMAX — `dxfExtents`), TABLES (VPORT *ACTIVE, LTYPE CONTINUOUS, LAYER — istifadə olunan bütün laylar rəngi ilə `dxfLayerTable`, STYLE STANDARD, VIEW, UCS, APPID ACAD, DIMSTYLE), boş BLOCKS, ENTITIES. FastView layları LAYER-dən göstərir; yarımçıq cədvəl (yalnız LTYPE+LAYER, PR #30) RDWorks-da faylı açmırdı (istifadəçi 2026-12-02). Testlər yalnız ENTITIES-i oxuyur (`entitiesOnly`). Avtomatik deşiklər («Вдоль контура», «У линий реза») ayrıca `HOLES` layında, qırmızı (62=1, `HOLES_LAYER`/`HOLES_COLOR`); deşiklərə alət verilibsə — alət layı; PLT-də deşiklər qələm 1 («перья» rejimində 3).
- DXF ixracı **R12** formatındadır (`$ACADVER AC1009`, `DXF_HEADER`): kontur `POLYLINE`+`VERTEX` (qövs — 42 bulge)+`SEQEND`, dairə `CIRCLE`; ELLIPSE yoxdur — ellips 0,01 mm dəqiqliklə bir neçə qövsə çevrilir (köhnə kəsici dəzgahlar LWPOLYLINE/ELLIPSE oxumur). PLT ixracı həmin DXF-i oxuyur (`exportPlt.js` POLYLINE/VERTEX-i başa düşür). Sərbəst əyri → qövslər: `src/lib/fitCurve.js` (`fitCurve(points, { tol, cornerDeg, closed })`, «Замкнуть и сгладить»-də «Точность сглаживания»).
- Dialoqlar və bildirişlər: `src/lib/dialogs.jsx` (`confirmDialog`, `promptDialog`, `notify`). Brauzerin `alert/confirm/prompt`-u işlədilmir.
- Ölçü sahələri hesablamanı qəbul edir (`2450+2450`, `(600-20)*2`, `12,5*4`): rəqəm sahəsi üçün `<Input type="number">` yox, `CalcInput` (`src/components/ui/calc-input.jsx`); öz təhlili olan sahələr `evalNumber` (`src/lib/calc.js`, eval-siz) və `inputMode="decimal"` işlədir — Enter/çıxışda nəticə `src/lib/calcFields.js` ilə yazılır.
- Yeni mətnlər `tr("...")` ilə yazılır və tərcüməsi `src/lib/i18nAz.js`-ə əlavə olunur. Susmaya görə dil Azərbaycan dilidir.

## AI köməkçi
- Prompt: `server/aiPrompt.mjs`. Action-ların yoxlanması və icrası: `src/lib/aiActions.js`. Server: `server/ai.mjs` (OpenAI-uyğun endpoint).
- Yeni action əlavə edəndə dördünü birlikdə dəyiş: `cleanAction`, `describeAction`, `applyOne`, prompt. Test də yaz (`tests/ai.test.mjs`).
- Model: canlı və sınaq Worker-lərində Amazon Bedrock **Kimi K3.1** (`AI_MODEL=us.moonshotai.kimi-k3.1`, `AI_BASE_URL` — `bedrock-runtime.us-east-1.amazonaws.com`, Bedrock API açarı). 12 tapşırıqlıq testdə 12/12 düzgün, cavab 3–6 s. Canlıya 2026-11-09-da keçirilib.
- **Admin paneli «Настройки → AI модель»** (`src/components/datasheet/AiModelSettings.jsx`, yalnız `role=admin`): Base URL, API açarı (boş — köhnəsi qalır, amma yalnız eyni host üçün), model (+ «Список»: OpenAI `/models`, Bedrock `foundation-models` + `inference-profiles`), «Проверить» (`POST /api/ai/test`), «Сохранить» (`PUT /api/ai/config`). Worker-də dəyərlər Cloudflare API ilə həmin Worker-in **secret-lərinə** yazılır (`server/cfSecrets.mjs`, `PUT .../workers/scripts/{CF_SCRIPT_NAME}/secrets`) — Cloudflare yeni versiyanı özü yayır, panel statusu yenilənənə qədər gözləyir. `CF_API_TOKEN` secret-ini deploy workflow-u özü yükləyir (GitHub-dakı `CLOUDFLARE_API_TOKEN`, `wrangler deploy --secrets-file`; istifadəçi razılaşıb, 2026-11-20); `CF_ACCOUNT_ID`, `CF_SCRIPT_NAME` — `wrangler.jsonc` `vars`. Lokalda `data/ai.env`-ə yazılır. Açar heç vaxt cavabda qaytarılmır (yalnız son 4 simvol).
- Model adları ünvana görə fərqlidir: `bedrock-mantle` ünvanında K3/K3.1 yoxdur. Mövcud modelləri administrator «AI модель» panelindəki «Список» ilə görür (`GET/POST /dxf/api/ai/models`); xəta mətni Worker loglarında (`wrangler tail`) görünür.

## Görülmüş işlər (son)
- **PR #34** (2026-12-02, canlıdadır): kəsik dairədə qövs-halqanın ucları yalnız «Скруглить углы» ilə yumrulanır (radius W/2 təklif olunur); deşiklər «Вдоль контура»: kontur seçimi, say rejimi, xarici kənardan əlavə sıralar.
- **PR #33** (2026-12-02, canlıdadır): DXF AutoCAD R12 kimi tam quruluş (RDWorks PR #30-dan sonra faylı göstərmirdi; RDWorks-da yoxlanılması istifadəçidədir), vərəqin mərkəzi oxları (gizlədilir), «Свойства»-da koordinatlar mərkəzdən (Y yuxarı).
- **PR #32** (2026-12-02, canlıdadır): «Свойства»-da «Залить» və «Ширина рамки, W» (`figureFill.js`; parametrik fiqurlar, dairə, custom kontur — içəri ofset).
- **PR #31** (2026-12-02, canlıdadır): başlıqda «+ Фигура» menyusu (fiqurlar + «Нарисовать контур» + «Форма из панелей (3D)»), «+ Новый» menyusu («Новый лист» / «Этот лист заново»), başlıq bir sətirdə.
- **PR #30** (2026-12-02, canlıdadır): DXF layları — rənglənmiş/çoxrəngli fiqurlar öz rəng layında (`COL_…`, ACI 62), lay cədvəli (TABLES → LAYER, FastView üçün), avtomatik deşiklər `HOLES` layında qırmızı; PLT-də rənglər öz qələmlərində. FastView-da istifadəçi hələ yoxlamayıb.
- **PR #29** (2026-12-02, canlıdadır):
  - Kəsik dairə: qövs-halqanın ucları susmaya görə dairəvi («Круглые концы (D = W)»).
  - Mobil «Экспорт» bölməsi (DXF, PLT, PDF seçim qutuları ilə).
  - «Свойства» aləti (rəsm panelində «i»): ölçülər, sahə, perimetr, künclər, qövslər; mərkəz, ölçü, fırlatma, yumrulanma radiusu, ad, kontur boyu deşiklərin redaktəsi; panel dartılır; bütün fiqurlarda yoxlanılıb.
  - Çoxbucaqlı «Вписать в окружность».
- **PR #27** (2026-12-01, canlıdadır): mobil versiya — yuxarı panel (`MobileTopBar.jsx`: vərəqlər, geri/irəli, AI), kompakt rəsm paneli («Рисование», «Все DXF»), boş vərəqdə «С чего начать», «Заполнить» və «Инструменты станка» telefonda; üzən AI düyməsi və xətkeşi örtən ipucu yoxdur. Barmaqla rəsm dəstəyi lazım deyil (istifadəçinin qərarı, 2026-12-01). Mobil görünüşü istifadəçi Chrome-un cihaz rejimində (F12 → Ctrl+Shift+M) yoxlayır.
- **PR #26** (2026-12-01, canlıdadır): kəsik dairədə «Скруглить углы» (uclarda qövslər, halqada radius ≥ W/2 — tam dairəvi uclar, sektorda mərkəz küncü də); «С чего начать» seçim qutuları sabit komponent (klik itmir).
- **PR #23** (2026-12-01, canlıdadır):
  - «Заполнить» (yalnız DXF): bir neçə maket və say, 500 həddi yoxdur, «Что»/«Куда» paneli, negativ avtomatik «Куда», növbə ilə doldurma, pətək/şahmat qəfəsi (`latticeFor`), zazor real məsafə ilə; siyahı sahəyə görə.
  - Dəzgah alətləri: rəsmdə «Раскраска» (til alətləri), DXF-də «Инструменты» paneli və kəsim ardıcıllığı; rəngli DXF (lay + rəng 62), PLT qələmləri.
  - «Все DXF»-də tam rəsm paneli (`dxfLink.js`): fiqurlar dartmaqla, konturlar yerində redaktə, tillərin rənglənməsi.
  - Rəsm: sabit ölçülü düyünlər, bütöv dairə, çoxbucaqlıda «Грань» və «Поворот», bucağın yapışması, «Скруглить все» təkrar işləyir (`unfilletAll`).
  - «Круг» → «Усечённый» (1/2, 180°) bir qövslə.
- **PR #24** (2026-11-20, canlıdadır): AI model idarəetməsi — «Настройки → AI модель» (admin): Base URL, açar, model, siyahı, yoxlama; saxlananda Worker-in Cloudflare secret-lərinə yazılır (`server/cfSecrets.mjs`); `CF_API_TOKEN` deploy ilə yüklənir. Ünsiyyət dili hesaba görə. Sınaq saytında «Saxla» real girişlə hələ yoxlanmayıb.
- **PR #22** (2026-11-15, canlıdadır): rəsmdə PLT ixracı (`buildPltDraw`); idxal xəta vermir (sıfır sahəli atılır, problemli çertyoj «Рисование»-də); «Объединить» → «Убрать наложения» (`drawDedupe.js`); hazır şablonlar: «Загрузить DXF», «Из рисунка», «Изменить форму», bir neçə konturlu şablon.
- **PR #21** (2026-11-15, canlıdadır): sərbəst əyri «Замкнуть и сгладить»-də bir neçə qövs olur (`fitCurve.js`, «Точность сглаживания»); DXF ixracı R12 (POLYLINE/VERTEX/SEQEND, CIRCLE, ellips qövslərlə) — kəsici dəzgahlar açır.
- **PR #19** (2026-11-15, canlıdadır):
  - Sınaq saytının nişanı (`siteStage.js`): favicon-da rəngli zolaq + `#N`, vərəqə adında `#N TEST`, başlıqda «Тест #N»; rəng sessiya adındakı emoji ilə eyni. Lokalda `DEV`.
  - Açıq konturlu DXF «Рисование»-də açılır (qövslər bulge ilə); «Замкнуть и сгладить» aləti (`drawCloseSmooth.js`).
- **PR #17** (2026-11-15, canlıdadır): «Форма из панелей (3D)» — «+ Фигура» menyusunda.
  - `src/lib/ribForm.js` (hesab, `three`-siz), `src/components/datasheet/RibFormDialog.jsx` (pəncərə + 3D önbaxış), testlər `tests/ribForm.test.mjs`.
  - İki ailə: paralel qabırğalar (skamya, dalğa, günbəz, şar çilçıraq, asma tavan; köndələn panellər yuvalarla, `fit` tolerantlığı) və halqa mərtəbələri (şar/disk, damla, günbəz, çəllək; oval `e`, burulma `tw`, bağlama deşikləri).
  - Hər panel vərəqdə ayrıca nömrələnmiş fiqur kimi düşür (`addRibFigures`, `packRibs` — sıra ilə vərəqlər üzrə). Detalda nömrə 7-seqmentli kəsiklə (`numberHoles`; köndələn panellər «b»+rəqəm). Halqalar soxulur: kiçik halqa böyüyün boş ortasına eyni mərkəzlə düşür (`packRibs` `nest`, zəncirvari); vərəq sayı xülasəsi pəncərədədir.
  - Yaradılan panellər dərhal seçilir. Mövcud «Деление» və şip-yuva alətləri (`DxfExportPanel`) bir neçə seçilmiş fiqura eyni anda tətbiq olunur: `updateSelectedExportState` (`SHARED_SPLIT_KEYS`), kəsik xətlərinin uzunluğu hər fiqurun ölçüsünə görə yenidən hesablanır (`adaptCutLines`); simmetrik bölmə köçürülmür. Soxulmuş halqalar bölünmür (hissələr üst-üstə düşür) — bölməzdən əvvəl soxmanı söndür.
  - AI: `rib_form` əməliyyatı (`cleanAction`/`describeAction`/`applyOne` + prompt «RIB FORMS»); effekt pəncərəni parametrlərlə açır.
  - Açıq qalanlar: ox ətrafında şaquli rəndəli formalar, asma deşiyi, detalda nömrə həkki, təlim videosu.
- **PR #16** (2026-11-14, canlıdadır): qeyd cədvəlinin «Столбец/Строка +/−» paneli cədvəl olanda həmişə görünür (seçilmiş xanadan, seçim yoxdursa sonuncu xanadan).
- **PR #15** (2026-11-13, canlıdadır):
  - Ölçü sahələrində hesablama (`2450+2450`, `(600-20)*2`): `src/lib/calc.js`, `CalcInput`, `calcFields.js`.
  - Vərəqələr: kitab daxilində sürükləməklə sıra, aktiv olmayanlar çərçivəli, rəngli bayraqcıq (`src/lib/sheetColors.js`, kitabda və faylda saxlanır). «Книги» siyahısında açıq kitab seçilir. Kitab silinəndə təsdiq və aşağıdakı vərəqələri bağlanır.
  - Qeyd cədvəli: sütun eni / sətir hündürlüyü dartmaqla, sütun/sətir əlavə və silmə (ölçülər `style` ilə saxlanır).
  - Saxlama həddi 450 KB → ~90 MB (`entity_chunks`), şəkillər vərəqdə 30 MB-dək, iş yerinin şəkilləri IndexedDB-də (`imageStash.js`).
- **PR #14** (2026-11-13, canlıdadır): «Экспорт» menyusunda başqa rejimin formatı klik olunur — «Файл книги» özü «Вся книга»-ya, DXF/PLT «Текущий лист»-ə keçirir (`ExportMenu.jsx`).
- **PR #13** (2026-11-13, canlıdadır): kitab faylı — «Экспорт» → «Вся книга» → «Файл книги» (`Ad.dxfbook.json`, `src/lib/bookFile.js`); «Импорт» onu ayrıca kitab kimi açır, avtomatik saxlama «Книги»-yə yazır. Sınaq → canlı kitab köçürmək üçün (məs. «polarus»).
- **PR #12** (2026-11-12, canlıdadır):
  - Hazır şablonlar yalnız DXF kimi (`src/lib/dxfTemplates.js`; istifadəçi şablonları `DxfTemplate` entity-si); klik şablonu vərəqə boş yerə qoyur. İdxal → «Сохранить в шаблоны» (yalnız bir obyektli DXF; DWG — DXF-ə çevirmək tövsiyəsi, GPL kitabxanası qoşulmayıb). «Змейка» şablonu düzəldi.
  - Düzəliş: brauzer .dxf/.dwg-ni `image/vnd.*` verirdi, idxal onları şəkil sayırdı.
  - Şəkil-altlıqlar: bir vərəqdə bir neçə şəkil, Ctrl+V ilə yapışdırmaq, dəyişmədən yüklənir (300 KB-dan böyük — WebP/JPEG-ə kiçildilir, `src/lib/pictureFile.js`), «Прозрачность, %». İş müstəvisi və şəkillər ayrıca arxa təbəqədədir (`backScene`) — fiqurlar və xətlər həmişə üstdə.
  - İş müstəvisinin ölçüsü siyahıdan, işarə — susmaya görə (`src/lib/planeSizes.js`, `WorkPlaneSize.jsx`).
  - Fiqur menyusu (`src/lib/startShapes.js`): 8 fiqur (kvadrat/yumru künclü/çərçivə — bir «Düzbucaqlı», halqa — doldurulmamış dairə; yumurta, ziqzaq, ilan əlavə), ölçü pəncərəsində «Залить» (W) və «Скруглить углы» (radius); «+ Фигура» eyni menyunu açır.
  - Sağ klik menyusu (Kopyala / Kəs / Yapışdır) və Ctrl+C/X/V — fiqurları və rəsm obyektlərini başqa vərəqə köçürmək (`CanvasContextMenu.jsx`). Modeldə bir neçə fiqur: Ctrl+klik, çərçivə, birlikdə dartmaq, Delete, rəng.
  - Hər əməl avtomatik saxlanır: açıq iş brauzerdə (`dxf.workspace.v1`, yenidən açılanda bərpa), dəyişmiş kitab ~2,5 s sonra «Kitablar»-a (yeni kitab öz adı ilə); başlıqda vəziyyət.
  - 3D-də parlaq rənglər (işıqlandırma, susmaya görə #3b82f6, palitra `src/lib/figureColors.js`); boş içli fiqur yalnız materialından tutulur; qeyddə şrift ölçüsü; vərəq adı iki kliklə etibarlı + qələm.
  - `scripts/sinaq-yoxlama.cjs`: DXF şablon, avtomatik saxlama addımları; yoxlamanın kitabları silinir.
- **PR #11** (2026-11-12, canlıdadır):
  - Deşiklər bir blokda (`HoleSettings.jsx`): «Вдоль контура» və «У линий реза» (əvvəlki optimallaşdırma). `optimizePieceHoles` düzəldildi: iki kəsiyin küncündə tək deşik, üst-üstə düşən deşik yoxdur, 0 dəyəri qəbul olunur, papa-mamadan sonra kənara çıxan deşiklər silinir. DXF görünüşlərində deşiklər və yumru künclər görünür.
  - «Экспорт» menyusu (`ExportMenu.jsx`): cari vərəq / bütün kitab, formatlar işarə ilə (DXF, PLT, PDF, Excel), seçim yadda qalır. Kitab PDF (hər vərəqə səhifə) və Excel (xülasə + hər vərəqə vərəq) — `src/lib/exportBook.js` (`xlsx`). PDF-də yumru künclər və ölçü yazıları düzəldi.
  - Vərəqdə qeydlər («Примечание»): dartılan, ölçüsü dəyişən mətn sahəsi, Excel-dən cədvəl yapışdırmaq (`SheetNotes.jsx`, `src/lib/sheetNotes.js`); vərəqlə saxlanır, PDF-ə və Excel-ə düşür.
  - Rəsm: bir neçə obyekt birlikdə sürüşür, Alt ilə surət, «Перемещение и копии» paneli (ΔX, ΔY, surət sayı; `MoveCopyPanel.jsx`, `moveObjects`/`copyObjectsWithStep`). Boş rəsmdə ilk obyekt yerində qalır (koordinatlar həmişə vərəqə görə).
  - Basılı təkər bütün rejimlərdə müstəvini sürüşdürür; xətkeş nişan kimi, «Сетка» sözü yoxdur (mm/sm söndürüləndə tor yoxdur).
  - `scripts/sinaq-yoxlama.cjs`: qeyd + cədvəl və kitabın PDF/Excel ixracı addımları.
- **PR #10** (2026-11-12, canlıdadır):
  - Vərəqlər iki səviyyədə: yuxarıda kitablar, altında kitabın vərəqləri; «Новый» aktiv kitabda yeni vərəq açır; vərəqləri kitablar arasında sürükləmək. «Сохранить» cari kitabı bütün vərəqləri ilə saxlayır (ad təklif edir); kitabın adı ilə şablonun adı əlaqəlidir.
  - Kitabxana bloku yalnız kitablardır; sağ panel blokları yığılır, adları dəyişir, gizlədilir, silinir (hazır şablonlar üçün `Preset` entity-si, `src/components/datasheet/library/`, `use-hidden-items`). Radix ScrollArea `display: table` daşması düzəldildi (`scroll-area.jsx`).
  - Sağ panelin eni də dartmaqla dəyişir (`dxf.rightPanelWidth`, iki klik — əvvəlki en).
  - Geri al / irəli al bütün rejimlərdə (Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y). Maketin yumrulanmış küncləri rəsmə qövs kimi keçir.
  - Rəsm: «Miqyas» aləti, alətlərin adları, «Смещение» düzəlişləri (qövslər, açıq sınıq xətt, rəqəmlə daxiletmə).
  - Qövs aləti CAD qaydası ilə: başlanğıc → qövs üzərində nöqtə → son. Qövslər ən azı 16 parçaya, sapma ≤ 0,05 mm olacaq qədər bölünür (`arcSteps`, `src/lib/contourArcs.js`).
  - Şəkil altlıq kimi idxal («Импорт»): miqyas, gizlətmə, şəffaflıq, iki nöqtə ilə miqyas, bərkitmə, şəkil üzrə AI sualı (`src/lib/bgImage.js`, `BackgroundImagePanel.jsx`; vərəqdə 350 KB-dək saxlanır).
  - AI: tətbiq olunmayan cavabdan sonra çat ilişmir; tarixçədə cavabın taleyi (`status`: applied/undone/failed/not_applied) modelə gedir; obyekt nömrələri yalnız cari rəsmdən.
  - `scripts/sinaq-yoxlama.cjs` yeni axına uyğunlaşdırıldı (şəkil idxalı addımı da var).
- **PR #8** (2026-11-11, canlıdadır):
  - «Haradan başlamaq» bloku: köhnə şablonlar əvəzinə 9 fiqur (`src/components/datasheet/StartShapes.jsx`) — üçbucaq, kvadrat, düzbucaqlı, yumru künclü, dairə, halqa, ellips, çoxbucaqlı, çərçivə. Seçəndə ölçülər soruşulur (Enter — növbəti sahə). «Konturun eni (W)» > 0 — içəriyə kant (`filled:false, width_mm`), W = 0 — bütöv fiqur.
  - Rəsm alətləri seçiləndə yuxarıda ipucu və qısa video (`src/components/datasheet/ToolHint.jsx`, `public/hints/*.webm`). Videolar `scripts/hint-videos.cjs` ilə yazılır (lokal sayt + ffmpeg).
- **PR #7** (2026-11-11, canlıdadır): rəsm rejimi CAD səviyyəsinə yaxınlaşdırıldı.
  - Alətlər dartmaqla: düzbucaqlı, dairə, ellips, çoxbucaqlı, 3 nöqtəli qövs (`src/lib/drawShapes.js`); dartdıqdan sonra ölçü sahələri (Enter — növbəti). Sadə klik heç nə yaratmır.
  - Ölçü redaktəsi istənilən rəsmdə: «Ölçüləri göstər» yazısına və ya sol paneldə dəyərə klik (tərəf, bucaq, radius, diametr). Bucaqlar/radiuslar yazılarda.
  - Fırlatma markeri + bucaq sahəsi, əyilmə tutacaqları, künclərin yumrulanması, Delete ilə silmə, çərçivə ilə seçim.
  - Ağıllı bələdçilər (Ctrl — söndür), «Düzləndirmə» paneli (düzləndir, payla, düzəlt) — `src/lib/drawAlign.js`.
  - Trim kəsişmələrdə, «Modelə tətbiq et» (`src/lib/drawToModel.js`), tor sm/mm və xətkeş iş müstəvisində.
  - AI: rəsmdə `draw_*` əməliyyatları (`src/lib/aiDraw.js`), «+» ilə şəkil/PDF/CAD əlavələri və Ctrl+V (`src/lib/aiAttachments.js`, `pdfjs-dist`), qaralamanın davamı ilə düzəliş, ölçülərin mənasını soruşmaq. Kimi K3.1 şəkilləri qəbul edir (istifadəçi yoxlayıb).
  - Dil seçimi AZ/RU başlıqda və giriş səhifəsində (`dxf_lang` cookie).
  - `fitArcs`: düz tərəflər qövsə qarışmır (skruglənmiş düzbucaqlı DXF-dən dəqiq).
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
