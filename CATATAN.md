# Main sama Alin: catatan proyek

Game keluarga di TV, dikendalikan dengan HP. Ramah anak (Alin ikut main): gambar besar, tanpa membaca, tanpa nilai minus.
Dimulai 2026-12-01. Proyek terpisah dari myhome.

## Cara pakai

- **TV (di rumah, disarankan):** buka `https://main.fristious.my.id/tv`. Semua lalu lintas tetap di Wi-Fi rumah (tanpa Cloudflare), tetap HTTPS jadi sensor miring HP jalan. Alternatif dari mana saja: `https://fristious.my.id/main/tv` (lewat internet/Cloudflare, lebih lambat).
- **TV:** QR mengikuti alamat yang dibuka TV (dibedakan dari header Host, `joinBase()` di `server.js`). Lewat internet (`fristious.my.id/main/tv`), QR menunjuk `https://fristious.my.id/main/?r=KODE` (INTERNET_URL), jadi HP bisa ikut dari mana saja. Lewat rumah (`main.fristious.my.id/tv` atau `192.168.1.99:3090/tv`), QR menunjuk `https://main.fristious.my.id/?r=KODE` (PUBLIC_URL; HTTPS supaya sensor miring jalan). Muncul logo, kode ruang 4 huruf, dan QR.
- **HP:** pindai QR, atau buka `https://fristious.my.id/main/` lalu masukkan kode. Pilih hewan dan nama (tombol cepat: Alin, Papa, Mama, Tia, Uti, Akung).
- **Pilih game:** di lobi HP. Remote TV: tombol OK memulai game.
- **Batas:** maksimal 8 pemain per ruang, 20 ruang. Tidak perlu login myhome.
- **Alamat lokal:** `http://192.168.1.99:3090` (tanpa HTTPS, jadi sensor miring HP tidak jalan; otomatis pakai geser jari).

## Status (per 2026-12-01)

| Bagian | Status |
| --- | --- |
| Kerangka (ruang, pemain, QR, sambung ulang, logo, tema ceria) | Selesai, berjalan |
| Game 1: **Tebak Hewan** | Selesai, diuji di browser uji |
| Game 2: **Tangkap Buah** (miring HP / geser jari) | Selesai, diuji di browser uji |
| Game 3: **Kuis Pintar** (hitung ≤10 + huruf depan) | Selesai, diuji di browser uji |
| Game 4: **Balap Putri** (HP mendatar = setir, tombol sihir) | Selesai, diuji di browser uji (geser jari); sensor setir belum diuji di HP |
| Game 5: **Lempar Bola** (tarik & lepas di HP) | Selesai di versi uji (2026-12-02), diuji di browser headless; belum di HP/TV sungguhan, belum di versi utama |
| Game 6: **Tiup Gelembung** (mikrofon HP / tekan-tahan) | Selesai di versi uji (2026-12-02), diuji headless (mikrofon tiruan Chromium + mode tombol); belum di HP/TV sungguhan |
| Game 7: **Kebun Alin** (main bersama: benih + goyang HP) | Selesai di versi uji (2026-12-02), diuji headless (tekan-tahan, tanam otomatis, kebun penuh); goyang HP belum diuji di HP sungguhan |
| Game 8: **Ingat Kartu** (bergiliran, kartu berpasangan) | Selesai di versi uji (2026-12-02), diuji headless (2 pemain sampai semua pasangan ketemu); belum di HP/TV sungguhan |
| Game 9: **Joget Alin** (ketuk warna mengikuti musik) | Selesai di versi uji (2026-12-02), diuji headless (robot tepat waktu ±74% kena di 3 fps, ketukan asal tanpa hukuman, lagu selesai sendiri); belum di HP/TV sungguhan |
| Game 10: **Lukis Bersama** (menggambar dengan jari, galeri di TV) | Selesai di versi uji (2026-12-02), diuji headless (3 ronde, 2 pemain, HP dimuat ulang di tengah ronde); belum di HP/TV sungguhan |
| Game 11: **Patung Joget** (joget saat musik, diam saat berhenti; sensor gerak / tekan-tahan) | Selesai di versi uji (2026-12-03), diuji headless (2 pemain: tekan-tahan + HP tiruan yang terus bergoyang, 6 ronde, bintang tepat); kepekaan sensor belum diuji di HP sungguhan |
| Game 12: **Tebak Anomali** (deretan gambar sama, satu beda; tekan kotak warna yang sama posisinya di HP) | Selesai di versi uji (2026-12-03), diuji headless (2 pemain: benar + salah, 8 ronde, bintang tepat); pilihan game di HP kini 6 kolom supaya 12 game muat |
| Game 13: **Puzzle Bersama** (kerja sama: kepingan dibagi ke HP, seret ke papan) | Selesai di versi uji (2026-12-03), diuji headless (seret + tekan-tekan, salah 2x → bantuan, pemain terputus → kepingan pindah, 3 puzzle); pilihan game di HP kini 7 kolom |
| Game 14: **Tulis Huruf** (menebalkan huruf/angka dengan jari, tulisan semua tampil langsung di TV) | Selesai di versi uji (2026-12-03), diuji headless (2 pemain: telusur rapi + coretan asal, 6 ronde, bintang tepat); 31 bentuk huruf/angka dicek visual; belum dicoba jari anak sungguhan |
| Uji di HP sungguhan (ROG Phone 3, iPhone 15 Pro) | **Belum** |
| Uji di TV sungguhan (Mi TV Stick, STB IndiHome, Hisense) | **Belum** |

## Maskot Alin (sprite)

- Sumber: `assets/alin/sprite-sheet.png` (PNG transparan dari pengguna, 1536×1024). Potongan per pose di `assets/alin/cut/*.png`,
  versi web `public/alin/*.webp` (33 pose, ±390 KB, cache 30 hari).
