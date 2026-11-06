# Ofis kompüterində işlətmə (Windows)

Tətbiq statik saytdır. `EcolifeDxf` xidməti `dist\` qovluğunu `8081` portunda verir. `serve.mjs` serveri (`app.mjs`) işə salır və dayananda yenidən qaldırır.

```
Ofis kompüterləri ──LAN──► http://<IP>:8081 ── EcolifeDxf (Node, deploy\windows\serve.mjs)
```

## Quraşdırma (bir dəfə)

Tələb olunur: Git, GitHub CLI (`gh auth login`, `ecolifehub` hesabı), Node.js, NSSM.
PowerShell-i **Run as Administrator** ilə açın:

```powershell
powershell -ExecutionPolicy Bypass -File "C:\Ecolife Github\dxf-constructor-main\deploy\windows\install.ps1"
```

Skript kodu `C:\DxfConstructor`-a çəkir, build edir, xidməti qurur və portu yalnız lokal alt şəbəkə üçün açır.

## İstifadəçilər

Hesablar `C:\DxfConstructor\data\users.txt` faylındadır. Hər sətir bir hesabdır:

```
istifadəçi:şifrə:admin
```

Rol `admin` və ya `user` ola bilər. Fayl yadda saxlanan kimi qüvvəyə minir. Şifrəni dəyişəndə və ya sətri siləndə həmin istifadəçi sistemdən çıxarılır. Eyni ünvandan 5 səhv cəhddən sonra hesab 15 dəqiqə bağlanır.

## Yeniləmə

```powershell
powershell -ExecutionPolicy Bypass -File C:\DxfConstructor\deploy\windows\update.ps1
```

Yeni versiya cavab verməsə əvvəlki versiya avtomatik qaytarılır. Xidmət ilişsə:

```powershell
powershell -ExecutionPolicy Bypass -File C:\DxfConstructor\deploy\windows\restart.ps1
```

## Məhdudiyyətlər

- **Məlumat brauzerdə saxlanılır** (`localStorage`). Hər kompüterin və brauzerin öz məlumatı olur, işçilər arasında paylaşılmır.
- **Ünvan dəyişəndə məlumat görünmür.** `localStorage` ünvana bağlıdır, ona görə domenə keçəndə köhnə ünvandakı məlumat yeni ünvanda olmayacaq.
- **Şifrələr açıq mətndədir.** `users.txt` sadəlik üçün şifrələnmir, oxumaq icazəsi yalnız administratorlara, xidmətə və quraşdıran istifadəçiyə verilir. Bu fayldakı şifrəni başqa yerdə işlətməyin.
