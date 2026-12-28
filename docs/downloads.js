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
  try{
    const res=await fetch('https://api.github.com/repos/'+repo+'/releases?per_page=50',{signal:AbortSignal.timeout(8000)});
    if(!res.ok) throw Error('Unavailable');
    const links=installers(await res.json());
    for(const {id,label,href,version} of links){
      const link=document.createElement('a');
      link.href=href;
      link.textContent='↓ Download for '+label;
      link.title='Omi '+version;
      document.getElementById(id).replaceChildren(link);
    }
    status.textContent=links.length?'Stable releases on GitHub':'Installers are being prepared';
  }catch{
    status.textContent='Could not check availability. See Releases ↗';
    for(const [id,label] of targets)document.getElementById(id).firstElementChild.textContent=label+' · status unknown';
  }
}
if(typeof module!=='undefined')module.exports=installers;
else loadDownloads();
