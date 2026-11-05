# Ofis kompüterində işlətmə (Windows)

Tətbiq statik saytdır. `EcolifeDxf` xidməti `dist\` qovluğunu `8081` portunda verir.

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

## Yeniləmə

```powershell
powershell -ExecutionPolicy Bypass -File C:\DxfConstructor\deploy\windows\update.ps1
```

Yeni versiya cavab verməsə əvvəlki versiya avtomatik qaytarılır.

## Məhdudiyyətlər

- **Məlumat brauzerdə saxlanılır** (`localStorage`). Hər kompüterin və brauzerin öz məlumatı olur, işçilər arasında paylaşılmır.
- **Ünvan dəyişəndə məlumat görünmür.** `localStorage` ünvana bağlıdır, ona görə domenə keçəndə köhnə ünvandakı məlumat yeni ünvanda olmayacaq.
- **Faktiki giriş qorunması yoxdur.** Yeni brauzer saytı açan kimi avtomatik Admin kimi daxil olur (`src/api/localClient.js`), admin parolu isə build-ə daxil olur. Bu səbəbdən sayt internetə açılmazdan əvvəl server tərəfi giriş qurulmalıdır.