- Memotong ulang: `tools/potong_sprite.py` (kotak per pose di `CROPS`, batas digeser ke celah antar sprite, potongan tetangga dibuang;
  `ERODE=6` untuk frame lari/jalan yang berdempetan) lalu `tools/ekspor_sprite.py`. Dijalankan di container Python + Pillow/SciPy
  (image lokal `msa-rembg`): `docker run --rm -v ~/main-sama-alin/assets/alin:/w -v ~/main-sama-alin/public:/p -v ~/main-sama-alin/tools:/s msa-rembg python /s/potong_sprite.py`.
- Animasi diam (2026-12-03): GIF latar hijau `assets/alin/diam-hijau.gif` (30 frame, napas & kedip) → `tools/kunci_hijau.py diam-hijau.gif
  diam.webp 300` → `public/alin/diam.webp` (grid 6x5, frame 147×300, 10 fps). Helper bersama `AlinAnim` di `public/alin.js`
  (`AlinAnim.preload(scene)`, `AlinAnim.pose(scene, sprite, pose, tinggi)`): pose "idle" diputar sebagai animasi di keenam arena
  (Tangkap Buah, Balap Putri, Lempar Bola, Tiup Gelembung, Kebun, Joget); pose lain tetap gambar diam. Menambah animasi pose lain:
  proses GIF hijaunya dengan `kunci_hijau.py`, lalu tambahkan entri di `ANIMS` (alin.js); arena otomatis memakainya.
- Animasi joget (2026-12-03): `assets/alin/joget-hijau.gif` → `kunci_hijau.py joget-hijau.gif joget.webp 300` → `public/alin/joget.webp`
  (frame 162×300, 12,5 fps = 4 ketukan @100 BPM). Joget Alin (Phaser) memutarnya terus dan memulai ulang tiap birama.
  Patung Joget (layar CSS) memakai WebP beranimasi `alin/joget-anim.webp` (`tools/ani_webp.py joget.webp 162 300 30 68 joget-anim.webp`,
  68 ms/frame = 4 ketukan @±118 BPM) lewat `setAlin(el, "joget-anim")`.
- Animasi berpikir (2026-12-03): `assets/alin/berpikir-hijau.gif` → `alin/berpikir.webp` (134×300) + `alin/berpikir-anim.webp`
  (100 ms/frame). Dipakai saat soal tampil di Tebak Hewan & Kuis Pintar (`setAlin(play-alin, "berpikir-anim")`, tinggi 44vh karena
  seluruh badan). "bingung" lama tetap untuk jawaban meleset (Ingat Kartu, Tulis Huruf, HP).
- Animasi bersorak (2026-12-03): `assets/alin/sorak-hijau.gif` → `alin/sorak-gerak.webp` (164×300) + `alin/sorak-anim.webp`.
  Arena: pose "sorak" otomatis beranimasi (semua arena memuat ["idle","sorak"]). Layar CSS: akhir TV (kiri), akhir HP (bintang terbanyak),
  Patung Joget (semua jadi patung), Tulis Huruf, Puzzle. `sprite.alinPose` = pose terakhir (dipakai Tangkap Buah, bukan nama tekstur).
- Animasi melambai (2026-12-03): `assets/alin/melambai-hijau.gif` → `alin/melambai-gerak.webp` (168×300) + `alin/melambai-anim.webp`;
  dipakai Alin di lobi TV (menggantikan gambar melambai + goyangan CSS).
- Animasi tepuk tangan (2026-12-03): `assets/alin/tepuk-hijau.gif` → `alin/tepuk-gerak.webp` (141×300) + `alin/tepuk-anim.webp`.
  Menggantikan "senang": jawaban benar Tebak Hewan/Kuis Pintar (TV, 44vh), kartu cocok Ingat Kartu, pilihan acak "benar" di HP;
  di arena pose "senang" (Lempar Bola, Kebun) = animasi ini.
- Animasi kaget (2026-12-03): `assets/alin/kaget-hijau.gif` → `alin/kaget-gerak.webp` (126×300) + `alin/kaget-anim.webp`
  (**diputar sekali**, berhenti di frame terakhir: terkikik; `ani_webp.py ... 300 1`). Menggantikan "kaget-lucu": jawaban salah
  Tebak Hewan/Kuis Pintar (TV), "Diam!" di Patung Joget, jawaban salah di HP.
- `AlinAnim.preload(scene, poses)` hanya memuat animasi yang disebut (bawaan ["idle"]; Joget Alin ["idle","joget"]).
- Animasi lari di arena: `tools/kunci_hijau.py` (argumen bawaan = lari) (2026-12-03): GIF 3D berlatar hijau `assets/alin/run-hijau.gif` (30 frame) → chroma key → `public/alin/lari-3d.webp`
  (grid 6x5, frame 163×300; nama baru supaya cache 30 hari tidak memakai lembar lama). Dipakai Tangkap Buah & Balap Putri
  (`RUN_FW/RUN_FH/RUN_FRAMES`, 15 fps). Lembar lari lama (`run-sheet.png`, `potong_lari.py`) tidak dipakai lagi.
  Phaser `load.spritesheet` + anim `alin-lari`, dibalik (flipX) saat berlari ke kiri.
- Dipakai di: TV lobi (melambai + balon kata, melompat saat pemain masuk), pembuka Tebak Hewan (kaca pembesar),
  soal (bingung) / jawaban (senang atau kaget-lucu), kartu siap Tangkap Buah (jongkok → lompat), arena Phaser
  (Alin berlari bolak-balik di bukit, melompat saat bintang emas tertangkap, bersorak di akhir), layar akhir (sorak + hadiah).
  HP: lobi (menunjuk), pembuka, hasil ronde (jempol/senang/tertawa, kaget-lucu, bingung), siap buah, akhir (sorak/hati).
- Helper: `public/alin.js` (`alinImg`, `setAlin(el, pose)`, `alinPreload`).

## Suara Alin

