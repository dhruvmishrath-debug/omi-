import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import {randomBytes,createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
const root=fileURLToPath(new URL('../docs/',import.meta.url))
const pages=['home','mac','windows','android','downloads','guide','compare','recipes']
const legacy=new Map([['/','/home'],['/index.html','/home'],['/win.html','/windows'],...pages.map(p=>['/'+p+'.html','/'+p])])
const nonce=()=>randomBytes(32).toString('base64url')
const hash=x=>createHash('sha256').update(x).digest('base64url')
const security={
 'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
 'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
 'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=()',
 'Cross-Origin-Resource-Policy':'same-origin','Cache-Control':'private, no-store'}
export function packages(){
 const paths=new Map()
 const name='Omi-Setup-1.1.0.exe'
 const file=path.resolve(root,'../review/installed',name)
 const sha256='1f1a07e4a8b16f9ac69cb3932db20feac833765bcb87f06f7ea947d6c815ff19'
 if(fs.existsSync(file)){
  const bytes=fs.readFileSync(file)
  if(createHash('sha256').update(bytes).digest('hex')!==sha256)throw Error('Installer mismatch')
  paths.set('windows',{name,parts:[file],size:bytes.length,sha256})
 }
 for(const item of JSON.parse(fs.readFileSync(root+'packages/manifest.json'))){
  const id={'Omi-macOS-arm64-preview.dmg':'mac','Omi-Windows-x64-preview.exe':'windows'}[item.name]
  if(id==='windows')continue
  if(!id||!['mac','windows'].includes(id))continue
  const parts=item.parts.map(f=>{
   if(!/^[\w.-]+$/.test(f)||f.startsWith('.'))throw Error('Invalid file')
   return root+'packages/'+f
  })
  const sha=createHash('sha256');let size=0
  for(const p of parts){const part=fs.readFileSync(p);sha.update(part);size+=part.length}
  if(sha.digest('hex')!==item.sha256)throw Error('Incorrect installer')
  paths.set(id,{...item,parts,size})
 }
 return paths
}
export function server({origin,client='',secret='',now=Date.now,request=fetch}){
 const store=packages(),sessions=new Map(),flows=new Map(),limits=new Map()
 const enabled=Boolean(client&&secret),redirect=origin+'/google/callback/'
 const timer=setInterval(()=>{for(const table of [sessions,flows,limits])for(const [k,v] of table)if(v.exp<=now())table.delete(k)},60000)
 timer.unref()
 const srv=http.createServer((req,res)=>{handle(req,res).catch(()=>{if(res.headersSent)return res.destroy();res.writeHead(500,security);res.end()})})
 srv.on('close',()=>clearInterval(timer))
 return srv
 async function handle(req,res){
  for(const [k,v] of Object.entries(security))res.setHeader(k,v)
  const end=(code,data='')=>{res.statusCode=code;res.end(data)}
  const json=(data,code=200)=>{res.setHeader('Content-Type','application/json');end(code,JSON.stringify(data))}
  const jump=(url,code=303)=>{res.setHeader('Location',url);end(code)}
  if(req.headers.host!==new URL(origin).host||!/^\/(?!\/)/.test(req.url))return end(400)
  const url=new URL(req.url,origin),p=url.pathname,q=url.searchParams
  if(url.origin!==origin)return end(400)
  const post=req.method==='POST'
  if(post&&req.headers.origin!==origin)return end(403)
  if(!['GET','HEAD','POST'].includes(req.method))return end(405)
  function cookie(name,value,age){
   res.appendHeader('Set-Cookie','__Host-omi-'+name+'='+value+'; HttpOnly; Secure; Path=/; SameSite=Lax; Max-Age='+age)
  }
  function read(name){return (req.headers.cookie||'').split(/; */).find(v=>v.startsWith('__Host-omi-'+name+'='))?.split('=')[1]}
  const sid=read('sid'),session=sessions.get(sid)
  if(session?.exp<=now())sessions.delete(sid)
  const logged=sessions.has(sid)
  if(p.startsWith('/api/')||p.startsWith('/google/')){
   const ip=req.socket.remoteAddress
   let rate=limits.get(ip)
   if(!rate||rate.exp<=now())limits.set(ip,rate={exp:now()+60000,n:0})
   if(++rate.n>90)return end(429)
   if(req.method==='HEAD')return end(405)
   if(p==='/api/demo'&&!post)return json({local:false,origin:null})
   if(p==='/api/session'&&!post)return json({enabled,logged})
   if(p==='/api/logout'&&post){sessions.delete(sid);flows.delete(read('flow'));cookie('sid','',0);cookie('flow','',0);return end(204)}
   if(p==='/api/login'&&post){
    if(!enabled)return end(503,'Google sign-in is not configured.')
    const platform=q.get('platform')||''
    if(platform&&!store.has(platform))return end(400)
    const back=pages.includes(q.get('back'))?'/'+q.get('back'):'/home'
    const id=nonce(),state=nonce(),verifier=nonce()
    flows.delete(read('flow'));flows.set(id,{state,verifier,platform,back,exp:now()+600000})
    cookie('flow',id,600)
    const params=new URLSearchParams({client_id:client,redirect_uri:redirect,response_type:'code',scope:'openid',state,code_challenge:hash(verifier),code_challenge_method:'S256'})
    return json({to:'https://accounts.google.com/o/oauth2/v2/auth?'+params})
   }
   if(p==='/google/callback/'&&!post){
    const id=read('flow'),f=flows.get(id)
    if(!f||f.exp<=now()||q.get('state')!==f.state)return end(400,'Invalid or expired login. Return to Omi to retry.')
    flows.delete(id);cookie('flow','',0)
    const retry=()=>jump(f.back+'?login=retry'+(f.platform?'&platform='+f.platform:''))
    if(!q.get('code')||q.has('error'))return retry()
    try{
     const result=await request('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id:client,client_secret:secret,code:q.get('code'),code_verifier:f.verifier,redirect_uri:redirect,grant_type:'authorization_code'}),redirect:'error',signal:AbortSignal.timeout(9000)})
     if(!result.ok)return retry()
     const token=(await result.json()).access_token
     if(!token)return retry()
     const info=await request('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(9000)})
     if(!info.ok||typeof (await info.json()).sub!=='string')return retry()
     sessions.delete(sid)
     const key=nonce()
     sessions.set(key,{exp:now()+3600000,pending:f.platform})
     cookie('sid',key,3600)
     return jump(f.back+(f.platform?'?login=complete':''))
    }catch{return retry()}
   }
   if(p==='/api/continue'&&post){
    if(!logged)return end(401)
    const platform=session.pending;session.pending=''
    return json({platform})
   }
   if(p==='/api/ticket'&&post){
    if(!logged)return end(401)
    const platform=q.get('platform')
    if(!store.has(platform))return end(404)
    if(session.last&&now()-session.last<1500)return end(429)
    session.last=now();session.ticket={id:nonce(),platform,exp:now()+30000}
    return json({ticket:session.ticket.id})
   }
   if(p==='/api/download'&&post){
    if(!logged)return end(401)
    let body=''
    for await(const chunk of req){body+=chunk;if(body.length>128)return end(413)}
    const t=session.ticket
    if(!t||sessions.get(sid)!==session||session.exp<=now()||t.exp<=now()||new URLSearchParams(body).get('ticket')!==t.id)return end(403)
    session.ticket=null
    const file=store.get(t.platform)
    res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="'+file.name+'"','Content-Length':file.size})
    for(const part of file.parts)for await(const buf of fs.createReadStream(part)){
     if(res.destroyed)return
     if(!res.write(buf))await new Promise(r=>{function ready(){res.off('close',ready);res.off('drain',ready);r()}res.once('close',ready);res.once('drain',ready)})
    }
    return res.end()
   }
   return end(404)
  }
  if(post)return end(405)
  if(legacy.has(p))return jump(legacy.get(p)+url.search,308)
  if(/^\/(packages|local-preview|public)(\/|$)/.test(p))return end(403)
  const asset=/^\/assets\/[a-z0-9_-]+\.[a-f0-9]{12}\.(png|webp|css|js)$/.test(p)
  const page=pages.includes(p.slice(1))
  const file=asset||p==='/sitemap.xml'||p==='/robots.txt'?p:page?p+'.html':'/404.html'
  const filename=root+'public'+file
  if(!fs.existsSync(filename))return end(404)
  const buf=fs.readFileSync(filename),tag='"'+hash(buf)+'"'
  res.setHeader('Content-Type',({js:'text/javascript',css:'text/css',webp:'image/webp',png:'image/png',html:'text/html; charset=utf-8',xml:'application/xml',txt:'text/plain'})[file.split('.').at(-1)])
  if(page)res.setHeader('Referrer-Policy','same-origin')
  res.setHeader('Cache-Control',asset?'public,max-age=31536000,immutable':'public,max-age=0,must-revalidate')
  res.setHeader('ETag',tag)
  if(file!=='/404.html'&&req.headers['if-none-match']===tag)return end(304)
  end(file==='/404.html'?404:200,buf)
 }
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const port=Number(process.env.PORT||8769)
 const origin='http://localhost:'+port
 const google=process.env.OMI_GOOGLE_FILE?JSON.parse(fs.readFileSync(process.env.OMI_GOOGLE_FILE)).web:null
 const configured=google?.redirect_uris?.includes(origin+'/google/callback/')||process.env.OMI_LOCAL_CALLBACK_CONFIRMED==='yes'
 server({origin,client:configured?google?.client_id:'',secret:configured?google?.client_secret:''}).listen(port,'127.0.0.1',()=>console.log('http://localhost:'+port+'/home'))
}
