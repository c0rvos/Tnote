"""Smoke test the local APK in a dedicated, read-only emulator session."""
import os
from pathlib import Path
import re
import subprocess
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parents[1]
adb = Path(os.environ['LOCALAPPDATA']) / 'Android/Sdk/platform-tools/adb.exe'
app = 'app.tnote.journal'
out = root/'test-results'
out.mkdir(exist_ok=True)

def run(*args):
    return subprocess.check_output([adb,'-s','emulator-5572',*args],timeout=180)

def screen(name):
    (out / (name+'.png')).write_bytes(run('exec-out','screencap','-p'))

def controls():
    for attempt in range(3):
        try:
            run('shell','uiautomator','dump','/data/local/tmp/tnote.xml')
            break
        except subprocess.CalledProcessError:
            if attempt==2:
                raise
    return list(ET.fromstring(run('exec-out','cat','/data/local/tmp/tnote.xml')).iter('node'))

def find(text,field=False):
    for _ in range(3):
        nodes = controls()
        for node in nodes:
            if field and node.get("class")!="android.widget.EditText":
                continue
            if text in (node.get('text'),node.get('content-desc'),node.get('hint')):
                return list(map(int,re.findall(r'\d+',node.get('bounds'))))
    print([(x.get('text'),x.get('content-desc')) for x in nodes if x.get('package')==app])
    raise AssertionError(text)

def tap(text,field=False):
    x,y,x1,y1=find(text,field)
    run('shell','input','tap',str((x+x1)//2),str((y+y1)//2))

def fill(label,value):
    tap(label,True)
    run('shell','input','text',value)
    run('shell','input','keyevent','KEYCODE_BACK')

def launch():
    print(run('shell','am','start','-W',app+'/.MainActivity').decode())
    controls()

if __name__=='__main__':
    try:
        print(run('install','-r',str(root/'release/0.2.1/Tnote-0.2.1-android.apk')).decode())
        launch()
        find('Welcome to Tnote')
        screen('android-welcome')
        tap('Continue locally')
        fill('Account name','personal')
        tap('Save')
        tap('Add trade')
        fill('Instrument','TEST')
        fill('Profit or loss · Net','100')
        tap('Save')
        find('+100.00')
        screen('android-home')
        run('shell','am','force-stop',app)
        launch()
        find('+100.00')
        for title in ('Calendar','Trades','Strategies','More','Settings'):
            tap(title)
            find(title)
            screen('android-'+title)
            if title=='Calendar':
                for view in ('Week','Year','Day','Month'):
                    tap(view)
                    find('Realized P&L · USD')
                    screen('android-'+view)
                    if view=='Day':
                        find('+  Add trade manually')
        tap('Light')
        tap('Advanced')
        tap('Home')
        find('+100.00')
        screen('android-light')
        tap('More')
        tap('Analytics')
        find('Performance')
        screen('android-analytics')
        print('Android smoke test passed')
    except Exception:
        screen('android-failure')
        raise
