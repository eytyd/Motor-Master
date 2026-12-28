// SPDX-License-Identifier: GPL-3.0-only
// Read-only presentation model. A grey value is never a solver observation.
(function(root){
 'use strict'
 const valid=x=>x&&Number.isFinite(x.lo)&&Number.isFinite(x.hi)&&x.lo<=x.hi
 const close=(a,b)=>Math.abs(a-b)<=Math.max(1,Math.abs(a),Math.abs(b))*1e-12
 const contains=(a,b)=>(a.lo<=b.lo||close(a.lo,b.lo))&&(a.hi>=b.hi||close(a.hi,b.hi))
 const overlaps=(a,b)=>!(a.lo>b.hi&&!close(a.lo,b.hi)||b.lo>a.hi&&!close(b.lo,a.hi))
 const scalar=x=>close(x.lo,x.hi)?x.lo:{lo:x.lo,hi:x.hi}
 function inspect(core,joint,preferred){
   const inferred={},checks={},groups=new Map()
   const conflict=!!core.conflicts?.length||joint?.status==='infeasible'
   const blocked=conflict||!!Object.keys(core.invalid||{}).length||!!core.issues?.length
   const memo=new Map()
   function leaves(node){
     if(!memo.has(node))memo.set(node,node.source==='输入'?[node.id]:
       [...new Set((node.deps||[]).flatMap(leaves))])
     return memo.get(node)
   }
   if(!blocked)for(const r of core.results||[]){
     if(r.kind!=='公式'||r.conflict||r.grade==='待核实'||r.value==null||!valid(r))continue
     const d=joint?.status==='converged'&&joint.ranges?.[r.id]
     if(d?.changed&&(d.segments?.length>1||d.discrete?.length>1))continue
     const value=d?.changed&&valid(d)&&contains(r,d)?d:r
     if(r.discrete&&value.lo!==value.hi)continue
     inferred[r.id]=scalar(value)
   }
   // Each reversible equation normally generates several proofs, one per
   // variable. Show just one check for the same set of manual observations.
   for(const r of core.checks||[]){
     const input=r.nodes.find(n=>n.source==='输入')
     if(!valid(input))continue
     for(const node of r.nodes){
       if(node.source!=='公式'||!valid(node))continue
       const from=leaves(node)
       if(!from.length||from.includes(r.id))continue
       const bad=!overlaps(input,node)
       if(!bad&&(blocked||!contains(input,node)))continue
       const key=[...from,r.id].sort().join(' ')
       const item={id:r.id,from,expected:scalar(node),actual:scalar(input),bad}
       const prior=groups.get(key)
       if(!prior||r.id===preferred)groups.set(key,item)
       if(!checks[r.id]||from.length<checks[r.id].from.length)checks[r.id]=item
     }
   }
   const ordered=[...groups.values()].sort((a,b)=>a.from.length-b.from.length||
       Number(b.id===preferred)-Number(a.id===preferred))
   const compact=[]
   for(const item of ordered){
     const keys=[item.id,...item.from]
     if(!compact.some(c=>keys.includes(c.id)&&c.from.every(k=>keys.includes(k))))compact.push(item)
     if(compact.length>=6)break
   }
   return {conflict,blocked,inferred,checks,groups:compact}
 }
 root.MMInputGuide={inspect}
 if(typeof module!=='undefined'&&module.exports)module.exports=root.MMInputGuide
})(globalThis)
