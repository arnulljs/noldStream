"""Generate the local synthetic H.264/AAC fixtures with an existing FFmpeg."""
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MEDIA = ROOT / "public" / "media"


def main():
    MEDIA.mkdir(parents=True, exist_ok=True)
    for filename, size in [("standard.mp4", "1920x1080"), ("wide.mp4", "1280x544")]:
        subprocess.run([
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
            "-f", "lavfi", "-i", f"testsrc2=size={size}:rate=24",
            "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000",
            "-t", "24", "-vf", "drawbox=x=(iw-ih)/2:y=0:w=ih:h=ih:color=white:t=5",
            "-c:v", "libx264", "-preset", "ultrafast", "-crf", "28", "-threads", "4",
            "-pix_fmt", "yuv420p", "-g", "96", "-c:a", "aac", "-movflags", "+faststart",
            str(MEDIA / filename),
        ], check=True)
        print(MEDIA / filename)
    for filename, input_options, output_options in [
        ("transport-probe.ts", [], ["-f", "mpegts"]),
        ("transport-probe.mkv", [], []),
        ("transport-long.ts", ["-stream_loop", "3"], ["-f", "mpegts"]),
        ("transport-probe.m3u8", [], ["-hls_time", "4", "-hls_list_size", "0"]),
        ("transport-fragmented.mp4", [], ["-movflags", "+frag_keyframe+empty_moov+default_base_moof"]),
    ]:
        subprocess.run([
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
            *input_options, "-i", str(MEDIA / "wide.mp4"), "-c", "copy",
            *output_options, str(MEDIA / filename),
        ], check=True)
    for filename, codecs in [
        ("transport-hevc.mp4", ["-c:v", "libx265", "-preset", "ultrafast", "-x265-params", "log-level=error",
                                "-tag:v", "hvc1", "-c:a", "copy"]),
        ("transport-ac3.mp4", ["-c:v", "copy", "-c:a", "ac3"]),
        ("transport-eac3.mp4", ["-c:v", "copy", "-c:a", "eac3"]),
    ]:
        subprocess.run([
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
            "-i", str(MEDIA / "wide.mp4"), "-t", "6", *codecs,
            "-movflags", "+frag_keyframe+delay_moov+default_base_moof", str(MEDIA / filename),
        ], check=True)


if __name__ == "__main__":
    main()
