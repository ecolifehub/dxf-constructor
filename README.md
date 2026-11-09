# LightSpec DXF Constructor

İşıqlandırma sistemləri və alüminium profillər üçün CAD/DXF konstruktor və 3D vizuallaşdırma tətbiqi.

## Xüsusiyyətlər

- **3D Model İzləyicisi:** Three.js əsaslı 3D profil və kəsim vizuallaşdırması
- **DXF / PLT İxracı:** Dəqiq parametrlərlə DXF və PLT fayllarının generasiyası və yüklənməsi
- **Ölçü Çertyojları (PDF):** Ölçüləri əks etdirən texniki pasport PDF sənədlərinin hazırlanması
- **Kontur Çəkmə və Redaktə:** 2D həndəsi fiqurlar, xətlər, kəsiklər və kontur idarəetməsi
- **Avto-Nest (Auto-Nest):** Fiqurların material lövhəsi üzərində optimal yerləşdirilməsi
- **Giriş:** Hesablar Worker-in `DXF_USERS` secret-ində (lokalda `data/users.txt`) saxlanılır, girişsiz tətbiq açılmır
- **Offline / Lokal Yaddaş:** Şablonlar, maketlər və istifadəçi məlumatları `localStorage` vasitəsilə saxlanılır

## Quraşdırma və İşə Salma

1. Asılılıqları quraşdırın:
```bash
npm install
```

2. İnkişaf serverini işə salın:
```bash
npm run dev
```

3. Brauzerdə açın: `http://localhost:5173/dxf/`

## Giriş Məlumatları

Lokal inkişaf serveri (`npm run dev`) ilk işə düşəndə `data/users.txt` faylını yaradır. Hesabı bu fayla yazın:

```
istifadəçi:şifrə:admin
```

Fayl git-ə düşmür. Dəyişiklik serveri yenidən başlatmadan qüvvəyə minir.

## AI Köməkçi

Lokal inkişaf serveri ilk işə düşəndə `data/ai.env` faylını yaradır. OpenAI-uyğun endpoint-i bu fayla yazın:

```
AI_BASE_URL=https://api.example.com/v1
AI_API_KEY=açar
AI_MODEL=model-adı
```

Açar yalnız serverdə qalır, brauzerə göndərilmir. Fayl git-ə düşmür və dəyişiklik dərhal qüvvəyə minir.

## Layihənin Yığılması (Production Build)

```bash
npm run build
```
Yığılmış fayllar `./dist` qovluğunda yerləşir.

## Cloudflare Worker

Sayt `ecolife.az/dxf` və `dxf.ecolife.az` ünvanlarında `ecolife-dxf` Worker-indən işləyir (`wrangler.jsonc`, `worker/`).

- Yeniləmə avtomatikdir (GitHub Actions, `.github/workflows/deploy.yml`): PR-da testlər və sınaq Worker-i (`ecolife-dxf-test`), `main`-ə merge olanda canlı sayt. GitHub repo secret-i lazımdır: `CLOUDFLARE_API_TOKEN`.
- Əl ilə: `npm run deploy`, sınaq üçün `npm run deploy:test`.
- Hesablar `DXF_USERS` secret-indədir, format `data\users.txt` ilə eynidir. Dəyişmək: `npx wrangler secret put DXF_USERS`.
- Digər secret-lər: `SESSION_SECRET`, `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`.
- Amazon Bedrock (məs. Kimi): `AI_BASE_URL=https://bedrock-runtime.<region>.amazonaws.com`, `AI_API_KEY` = Bedrock API açarı, `AI_MODEL` = Bedrock model ID-si. Server Converse API-ni özü seçir. Bedrock-un `/openai/v1` ünvanı verilsə, OpenAI-uyğun yol işlədilir; `AI_API_STYLE=openai|converse` ilə məcburi seçmək olar.
- E-poçt (istəyə bağlı): `RESEND_API_KEY` və `EMAIL_FROM` (məs. `Ecolife DXF <dxf@ecolife.az>`, domen Resend-də təsdiqlənməlidir). Qurulmayıbsa interfeys göndərişi bağlayır və bunu açıq yazır.
- Ortaq şablonlar: Worker-ə `DB` adlı D1 bazası bağlananda şablonlar, maketlər və e-poçt ünvanları serverdə saxlanılır (bütün işçilər üçün ortaq). Bağlanmayıbsa hər brauzer öz yaddaşından istifadə edir. Bazanı bağlayanda hər brauzerdəki köhnə şablonlar bir dəfə avtomatik serverə köçürülür.
- Səhv giriş və AI limitləri `LoginGuard` Durable Object-ində saxlanılır.
