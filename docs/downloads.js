const repo='dhruvmishrath-debug/omi-';
const targets=[
  ['mac','Mac',/^Omi-macOS-arm64\.dmg$/],
  ['win','Windows',/^Omi-Setup-\d+\.\d+\.\d+\.exe$/],
  ['android','Android',/^Omi-Android\.apk$/],
];
function installers(releases){
  if(!Array.isArray(releases)) throw Error('Unavailable');
  const links=[];
  for(const [id,label,pattern] of targets){
    for(const release of releases){
      if(release.draft || release.prerelease || !/^v?\d+\.\d+\.\d+$/.test(release.tag_name)) continue;
      const file=release.assets?.find(a=>a.state==='uploaded' && a.size>0 && pattern.test(a.name));
      if(!file) continue;
      const href='https://github.com/'+repo+'/releases/download/'+release.tag_name+'/'+file.name;
      if(file.browser_download_url!==href) continue;
      links.push({id,label,href,version:release.tag_name});
      break;
    }
  }
  return links;
}
async function loadDownloads(){
  const status=document.getElementById('status');
  const available=new Set();
  function render(id,label,href,version,preview=false){
    const target=document.getElementById(id);
    if(!target)return;
    const link=document.createElement('a');
    link.href=href;
    link.textContent='↓ Download for '+label;
    link.title=version;
    if(preview)link.download=href.split('/').pop();
    const note=document.createElement('small');
    note.textContent=version;
    target.replaceChildren(link,note);
    available.add(id);
  }
  const dmg='local-preview/Omi-macOS-arm64-preview.dmg';
  if(document.getElementById('mac')&&['127.0.0.1','localhost','[::1]'].includes(location.hostname)){
    try{
      const res=await fetch(dmg,{method:'HEAD',cache:'no-store'});
      if(res.ok&&Number(res.headers.get('Content-Length'))>1000000){
        render('mac','Mac',dmg,'42 MB · Local preview · Ad hoc signed, not notarized',true);
        status.textContent='Local Mac preview available';
      }
    }catch{}
  }
  let offline=false;
  try{
    const res=await fetch('https://api.github.com/repos/'+repo+'/releases?per_page=50',{signal:AbortSignal.timeout(6000)});
    if(!res.ok)throw Error();
    for(const item of installers(await res.json()))render(item.id,item.label,item.href,'Stable · '+item.version);
  }catch{offline=true;}
  for(const [id,label] of targets){
    const target=document.getElementById(id);
    if(!target||available.has(id))continue;
    const details={
      mac:['Mac preview','The public DMG is awaiting distribution signing and notarization.'],
      win:['Windows build','The installer needs signing and a clean Windows install test.'],
      android:['Android build','The APK needs a release signature and a Google sign-in check before installation.']
    };
    const [title,reason]=details[id];
    const badge=document.createElement('strong'),note=document.createElement('small'),link=document.createElement('a');
    badge.textContent=title;
    note.textContent=reason;
    link.href='https://github.com/'+repo+(id==='android'?'/actions?query=branch%3Aomi%2Fwindows-download-center':'/releases');
    link.textContent=id==='android'?'View build progress ↗':'Check releases ↗';
    target.replaceChildren(badge,note,link);
    if(offline){
      const link=document.createElement('a');
      link.href='https://github.com/'+repo+'/releases';
      link.textContent='Check '+label+' releases ↗';
      target.replaceChildren(link);
    }
  }
  status.textContent=available.size?'Available packages shown below':offline?'Could not check releases':'No public installers yet';
}
if(typeof module!=='undefined')module.exports=installers;
else loadDownloads();