- Rekaman asli dari pengguna: NAS `Main sama Alin/Suara Alin/*.mp3` (salinan di `assets/suara-alin/`, daftar kalimat di
  `DAFTAR REKAMAN.txt`). Diproses ffmpeg (highpass, potong diam, loudnorm -15 LUFS, AAC 64k mono) ke `public/sounds/alin/*.m4a`:
  `ffmpeg -i X.mp3 -af "highpass=f=80,silenceremove=...,areverse,silenceremove=...,areverse,loudnorm=I=-15:TP=-1.5:LRA=11,afade=t=in:d=0.015,apad=pad_dur=0.1" -ac 1 -c:a aac -b:a 64k X.m4a`
- TV (`tv.js`): peta `VOICE` teks balon kata → file; `bubble(el, teks)` menampilkan teks dan memutar suaranya bila teks berubah;
  satu kanal suara (rekaman baru menghentikan yang lama). Diputar hanya bila suara TV sudah aktif (tekan OK).
- Urutan khusus: soal "dengar" = Alin bertanya lalu suara hewan 2x; soal "lihat" suara hewan digeser ke detik ke-3;
  lobi: "Hore, ada teman baru!" saat pemain masuk, "Pilih game" sekali per kunjungan lobi; Tangkap Buah: "Ayo tangkap buahnya!"
  saat siap, "Siap? Satu, dua, tiga… Ayo!" saat hitung mundur, "Wah, bintang emas!" (maks sekali per 6 dtk); akhir: "Hebat semua!"
  lalu "Main lagi yuk!". Kuis Pintar: suara TTS jawaban (bila ada) menunggu 2,2 dtk setelah suara Alin.
- SFX benar/salah (ElevenLabs, 2026-12-01): `public/sounds/sfx/benar.m4a` & `salah.m4a` (cadangan `benar-2`, `salah-2`; mp3 asli di
  `assets/elevenlabs/`). HP memutar saat pemain menjawab (event correct/wrong); TV saat reveal (benar bila ada yang benar, selain itu salah).
- Ganti/tambah rekaman: taruh di folder NAS dengan nama yang sama, jalankan `tools/proses_suara.sh` (hanya yang baru/berubah;
  versi `-a`/`-b` → yang pertama menurut abjad), lalu build ulang container.
- 2026-12-03: kalimat 16-41 (balon kata game 5-14) ditambahkan ke `DAFTAR REKAMAN.txt` dan peta `VOICE`; pengguna memilih
  merekam sendiri (bukan ElevenLabs). Selama filenya belum ada, balon tampil tanpa suara. Tulis Huruf memakai kalimat umum
  ("Ayo tulis hurufnya!") lalu nama huruf lewat suara TV; penjelasan Tebak Anomali jatuh ke suara TV bila rekamannya belum ada.

## Yang perlu dilanjutkan

1. Uji Tangkap Buah di HP sungguhan:
   - Arah miring benar? (Tahan lama "Tengahkan" untuk membalik arah.)
   - Kepekaan: sekarang ±35° = ujung layar (`RANGE = 5.6` di `public/pad.js`).
2. Uji kelancaran Phaser di browser TV.
3. Tangkap Buah **pseudo-3D** (2026-12-01): kebun berperspektif (cakrawala `HZ 430`, 3 baris pohon pada kedalaman berbeda
   yang bergeser paralaks mengikuti rata-rata keranjang, `CAM_PAN 70`), buah membesar 55% → 100% saat jatuh dan punya bayangan
   di tanah yang makin jelas, keranjang 3D (mulut lonjong, sisi terang/gelap, miring saat bergerak). Aturan main tidak berubah.
   Kemudahan untuk Alin. Penyetelan ada di `public/tv-fruit.js`:
   - lebar keranjang: `BASKET_W 190`;
   - kecepatan jatuh: `250+170t`;
   - jarak muncul buah: `(1150-500t)/crowd`;
   - peluang bintang emas: 7%.
4. Kuis Pintar (`game/games.js` kelas `KuisPintar`, turunan TebakHewan):
   - 8 ronde: 4 soal hitung (a+b ≤ 10, benda emoji yang bisa dihitung, pengecoh selisih 1-3) + 4 soal huruf depan
     (daftar `WORDS`: kata Indonesia + emoji, mis. 🍎 _PEL → A); waktu 15 dtk/soal.
   - HP: tombol angka (dengan titik sebanyak angkanya) atau huruf besar. TV mengucapkan jawaban bila browser punya suara
     Bahasa Indonesia (speechSynthesis; kalau tidak ada, diam).
   - Tambah kata: isi `WORDS` lalu unduh emojinya ke `public/emoji/<kode>.svg` (Twemoji: cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg/).
