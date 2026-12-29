import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';

export function createDemo({origin,key,enabled=false,dbPath=':memory:',call=fetch,limit=30}){
  const db=new DatabaseSync(dbPath);
  db.exec('CREATE TABLE IF NOT EXISTS usage (day TEXT, client TEXT, n INTEGER, PRIMARY KEY(day,client))');
  const reserve=db.prepare(`INSERT INTO usage(day,client,n) VALUES(?,?,1)
    ON CONFLICT(day,client) DO UPDATE SET n=n+1 RETURNING n`);
  const count=db.prepare('SELECT n FROM usage WHERE day=? AND client=?');
  const ready=Boolean(enabled&&key&&origin);
  let active=0;
  const server=createServer(async(req,res)=>{
    const send=(code,data)=>{res.writeHead(code,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(data));};
    if(req.url==='/health')return send(200,{ok:true,ready});
    if(!origin||req.headers.origin!==origin)return send(403,{error:'Origin rejected'});
    res.setHeader('Access-Control-Allow-Origin',origin);
    res.setHeader('Access-Control-Allow-Headers','Content-Type');
    res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
    if(req.method==='OPTIONS')return send(204,{});
    if(req.method!=='POST'||req.url!=='/chat')return send(404,{});
    if(!ready)return send(503,{error:'Live demo offline'});
    if(req.headers['content-type']!=='application/json')return send(415,{});
    let body;
    try{
      const chunks=[];let bytes=0;
      for await(const chunk of req){bytes+=chunk.length;if(bytes>4096)return send(413,{});chunks.push(chunk);}
      body=JSON.parse(Buffer.concat(chunks).toString());
    }catch{return send(400,{});}
    const {client,prompt}=body??{};
    if(typeof client!=='string'||!/^[-a-f0-9]{36}$/.test(client)||typeof prompt!=='string'||!prompt.trim()||prompt.length>500||/gsk_|sk-proj-|BEGIN .*PRIVATE KEY/i.test(prompt))return send(400,{error:'Use a short question without credentials.'});
    const day=new Date().toISOString().slice(0,10);
    if(active>=2)return send(503,{error:'Busy. Try later.'});
    let remaining;
    try{
      db.prepare('DELETE FROM usage WHERE day < ?').run(day);
      if(count.get(day,client)?.n>=6)return send(429,{remaining:0});
      if(count.get(day,'total')?.n>=limit)return send(429,{error:'Daily demo capacity reached.'});
      reserve.get(day,'total');
      remaining=6-reserve.get(day,client).n;
    }catch{return send(503,{});}
    active++;
    try{
      const response=await call('https://api.groq.com/openai/v1/chat/completions',{
        method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},
        signal:AbortSignal.timeout(12000),redirect:'error',
        body:JSON.stringify({model:'openai/gpt-oss-20b',reasoning_effort:'low',max_completion_tokens:512,
          messages:[{role:'system',content:'You are Omi in a website demo. Answer briefly in the user language. You have no access to files, screens or tools. Never claim to perform actions. Never request credentials.'},{role:'user',content:prompt.trim()}]})
      });
      if(!response.ok)throw Error();
      const reply=(await response.json()).choices?.[0]?.message?.content;
      if(typeof reply!=='string'||!reply.trim())throw Error();
      return send(200,{reply,remaining});
    }catch{
      db.prepare('UPDATE usage SET n=n-1 WHERE day=? AND client=?').run(day,client);
      return send(503,{error:'Provider unavailable. No reply deducted.'});
    }finally{active--;}
  });
  server.on('close',()=>db.close());
  return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  createDemo({origin:process.env.SITE_ORIGIN,key:process.env.GROQ_API_KEY,
    enabled:process.env.FREE_TIER_CONFIRMED==='yes',dbPath:process.env.DB_PATH||'quota.sqlite'})
    .listen(Number(process.env.PORT||8080),'0.0.0.0');
}
