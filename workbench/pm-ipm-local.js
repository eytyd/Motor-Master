// SPDX-License-Identifier: GPL-3.0-only
// Double-layer winding window and local stator field probes. Coordinates in mm.
// Integrate P2 shape functions over clipped copper triangles, including the
// vertex terms, and use identical weights for excitation and flux linkage.
(function(root){
 'use strict'
 const pi=Math.PI,mu=4e-7*pi
 const layout=root.MMWindingLayout||require('./winding-layout.js')
 const phases={A:[1,0],B:[-.5,Math.sqrt(.75)],C:[-.5,-Math.sqrt(.75)]}
 function clip(P,dist){
   const out=[]
   for(let i=0;i<P.length;i++){
     const a=P[i],b=P[(i+1)%P.length],u=dist(a),v=dist(b)
     if(u>=0)out.push(a)
     if((u<0&&v>0)||(u>0&&v<0))out.push(a.map((x,j)=>x+(b[j]-x)*u/(u-v)))
   }
   return out
 }
 function patches(m,g,a,liner,divider,sideBySide=false){
   const {Q,poles,slotDepth,bore,slotWidth,wedge=0}=g
   const tip=m.punch?.tip??.8
   const near=bore/2+tip+wedge,far=bore/2+slotDepth,mid=(near+far)/2
   const slope=(g.slotShape==='trap'?(g.slotBottom-slotWidth)/(slotDepth-tip):0)/2
   const width=x=>slotWidth/2+slope*(x-bore/2-tip)-liner*Math.hypot(1,slope)
   if(![liner,divider].every(v=>Number.isFinite(v)&&v>=0)||mid-near<=liner+divider/2||Math.min(width(near),width(far))<=0)return null
   if(sideBySide&&Math.min(width(near),width(far))<=divider/2)return null
   const w=layout.solve({Q,POLES:poles,LAYERS:2,PITCH:a.pitch,BRANCH:a.branch})
   if(!w.ok)return null
   const belts=Array(2*Q)
   for(const {phase,start,end,sign}of w.coils){
     const [d,q]=phases[phase]
     belts[2*(start-1)]=[sign*d,sign*q]
     belts[2*(end-1)+1]=[-sign*d,-sign*q]
   }
   const list=[],area=new Float64Array(2*Q)
   for(let i=0;i<m.ne;i++){
     const [n0,n1,n2,z,,,slot]=m.elements[m.reps[i]]
     if(z!==2)continue
     const th=2*pi*slot/Q,c=Math.cos(th),s=Math.sin(th)
     const P=[n0,n1,n2].map((n,j)=>{
       const [x,y]=m.nodes[n]
       return [x*c+y*s,y*c-x*s,+(j===0),+(j===1),+(j===2)]
     })
     const sides=clip(clip(P,v=>width(v[0])+v[1]),v=>width(v[0])-v[1])
     for(const layer of [0,1]){
       const lo=layer?mid+divider/2:near+liner,hi=layer?far-liner:mid-divider/2
       // An axial divider occupies the middle of the slot width. Coil starts
       // face the next slot in the positive azimuthal direction. The mouth
       // is open, so only the floor and side walls carry the liner.
       let poly=sideBySide?clip(clip(sides,v=>far-liner-v[0]),v=>(layer?-1:1)*v[1]-divider/2):
         clip(clip(sides,v=>v[0]-lo),v=>hi-v[0])
       if(m.punch?.radius>liner){
         // Inset the floor arc against the liner. Polygonal approximation
         // uses half spaces and shares the same cut-cell quadrature.
         const r=m.punch.radius
         for(let j=1;j<8;j++){
           const c=Math.cos(j*pi/16),s=Math.sin(j*pi/16)
           for(const sign of [1,-1])poly=clip(poly,v=>r-liner-(v[0]-far+r)*c-(sign*v[1]-slotWidth/2+r)*s)
         }
       }
       const key=2*slot+layer
       for(let k=2;k<poly.length;k++){
         const V=[poly[0],poly[k-1],poly[k]], [u,v,t]=V
         const aa=Math.abs((v[0]-u[0])*(t[1]-u[1])-(v[1]-u[1])*(t[0]-u[0]))*5e-7
         if(aa<1e-18)continue
         area[key]+=aa
         for(let j=0;j<3;j++){
           const L=[2,3,4].map(h=>(u[h]+v[h]+t[h])/6+V[j][h]*.5)
           list.push({i,key,L,aa:aa/3})
         }
       }
     }
   }
   const groups=area.reduce((n,h)=>n+(h>0),0)
   if(groups*m.sectors!==2*Q||!list.length)return null
   const load=new Float64Array(6*list.length),inter=new Float64Array(3*list.length),idx=new Int32Array(list.length)
   for(const [j,{i,key,L,aa}]of list.entries()){
     const a=aa/area[key],b=Math.sqrt(a/groups)
     idx[j]=i
     for(let k=0;k<3;k++){
       load[j*6+k]=a*L[k]*(2*L[k]-1)
       load[j*6+k+3]=a*4*L[k]*L[(k+1)%3]
       // For linear gradients, reconstruct from the original degree-2
       // quadrature triangle at barycentric coordinates (2/3,1/6,1/6).
       inter[3*j+k]=b*(2*L[k]-1/3)
     }
   }
   function excite(dLoad,qLoad,c,s){
     for(let j=0;j<list.length;j++){
       const {i,key}=list[j],[d,q]=belts[key]
       for(let k=0;k<6;k++){
         const h=i*6+k,node=m.U[h]
         const f=-mu*m.amp*load[j*6+k]*(m.orientation?m.orientation[h]:1)
         dLoad[node]+=f*(d*c+q*s)
         qLoad[node]+=f*(q*c-d*s)
       }
     }
   }
   function field(vx,vy){
     const v=new Float64Array(2*idx.length)
     for(let j=0;j<idx.length;j++)for(let k=0;k<3;k++){
       const t=idx[j]*3+k,w=inter[j*3+k]
       v[j*2]+=vx[t]*w;v[j*2+1]+=vy[t]*w
     }
     return v
   }
   return {excite,field,area:area.reduce((s,x)=>s+x,0)*m.sectors,groups}
 }
 // Separate the open-circuit component and the increment produced by load.
 // The dot product preserves the signed cross term.
 function energy(u,v,openU,openV,step){
   if(!u||!v||!openU||!openV||u.length!==v.length||u.length!==openU.length||u.length!==openV.length||!(step>0&&step<pi))throw Error('slot trace')
   let B=0,I=0,X=0
   for(let i=0;i<u.length;i++){
     const b=openV[i]-openU[i],d=v[i]-u[i]-b
     B+=b*b;I+=d*d;X+=b*d
   }
   const h=1/(2*Math.sin(step/2))**2
   return [B*h,I*h,X*h]
 }
 // Gram matrix of the second temporal difference. Use the fundamental
 // chord as unit so a circular fundamental has equal first/second moments.
 function bend(a,b,c,A,B,C,step){
   if(![a,b,c,A,B,C].every(v=>v?.length===a.length)||!(step>0&&step<pi))throw Error('slot curvature')
   let open=0,inc=0,cross=0
   for(let j=0;j<a.length;j++){
     const u=A[j]-2*B[j]+C[j],v=a[j]-2*b[j]+c[j]-u
     open+=u*u;inc+=v*v;cross+=u*v
   }
   const h=(2*Math.sin(step/2))**4
   return [open/h,inc/h,cross/h]
 }
 function order(g){
   let a=g.Q,b=g.poles
   if(![a,b].every(n=>Number.isInteger(n)&&n>0))throw Error('geometry')
   while(b)[a,b]=[b,a%b]
   return 2*g.Q/a
 }
 function phasor(values,bin){
   const n=values.length
   if(!(Number.isInteger(bin)&&bin>0&&bin*2<n&&values.every(Number.isFinite)))throw Error('unresolved harmonic')
   let c=0,s=0
   for(let i=0;i<n;i++){
     const a=2*pi*bin*i/n
     c+=2/n*values[i]*Math.cos(a);s-=2/n*values[i]*Math.sin(a)
   }
   return {c,s,amp:Math.hypot(c,s),phase:Math.atan2(s,c)*180/pi}
 }
 function harmonics(rows,g,span){
   if(!rows[0]?.zone||!rows[0]?.openZone)return []
   const h=order(g),out=[]
   for(const j of [h,h*2]){
     const b=j*span*g.poles/(4*pi),bin=Math.round(b)
     if(Math.abs(bin-b)>1e-7||bin<=0||bin*2>=rows.length)continue
     const term=get=>phasor(rows.map(get),bin)
     const total=term(r=>r.stressTorque)
     const project=p=>({...p,along:total.amp>1e-12?(p.c*total.c+p.s*total.s)/total.amp:null})
     const zones=[0,1,2].map(k=>project(term(r=>r.zone[k])))
     const open=project(term(r=>r.cogging))
     const increment=project(term(r=>r.stressTorque-r.cogging))
     const slots=rows[0].slots.map((v,k)=>project(term(r=>r.slots[k])))
     const extra={}
     if(rows.every(r=>Number.isFinite(r.frozenTorque)&&r.frozenZone)){
       extra.frozen=project(term(r=>r.frozenTorque))
       extra.saturation=project(term(r=>r.stressTorque-r.frozenTorque))
       extra.saturationZones=[0,1,2].map(k=>project(term(r=>r.zone[k]-r.frozenZone[k])))
     }
     out.push({order:j,total,zones,slots,open,increment,...extra})
   }
   return out
 }
 // Optional one-point calibration in a fixed phase convention. Never
 // conflate this with an independent electromagnetic prediction.
 function fit(pred,observed,g){
   if(pred.length!==observed.length)throw Error('different grids')
   const delta=observed.map((v,i)=>v-pred[i]),h=order(g)
   return {n:pred.length,Q:g.Q,poles:g.poles,terms:[h,2*h].filter(b=>2*b<pred.length).map(bin=>({bin,...phasor(delta,bin)}))}
 }
 function transfer(series,g,fit){
   if(fit.Q!==g.Q||fit.poles!==g.poles||fit.n!==series.length)throw Error('incompatible geometry or angle step')
   return series.map((y,i)=>fit.terms.reduce((z,t)=>{
     const a=2*pi*t.bin*i/series.length
     return z+t.c*Math.cos(a)-t.s*Math.sin(a)
   },y))
 }
 const api={patches,energy,bend,clip,order,phasor,harmonics,fit,transfer}
 root.PMIPMLocal=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
