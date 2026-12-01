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
| Uji di HP sungguhan (ROG Phone 3, iPhone 15 Pro) | **Belum** |
| Uji di TV sungguhan (Mi TV Stick, STB IndiHome, Hisense) | **Belum** |

## Maskot Alin (sprite)

- Sumber: `assets/alin/sprite-sheet.png` (PNG transparan dari pengguna, 1536×1024). Potongan per pose di `assets/alin/cut/*.png`,
  versi web `public/alin/*.webp` (33 pose, ±390 KB, cache 30 hari).
- Memotong ulang: `tools/potong_sprite.py` (kotak per pose di `CROPS`, batas digeser ke celah antar sprite, potongan tetangga dibuang;
  `ERODE=6` untuk frame lari/jalan yang berdempetan) lalu `tools/ekspor_sprite.py`. Dijalankan di container Python + Pillow/SciPy
  (image lokal `msa-rembg`): `docker run --rm -v ~/main-sama-alin/assets/alin:/w -v ~/main-sama-alin/public:/p -v ~/main-sama-alin/tools:/s msa-rembg python /s/potong_sprite.py`.
- Animasi lari di arena: lembar terpisah `assets/alin/run-sheet.png` (4×4 = 16 frame, transparan, dari pengguna) →
  `tools/potong_lari.py` → `public/alin/run-strip.webp` (satu baris, frame 223×250, kaki rata bawah, kepala di tengah);
  Phaser `load.spritesheet` + anim `alin-lari` 18 fps, dibalik (flipX) saat berlari ke kiri.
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
- Ganti/tambah rekaman: taruh di folder NAS dengan nama yang sama, proses ulang, lalu build ulang container.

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
7. Ide game berikutnya (belum dipilih). Tambahkan sebagai kelas baru di `game/games.js` lalu daftarkan di `GAMES`.

## Struktur

```
server.js            HTTP + WebSocket /ws; / = HP (pad.html), /tv = TV, /qr.svg?r=KODE, /health
game/room.js         Ruang: pemain, fase, siaran keadaan (TV dapat tvView, tiap HP padView)
game/games.js        Daftar game (GAMES). Kelas game: static info, constructor(room), init(), onPad, onTv?, tvView, padView, stop
public/tv.*          Layar TV (lobi, intro, soal, buah, akhir); Web Audio sfx
public/tv-fruit.js   Arena Phaser Tangkap Buah (FruitGame: preload/mount/start/stop/input/debug)
public/tv-race.js    Arena Phaser Balap Putri (RaceGame: API sama + magic(pid)); satu arena Phaser aktif sekaligus
public/pad.*         Layar HP (kode, gabung, lobi pilih game, soal, siap/main buah, akhir)
public/emoji.js      Emoji sebagai gambar Twemoji (public/emoji/*.svg) agar tampil di TV tanpa font emoji
public/sounds/       Suara hewan (dari rekaman Rumah 3D myhome)
public/vendor/       phaser-4.2.1.min.js (Phaser 4, sejak 2026-12-01; nama berversi agar cache 30 hari tidak memakai versi lama)
assets/              Logo asli (logo-transparan.png) -> public/logo.webp & logo.png
```

**Protokol penting:**
- Server ke TV dan HP: `{t:"state", phase, gameId, players, view}`, dan `{t:"event", ev}` untuk bunyi atau getar.
- Tangkap Buah:
  - HP mengirim `{t:"ready"}` dan `{t:"move", x:-1..1}`;
  - server meneruskan ke TV `{t:"input", pid, x}`;
  - TV melapor `{t:"arena"}` saat siap dan `{t:"catch", pid, pts}`;
  - fase: intro (Siap) → go 4,3 dtk (hitungan 1-2-3 mengikuti suara Alin, tv.js COUNT_AT) → play 60 dtk → end.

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
