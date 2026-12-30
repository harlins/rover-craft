# Changelog

Format mengikuti [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- Bagikan rover lewat link atau kode, serta cadangkan dan pulihkan semua rover dan rekor lewat file.
- Build Craft menanyakan mau membuat rover baru atau melanjutkan yang tersimpan. Rover baru juga ada di langkah Chassis.
- Build Craft tiga langkah: chassis (4 tipe, 3 ukuran), pemasangan komponen di stud, dan logic board.
- Sensor proximity, sonar, line tracker, finish, bearing, bumper, speedometer, dan gyro.
- Box waktu, hitung, dan logika, termasuk variabel yang bisa dibaca dari kolom angka mana pun.
- Mission Race (5 map) dan Rem di Garis (3 map) melawan 1 sampai 3 bot, plus Practice dengan board yang bisa diubah saat jalan.
- Fisika ngesot dengan bekas ban dan asap.
- Mission Tempur: 3 arena, 4 bot petarung, radar yang bisa diputar, damage sensor, serta laser, flamethrower, dan missile yang berbagi energi. Skor masuk Top 10 arena.
- Proximity sensor mengenali rover lain.
- Komponen Roller: roda samping yang menggelinding di dinding dan memberi event. Sepasang di depan membuat wheels bisa jalan tanpa steering wheel.
- Time trial: main sendirian di Race dan Rem di Garis, dengan rekor map sebagai target.
- Suara: musik untuk bengkel, balapan, dan pertempuran; suara mesin tiap rover; decit ban, benturan, laser, flamethrower, missile, dan ledakan. Volume musik dan efek bisa diatur.
- Pembaruan otomatis: versi baru diperiksa berkala dan dipasang saat pemain berada di menu atau daftar mission, tidak pernah di tengah balapan atau saat merakit.
- PWA: tombol Install game di menu, dan game bisa dimainkan offline.
- Top 10 per map dan rover tersimpan di browser.

### Changed

- Tempur: posisi dan arah hadap awal diacak. HP per ukuran jadi 240, 320, dan 380 (sebelumnya 200, 300, 420), dan flamethrower lebih kuat (40 per detik, sebelumnya 32).
- Bot petarung diseimbangkan: radar Naga berputar mencari musuh, Kumbang memakai dua laser, dan semuanya bisa keluar dari pojok arena.
- Ikon aplikasi baru, dirender dari model 3D rover.
- Tulisan "Ngesot!" di layar balapan diganti suara decit ban.
- Proximity sensor memakai satu Range dalam meter, pengganti Min dan Max. Rover lama disesuaikan otomatis: Max jadi Range, dan kabel ke Min dilepas.
- Arah sensor ditulis sebagai angle bertanda: minus ke kiri, plus ke kanan.
- Langkah Komponen di laptop menampilkan library, papan stud, dan model 3D berdampingan.
- Rover pertama kosong, tanpa komponen bawaan.
- Rover digambar ulang: lambung bervolume dengan hidung, kaca kokpit, dan garis cat; ban, rantai, skirt, dan ski sebanding dengan badannya.
- Batas tabrakan mengikuti bentuk lambung, jadi rover sedikit lebih panjang dan lebar. Zona berhenti di Rem di Garis ditambah 2 m supaya rover lama tetap punya ruang.
