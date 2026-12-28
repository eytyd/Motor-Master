// SPDX-License-Identifier: GPL-3.0-only
// Fitted punch geometry (mm). All angles in degrees at the API. Cut edges
// are the interfaces with an actual non-steel subdomain, not region labels.
(function(root){
 'use strict'
 const pi=Math.PI
 const defaults={tip:.8,taper:0,radius:0,edgeDepth:.2,edgeH:1}
 function plan(g,options){
   if(!g||!options||typeof options!=='object'||Array.isArray(options))return null
   const v={...defaults,...options}
   if(Object.keys(v).some(k=>!Object.hasOwn(defaults,k)||!Number.isFinite(v[k])))return null
   const {tip,taper,radius,edgeDepth,edgeH}=v
   const half=g.slotWidth*.5,m=g.opening*.5
   if(tip<.1||tip>6||taper<0||taper>60||half<m||radius<0||radius>half*.92||edgeDepth<.02||edgeDepth>3||edgeH<1||edgeH>50)return null
   if((taper||radius)&&g.slotShape!=='rect'||taper&&half===m)return null
   const run=g.slotDepth-tip-(half-m)*Math.tan(pi*taper/180)-(g.wedge||0)
   if(!(run>Math.max(.25,2*radius)))return null
   return v
 }
 // A pair of tangent circular quadrants. Each half is represented with
 // fitted boundary chords; there are equally many chords on either side
 // of the diagonal. No extra cuts on the bore unless the floor is rounded.
 function floor(v,top,foot,r){
   if(!r||v<=top-r)return [foot,v]
   const t=(v-top+r)*pi/(4*r)
   return [foot-r*(1-Math.cos(t)),top-r*(1-Math.sin(t))]
 }
 function corner(a,b,t){
   const u=t*pi/4
   return [a[0]+(b[0]-a[0])*Math.SQRT2*Math.sin(u),a[1]+(b[1]-a[1])*(1-Math.cos(u))/(1-Math.SQRT1_2)]
 }
 function outline(g,opts,n=12){
   const v=plan(g,opts)
   if(!v)return null
   const R=g.bore/2,m=g.opening/2,t=g.slotWidth/2,b=g.slotShape==='trap'?g.slotBottom/2:t,r=v.radius
   const h=R+v.tip,d=R+g.slotDepth
   const p=[[Math.sqrt(R*R-m*m),m],[h,m],[h+(t-m)*Math.tan(v.taper*pi/180),t]]
   for(let i=0;i<=(r?n:0);i++){
     const a=i*pi/(2*n)
     p.push([d-r+r*Math.sin(a),b-r+r*Math.cos(a)])
   }
   return [...p,...p.slice().reverse().map(([x,y])=>[x,-y])]
 }
 // Bin the exposed edges in the full physical cross section. The iron
 // integration points may be arbitrarily close to a symmetry boundary.
 function cutting(m,v){
   const {elements,nodes}=m
   const edges=new Map(),buckets=new Map(),w=v.edgeDepth,cell=Math.max(w,.5)
   const nn=nodes.length
   for(const t of elements){
     if(t[3]<4||t[3]>10)continue
     for(let i=0;i<3;i++){
       const a=t[i],b=t[(i+1)%3],k=Math.min(a,b)*nn+Math.max(a,b)
       if(!edges.delete(k))edges.set(k,[a,b])
     }
   }
   const integer=x=>Math.floor(x/cell)
   const code=(i,j)=>i*1048576+j
   for(const [a,b]of edges.values()){
     const [x,y]=nodes[a],[r,s]=nodes[b],dx=r-x,dy=s-y
     const part=[x,y,dx,dy,1/(dx*dx+dy*dy)]
     for(let i=integer(Math.min(x,r)-w);i<=integer(Math.max(x,r)+w);i++)
       for(let j=integer(Math.min(y,s)-w);j<=integer(Math.max(y,s)+w);j++){
         const k=code(i,j)
         if(!buckets.has(k))buckets.set(k,[])
         buckets.get(k).push(part)
       }
   }
   return (xy,l)=>{
     let x=0,y=0
     for(let i=0;i<3;i++){
       const a=l[i]*(2*l[i]-1),b=4*l[i]*l[(i+1)%3]
       x+=a*xy[i][0]+b*xy[i+3][0];y+=a*xy[i][1]+b*xy[i+3][1]
     }
     let d=w*w
     const candidates=buckets.get(code(integer(x),integer(y)))
     if(!candidates)return 0
     for(const [a,b,u,t,s]of candidates){
       const z=Math.max(0,Math.min(1,((x-a)*u+(y-b)*t)*s))
       d=Math.min(d,(x-a-u*z)**2+(y-b-t*z)**2)
     }
     const q=1-Math.sqrt(d)/w
     return (v.edgeH-1)*q*q
   }
 }
 // Independently inspect the transformed law. H here is scaled by mu0.
 // J stays fixed, H becomes (1+k)H, B becomes B+k mu0 H.
 function point(curve,b,k){
   const {B,H,D,W}=curve
   let i=0,j=B.length
   while(i+1<j){const z=i+j>>1;if(B[z]+k*H[z]<=b)i=z;else j=z}
   const h=H[i]*(1+k),slope=D[i]*(1+k)/(1+k*D[i])
   const d=b-(B[i]+k*H[i]),value=h+d*slope
   return {value,slope,energy:(1+k)*(W[i]+k*H[i]*H[i]/2)+d*(h+value)*.5}
 }
 const api={defaults,plan,outline,corner,floor,point,cutting}
 root.PMIPMPunch=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
