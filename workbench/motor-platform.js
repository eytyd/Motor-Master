// SPDX-License-Identifier: GPL-3.0-only
// Machine strategies own their geometry and excitation laws. The registry is
// immutable and local to its caller, so importing a project cannot add code.
(function(root){
 'use strict'
 function create(definitions){
   const routes=new Map()
   for(const model of definitions){
     const {id,family,controls,rotors,features=[]}=model
     if(!/^[a-z][a-z0-9_-]*$/.test(id)||routes.has(id)||!family||
        !controls?.length||!rotors?.length||typeof model.geometry!=='function'||typeof model.solve!=='function')
       throw new TypeError('Invalid or duplicate machine strategy')
     const info=Object.freeze({id,family,controls:Object.freeze([...controls]),rotors:Object.freeze([...rotors]),
        features:Object.freeze([...features]),hasPoint:typeof model.point==='function'})
     routes.set(id,Object.freeze({...model,info}))
   }
   const catalog=Object.freeze([...routes.values()].map(m=>m.info))
   const resolve=id=>routes.get(id)?.info
   const fail=error=>({ok:false,error})
   function call(operation,data){
     const {x,a}=data||{},g=operation==='geometry'?data?.g:a?.g
     const m=routes.get(x?.structure)
     if(!m||g?.structure!==m.info.id)return fail('topology')
     if(!m.info.rotors.includes(g.rotor))return fail('rotor')
     if(operation!=='geometry'&&!m.info.controls.includes(a.control))return fail('control')
     return m[operation]?m[operation](data):fail('unsupported')
   }
   function sweep({x,a,points}={}){
     if(!Array.isArray(points)||!points.length||points.length>4096)return fail('points')
     // A row can only change its excitation and speed. In particular a row
     // cannot substitute another material, rotor or winding.
     const rows=points.map(p=>{
       if(!Number.isFinite(p?.id)||!Number.isFinite(p.iq)||
          (p.rpm!=null&&(!Number.isFinite(p.rpm)||p.rpm<0)))return fail('point')
       return call('point',{x,a,id:p.id,iq:p.iq,rpm:p.rpm??x?.rpm})
     })
     return {ok:rows.every(p=>p.ok),rows}
   }
   return Object.freeze({catalog,resolve,geometry:data=>call('geometry',data),
     solve:data=>call('solve',data),point:data=>call('point',data),sweep})
 }
 root.MMMotorPlatform=Object.freeze({create})
 if(typeof module!=='undefined'&&module.exports)module.exports=root.MMMotorPlatform
})(globalThis)
