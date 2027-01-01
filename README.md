# SENada Backend API

Backend untuk aplikasi mobile SENada. Dibangun dengan Node.js, Express, dan MySQL.

## Kebutuhan Sistem
- Node.js (v14 atau lebih baru)
- MySQL (XAMPP/Laragon)

## Cara Setup

1. **Database:**
   - Buka XAMPP/Laragon dan jalankan MySQL.
   - Buat database baru bernama `senada` (`CREATE DATABASE senada;`).
   - Impor file `../database/schema.sql` ke dalam database `senada`.
   - Impor file `../database/seed.sql` ke dalam database `senada`.

2. **Environment Variables:**
   - Masuk ke folder `backend/`.
   - Copy file `.env.example` menjadi `.env`.
   - Sesuaikan konfigurasi (khususnya username/password DB Anda).

3. **Install Dependencies:**
   ```bash
   npm install
   ```

4. **Jalankan Seeder Node.js:**
   Skrip ini akan membuat akun admin dan user dengan password hash yang aman.
   ```bash
   node scripts/seed.js
   ```

5. **Jalankan Server:**
   ```bash
   npm start
   ```
   Untuk mode development (auto-reload):
   ```bash
   npm run dev
   ```

Server akan berjalan di `http://localhost:3000`. Jika menggunakan emulator Android, gunakan IP `10.0.2.2` sebagai pengganti `localhost` di Flutter Anda.

## Pengujian API
Anda dapat menguji semua endpoint menggunakan ekstensi **REST Client** di VS Code.
Buka file `api-tests.http` dan jalankan *request* secara berurutan. Pastikan Anda melakukan Login dan menyalin Token ke variabel environment di bagian atas file.
