import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import handler from '../docs/api/chat.js';
test('Vercel live trial allows six replies, rejects seventh and does not charge failures',async t=>{
  process.env.GROQ_API_KEY='fixture';
  process.env.OMI_WEB_CLIENT_SECRET='test';
  process.env.VERCEL_ENV='production';
  const records=new Map();
  const store={
    async get(path){const data=records.get(path);return data&&{stream:data,blob:{etag:data}}},
    async put(path,data,opts){
      if(records.get(path)!==opts.ifMatch)throw Error('precondition');
      records.set(path,data)
    }
  };
  const session=(id,quota='x'.repeat(43),exp=Date.now()+60000)=>{
    const value=Buffer.from(JSON.stringify({id,quota,exp})).toString('base64url');
    return {'__Host-omi-session':value+'.'+createHmac('sha256','test').update('omi-v1:session:'+value).digest('base64url')}
  };
  const chat=(req,res)=>handler.withStore(req,res,()=>store);
  const req={method:'POST',headers:{origin:'https://omi-workspace-delta.vercel.app','content-type':'application/json'},body:{prompt:'test',client:'a'.repeat(36)}};
  const res={setHeader(name,value){if(name==='Set-Cookie')req.headers.cookie=value.split(';')[0];},status(code){this.code=code;return this;},json(x){return x;}};
  for(const cookies of [{},session(1,undefined,1),{'__Host-omi-session':'bad'}]){
    await chat({...req,cookies},res);assert.equal(res.code,401)
  }
  req.cookies=session(1);
  const provider=t.mock.method(globalThis,'fetch',async()=>Response.json({choices:[{message:{content:'hello'}}]}));
  provider.mock.mockImplementationOnce(async()=>{throw Error('unavailable');});
  await chat(req,res);
  assert.equal(res.code,503);
  for(const remaining of [5,4,3,2,1,0])assert.deepEqual(await chat({...req,cookies:session(remaining%2)},res),{reply:'hello',remaining});
  await chat(req,res);
  assert.equal(res.code,429);
  assert.equal(provider.mock.callCount(),7);
  const results=await Promise.all(Array.from({length:9},(_,i)=>chat({...req,cookies:session(i,'y'.repeat(43))},{...res})));
  assert.equal(results.filter(r=>r.reply).length,6);
  req.headers.origin='https://unknown.example';
  await chat(req,res);
  assert.equal(res.code,403);
});

test('only an explicitly configured HTTPS domain can join the production site',async()=>{
  process.env.OMI_SITE_ORIGIN='https://omi.example.org';
  process.env.GROQ_API_KEY='fixture';
  try{
    const req={method:'POST',headers:{origin:'https://omi.example.org'}};
    const res={setHeader(){},status(code){this.code=code;return this;},json(x){return x;}};
    await handler(req,res);
    assert.equal(res.code,400);
    req.headers.origin+='.elsewhere.test';
    await handler(req,res);
    assert.equal(res.code,403);
  }finally{delete process.env.OMI_SITE_ORIGIN;}
});

test('UTC reset, stale writes and corrupt storage',async()=>{
 const quota=(await import('../docs/lib/quota.cjs')).default;
 let value;
 const store={get:async()=>value&&{stream:value,blob:{etag:'a'}},put:async(_,data)=>{value=data}};
 const day='2026-12-30',next='2026-12-31';
 assert.equal((await quota(store,'test',day,'reserve')).remaining,5);
 assert.equal((await quota(store,'test',next)).remaining,6);
 await quota(store,'test',next,'reserve');
 await assert.rejects(quota(store,'test',day,'reserve'));
 value='{}';
 await assert.rejects(quota(store,'test',next,'reserve'));
});