5. Balap Putri (`game/games.js` kelas `BalapPutri`, turunan TangkapBuah; arena `public/tv-race.js`):
   - **Tampilan pseudo-3D** (2026-12-01, gaya balap klasik, tanpa WebGL 3D): jalan = potongan trapesium (`SEG 100`, `DRAW 110`
     potongan, satu Graphics) yang menjauh ke cakrawala `HZ 400` dan berkelok (`buildSegments`, tikungan hanya hiasan, tidak
     menyeret kereta). Kamera di belakang kereta paling belakang (`Z_TRAIL 980`), berhenti di depan istana (`CASTLE_D = TRACK+950`).
     Benda (kereta, bintang, pohon permen, lolipop, jamur, istana) = gambar 2D yang diskalakan menurut jarak; bukit & awan
     bergeser saat menikung (paralaks); kabut warna di kejauhan. `RaceGame.debug().drawMs` = waktu gambar per frame
     (±1 ms di server i5; perkiraan TV stick 6-8 ms).
   - Kereta melaju sendiri (540 satuan/dtk, jalan 34.000 ≈ 63 dtk); posisi kiri-kanan `lx` -1..1 dari tengah jalan;
     setir = kecepatan belok (`STEER_SPEED 1.8` lebar-setengah-jalan/dtk), zona mati 0,08.
   - Ramah anak: tanpa tabrakan antar kereta; lumpur/semak hanya melambat 1,1 dtk + berputar; yang tertinggal dipercepat
     (maks +50%) dan tidak pernah lebih dari `MAX_GAP 720` px di belakang; semua sampai istana.
   - Bintang/hati +1, mahkota +3 + melesat; bonus sampai: juara 1 +3, juara 2 +2, lainnya +1.
   - Tombol sihir (jeda 15 dtk, server yang menjaga): melesat 3 dtk + 3 bintang di depan tiap kereta.
   - Selesai saat semua sampai (TV kirim `race-done`), batas aman 100 dtk. Loop memakai langkah kecil 40 ms (aman untuk TV lambat).
   - HP: kemiringan dibaca sebagai gravitasi searah sisi kanan LAYAR (`screen.orientation.angle`), jadi benar untuk HP tegak
     maupun mendatar ke sisi mana pun (rumus sama dipakai Tangkap Buah). Android: layar penuh + kunci mendatar saat Siap.
     Penuh = miring ±30° (`RANGE.race 4.9`). Tekan lama "Tengahkan" membalik arah.
   - **Ganti gambar dengan sprite:** isi `SPRITES` di atas `public/tv-race.js` (`kereta`, `putri`, `istana`, `latar`; path relatif
     ke `public/`, mis. `race/kereta.webp`). Kereta **tampak belakang** (alas roda di tepi bawah gambar), diberi warna pemain lewat
     tint, jadi gambar dasarnya sebaiknya terang. `latar` = langit + bukit 1920x400 (tepi bawah = cakrawala).
   - Musik: `public/sounds/sfx/balap-musik.m4a` (ElevenLabs music_v2, 60 dtk, diulang, -18 LUFS). Balon "Ayo balapan ke istana!"
     belum punya rekaman suara Alin (hanya tulisan); tambahkan ke `VOICE` di `tv.js` bila direkam.
6. Tebak Hewan, Kuis Pintar, layar akhir **pseudo-3D lewat CSS** (bagian akhir `public/tv.css`, hanya transform & gradien):
   hewan melayang berayun di atas alas bulat (`#pedestal`, bayangan mengecil saat naik), kartu berbalik saat jawaban dibuka;
   nampan benda miring, angka & huruf = balok mainan, kotak jawaban berbalik; kartu pemain bertebal (barisan bawah dimiringkan);
   podium bertingkat di layar akhir (`.podium-step`, makin banyak bintang makin tinggi).
7. Lempar Bola (`game/games.js` kelas `LemparBola`, turunan TangkapBuah; arena `public/tv-throw.js`, `ThrowGame`):
   - HP (`#s-throw-play`): tarik jari ke atas dari bola lalu lepas. Arah = kemiringan tarikan dx/dy dibagi `AIM_SLOPE 1.5`
     (TV memakai kemiringan yang sama, jadi bola terbang searah tarikan), kekuatan = panjang tarikan / 65% tinggi bidang.
     Tarikan < 25 px tidak dihitung. Jeda 550 ms di HP, 400 ms di server, 450 ms di TV.
   - Pesan: HP `{t:"throw", aim, power}` → server → TV `{t:"throw", pid, aim, power}`; TV lapor `catch` (pts 1/2/3).
   - TV: proyeksi `px(X,z)`, `py(z,h)` (cakrawala `HZ 420`, `F 600`). 6 ember (`ROWS`): dekat z 2,4 (+1), tengah z 3,7 (+1),
     jauh z 5,8 (+2), disusun berselang supaya tidak saling menutupi; ember sebaris bergerak serempak. Bintang emas (+3)
     melayang di langit tiap 9-14 dtk selama 7 dtk.
   - Bantuan bidik: titik jatuh dalam ±0,62 satuan (X) dan ±(0,22z+0,3) (jarak) dari ember (posisi saat bola tiba) =
     bola dibelokkan masuk. Meleset = memantul + bunyi "pluk", tanpa hukuman.
   - Belum ada musik dan rekaman suara Alin "Ayo lempar bolanya!" (balon hanya tulisan).
8. Tiup Gelembung (`game/games.js` kelas `TiupGelembung`, turunan TangkapBuah, 45 dtk; arena `public/tv-blow.js`, `BlowGame`):
   - HP: mikrofon (`getUserMedia` dengan echoCancellation/noiseSuppression/autoGainControl **mati**, kalau tidak bunyi
     tiupan dibuang), diminta dari tombol Siap. Bising ruangan = median dB 0,7 dtk pertama; tiupan = +10 dB di atasnya,
     penuh di +32 dB; naik cepat turun pelan. Dikirim sebagai `{t:"move", x:0..1}` (server sama dengan Tangkap Buah),
     diulang tiap 250 ms selama meniup. Mikrofon ditolak/tidak ada → mode "tekan dan tahan" (0,85), tombol di HP untuk
     berganti, pilihan disimpan (`msa-blow`). Mikrofon dimatikan saat keluar dari game (`stopBlow`).
   - TV: gelembung di cincin tongkat tiap pemain membesar `GROW 0.8`/dtk × tiupan (penuh ±1,3 dtk pada tiupan penuh),
     lepas = +1, emas berbintang (12%) = +3; HP diam 0,7 dtk = dianggap berhenti. Gelembung lepas melayang naik menjauh
     lalu pecah (maks 50). Saat waktu habis gelembung setengah jadi ikut lepas tanpa bintang. Alin di tengah belakang.
   - Belum ada musik dan rekaman Alin "Ayo tiup gelembungnya!".
