# Companion demo media notes

## Generated media files

- `public/media/soder-hornstull-pursuit.mp4`
  - Source: `videoplayback.mp4`
  - Clip: `00:36` → `04:45`
  - Used by: `traffic-stop-suspicious-vehicle`
- `public/media/soder-skanstull-stop.mp4`
  - Source: `Bilkörning på A7   Kasselbackarna. Dash Cam.mp4`
  - Clip: `00:24` → `01:42`
  - Used by: `sigge-id-verification`, `traffic-collision-highway-101`
- `public/media/soder-moped-pursuit.mp4`
  - Source: `Svenska polisjakter - Mc polis jagar Moped i Piteå _ Swedish police dashcams ....mp4`
  - Clip: `00:08` → `01:28`
  - Used by: `shoplifting-incident-store` (rethemed as stolen vehicle search), `assault-slussen-night-queue` (rethemed as moped pursuit)
- `public/media/soder-ringvagen-dui.mp4`
  - Source: `videoplayback.mp4`
  - Clip: `01:46` → `03:05`
  - Used by: `suspected-dui-skanstull`
- `public/media/dispatch-1.mp3` through `public/media/dispatch-5.mp3`
  - Source: `5  Dispatch Audio to Responding Officers Radio Traffic - City of Pocatello - Community Media.mp3`
  - Used across the Söder traffic-stop / pursuit mock situations

## ffmpeg commands used

```bash
SRC='/home/sigge/.openclaw/workspace/Reference_files/police'

ffmpeg -y -ss 00:00:36 -to 00:04:45 -i "$SRC/videoplayback.mp4" \
  -vf "scale=512:-2:flags=lanczos" \
  -c:v libx264 -profile:v main -level 3.1 -pix_fmt yuv420p -preset medium \
  -crf 31 -maxrate 420k -bufsize 840k -movflags +faststart \
  -c:a aac -b:a 64k companion/public/media/soder-hornstull-pursuit.mp4

ffmpeg -y -ss 00:00:24 -to 00:01:42 -i "$SRC/Bilkörning på A7   Kasselbackarna. Dash Cam.mp4" \
  -vf "scale='min(720,iw)':-2:flags=lanczos" \
  -c:v libx264 -profile:v main -level 3.1 -pix_fmt yuv420p -preset medium \
  -crf 28 -maxrate 700k -bufsize 1400k -movflags +faststart \
  -c:a aac -b:a 96k companion/public/media/soder-skanstull-stop.mp4

ffmpeg -y -ss 00:00:08 -to 00:01:28 -i "$SRC/Svenska polisjakter - Mc polis jagar Moped i Piteå _ Swedish police dashcams ....mp4" \
  -vf "scale='min(720,iw)':-2:flags=lanczos" \
  -c:v libx264 -profile:v main -level 3.1 -pix_fmt yuv420p -preset medium \
  -crf 28 -maxrate 700k -bufsize 1400k -movflags +faststart \
  -c:a aac -b:a 96k companion/public/media/soder-moped-pursuit.mp4

ffmpeg -y -ss 00:01:46 -to 00:03:05 -i "$SRC/videoplayback.mp4" \
  -vf "scale='min(720,iw)':-2:flags=lanczos" \
  -c:v libx264 -profile:v main -level 3.1 -pix_fmt yuv420p -preset medium \
  -crf 28 -maxrate 700k -bufsize 1400k -movflags +faststart \
  -c:a aac -b:a 96k companion/public/media/soder-ringvagen-dui.mp4

ffmpeg -y -i "$SRC/5  Dispatch Audio to Responding Officers Radio Traffic - City of Pocatello - Community Media.mp3" -ss 00:00:00 -t 00:00:18 -c:a libmp3lame -q:a 5 companion/public/media/dispatch-1.mp3
ffmpeg -y -i "$SRC/5  Dispatch Audio to Responding Officers Radio Traffic - City of Pocatello - Community Media.mp3" -ss 00:00:27 -t 00:00:21 -c:a libmp3lame -q:a 5 companion/public/media/dispatch-2.mp3
ffmpeg -y -i "$SRC/5  Dispatch Audio to Responding Officers Radio Traffic - City of Pocatello - Community Media.mp3" -ss 00:01:01 -t 00:00:19 -c:a libmp3lame -q:a 5 companion/public/media/dispatch-3.mp3
ffmpeg -y -i "$SRC/5  Dispatch Audio to Responding Officers Radio Traffic - City of Pocatello - Community Media.mp3" -ss 00:01:29 -t 00:00:22 -c:a libmp3lame -q:a 5 companion/public/media/dispatch-4.mp3
ffmpeg -y -i "$SRC/5  Dispatch Audio to Responding Officers Radio Traffic - City of Pocatello - Community Media.mp3" -ss 00:02:10 -t 00:00:24 -c:a libmp3lame -q:a 5 companion/public/media/dispatch-5.mp3
```

## Playback / iPhone notes

- All MP4 outputs use H.264 + AAC + `yuv420p` + `+faststart`, which is the sane baseline for iPhone Safari.
- The longest clip was reduced to 512x288 to stay well below the demo size target.
- iPhone playback still depends on the device/network allowing the initial range fetch; the companion static server already answers partial-content requests.
