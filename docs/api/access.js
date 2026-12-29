const crypto=require('node:crypto')
const fs=require('node:fs')
const {Readable}=require('node:stream')
const {pipeline}=require('node:stream/promises')
const origin='https://omi-workspace-delta.vercel.app'
const redirect=origin+'/google/callback/'
const rand=()=>crypto.randomBytes(32).toString('base64url')
const rates=new Map()
const targets=new Map([['mac','Omi-macOS-arm64-preview.dmg'],['windows','Omi-Setup-1.1.0.exe']])
async function* files(platform){
 if(platform==='mac'){
  yield* fs.createReadStream('packages/Omi-macOS-arm64-preview.dmg')
  return
 }
 for(let i=0;i<3;i++){
  const b=await fs.promises.readFile('vault/w'+i+'.bin')
  const dec=crypto.createDecipheriv('aes-256-gcm',Buffer.from(process.env.OMI_WINDOWS_110_KEY,'base64'),b.subarray(0,12))
  dec.setAAD(Buffer.from('windows-1.1-'+i))
  dec.setAuthTag(b.subarray(-16))
  const bytes=dec.update(b.subarray(12,-16))
  dec.final()
  for(let j=0;j<bytes.length;j+=65536)yield bytes.subarray(j,j+65536)
 }
}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store')
 res.setHeader('Referrer-Policy','no-referrer')
 const end=(n,data)=>{res.statusCode=n;if(data)res.setHeader('Content-Type','application/json');res.end(data&&JSON.stringify(data))}
 const client=process.env.OMI_WEB_CLIENT_ID,secret=process.env.OMI_WEB_CLIENT_SECRET
 const enabled=Boolean(client&&secret&&process.env.VERCEL_ENV==='production')
 const q=req.query||{},op=q.op
 if(req.headers.host!==new URL(origin).host)return end(403)
 if(req.method!==(['session','callback','avatar'].includes(op)?'GET':'POST'))return end(405)
 if(req.method==='POST'&&req.headers.origin!==origin)return end(403)
 const now=Date.now()
 const key=req.headers['x-real-ip']||req.socket.remoteAddress
 if(rates.size>5000)for(const [id,r] of rates)if(r.until<=now)rates.delete(id)
 let rate=rates.get(key)
 if(!rate||rate.until<=now)rates.set(key,rate={until:now+60000,count:0})
 if(++rate.count>90)return end(429)
 const cookies=[]
 function set(name,val,age){
  cookies.push('__Host-omi-'+name+'='+val+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+age)
  res.setHeader('Set-Cookie',cookies)
 }
 function sign(name,text){return crypto.createHmac('sha256',secret).update('omi-v1:'+name+':'+text).digest('base64url')}
 function seal(name,data,age){
  const val=Buffer.from(JSON.stringify({...data,exp:now+age*1000})).toString('base64url')
  set(name,val+'.'+sign(name,val),age)
 }
 function read(name){
  try{
   const [val,mac]=req.cookies['__Host-omi-'+name].split('.')
   if(!crypto.timingSafeEqual(Buffer.from(mac),Buffer.from(sign(name,val))))return
   const o=JSON.parse(Buffer.from(val,'base64url'))
   if(o.exp>now)return o
  }catch{}
 }
 function photoKey(){return crypto.createHmac('sha256',secret).update('omi-avatar-v1').digest()}
 function validPhoto(value){
  if(typeof value!=='string'||value.length>900)return false
  try{
   const u=new URL(value)
   return u.protocol==='https:'&&/^lh[0-9]+[.]googleusercontent[.]com$/.test(u.hostname)&&!u.port&&!u.username&&!u.password
  }catch{return false}
 }
 const session=enabled&&read('session')
 if(op==='session')return end(200,{enabled,logged:!!session,available:{
  mac:fs.existsSync('packages/Omi-macOS-arm64-preview.dmg'),
  windows:Boolean(process.env.OMI_WINDOWS_110_KEY)&&[0,1,2].every(i=>fs.existsSync('vault/w'+i+'.bin'))
 }})
 if(!enabled)return end(503)
 if(op==='logout'){for(const id of ['flow','session','continue','ticket'])set(id,'',0);return end(204)}
 if(op==='login'){
  const platform=q.platform||''
  if(platform&&!targets.has(platform))return end(400)
  const back=['home','mac','windows','android','downloads','compare','guide','recipes'].includes(q.back)?q.back:'home'
  const state=rand(),verifier=rand()
  seal('flow',{platform,back,state,verifier},600)
  const params=new URLSearchParams({client_id:client,redirect_uri:redirect,response_type:'code',scope:'openid profile',prompt:'select_account',state,code_challenge_method:'S256',code_challenge:crypto.createHash('sha256').update(verifier).digest('base64url')})
  return end(200,{to:'https://accounts.google.com/o/oauth2/v2/auth?'+params})
 }
 if(op==='callback'){
  const flow=read('flow')
  if(!flow||flow.state!==q.state)return end(400,{error:'Login expired. Return to Omi and try again.'})
  set('flow','',0)
  const back='/'+flow.back
  const go=path=>{res.setHeader('Location',path);end(303)}
  const retry=()=>go(back+'?login=retry&platform='+flow.platform)
  if(!q.code||q.error)return retry()
  try{
   const token=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id:client,client_secret:secret,code:q.code,redirect_uri:redirect,code_verifier:flow.verifier,grant_type:'authorization_code'}),redirect:'error',signal:AbortSignal.timeout(9000)})
   if(!token.ok)return retry()
   const {access_token}=await token.json()
   if(!access_token)return retry()
   const info=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+access_token},redirect:'error',signal:AbortSignal.timeout(9000)})
   if(!info.ok)return retry()
   const profile=await info.json()
   if(!profile.sub)return retry()
   const id=rand()
   let photo=''
   if(validPhoto(profile.picture)){
    const iv=crypto.randomBytes(12)
    const cipher=crypto.createCipheriv('aes-256-gcm',photoKey(),iv)
    cipher.setAAD(Buffer.from(id))
    photo=Buffer.concat([iv,cipher.update(profile.picture,'utf8'),cipher.final(),cipher.getAuthTag()]).toString('base64url')
   }
   seal('session',{id,photo,quota:sign('account',profile.sub)},3600)
   seal('continue',{id,platform:flow.platform},90)
   return go(back+(flow.platform?'?login=complete':''))
  }catch{return retry()}
 }
 if(!session)return end(401)
 if(op==='avatar'){
  if(!session.photo)return end(404)
  try{
   const raw=Buffer.from(session.photo,'base64url')
   const dec=crypto.createDecipheriv('aes-256-gcm',photoKey(),raw.subarray(0,12))
   dec.setAAD(Buffer.from(session.id))
   dec.setAuthTag(raw.subarray(-16))
   const url=Buffer.concat([dec.update(raw.subarray(12,-16)),dec.final()]).toString()
   if(!validPhoto(url))return end(404)
   const image=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(4500)})
   const type=image.headers.get('content-type')?.split(';')[0]
   if(!image.ok||!['image/png','image/jpeg','image/webp'].includes(type))return end(404)
   const chunks=[];let size=0
   for await(const bytes of image.body){size+=bytes.length;if(size>524288)return end(404);chunks.push(bytes)}
   res.setHeader('Content-Type',type)
   res.setHeader('Cross-Origin-Resource-Policy','same-origin')
   return res.end(Buffer.concat(chunks))
  }catch{return end(404)}
 }
 if(op==='continue'){
  const data=read('continue')
  set('continue','',0)
  return end(200,{platform:data?.id===session.id?data.platform:''})
 }
 if(op==='ticket'){
  if(!targets.has(q.platform))return end(404)
  const ticket=rand()
  seal('ticket',{id:session.id,ticket,platform:q.platform},45)
  return end(200,{ticket})
 }
 if(op==='download'){
  const data=read('ticket')
  if(!data||data.id!==session.id||data.ticket!==req.body?.ticket||!targets.has(data.platform))return end(403)
  set('ticket','',0)
  res.setHeader('Content-Type','application/octet-stream')
  res.setHeader('Content-Disposition','attachment; filename="'+targets.get(data.platform)+'"')
  await pipeline(Readable.from(files(data.platform)),res)
  return
 }
 end(404)
}