9. Kebun Alin (`game/games.js` kelas `KebunAlin`, turunan TangkapBuah, 60 dtk; arena `public/tv-garden.js`, `GardenGame`):
   - HP: 3 tombol benih (`{t:"plant", seed}`: matahari/tulip/stroberi, jeda 350 ms di server) dan penyiram: goyang HP
     (percepatan tanpa gravitasi; izin sensor diminta dari tombol Siap) atau tekan-tahan (0,9, selalu bisa). Kerasnya
     siraman 0..1 dikirim sebagai `move` (sama dengan Tangkap Buah).
   - TV: 35 petak (5 baris × 7, `ROW_Z`). Penyiram tiap pemain melayang ke tanaman miliknya yang paling tua dan
     meneteskan air; tanaman tumbuh `GROW_MAIN 0.45`/dtk × siraman (tanaman lain miliknya `0.08`), gundukan → tunas →
     kuncup → mekar = +1 untuk penanam, kupu-kupu/lebah datang (maks 10). Maks 3 tanaman belum mekar per pemain.
     Menyiram tanpa tanaman = benih ditanam otomatis. Kepala bunga matahari & tulip digambar sendiri (emoji Twemoji
     🌻/🌷 membawa batang sendiri sehingga tampak rusak di atas batang yang digambar).
   - Kebun penuh = mekar ≥ `6 + 5×pemain` (10..30): pelangi, TV kirim `garden-full`, server memberi semua +2 dan
     menyelesaikan game 5 dtk kemudian. Pengujian: `GardenGame.debug({target: 4})` menurunkan target.
   - Belum ada musik dan rekaman Alin "Ayo berkebun bersama!".
10. Ingat Kartu (`game/games.js` kelas `IngatKartu`, mandiri; tanpa Phaser, TV `renderMemory` di `tv.js` + CSS):
   - Fase: intro 4 dtk → `cards` → end. 6/8/10 pasang hewan (`ANIMALS`) untuk 1-2/3-4/5+ pemain (kolom 4 atau 5).
   - Giliran acak; HP `{t:"flip", i}` hanya dari pemain yang gilirannya (bila ia terputus, siapa pun boleh melanjutkan).
     Sama = +1, main lagi (jeda 1,3 dtk); beda = terbuka 2,2 dtk lalu giliran pindah. Giliran 25 dtk (diulang saat
     kartu pertama dibuka); habis = pindah tanpa hukuman. Pemain baru masuk di akhir antrean.
   - TV: meja hijau miring (`rotateX`), kartu dibalik dengan `scaleX` (kelas `flip`). **Jangan** pakai `preserve-3d` +
     `backface-visibility` bertingkat: kartu yang terbuka hilang di Chromium headless (dan berisiko di browser TV).
     Kartu hewan bersuara memutar suaranya saat dibuka; banner "Giliran X!" 1,6 dtk; event `turn/flip/match/miss`.
   - HP: kisi kartu sama dengan TV (wajah hanya yang terbuka/berpasangan), redup bila bukan giliran; getar + toast
     "Giliranmu!" (event `your-turn`).
11. Joget Alin (`game/games.js` kelas `JogetAlin`, turunan TangkapBuah; arena `public/tv-dance.js`, `DanceGame`):
   - Lagu **disintesis di TV** (Web Audio, `opts.audio` = konteks audio tv.js; 100 BPM, 25 birama ±60 dtk, `FORM`:
     pembuka 2, bait A 8, reff B 8, bait 4, reff 3; akor C-G-Am-F; kick/tepuk/hi-hat/bass/melodi), dijadwalkan 0,35 dtk
     ke depan. Waktu lagu dari `AudioContext.currentTime` (tanpa suara: jam halaman). Ganti lagu: ubah `MEL_A`/`MEL_B`/`FORM`.
   - Not = nada melodi pada ketukan penuh (bait: ketukan 1 & 3 saja, reff: tiap ketukan) → 68 not; jalur menurut tinggi
     nada (≤69 merah, ≤74 kuning, lainnya biru). Not terlihat 2 dtk sebelum sampai garis ketuk (`LEAD`).
   - HP: 3 tombol warna, `pointerdown` → `{t:"tap", lane}` (jeda 60 ms di server). TV menilai: jendela ±0,3 dtk, "Hebat!"
     <0,12 dtk; jeda HP→TV per pemain dikoreksi otomatis (`lat` 0..0,25 dtk, mulai 0,08). Kena = +1. Tanpa hukuman.
   - Lagu habis → TV kirim `song-done` → selesai 1,5 dtk kemudian (batas aman 66 dtk). Alin berganti pose tiap ketukan.
12. Lukis Bersama (`game/games.js` kelas `LukisBersama`, mandiri; tanpa Phaser, TV `renderPaint` di `tv.js`, gambar goresan
    di `public/paint.js` yang dipakai TV & HP):
    - 3 ronde bertema (`THEMES`: kata + emoji), fase `draw` (60 dtk, atau lebih cepat bila semua menekan Selesai) lalu
      `gallery` (9 dtk, bingkai lurus + konfeti). Yang menggambar ≥6 titik dapat +2 per ronde; tanpa voting/kompetisi.
    - HP: kanvas 4:3, 9 warna (terakhir putih = penghapus), 3 ukuran, Hapus (ketuk 2x), Selesai. Goresan dikirim tiap
      50 ms / 100 titik: `{t:"ink", c, w, n (goresan baru), p:[x,y,...] 0..1}`; `{t:"clear"}`; `{t:"done"}`.
    - Server menyimpan goresan (maks 8000 titik/pemain/ronde) dan meneruskan ke TV; TV/HP yang tersambung ulang
      menggambar ulang dari `view.art`. Titik tunggal (ketukan) digambar sebagai lingkaran.
    - TV: dinding galeri, bingkai kayu per pemain miring ke tengah (`--ry`), kolom 1-4 menurut jumlah pemain.
14. Latar (2026-12-02, permintaan pengguna): dunia es. `<div class="ice">` di awal `tv.html`/`pad.html`, gaya di
    `common.css`: gradasi `#f2fbff` → `--bg2 #cdeeff` → `--ice-deep #9fd8f7`, dua lapis kristal salju
    (`public/salju/far.svg` 240×260, `near.svg` 360×420; ubin menyambung di 4 sisi) turun tepat satu tinggi ubin lalu
    berulang + bergoyang (hanya `transform`), tumpukan salju `bank.svg` di bawah. `position: fixed` = tidak terpotong
    saat digulir (yang menggulir di HP adalah viewport/`document.scrollingElement`). Gerak mati bila
    `prefers-reduced-motion`. Bayangan tombol krem `#e3d6c4` diganti biru es `#b9dcef`. Pola dibuat dengan skrip Python
    (kristal 6 lengan bercabang, acak tetap) — ubah kepadatan/opasitas langsung di SVG.
