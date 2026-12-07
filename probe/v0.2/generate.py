import subprocess as s
from pathlib import Path
import os
os.chdir(Path(__file__).resolve().parent)
Path('media').mkdir(exist_ok=True)
def make(name,w,h,video='libx264',audio='aac'):
    opts=['-preset','ultrafast','-crf','25'] if video=='libx264' else ['-preset','ultrafast','-crf','28','-x265-params','pools=2:frame-threads=2','-tag:v','hvc1']
    s.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','lavfi','-i',f'testsrc2=size={w}x{h}:rate=24','-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','12','-vf',f'drawbox=x=(iw-ih)/2:y=0:w=ih:h=ih:color=white:t=5','-c:v',video,*opts,'-threads','4','-pix_fmt','yuv420p','-c:a',audio,'-b:a','128k','-movflags','+faststart',f'media/{name}.mp4'],check=True)
for name,w,h,v,a in [('h264-720',1280,720,'libx264','aac'),('h264-1080',1920,1080,'libx264','aac'),('h264-4k',3840,2160,'libx264','aac'),('hevc-1080',1920,1080,'libx265','aac'),('hevc-4k',3840,2160,'libx265','aac'),('ac3',1280,720,'libx264','ac3'),('eac3',1280,720,'libx264','eac3'),('wide',1280,544,'libx264','aac')]:
    print(name,flush=True); make(name,w,h,v,a)
s.run(['ffmpeg','-loglevel','error','-y','-i','media/h264-720.mp4','-c','copy','-hls_time','3','-hls_list_size','0','media/test.m3u8'],check=True)
Path('media/test.vtt').write_text('WEBVTT\n\n00:00:01.000 --> 00:00:10.000\nVIDAA subtitle test\n')
