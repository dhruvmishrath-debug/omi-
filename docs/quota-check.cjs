const assert=require('node:assert/strict')
const crypto=require('node:crypto')
const chat=require('./api/chat.js').withStore
async function check(){
 const blob=await import('@vercel/blob')
 const account=crypto.randomBytes(32).toString('base64url')
 const path='daily/'+account+'.json'
 const secret=crypto.randomBytes(32).toString('hex')
 process.env.OMI_WEB_CLIENT_SECRET=secret
 process.env.GROQ_API_KEY='fixture'
 const provider=global.fetch
 let calls=0
 global.fetch=(url,...args)=>{
  if(String(url).startsWith('https://api.groq.com/')){
   calls++
   return Response.json({choices:[{message:{content:'ok'}}]})
  }
  return provider(url,...args)
 }
 try{
  for(let i=0;i<7;i++){
   const value=Buffer.from(JSON.stringify({quota:account,id:i%2,exp:Date.now()+60000})).toString('base64url')
   const mac=crypto.createHmac('sha256',secret).update('omi-v1:session:'+value).digest('base64url')
   const req={method:'POST',headers:{origin:'https://omi-workspace-delta.vercel.app','content-type':'application/json'},body:{prompt:'check'},cookies:{'__Host-omi-session':value+'.'+mac}}
   const res={setHeader(){},status(n){this.code=n;return this},json(x){return x}}
   const result=await chat(req,res,()=>blob)
   assert.equal(res.code,i===6?429:200,result.error)
   assert.equal(result.remaining,Math.max(0,5-i))
   await new Promise(r=>setTimeout(r,1050))
  }
  assert.equal(calls,6)
  console.log('Private quota check passed')
 }finally{global.fetch=provider;await blob.del(path)}
}
if(process.env.VERCEL_ENV==='production')check().catch(e=>{console.error(e.name,e.actual,e.expected);process.exitCode=1})
