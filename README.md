# BDY CRM — Go + React (Vite) Kurumsal CRM & Ofis Paneli

Vercel uyumlu, Go backend + hafif React/TypeScript frontend mimarisiyle hazırlanmış kurumsal CRM, dinamik veritabanı tablosu, açık kaynak ofis stüdyosu ve ZIP sıkıştırmalı dosya portalı.

## Yerel Çalıştırma

İki terminalde başlatın:

```powershell
# 1) Go Backend (http://127.0.0.1:8080)
npm run dev:api

# 2) Frontend (http://localhost:5173)
npm run dev
```

Gizli bilgiler (`.env` dosyası) `.gitignore` içindedir, GitHub'a kesinlikle gönderilmez.

## Vercel Yayın & Veritabanı (Neon Postgres + Blob)

1. Vercel projesinde **Storage → Neon Postgres** ekleyin (`DATABASE_URL` otomatik tanımlanır).
2. İsteğe bağlı: **Storage → Blob** ekleyin (`BLOB_READ_WRITE_TOKEN` tanımlandığında Portal ZIP dosyalarını Vercel Blob'a kaydeder; tanımlı değilse Postgres `portal_file_blobs` tablosunu kullanır).
3. **Settings → Environment Variables** altına `.env.example` içindeki `JWT_SECRET`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `APP_ORIGIN` değişkenlerini ekleyin.
4. `vercel.json`, `/api/*` isteklerini Go Serverless Function (`api/index.go`) üzerinden, kalan rotaları SPA (`dist/index.html`) üzerinden yayınlar.