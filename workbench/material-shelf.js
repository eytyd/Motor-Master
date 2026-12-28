// SPDX-License-Identifier: GPL-3.0-only
// Public entries are loaded from the executable. Only this module touches the private DB.
(function(root){
 'use strict'
 const database='motor-master.private-materials.v1',store='entries'
 const M=root.MMPMMaterials||require('./pm-materials')
 const losses=()=>root.MMPMLosses||require('./pm-losses')
 const S=()=>root.MMModelica||require('./open-modelica')
 const keyOf=m=>m.source+'\n'+m.name.normalize('NFKC').trim().toLowerCase()
 const validName=name=>typeof name==='string'&&name.trim().length>0&&name.length<=160&&!/[\u0000-\u001f\u007f]/.test(name)
 function checkRecord(m){
   return m&&m.local===true&&validName(m.name)&&['Motor-CAD','Maxwell'].includes(m.source)&&
     ['steel','magnet','other'].includes(m.kind)&&m.key===keyOf(m)
 }
 // Each batch is a single transaction. add() enforces uniqueness even across simultaneous tabs.
 function transaction(mode,operation){
   return new Promise((resolve,reject)=>{
     const request=root.indexedDB.open(database,1)
     request.onupgradeneeded=()=>request.result.createObjectStore(store,{keyPath:'key'})
     request.onerror=()=>reject(request.error)
     request.onsuccess=()=>{
       const db=request.result
       try{
         const tx=db.transaction(store,mode)
         tx.onabort=()=>reject(tx.error||new DOMException('Library changed','AbortError'))
         let result
         tx.oncomplete=()=>resolve(result?.result)
         try{result=operation(tx.objectStore(store))}
         catch(error){tx.abort();reject(error)}
       }catch(error){reject(error)}
       finally{db.close()}
     }
   })
 }
 const list=async()=>{const rows=await transaction('readonly',s=>s.getAll())
   if(!rows.every(checkRecord))throw Error('Invalid library')
   return rows
 }
 function add(items){
   if(!items.length||items.some(m=>!validName(m.name)))throw Error('Invalid selection')
   return transaction('readwrite',s=>{
     for(const m of items){
       const row={...m,local:true,key:keyOf(m),added:Date.now()}
       if(!checkRecord(row))throw Error('Invalid entry')
       s.add(row)
     }
   })
 }
 function change(record,name){
   if(!checkRecord(record)||name!=null&&!validName(name))throw Error('Invalid name')
   return transaction('readwrite',s=>{
     // Do not overwrite another tab's edits or restore records it already removed.
     const req=s.get(record.key)
     req.onsuccess=()=>{
       const m=req.result
       if(!m||m.added!==record.added){s.transaction.abort();return}
       s.delete(record.key)
       if(name!=null){
         m.name=name.trim()
         m.key=keyOf(m)
         s.add(m)
       }
     }
   })
 }
 function clear(snapshot){
   return transaction('readwrite',s=>{
     const req=s.getAll()
     req.onsuccess=()=>{
       const old=new Map(snapshot.map(r=>[r.key,r.added]))
       if(old.size!==req.result.length||req.result.some(r=>old.get(r.key)!==r.added)){s.transaction.abort();return}
       s.clear()
     }
   })
 }
 const available=m=>{
   if(m.kind==='steel'&&Array.isArray(m.bh)){
     try{return M.validate({...M.example,bh:m.bh.map(([h,b])=>[b,h])}).ok}catch{return false}
   }
   if(m.kind==='magnet'&&m.tempC===20&&[m.br,m.muR,m.alphaBr].every(Number.isFinite))
     return M.validate({...M.example,br20:m.br,alpha:m.alphaBr,muR:m.muR,...(m.alphaRange?{alphaRange:m.alphaRange}:{})}).ok
   return false
 }
 function openEntries(){
   const {steels,magnets}=(root.MMMaterialLibrary||require('./material-library')).snapshot()
   const lab=root.MMExperiments||require('./experimental-materials')
   return [...lab.records,...S().records,...steels.map(r=>({name:r.code,id:r.id,kind:'steel',source:r.source,estimate:true,
       bh:r.bh.map(([b,h])=>[h,b]),density:r.density,lossTable:r.lossTable})),
     ...magnets.map(r=>({name:r.code,id:r.id,kind:'magnet',source:r.source,estimate:true,
       br:r.br20,alphaBr:r.alpha,muR:r.muR,tempC:20,alphaRange:r.alphaRange}))]
 }
 // For a public export, accept only records resolved afresh from the built-in catalogue.
 function publicPair(steelId,magnetId){
   const entries=openEntries()
   const pair=makePair(entries.find(r=>r.id===steelId),entries.find(r=>r.id===magnetId))
   return pair
 }
 function makePair(steel,magnet){
   if(steel?.kind!=='steel'||magnet?.kind!=='magnet'||!available(steel)||!available(magnet))throw Error('Invalid pair')
   const label=m=>m.estimate?m.name+' (Motor Master estimate)':m.name+' ('+m.source+')'
   const name=magnet.name.slice(0,36)+' · '+steel.name.slice(0,36)
   const credit=[steel,magnet].some(m=>m.license==='BSD-3-Clause')?'\nModelica entries: MSL 4.0.0 / BSD-3-Clause. See modelica-notices.txt.':''
   const source=(label(steel)+'\n'+label(magnet)+credit).slice(0,500)
   const pair={name,source,bh:steel.bh.map(([h,b])=>[b,h]),br20:magnet.br,muR:magnet.muR,
     alpha:magnet.alphaBr,...(magnet.alphaRange?{alphaRange:[...magnet.alphaRange]}:{})}
   const result=M.validate(pair)
   if(!result.ok)throw Error(result.errors.join(' '))
   return result.material
 }
 // A private simulation has no project side effects. Never return a candidate or input snapshot.
 function trial(input,steel,magnet,useLoss=false){
   const design=root.MMPMDesign||require('./pm-design')
   const material=makePair(steel,magnet)
   const data={...structuredClone(input),magneticModel:'bh',material,
     magnetTemp:input.magnetTemp??20,lossModel:'peak'}
   delete data.losses
   if(useLoss){
     const parsed=losses().validate({source:'Local trial',density:steel.density,lossTable:steel.lossTable,frictionTorque:0,windageRef:0})
     if(!steel.lossTable?.length||!parsed.ok)throw Error('Invalid loss table')
     data.losses=parsed.settings
   }
   const out=design.generate(data),a=out.candidates[0]
   if(!a?.result?.ok)return {ok:false,reason:out.errors[0]||Object.keys(out.rejected)[0]||''}
   return {ok:true,count:out.candidates.length,temperature:out.x.magnetTemp,otherLoss:out.x.otherLoss,
     current:a.result.current,emf:a.result.emf,flux:a.Bg,iron:a.losses?.iron,
     poles:a.g.poles,slots:a.g.Q,turns:a.turns,violations:a.result.violations?.length||0}
 }
 const api=Object.freeze({keyOf,validName,list,add,change,clear,available,openEntries,publicPair,trial})
 root.MMShelf=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