13. Lobi HP mendatar: 10 game dalam 5 kolom × 2 baris (`#s-lobby .game-picks`). Lobi TV hanya deretan ikon game.
    Game baru: kelas di `game/games.js` + daftarkan di `GAMES`, tombol `.game-pick` di `pad.html`, ikon di lobi `tv.html`.

## Struktur

```
server.js            HTTP + WebSocket /ws; / = HP (pad.html), /tv = TV, /qr.svg?r=KODE, /health
game/room.js         Ruang: pemain, fase, siaran keadaan (TV dapat tvView, tiap HP padView)
game/games.js        Daftar game (GAMES). Kelas game: static info, constructor(room), init(), onPad, onTv?, tvView, padView, stop
public/tv.*          Layar TV (lobi, intro, soal, buah, akhir); Web Audio sfx
public/tv-fruit.js   Arena Phaser Tangkap Buah (FruitGame: preload/mount/start/stop/input/debug)
public/tv-race.js    Arena Phaser Balap Putri (RaceGame: API sama + magic(pid)); satu arena Phaser aktif sekaligus
public/tv-throw.js   Arena Phaser Lempar Bola (ThrowGame: API sama + throwBall(pid, aim, power))
public/tv-blow.js    Arena Phaser Tiup Gelembung (BlowGame: API sama; input = kerasnya tiupan 0..1)
public/tv-dance.js   Arena Phaser Joget Alin (DanceGame: API sama + tap(pid, lane); lagu disintesis, opts.audio)
public/paint.js      Gambar goresan Lukis Bersama (Paint.seg/redraw), dipakai tv.js dan pad.js
public/tv-garden.js  Arena Phaser Kebun Alin (GardenGame: API sama + plant(pid, seed); input = kerasnya siraman 0..1)
public/pad.*         Layar HP (kode, gabung, lobi pilih game, soal, siap/main buah, akhir)
public/emoji.js      Emoji sebagai gambar Twemoji (public/emoji/*.svg) agar tampil di TV tanpa font emoji
public/sounds/       Suara hewan (dari rekaman Rumah 3D myhome)
public/vendor/       phaser-4.2.1.min.js (Phaser 4, sejak 2026-12-01; nama berversi agar cache 30 hari tidak memakai versi lama)
assets/              Logo asli (logo-transparan.png) -> public/logo.webp & logo.png
```

**Patung Joget (2026-12-03):** kelas `PatungJoget` di `game/games.js` (bukan arena Phaser: layar CSS `#statue` di `tv.js`
`renderStatue`, ringan untuk TV). Fase intro (Siap = izin sensor) → go (aba-aba Alin) → 6× [dance 5-10 dtk acak → freeze 4 dtk →
result 2,6 dtk] → end. HP mengirim `{t:"move", x:0..1}` = puncak gerakan sejak kiriman terakhir (`statueLoop` di `pad.js`, memakai
listener sensor Kebun Alin `onShake`, `garden.peakMag`; tekan-tahan layar = 0,9). Server: `DANCE_LEVEL 0.15` × `DANCE_HITS 3`
laporan = bintang joget; saat freeze, setelah `GRACE_MS 900` (waktu bereaksi + getar HP), gerakan > `MOVE_LIMIT 0.3` = goyang
(tanpa bintang diam, bukan minus). TV: `{t:"wiggle"}` menggoyangkan kartu pemain, musik `sounds/sfx/patung-musik.m4a`
(ElevenLabs, 75 dtk, diulang) dijeda saat freeze dan dilanjutkan dari titik yang sama (`statueMusic`), efek
`patung-diam.m4a`. Penyetelan setelah dicoba di HP: kepekaan `(mag - 0.8) / 5` di `statueLoop`, `MOVE_LIMIT`, `GRACE_MS`.
Belum ada rekaman suara Alin untuk "Ayo joget!" / "Diam!" (balon hanya tulisan; bisa ditambah ke `VOICE`).

**Tebak Anomali (2026-12-03):** kelas `TebakAnomali extends TebakHewan` (alur question/reveal/bintang sama). Tiap ronde: n gambar
(6 → 8/9 → 12, `ANOM_LEVELS`), satu di posisi `at` berbeda: terbalik, miring (45° lalu 22°), cermin (hanya `side`), besar/kecil,
warna (`hue-rotate` 180°/100°/55°, hanya `color`), atau kembar (emoji mirip, `ANOM_TWINS_EASY/HARD`). Gaya beda dikirim sebagai
string CSS `style` ke TV (dan ke HP saat jawaban dibuka). Warna kotak dari `ANOM_PALETTE` di server, sama di TV (bingkai) dan HP
(kotak polos, tanpa gambar, supaya semua melihat TV). TV `renderAnom` memakai wadah `#quiz`; setelah 60% waktu gambar yang beda
bergoyang pelan (petunjuk); saat dibuka, yang beda dilingkari emas dan avatar pemain muncul di kotak pilihannya. Tanpa rekaman
suara Alin baru ("Mana yang beda?" dan penjelasan hanya tulisan + `say()` bila TV punya suara Indonesia).

