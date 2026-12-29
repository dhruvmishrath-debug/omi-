import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemo} from './server.mjs';
const origin='https://site.test';
const id='a'.repeat(36);
async function fixture(t,opts={}){
  const server=createDemo({origin,key:'fixture',enabled:true,call:async()=>Response.json({choices:[{message:{content:'hello'}}]}),...opts});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  return (client=id,from=origin,prompt='hello')=>fetch('http://127.0.0.1:'+server.address().port+'/chat',{method:'POST',headers:{origin:from,'content-type':'application/json'},body:JSON.stringify({client,prompt})});
}
test('six replies shared across pages, seventh blocked',async t=>{
  const send=await fixture(t);
  for(const remaining of [5,4,3,2,1,0])assert.deepEqual(await (await send()).json(),{remaining,reply:'hello'});
  assert.equal((await send()).status,429);
});
test('disabled by default and rejects other origins',async t=>{
  const send=await fixture(t,{enabled:false});
  assert.equal((await send()).status,503);
  assert.equal((await send(id,'https://wrong.test')).status,403);
});
test('input limits and global budget',async t=>{
  const send=await fixture(t,{limit:1});
  assert.equal((await send(id,origin,'a'.repeat(501))).status,400);
  assert.equal((await send()).status,200);
  assert.equal((await send('b'.repeat(36))).status,429);
});
test('provider failure preserves trial without exposing errors',async t=>{
  const send=await fixture(t,{call:async()=>{throw Error('private')}});
  for(let i=0;i<4;i++){const res=await send();assert.equal(res.status,503);assert.ok(!(await res.text()).includes('private'));}
});
