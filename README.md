# Rover Craft

Game 3D di browser: rakit rover dari bata, sambungkan sensor ke mesin lewat logic board, lalu biarkan ia menyetir sendiri. Kamu tidak pernah memegang kemudi. Terinspirasi *MindRover: The Europa Project* (1999).

**Main:** https://harlins.github.io/rover-craft/

![Balapan di Lapangan Oval](docs/race.png)
![Logic board](docs/board.png)

## Cara main

**Build Craft** punya tiga langkah:

1. **Chassis.** Wheels, treads, hover, atau thruster, masing-masing dalam tiga ukuran. Ukuran menentukan jumlah stud, berat, dan batas muatan.
2. **Komponen.** Pasang penggerak dan sensor di stud, seperti Lego. Klik untuk memasang, geser untuk memindahkan, `R` memutar, `Delete` melepas.
3. **Wiring.** Tarik kabel dari output (kanan box) ke input (kiri box). Kabel boleh dijatuhkan ke badan box, lalu pilih input-nya.

**Mission** berisi pilihan tipe, lalu map:

| Tipe | Tujuan | Map |
| --- | --- | --- |
| Race | Selesaikan 2 lap secepat mungkin | Lapangan Oval, Tanjung Pasir, Kelok Gurun, Gudang Bata, Puncak Salju |
| Rem di Garis | Lewati garis finis, lalu berhenti total sebelum menyentuh batas | Garis Pertama, Dermaga, Bibir Tebing |
| Tempur | Belum tersedia | |

Lawan 1 sampai 3 bot, **gantian** atau **bareng** (rover tembus pandang dan tidak bertabrakan). **Practice** tidak ada batas waktu, dan logic board bisa diubah sambil rover jalan. Top 10 tiap map, semua rover, dan namanya tersimpan di `localStorage` browser.

Tombol saat balapan: `Spasi` jeda, `C` ganti kamera, `R` ulang (practice).

## Logic board

Semua kabel membawa angka. Port **event** (kotak kuning) menyala kalau nilainya di atas 0. Port **angka** (bulat biru) membawa nilai apa adanya.

- Input tanpa kabel memakai angka yang tertulis di sebelahnya. Jadi engine langsung 100% tanpa kabel.
- Beberapa kabel ke satu input dijumlahkan. Untuk event artinya "salah satu".
- Setiap kolom angka bisa dibaca dari **variabel** A sampai H lewat dropdown di sebelahnya. Isi variabelnya dengan box *Variabel*.
- Prioritas penggerak: Rem, Mundur, Gas penuh, lalu Power. Prioritas setir: Kiri/Kanan, Lurus, lalu Arah.

Contoh paling kecil: `Proximity 45° kiri → Dinding` ke `Steering → Ke kanan`, dan sebaliknya.

| Sensor | Output |
| --- | --- |
| Proximity | Dinding, Kosong, Finis, dan jaraknya. Min dan Max juga input, jadi jangkauan bisa berubah saat jalan |
| Sonar | Harus di-ping. Gema dinding dan finis datang terpisah sesuai jarak |
| Line tracker | Geseran terhadap garis tengah |
| Finish sensor | Lewat garis (sesaat) dan Sudah finis (menetap) |
| Bearing | Searah, Terbalik, dan sudut koreksi |
| Bumper, Speedometer, Gyro | Tabrakan; kecepatan dan ngesot; arah hadap dan laju putar |

Box logika: Timer, Delay, Tahan; Angka, Tambah, Kurang, Kali, Bagi, Terkecil, Terbesar, Absolut, Batas, Random; Banding, Dan, Atau, Bukan, Pilih, Saklar, Variabel, Memori, Counter.

## Pengembangan

Butuh Node 22 ke atas.

```bash
npm install
npm run dev      # server lokal
npm test         # simulasi, logic, dan semua bot di semua map
npm run build    # typecheck lalu build ke dist/
```

| Folder | Isi |
| --- | --- |
| `src/sim` | Simulasi murni tanpa DOM: katalog komponen, logic runtime, fisika 60 Hz, lintasan, bot |
| `src/render` | Three.js: rover, lintasan, kamera |
| `src/game` | Penyimpanan, undo, rekor, alur balapan |
| `src/ui` | Layar Preact, termasuk logic board |

Simulasi deterministik untuk seed yang sama. Itu sebabnya bot bisa dites tanpa browser, dan "Lewati giliran" memberi hasil yang sama dengan menonton sampai selesai.

- **Komponen atau box baru:** tambah satu entri di `src/sim/catalog.ts`. Komponen juga butuh model di `src/render/parts3d.ts`.
- **Map baru:** tambah titik lintasan di `TRACKS` (`src/sim/track.ts`). Tes otomatis memeriksa dinding dan memastikan bot bisa menyelesaikannya.

Push ke `main` menjalankan tes lalu men-deploy ke GitHub Pages (`.github/workflows/deploy.yml`).
