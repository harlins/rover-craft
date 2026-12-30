# Rover Craft

Game 3D di browser: rakit rover dari bata, sambungkan sensor ke mesin lewat logic board, lalu biarkan ia menyetir sendiri. Kamu tidak pernah memegang kemudi. Terinspirasi *MindRover: The Europa Project* (1999).

**Main:** https://harlins.github.io/rover-craft/

![Balapan di Lapangan Oval](docs/race.png)
![Logic board](docs/board.png)
![Pertempuran di Gang Bata](docs/battle.png)

Bisa dipasang sebagai aplikasi lewat tombol **Install game** di menu, dan tetap jalan tanpa internet. Versi baru terpasang sendiri: game memeriksanya saat dibuka, saat kamu kembali ke game, saat pindah layar, dan tiap 30 menit, lalu memuat ulang hanya di menu atau daftar mission.

## Cara main

**Build Craft** menawarkan **Rover baru** yang kosong atau melanjutkan rover tersimpan. Merakit punya tiga langkah:

1. **Chassis.** Wheels, treads, hover, atau thruster, masing-masing dalam tiga ukuran. Ukuran menentukan jumlah stud, berat, dan batas muatan. Lambungnya sedikit lebih besar dari papan stud, dan bagian itu ikut menabrak dinding.
2. **Komponen.** Pasang penggerak, sensor, dan senjata di stud, seperti Lego. Klik untuk memasang, geser untuk memindahkan, `R` memutar, `Delete` melepas. Di laptop, library, papan stud, dan model 3D tampil berdampingan.
3. **Wiring.** Tarik kabel dari output (kanan box) ke input (kiri box). Kabel boleh dijatuhkan ke badan box, lalu pilih input-nya.

**Mission** berisi pilihan tipe, lalu map:

| Tipe | Tujuan | Map |
| --- | --- | --- |
| Race | Selesaikan 2 lap secepat mungkin | Lapangan Oval, Tanjung Pasir, Kelok Gurun, Gudang Bata, Puncak Salju |
| Rem di Garis | Lewati garis finish, lalu berhenti total sebelum menyentuh batas | Garis Pertama, Dermaga, Bibir Tebing |
| Tempur | Jadi rover terakhir yang bertahan dalam 90 detik | Alun-Alun, Benteng Gurun, Gang Bata |

Di lintasan ada tiga cara main: **time trial** (sendirian mengejar rekor), **gantian**, atau **bareng** (rover tembus pandang dan tidak bertabrakan), dua yang terakhir melawan 1 sampai 3 bot. Tempur selalu melawan 1 sampai 3 bot. **Practice** tidak ada batas waktu, dan logic board bisa diubah sambil rover jalan. Top 10 tiap map, semua rover, dan namanya tersimpan di `localStorage` browser.

### Tempur

Di arena, rover padat dan bisa saling dorong. Titik start dan arah hadap awalnya diacak tiap pertempuran, jadi rover harus mencari musuhnya dulu. HP tergantung ukuran chassis: 240, 320, atau 380. Semua senjata memakai satu energi (maksimal 100, terisi 14 per detik), jadi menembak tanpa melihat musuh membuang tenaga.

| Senjata | Stud | Sifat |
| --- | --- | --- |
| Laser | 1×1 | Menara 360°, langsung kena, sampai 30 m |
| Flamethrower | 1×2 | Damage terbesar, hanya 7 m ke depan |
| Missile | 2×2 | Mengejar musuh di depannya lalu meledak |

Kalau waktu habis, yang selamat diurutkan menurut damage. Skor = damage + 50 per musuh yang dihancurkan; pemenang mendapat tambahan sisa HP (%) dan sisa detik. Top 10 arena memakai skor ini. Practice tanpa lawan memakai dua sasaran yang tidak menembak, dan rover yang hancur muncul lagi.

Tombol saat balapan: `Spasi` jeda, `C` ganti kamera, `R` ulang (practice), `M` suara mati/nyala.

### Berbagi dan cadangan

Di **Simpanan**, tombol **Bagikan** membuat link atau kode yang berisi seluruh rover. Yang membukanya mendapat salinan; isi rover ada di belakang tanda `#`, jadi tidak pernah terkirim ke server. **Unduh cadangan** menyimpan semua rover dan rekor ke satu file, dan **Pulihkan dari file** menambahkannya kembali tanpa menimpa rover yang ada.

### Suara

Tiap rover punya suara mesin sendiri: wheels meraung dan berganti gigi, treads berderak, hover berdesing seperti kipas, dan thruster menderu seperti jet. Ukuran chassis, jumlah dan tenaga mesin, serta rover itu sendiri mengubah nadanya. Ban berdecit saat rover ngesot, dan suara rover lain mengecil menurut jarak. Coba **Dengar mesinnya** di langkah Chassis. Volume musik dan efek diatur lewat tombol **Suara** di menu atau saat balapan.

## Logic board

Semua kabel membawa angka. Port **event** (kotak kuning) menyala kalau nilainya di atas 0. Port **angka** (bulat biru) membawa nilai apa adanya.

