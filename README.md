# LightSpec DXF Constructor

İşıqlandırma sistemləri və alüminium profillər üçün CAD/DXF konstruktor və 3D vizuallaşdırma tətbiqi.

## Xüsusiyyətlər

- **3D Model İzləyicisi:** Three.js əsaslı 3D profil və kəsim vizuallaşdırması
- **DXF / PLT İxracı:** Dəqiq parametrlərlə DXF və PLT fayllarının generasiyası və yüklənməsi
- **Ölçü Çertyojları (PDF):** Ölçüləri əks etdirən texniki pasport PDF sənədlərinin hazırlanması
- **Kontur Çəkmə və Redaktə:** 2D həndəsi fiqurlar, xətlər, kəsiklər və kontur idarəetməsi
- **Avto-Nest (Auto-Nest):** Fiqurların material lövhəsi üzərində optimal yerləşdirilməsi
- **İstifadəçi Sistemi:** İnzibatçı və dizayner rolları, istifadəçi idarəetmə paneli (`/users`)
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

3. Brauzerdə açın: `http://localhost:5173/`

## Giriş Məlumatları

- **Defolt Admin:** `admin@ecolife.az` / `admin`
- Və ya giriş səhifəsində **"Sürətli Giriş (Admin Rejimi)"** düyməsindən istifadə edə bilərsiniz.

## Layihənin Yığılması (Production Build)

```bash
npm run build
```
Yığılmış fayllar `./dist` qovluğunda yerləşir.

## Ofis kompüterində işlətmə

Windows xidməti kimi quraşdırma və yeniləmə: [deploy/windows/README.md](deploy/windows/README.md).
