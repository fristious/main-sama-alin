#!/usr/bin/env bash
# Proses rekaman suara Alin dari NAS ke public/sounds/alin/*.m4a (dan salinan asli ke assets/suara-alin/).
# Nama file NN-nama[-versi].(m4a|mp3|wav|aac|ogg|opus|amr); bila ada beberapa versi, yang pertama menurut abjad dipakai.
# Hanya memproses rekaman yang baru/berubah. Pakai: tools/proses_suara.sh [folder-sumber]   lalu build ulang container.
set -euo pipefail
SRC="${1:-/mnt/share/Main sama Alin/Suara Alin}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/public/sounds/alin"
KEEP="$ROOT/assets/suara-alin"
mkdir -p "$OUT" "$KEEP"
shopt -s nullglob nocaseglob
declare -A seen=()
n=0
for f in "$SRC"/[0-9][0-9]-*.{m4a,mp3,wav,aac,ogg,opus,amr}; do
  base="$(basename "$f")"
  # 16-cari-pasangan-b.m4a -> 16-cari-pasangan (nama kunci = nomor + nama dari DAFTAR REKAMAN.txt)
  key="${base%.*}"
  key="$(sed -E 's/-[a-z]$//' <<<"$key")"
  [[ -n "${seen[$key]:-}" ]] && continue
  seen[$key]=1
  dst="$OUT/$key.m4a"
  if [[ -f "$dst" && "$dst" -nt "$f" ]]; then continue; fi
  ffmpeg -nostdin -loglevel error -y -i "$f" -af "highpass=f=80,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.1,areverse,loudnorm=I=-15:TP=-1.5:LRA=11,afade=t=in:d=0.015,apad=pad_dur=0.1" -ac 1 -c:a aac -b:a 64k "$dst"
  cp -p "$f" "$KEEP/"
  echo "diproses: $base -> $(basename "$dst") ($(ffprobe -v error -show_entries format=duration -of csv=p=0 "$dst" | cut -c1-4) dtk)"
  n=$((n + 1))
done
echo "$n rekaman baru/berubah."