- Input tanpa kabel memakai angka yang tertulis di sebelahnya. Jadi engine langsung 100% tanpa kabel.
- Beberapa kabel ke satu input dijumlahkan. Untuk event artinya "salah satu".
- Setiap kolom angka bisa dibaca dari **variabel** A sampai H lewat dropdown di sebelahnya. Isi variabelnya dengan box *Variabel*.
- Prioritas penggerak: Rem, Mundur, Gas penuh, lalu Power. Prioritas setir: Kiri/Kanan, Lurus, lalu Arah.

Contoh tempur paling kecil: `Radar → Musuh` ke `Laser → Tembak`, dan `Radar → Sudut musuh` ke `Laser → Arah`.

Contoh balap paling kecil: `Proximity -45° → Dinding` ke `Steering → Ke kanan`, dan `Proximity 45°` ke `Ke kiri`. Angle 0° menghadap depan, minus ke kiri, plus ke kanan.

| Sensor | Output |
| --- | --- |
| Proximity | Dinding, Kosong, Finish, dan jaraknya; juga Rover lain. Range (1 sampai 20 m) juga input, jadi bisa berubah saat jalan |
| Sonar | Harus di-ping. Gema dinding dan finish datang terpisah sesuai jarak |
| Line tracker | Geseran terhadap garis tengah |
| Finish sensor | Lewat garis (sesaat) dan Sudah finish (menetap) |
| Bearing | Searah, Terbalik, dan sudut koreksi |
| Radar | Musuh, Kosong, sudut, dan jaraknya. Arah piringan dan laju putarnya adalah input. Makin lebar makin pendek jangkauannya, dan bata menghalangi |
| Damage sensor | Kena tembak, HP, dan energi |
| Roller | Kena dinding dan Lepas. Roda samping yang menyusuri dinding; di atas 10 m/s ia mengerem, jadi sensor tetap lebih cepat |
| Bumper, Speedometer, Gyro | Tabrakan; kecepatan dan ngesot; arah hadap dan laju putar |

Box logika: Timer, Delay, Tahan; Angka, Tambah, Kurang, Kali, Bagi, Terkecil, Terbesar, Absolut, Batas, Random; Banding, Dan, Atau, Bukan, Pilih, Saklar, Variabel, Memori, Counter.

## Pengembangan

Butuh Node 22 ke atas.

```bash
npm install
npm run dev      # server lokal
npm test         # simulasi, logic, pertempuran, dan semua bot di semua map
npm run build    # typecheck lalu build ke dist/
```

| Folder | Isi |
| --- | --- |
| `src/sim` | Simulasi murni tanpa DOM: katalog komponen, logic runtime, fisika 60 Hz, lintasan, bot |
| `src/render` | Three.js: rover, lintasan, kamera |
| `src/game` | Penyimpanan, undo, rekor, alur balapan |
| `src/audio` | Musik, mesin, dan efek, semuanya disintesis dengan Web Audio tanpa file suara |
| `src/ui` | Layar Preact, termasuk logic board |

Simulasi deterministik untuk seed yang sama. Itu sebabnya bot bisa dites tanpa browser, dan "Lewati giliran" memberi hasil yang sama dengan menonton sampai selesai.

- **Komponen atau box baru:** tambah satu entri di `src/sim/catalog.ts`. Komponen juga butuh model di `src/render/parts3d.ts`.
- **Bentuk chassis:** lambung, roda, dan rantai ada di `src/render/hull.ts`. Ukuran tabrakannya di `HULL` dalam `src/sim/catalog.ts`.
- **Senjata baru:** entri komponen dengan `weapon`, lalu perilakunya di `src/sim/battle.ts`.
- **Kode rover:** format dan pemeriksaannya di `src/game/share.ts`. Data dari luar dibangun ulang dari nilai yang dikenal dan harus lolos aturan rakit yang sama. Kalau formatnya berubah, pakai awalan baru (`R2.`) dan tetap baca yang lama.
- **Suara baru:** efek ada di `src/audio/sfx.ts`, warna suara mesin di `engine.ts`, dan lagu ditulis sebagai data di `music.ts`. `racesound.ts` menentukan kapan efek berbunyi.
- **Arena baru:** tambah garis luar, bata, dan titik start di `ARENAS` (`src/sim/track.ts`).
- **Map baru:** tambah titik lintasan di `TRACKS` (`src/sim/track.ts`). Tes otomatis memeriksa dinding dan memastikan bot bisa menyelesaikannya.

PWA: `public/manifest.webmanifest` dan `src/sw.js`. Pembaruan otomatis ada di `src/game/update.ts`. Ikonnya dirender dari model 3D game lewat `/tools/icon.html` di server lokal; klik gambarnya untuk mengunduh, lalu simpan ke `public/`. Beri nama file baru kalau ikonnya berubah, karena Android menyimpan ikon menurut alamatnya. Daftar file offline diisi otomatis saat `npm run build`; service worker tidak aktif di `npm run dev`.

Push ke `main` menjalankan tes lalu men-deploy ke GitHub Pages (`.github/workflows/deploy.yml`).
