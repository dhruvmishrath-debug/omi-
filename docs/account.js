(()=>{
const $=id=>document.getElementById(id),modal=$('access'),action=$('action'),account=$('account'),menu=$('menuToggle')
let current='',busy=false,logged=false
const platforms={mac:'Mac',windows:'Windows'}
const api=async(path,post=true)=>{
 const res=await fetch('/api/'+path,{method:post?'POST':'GET',cache:'no-store'})
 if(!res.ok)throw Error(res.status)
 return res.status===204?{}:res.json()
}
menu.onclick=()=>menu.setAttribute('aria-expanded',String(document.querySelector('header').classList.toggle('expanded')))
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&menu.getAttribute('aria-expanded')==='true'){menu.click();menu.focus()}})
const main=$('primaryDevice')
if(main){
 const os=/Android/i.test(navigator.userAgent)?'android':/Win/.test(navigator.platform)?'windows':/Mac/.test(navigator.platform)&&navigator.maxTouchPoints<2?'mac':''
 if(os==='android'){main.textContent='Android · Coming soon';main.href='/android'}
 if(Object.hasOwn(platforms,os)){
  main.dataset.get=os;main.textContent='Download for '+platforms[os]+' ↓'
  $('platformNote').textContent=os==='mac'?'Apple silicon preview · Not notarised':'Windows x64 preview · Unsigned'
 }
}
function show(label,body,button,fn){
 $('accessTitle').textContent=label;$('detail').textContent=body
 action.hidden=!button;action.textContent=button||'';action.onclick=fn
 if(!modal.open)modal.showModal()
}
function update(value){
 logged=value
 account.removeAttribute('aria-busy')
 account.setAttribute('aria-label',logged?'Account · Sign out':'Sign in with Google')
 if(!logged){account.textContent='Sign in with Google';return}
 if(account.querySelector('img'))return
 const img=document.createElement('img')
 img.alt='';img.width=32;img.height=32;img.referrerPolicy='no-referrer'
 img.onerror=()=>{img.remove();account.textContent='My account'}
 img.src='/api/avatar'
 account.replaceChildren(img,'Account')
}
function retry(){show('Sign-in interrupted','Your choice is saved for this page. No file was downloaded.','Try again',()=>openAccess(current))}
async function download(){
 const platform=current
 const {ticket}=await api('ticket?platform='+platform)
 const form=document.createElement('form');form.method='post';form.action='/api/download'
 const field=document.createElement('input');field.name='ticket';field.value=ticket;field.type='hidden'
 form.append(field);document.body.append(form);form.submit();form.remove()
 show('Download requested','If your browser blocked the '+platforms[platform]+' download, start it manually.','Download now',()=>openAccess(platform))
}
async function openAccess(platform=''){
 if(busy)return
 busy=true;current=platform
 const warning=platform==='mac'?'Mac preview · Ad hoc signed, without Apple notarisation. macOS may block launch. ':platform==='windows'?'Windows preview · Unsigned. Windows may block installation. ':''
 try{
  const status=await api('session',false);update(status.logged)
  if(!status.enabled){
   show(platform?'Sign in for '+platforms[platform]:'Sign in to Omi',warning+'Google sign-in is unavailable on this preview. No download has started.','Try again',()=>openAccess(platform));return
  }
  if(logged&&platform){await download();return}
  if(logged){show('Sign out of Omi?','New downloads will require sign-in.','Sign out',async()=>{try{await api('logout');update(false);window.dispatchEvent(new Event('omi-logout'));modal.close()}catch{retry()}});return}
  const {to}=await api('login?platform='+platform+'&back='+location.pathname.slice(1))
  if(new URL(to).origin!=='https://accounts.google.com')throw Error('Unexpected provider')
  location.assign(to)
 }catch{retry()}finally{busy=false}
}
account.onclick=()=>openAccess()
document.querySelectorAll('[data-get]').forEach(b=>b.onclick=e=>{e.preventDefault();if(!modal.open)openAccess(b.dataset.get)})
$('dismiss').onclick=()=>modal.close()
window.addEventListener('pageshow',async event=>{
 history.replaceState({view:crypto.randomUUID()},'')
 if(event.persisted){modal.close();action.disabled=false;account.replaceChildren();account.setAttribute('aria-busy','true')}
 const q=new URLSearchParams(location.search),result=q.get('login')
 if(result==='complete'||result==='retry'){
   q.delete('login');const platform=q.get('platform');q.delete('platform')
   history.replaceState(history.state,'',location.pathname+(q.size?'?'+q:'')+location.hash)
   if(result==='retry'){current=Object.hasOwn(platforms,platform)?platform:'';retry();return}
   try{const {platform}=await api('continue');if(platform){await openAccess(platform);return}}catch{retry();return}
 }
 try{update((await api('session',false)).logged)}catch{update(false)}
})
})()

window.addEventListener('pagehide',()=>{const b=document.getElementById('account');b.replaceChildren();b.setAttribute('aria-busy','true')})
