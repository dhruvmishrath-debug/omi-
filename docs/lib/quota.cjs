const {randomUUID}=require('node:crypto')
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
module.exports=async function quota(store,path,day,action='read',id=randomUUID()){
 for(let attempt=0;attempt<9;attempt++){
  const obj=await store.get(path,{access:'private',useCache:false})
  let ids=[]
  if(obj){
   if(!obj.blob?.etag||!obj.stream)throw Error('Missing counter metadata')
   const data=await new Response(obj.stream).json()
   if(!/^\d{4}-\d\d-\d\d$/.test(data.day)||data.day>day||!Array.isArray(data.ids)||data.ids.length>6)throw Error('Invalid counter')
   if(data.day===day)ids=data.ids
  }
  if(action==='read'||(action==='reserve'&&ids.length===6))return {remaining:6-ids.length}
  if(action==='refund'){
   if(!ids.includes(id))return
   ids=ids.filter(item=>item!==id)
  }else ids.push(id)
  try{
   await store.put(path,JSON.stringify({day,ids}),{access:'private',addRandomSuffix:false,allowOverwrite:!!obj,...(obj?{ifMatch:obj.blob.etag}:{})})
   return {id,remaining:6-ids.length}
  }catch(e){
   if(e.name!=='BlobPreconditionFailedError'&&!/already exists|precondition/i.test(e.message))throw e
   await sleep(40+Math.random()*100)
  }
 }
 throw Error('Counter busy')
}
