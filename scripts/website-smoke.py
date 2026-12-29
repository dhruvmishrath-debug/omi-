"""Run with Python 3 and the path to a locally installed Chrome executable."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from threading import Thread


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


with tempfile.TemporaryDirectory() as d:
 root=Path(d)/"docs"
 shutil.copytree(Path(__file__).resolve().parents[1]/'docs',root,ignore=shutil.ignore_patterns('local-preview'))
 page=root/'local-preview/check.html'
 page.parent.mkdir()
 with (page.parent/'Omi-macOS-arm64-preview.dmg').open('wb') as mock:
  mock.truncate(1100000)
 server=ThreadingHTTPServer(('127.0.0.1',0),partial(QuietHandler,directory=str(root)))
 Thread(target=server.serve_forever,daemon=True).start()
 page.write_text("""<body><script>
 async function check(){
 for(const name of ['index','mac','win','android','downloads','guide','compare','recipes']){
 for(const width of [360,390,768,1360]){
 const frame=document.createElement('iframe');
 frame.width=width;frame.height=940;frame.src='../'+name+'.html';
 await new Promise(done=>{frame.onload=done;document.body.append(frame)});
 const w=frame.contentWindow,d=w.document;
 await new Promise(done=>setTimeout(done,120));
 const ok=(val,msg)=>{if(!val)throw Error(name+' '+width+' '+msg)};
 ok(d.documentElement.scrollWidth<=width,'overflow '+d.documentElement.scrollWidth);
 const sky=d.querySelector('#sky');
 ok(sky&&sky.offsetWidth>=44,'theme switch');
 if(w.localStorage.getItem('omi-website-theme'))ok(d.documentElement.dataset.sky==='night','persistent night');
 if(d.documentElement.dataset.sky==='day')sky.click();
 ok(sky.getAttribute('aria-checked')==='true','night');
 sky.click();
 ok(d.documentElement.dataset.sky==='day'&&sky.getAttribute('aria-checked')==='false','day');
 sky.click();
 ok(w.localStorage.getItem('omi-website-theme')==='night','theme saved');
 const pet=d.querySelector('#mini');
 pet.setPointerCapture=()=>{};
 const pointer=(x)=>({isPrimary:true,button:0,pointerId:1,clientX:x,clientY:120});
 pet.onpointerdown(pointer(80));pet.onpointermove(pointer(140));
 ok(pet.style.backgroundPosition.includes('10%'),'right');
 pet.onpointermove(pointer(60));ok(pet.style.backgroundPosition.includes('20%'),'left');
 pet.onpointerup(pointer(60));
 pet.click();ok(!d.querySelector('#petMenu').hidden,'menu');
 d.querySelector('#pause').click();d.querySelector('#hide').click();ok(pet.hidden,'hide');
 d.querySelector('#showMini').click();ok(!pet.hidden,'show');
 pet.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowLeft'}));ok(pet.style.left,'move');
 if(name==='index'||name==='downloads'||name==='mac')ok(d.querySelector('#mac a[download]'),'DMG');
 for(const link of d.querySelectorAll('#win a,#mac a'))ok(link.hasAttribute('download')&&link.origin===w.location.origin&&link.pathname.endsWith(link.closest('#mac')?'.dmg':'.exe'),'direct desktop installer');
 for(const card of d.querySelectorAll('.installer'))ok(card.querySelector('a[href]')&&!card.querySelector('button[disabled]'),'immediate release links');
 for(const dev of d.querySelectorAll('.device')){
 ok(dev.querySelector('.tools span').textContent==='Ask'&&!dev.querySelector('.tools button')?.textContent.includes('Ask')&&!dev.querySelector('.tools').textContent.includes('⌄ Ask'),'Ask only');
 if(!dev.offsetWidth)continue;
 const send=dev.querySelector('form button');send.scrollIntoView({block:'center',behavior:'instant'});const r=send.getBoundingClientRect();
 ok(d.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===send,'send covered');
 dev.querySelector('input').value='<sample>';dev.querySelector('form').requestSubmit();
 const log=dev.querySelector('.log').textContent;
 ok(log.includes('<sample>')&&!log.includes('Omi · Demo'),'chat');
 let invalid=false;
 dev.querySelector('input').oninvalid=()=>{invalid=true;};
 send.click();
 dev.querySelector('input').value='   ';dev.querySelector('form').requestSubmit();
 ok(!invalid&&dev.querySelector('.log').textContent===log,'empty submit');
 }
 if(name==='index'||name==='mac'){
   if(width<681&&name==='index')d.querySelector('#desktopDemo').click();
   const dev=d.querySelector('.desktop');
   const input=dev.querySelector('.room input');input.value='preserve draft';
   for(const tool of ['Browser','Files','Terminal','Activity','Settings','Search','Library']){
     const b=dev.querySelector('[data-action="'+tool+'"]');
     if(tool==='Browser'){
       b.scrollIntoView({block:'center',behavior:'instant'});
       const pos=b.getBoundingClientRect();
       ok(pos.width>0&&d.elementFromPoint(pos.x+pos.width/2,pos.y+pos.height/2)?.closest('button')===b,'browser hidden');
     }
     b.click();
     const panel=dev.querySelector('.workspacePanel');
     ok(!panel.hidden&&panel.querySelector('strong').textContent===tool,'panel '+tool);
     if(tool==='Browser'){
       panel.querySelector('[aria-label="Next demo page"]').click();
       ok(panel.querySelector('a').getAttribute('href')==='downloads.html','browser navigation');
     }
     panel.querySelector('.panelTop button').click();
     ok(panel.hidden&&input.value==='preserve draft','return from '+tool);
   }
 }
 frame.remove();
 }}
 }
 check().then(()=>document.body.textContent='PASS').catch(e=>document.body.textContent='FAIL '+e.message)
 </script>""")
 try:
  out=subprocess.run([sys.argv[1],'--headless','--no-first-run','--disable-sync','--disable-background-networking','--host-resolver-rules=MAP api.github.com ~NOTFOUND','--user-data-dir='+d,'--virtual-time-budget=18000','--dump-dom',f'http://127.0.0.1:{server.server_port}/local-preview/check.html'],capture_output=True,text=True,timeout=30)
  assert out.returncode==0 and '<body>PASS</body>' in out.stdout, out.stdout[-220:]
  print('Website smoke passed for eight pages at four widths')
 finally:
  server.shutdown()
  server.server_close()