**Puzzle Bersama (2026-12-03):** kelas `PuzzleBersama` (fase intro → 3× [build ≤150 dtk → done 6,5 dtk] → end). Gambar ada di
`public/puzzle.js` (`Puzzle.SCENES`: latar gradien + emoji/`alin:pose` di posisi persen, rasio 4:3; dipakai TV dan HP;
nama gambar juga di `PUZZLE_SCENES` server). Ukuran 3×2 → 3×3 → 4×3 (`PUZZLE_SIZES`, dinaikkan bila pemain lebih banyak dari
kepingan). Kepingan ke-i = kotak ke-i, dibagi acak rata ke pemain online; kepingan pemain terputus dipindah tiap 2 dtk
(`rehome`). HP: `{t:"place", piece, cell}`; benar +1 bintang, salah → event `wrong` (kepingan bergoyang kembali), 2× salah
pada kepingan yang sama → kotak tujuannya berkedip (dihitung di HP). Selesai: semua pemain +1 bintang; waktu habis: Alin
melengkapi. TV: papan berbayang (gambar pudar) + kepingan terpasang, lencana 🧩 sisa kepingan tiap pemain.

**Tulis Huruf (2026-12-03):** kelas `TulisHuruf` (intro → 6× [write ≤45 dtk → show 6 dtk] → end; ronde: 2 huruf garis lurus,
1 angka mudah, 2 huruf lengkung, 1 angka lengkung; `WRITE_EASY/CURVY`, angka disertai benda sebanyak angkanya). Bentuk huruf di
`public/letters.js` (`Letters.GLYPHS`: goresan jalur SVG 100×100 dalam urutan menulis; `svg()` = jalur pudar + putus-putus +
titik awal bernomor, titik yang menumpuk digeser maju; `samples()`; `ink()`). Penilaian di HP (`pad.js` bagian Tulis Huruf):
titik contoh tiap 2,5 satuan tertutup bila tinta lewat ≤ `COVER_R 10`; selesai bila tiap goresan ≥ 80% → `{t:"done", acc}`
(acc = bagian tinta ≤ `NEAT_R 13` dari jalur); server: selesai +1 bintang, acc ≥ 0,75 (rapi) +1 lagi. Titik awal goresan yang
belum selesai berdenyut oranye. Tinta dikirim `{t:"ink"}`/`{t:"clear"}` dan diteruskan ke TV (nama pesan sama dengan Lukis
Bersama; `tv.js` memilih menurut `gameId`). Penyetelan setelah dicoba anak: `COVER_R`, `NEAT_R`, `DONE_AT` di `pad.js`.

**Memuat arena saat dipilih (2026-12-03):** `tv.html` tidak lagi memuat `tv-*.js` di awal. Alamatnya ada di
`<template id="arena-scripts">` (tidak dijalankan, tapi tetap diberi `?v=` oleh `stampHtml`); `tv.js` `loadArena(kind)` mengunduh
skrip arena saat fase intro game itu, menampilkan "Menyiapkan arena…" lalu render ulang (gagal → coba lagi tiap 2 dtk).
Phaser tetap diunduh di latar 3 dtk setelah lobi tampil (`__phaserLoading`, dibagi semua arena). Game arena baru: tambahkan
`<script>` di template itu (nama `tv-<kind>.js`), plus `ARENAS`/`ENGINES`/`ARENA_TEXT` di `tv.js`. Diuji headless: TV awal
hanya memuat emoji/alin/paint/tv.js + Phaser; tiap game mengunduh skripnya sendiri sekali (88–890 ms di LAN), tanpa error.

**Protokol penting:**
- Server ke TV dan HP: `{t:"state", phase, gameId, players, view}`, dan `{t:"event", ev}` untuk bunyi atau getar.
- Tangkap Buah:
  - HP mengirim `{t:"ready"}` dan `{t:"move", x:-1..1}`;
  - server meneruskan ke TV `{t:"input", pid, x}`;
  - TV melapor `{t:"arena"}` saat siap dan `{t:"catch", pid, pts}`;
  - fase: intro (Siap) → go 4,3 dtk (hitungan 1-2-3 mengikuti suara Alin, tv.js COUNT_AT) → play 60 dtk → end.

## Layar pembuka (splash video)

- (2026-12-04) TV membuka dengan **gambar diam** `public/video/splash.webp` (frame logo detik ke-4,5 dari video) + "Tekan OK untuk mulai".
- OK pertama (atau ketuk): suara menyala (AudioContext.resume) dan video logo `public/video/splash.mp4` diputar dari awal **bersuara**
  (asal `assets/video/splash-asli.mp4`, H.264 Main 720p CRF 26, faststart, 2,3 MB). Selama video tampil "OK Lewati"; OK kedua
  melewatinya. Video selesai (atau gagal diputar / jaring pengaman durasi+2 dtk) → memudar ke lobi, Alin menyapa.
- Selama splash, balon lobi tanpa suara dan petunjuk "Tekan OK untuk suara" disembunyikan. TV dimuat ulang di tengah permainan
  (fase bukan lobby) → splash langsung ditutup.
- Server mendukung Range (206) untuk video; `video/` disimpan 30 hari.
- Catatan versi uji: `server.js` dipasang sebagai satu berkas; ubah dengan editor yang menulis di tempat (bukan `sed -i`), atau
  `docker restart main-sama-alin-uji`.

## Kereta kencana Balap Putri (2026-12-04)

- Sumber: GIF latar hijau `assets/race/kereta-b-hijau.gif` (30 frame, kuda berlari & roda berputar, sudah berulang, warna biru).
  Proses: `ffmpeg -vsync 0 -i kereta-b-hijau.gif <dir>/f%03d.png` → `tools/kereta_video.py <dir> <out> 0 30 100` (chroma key +
  ganti rona biru ke 6 warna) → `tools/kereta_b.py <out>` → `public/race/kereta-<biru|kuning|hijau|ungu|oranye|merah>.webp`
  (grid 6x5, frame 176×240, ±630 KB per warna).
- `tv-race.js`: `KERETA` + `keretaKey(i)`; warna urut per pemain lalu mengulang; hanya warna yang dipakai pemain diunduh
  (`loadKereta`, juga untuk pemain yang masuk belakangan). Kecepatan animasi mengikuti laju kereta.
- Uji coba lain (tidak dipakai): video tanpa kuda `assets/race/kereta-video-a.mp4`; lembar diam `assets/race/kereta-sheet.png`.
- Pratinjau di NAS `Main sama Alin/Pratinjau`.

