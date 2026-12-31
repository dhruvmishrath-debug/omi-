import {server,packages} from './server.mjs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
const origin='http://127.0.0.1:8784'
let clock=Date.now(),tokens=0
// Only the outbound provider exchange is substituted. No test routes, users or credentials in preview.
const srv=server({origin,now:()=>clock,client:'unit',secret:'unit',request:async(url,options)=>{
 if(url.endsWith('/token')){
  tokens++
  assert.equal(options.body.get('redirect_uri'),origin+'/google/callback/')
  assert.equal(createHash('sha256').update(options.body.get('code_verifier')).digest('base64url'),challenge)
  return options.body.get('code')==='rejected'?Response.json({},{status:400}):Response.json({access_token:'unit'})
 }
 assert.equal(options.headers.Authorization,'Bearer unit')
 return Response.json({sub:'testing'})
}})
await new Promise(r=>srv.listen(8784,'127.0.0.1',r))
let challenge,session=''
const call=(url,cookie='',body,src=origin)=>fetch(origin+url,{headers:{Cookie:cookie,Origin:src},redirect:'manual',...(body===undefined?{}:{method:'POST',body})})
const post=(url,body='')=>call(url,session,body)
const cookie=(r,name)=>r.headers.getSetCookie().find(v=>v.includes('omi-'+name+'=')).split(';')[0]
const checkCookie=r=>assert.ok(r.headers.getSetCookie().every(v=>v.includes('HttpOnly')&&v.includes('SameSite=Lax')&&v.includes('Secure')))
async function login(platform='',code='ok'){
 const start=await post('/api/login?back=downloads&platform='+platform)
 checkCookie(start)
 const params=new URL((await start.json()).to).searchParams
 challenge=params.get('code_challenge')
 assert.equal(params.get('scope'),'openid')
 const c=cookie(start,'flow')
 const path='/google/callback/?state='+params.get('state')+(code?'&code='+code:'&error=access_denied')
 assert.equal((await call(path+'x','')).status,400)
 const done=await call(path,c)
 assert.equal(done.status,303)
 assert.equal((await call(path,c)).status,400)
 if(code!=='ok'){assert.equal(done.headers.get('location'),'/downloads?login=retry&platform='+platform);return}
 checkCookie(done);session=cookie(done,'sid')
 assert.equal(done.headers.get('location'),'/downloads'+(platform?'?login=complete':''))
}
try{
 for(const [old,route] of Object.entries({'/':'home','/index.html':'home','/mac.html':'mac','/win.html':'windows','/windows.html':'windows','/android.html':'android','/downloads.html':'downloads','/compare.html':'compare','/guide.html':'guide','/recipes.html':'recipes'})){
 const r=await call(old+'?x=abc')
 assert.equal(r.status,308);assert.equal(r.headers.get('location'),'/'+route+'?x=abc')
 const page=await call('/'+route);assert.equal(page.status,200);assert.match(await page.text(),new RegExp('<title>'+route+' [|] Omi</title>','i'))
 }
 console.log('10 redirects and 8 public routes passed')
 for(const name of ['/not-found','/.env','/server.mjs','/api/chat.js','/assets/app.js.map','/api/download','/packages/Omi-macOS-arm64-preview.dmg','/packages/Windows-x64-0.part','/local-preview/test','/public/home.html']){
 const r=await call(name);assert.ok([403,404].includes(r.status));assert.equal(r.headers.get('content-disposition'),null)
 }
 assert.equal((await post('/api/download')).status,401)
 assert.equal((await call('/api/ticket?platform=windows','__Host-omi-sid=invalid','')).status,401)
 assert.equal((await call('/api/login','','','https://invalid.example')).status,403)
 console.log('Anonymous, invalid, static installer, arbitrary path, CSRF and map requests rejected')
 await login('mac','');await login('mac','rejected');await login()
 assert.equal((await (await post('/api/continue')).json()).platform,'')
 assert.equal((await post('/api/ticket?platform=android')).status,404)
 assert.equal((await post('/api/ticket?platform=../etc')).status,404)
 console.log('Cancel, failed exchange, retry, standard login, disabled Android passed')
 for(const [id,file] of packages()){
 await login(id)
 assert.equal((await (await post('/api/continue')).json()).platform,id)
 assert.equal((await (await post('/api/continue')).json()).platform,'')
 const url='/api/ticket?platform='+id
 const {ticket}=await (await post(url)).json()
 assert.equal((await post(url)).status,429)
 const body=new URLSearchParams({ticket})
 assert.equal((await call('/api/download','',body)).status,401)
 const res=await post('/api/download',body)
 assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'private, no-store')
 assert.equal(res.headers.get('content-type'),'application/octet-stream')
 const bytes=Buffer.from(await res.arrayBuffer())
 assert.equal(createHash('sha256').update(bytes).digest('hex'),file.sha256)
 assert.equal(id==='mac'?bytes.subarray(-512,-508).toString():bytes.subarray(0,2).toString(),id==='mac'?'koly':'MZ')
 assert.equal((await post('/api/download',body)).status,403)
 console.log(id,bytes.length,'verified SHA-256, format, duplicate, refresh, copied ticket')
 clock+=2000
 const expiring=(await (await post(url)).json()).ticket
 clock+=31000;assert.equal((await post('/api/download','ticket='+expiring)).status,403)
 assert.equal((await post('/api/logout')).status,204)
 assert.equal((await post(url)).status,401)
 }
 await login('mac');clock+=3600001;assert.equal((await post('/api/ticket?platform=mac')).status,401)
 for(let i=0;i<90;i++)await call('/api/session')
 assert.equal((await call('/api/session')).status,429)
 console.log('Logout, expired session, expired ticket and rate limit passed. Simulated Google only.')
}finally{srv.close()}