## Menjalankan dan deploy

- **Versi uji** (2026-12-01): `https://main.fristious.my.id:8443/tv` (Wi-Fi rumah) atau `https://fristious.my.id/main-uji/tv` (internet, lewat Cloudflare). Container
  `main-sama-alin-uji` (`docker-compose.uji.yml`, port 3091) membaca langsung folder proyek: ubah berkas di `public/` →
  cukup muat ulang halaman; ubah `server.js`/`game/` → server dimulai ulang otomatis (`node --watch`, ruang ikut hilang).
  QR di versi uji menunjuk ke alamat uji. Alur: ubah → coba di laptop/TV lewat alamat uji → baru deploy versi utama.
  Bila `package.json` berubah: build ulang image utama dulu (versi uji memakai `node_modules` dari image `main-sama-alin`).

```bash
cd ~/main-sama-alin
docker compose up -d --build        # container main-sama-alin, port 3090, PUBLIC_URL=https://fristious.my.id/main
curl -s localhost:3090/health
```

- **Lokal HTTPS (sejak 2026-12-01):** DNS Cloudflare `main.fristious.my.id` A → 192.168.1.99 (tidak di-proxy, hanya terjangkau dari rumah).
  - Caddy di `~/edge-proxy` kini image `caddy-cloudflare:2.11` (Dockerfile.caddy, modul caddy-dns/cloudflare); sertifikat Let's Encrypt via DNS-01.
  - Token Cloudflare (Zone DNS Edit, hanya fristious.my.id): `~/.cloudflare_dns_token`, disalin ke `~/edge-proxy/.env` sebagai CF_API_TOKEN.
  - Situs itu menolak alamat IP non-LAN/non-Tailscale (403).
- **Internet:** edge proxy `~/edge-proxy/Caddyfile`:
  - `handle_path /main/*` → `127.0.0.1:3090`;
  - `/alin*` dialihkan ke `/main`.
- **Git:** publik di https://github.com/fristious/main-sama-alin (cabang master; identitas commit `fristious@localhost`).
- **Semua alamat di halaman relatif** (`BASE` = folder dari `location.pathname`), supaya jalan di `/main/` maupun di LAN.

- **Stik HP selalu mendatar** (2026-12-01): `pad.css` punya tata letak mendatar untuk semua layar (dua kolom, ukuran
  mengikuti tinggi layar). Android: ketukan pertama → layar penuh + `screen.orientation.lock("landscape")` (diulang bila
  layar penuh ditutup); hanya untuk layar sentuh. iPhone tidak bisa dikunci → lapisan `#rotate` "Putar HP ke samping"
  tampil selama HP tegak (uji otomatis stik harus memakai ukuran mendatar). Layar penuh tidak lagi ditutup saat game selesai.

- **Objek pakai ulang di arena** (tv-fruit.js, tv-race.js): percikan = `Image` tekstur putih "dot" + `setTint` (bukan
  `add.circle`), tulisan "+1"/"+3" = `Text` yang dibuat sekali lalu dipakai ulang; lewat `take(key, make)` /
  `release(o)` (disembunyikan, bukan dihancurkan). `debug().objs` = jumlah objek di layar (harus stabil saat main).
- **Graphics hanya untuk yang berubah tiap frame** (tanah Tangkap Buah, jalan Balap Putri). Gambar statis → tekstur sekali
  (`generateTexture` / `skyTexture`) lalu `Image`. `generateTexture` memakai Canvas: `fillGradientStyle` HILANG →
  gradasi lewat `skyTexture()` (Canvas 2D `createLinearGradient`).

## Uji

- **Pemeriksa kode:** `npm run check` (= `npm run lint` + `npm run typecheck`), jalankan sebelum deploy; GitHub Action
  `.github/workflows/cek.yml` menjalankannya tiap push. Kode tetap JavaScript tanpa build: tipe lewat JSDoc dan
  `types/*.d.ts` (`web.d.ts` = global antar skrip public/ + properti tambahan objek Phaser; `game.d.ts` = bentuk kelas
  game; `server.d.ts` = `ws.isAlive`). Properti baru yang ditempel ke objek Phaser → daftarkan di `types/web.d.ts`.
  Tipe Phaser dari devDependency `phaser` (samakan versinya dengan `public/vendor/phaser-*.min.js`). devDependencies
  tidak masuk image (`npm ci --omit=dev`).

- Browser uji: Playwright dari cache npx.
  - `NODE_PATH=/home/fristious/.npm/_npx/e41f203b7505f1fb/node_modules`;
  - chromium dengan `--use-gl=swiftshader`.
- Phaser 4 di Chromium headless (swiftshader): sebagian gambar tampak terpotong (batch multi-tekstur); di TV sungguhan utuh. Untuk tangkapan layar uji yang benar pakai `render.maxTextures: 1` sementara.
- Browser headless menjalankan Phaser sekitar 2 fps dan memperlambat tab latar. Bawa tab TV ke depan; loop game memakai waktu nyata.
- Jangan pakai `pkill -f` dari shell yang sama: perintahnya ikut mematikan shell itu sendiri.

## Catatan

- **01:00–05:00 situs lambat** karena sinkron foto Immich memakai seluruh unggahan. Itu bukan bug game.
- **Cache:** aset besar (vendor, emoji, sounds, logo) disimpan browser 30 hari; halaman dan skrip `no-cache`.
  Cloudflare mengganti `no-cache` .js/.css jadi `max-age=14400` (Browser Cache TTL 4 jam), jadi server.js menambahkan
  sidik isi (`tv.js?v=1a2b3c4d`) ke src/href lokal di HTML; HTML sendiri tidak di-cache Cloudflare (DYNAMIC).
- **Tema:** krem ceria disengaja, atas pilihan pengguna. Temuan "cream palette" dari impeccable diabaikan (`.impeccable/config.json`).
