// SPDX-License-Identifier: GPL-3.0-only
// Concentric moving band in (theta, log r), lengths in mm at the interface.
// The two fitted P2 meshes move rigidly. Integrate on intersections of
// their *trace* intervals. No connectivity switches in the solid regions.
(function(root){
 'use strict'
 const tau=2*Math.PI,mu0=4e-7*Math.PI,mod=(u,n)=>u-n*Math.floor(u/n)
 const array=n=>new Float64Array(n)
 // Cardinal cubic trace, centered slopes. Derivatives in knot units.
 function basis(t){
   const a=t*t,b=a*t
   return [[-.5*t+a-.5*b,1-2.5*a+1.5*b,.5*t+2*a-1.5*b,-.5*a+.5*b],
      [-.5+2*t-1.5*a,-5*t+4.5*a,.5+4*t-4.5*a,-t+1.5*a],
      [2-3*t,-5+9*t,4-9*t,-1+3*t]]
 }
 // h is the logarithmic thickness. With linear interpolation in log r,
 // integrands have degree <=6 on each overlap. Four-point Gauss is exact.
 function parts(delta,h,dt){
   const base=Math.floor(delta),u=delta-base
   const pieces=[]
   for(const [l,r,offset] of [[0,u,-1],[u,1,0]]){
     if(r-l<=1e-13)continue
     const K=array(64),torque=[]
     for(const [xi,w] of [[-.861136311594053,.347854845137454],[-.339981043584856,.652145154862546],[.339981043584856,.652145154862546],[.861136311594053,.347854845137454]]){
       const t=(l+r+xi*(r-l))/2,weight=dt*w*(r-l)/2
       const R=basis(t-u-offset),S=basis(t)
       const a=[...R[0].map(v=>-v),...S[0]],b=[...R[1],...S[1]].map(v=>v/dt)
       for(let i=0;i<8;i++)for(let j=0;j<8;j++)
         K[i*8+j]+=weight*(a[i]*a[j]/h+h*b[i]*b[j]*((i<4)===(j<4)?1/3:1/6))
       torque.push({t,weight,R,S})
     }
     pieces.push({shift:offset-base,K,torque})
   }
   return pieces
 }
 // Three overlapping cliques cover the symmetric eight-node stencil. The
 // existing sparse Cholesky graph accepts six indices per element.
 const cover=[[0,1,2,3,4,5],[2,3,4,5,6,7],[0,1,2,3,6,7]]
 function prepare(band,mid,master,sign,sectors,U){
   const ring=ids=>ids.flatMap((v,j)=>[v,mid(v,ids[(j+1)%ids.length])])
   const ir=ring(band.inner),os=ring(band.outer),n=ir.length,count=n/sectors
   const dt=tau/n,h=Math.log(band.r2/band.r1)
   const pieces=parts(band.angle/dt,h,dt),blocks=[]
   const graph=new Int32Array(U.length+pieces.length*count*18)
   graph.set(U)
   let cursor=U.length
   for(const piece of pieces)for(let k=0;k<count;k++){
     const nodes=[]
     for(let i=-1;i<3;i++)nodes.push(ir[mod(k+piece.shift+i,n)])
     for(let i=-1;i<3;i++)nodes.push(os[mod(k+i,n)])
     blocks.push({piece,nodes,start:cursor,k})
     for(const set of cover)for(const j of set)graph[cursor++]=master[nodes[j]]
   }
   return {ir,os,blocks,graph,h,dt}
 }
 function operator(m,symbolic,g,groups){
   const {blocks,h,dt}=m.strip,{sign,master}=m
   const a=[],b=[],ind=[],values=[]
   const pos=symbolic.positions
   for(const {piece,nodes,start}of blocks){
     let at=start/6*21
     const seen=new Set()
     for(const set of cover)for(let j=0;j<6;j++)for(let k=j;k<6;k++,at++){
       const u=set[j],v=set[k],ij=8*u+v
       if(seen.has(ij))continue
       seen.add(ij)
       const i=nodes[u],l=nodes[v]
       a.push(master[i]);b.push(master[l]);ind.push(pos[at])
       values.push(piece.K[ij]*sign[i]*sign[l]*(u!==v&&master[i]===master[l]?2:1))
     }
   }
   const I=Int32Array.from(a),J=Int32Array.from(b),ix=Int32Array.from(ind),V=Float64Array.from(values)
   function apply(x,res,M){
     let E=0
     for(let k=0;k<V.length;k++){
       const i=I[k],j=J[k],v=V[k],q=v*x[j]
       res[i]-=q
       if(i!==j)res[j]-=v*x[i]
       if(M)M[ix[k]]+=v
       E+=q*x[i]*(i===j?.5:1)
     }
     return E
   }
   function stress(x){
     const scale=m.sectors*g.stack*.001/mu0
     const slots=groups?new Array(groups).fill(0):null,zone=groups?[0,0,0]:null
     let sum=0,abs=0,shear=0
     for(const {piece,nodes,k} of blocks){
       const val=nodes.map(i=>sign[i]*x[master[i]])
       for(const {R,S,weight,t}of piece.torque){
         let gap=0,rs=0,ss=0,rr=0,st=0
         for(let j=0;j<4;j++){
           const u=val[j]-val[0],v=val[j+4]-val[0]
           gap+=S[0][j]*v-R[0][j]*u
           rs+=R[1][j]*u;ss+=S[1][j]*v
           rr+=R[2][j]*u;st+=S[2][j]*v
         }
         const radial=-gap*(rs+ss)/(2*h*dt)
         // -dE/dalpha. Periodicity removes the two self-derivatives.
         const z=scale*weight*(radial+h*(rr*ss-rs*st)/(12*dt**3))
         sum+=z;abs+=Math.abs(z);shear+=scale*weight*radial
         if(groups){
           const s=g.Q*(k+t)*dt/tau,v=Math.round(s),w=g.bore*Math.sin(tau*Math.abs(s-v)/g.Q)
           slots[mod(v,groups)]+=z;zone[w<g.opening?0:w<g.slotWidth?1:2]+=z
         }
       }
     }
     return {stressTorque:sum,gapTorque:sum,arkkioTorque:shear,absoluteShear:abs,...(groups?{slots,zone}:{})}
   }
   return {apply,stress}
 }
 // Isoparametric P2 geometry: evaluate the Jacobian of the actual curved
 // map, not the chord. Coordinates supplied by the grid are millimetres.
 function shape(nodes,l,x,y,offset){
   const u=[1-4*l[0],4*l[1]-1,0,4*(l[0]-l[1]),4*l[2],-4*l[2]]
   const v=[1-4*l[0],0,4*l[2]-1,-4*l[1],4*l[1],4*(l[0]-l[2])]
   let a=0,b=0,c=0,d=0
   for(let j=1;j<6;j++){
     const X=(nodes[j][0]-nodes[0][0])*.001,Y=(nodes[j][1]-nodes[0][1])*.001
     a+=u[j]*X;b+=v[j]*X;c+=u[j]*Y;d+=v[j]*Y
   }
   const det=a*d-b*c
   for(let j=0;j<6;j++){x[offset+j]=(a*v[j]-b*u[j])/det;y[offset+j]=(c*v[j]-d*u[j])/det}
   return det
 }
 const probe=[[2/3,1/6,1/6],[1/6,2/3,1/6],[1/6,1/6,2/3]]
 function rule7(){
   const rows=[[[1/3,1/3,1/3],.225]]
   for(const [f,w]of [[.059715871789770,.132394152788506],[.797426985353087,.125939180544827]])
     for(let i=0;i<3;i++)rows.push([[0,1,2].map(j=>i===j?f:(1-f)/2),w])
   return rows
 }
 function subdivision(){
   const r=[]
   for(const p of probe)for(let i=0;i<4;i++)r.push([p.map((v,j)=>i===3?(1-v)*.5:(v+Number(i===j))*.5),1/12])
   return r
 }
 function geometry(m,Z,area,X,Y,nonlinear,annular=false){
   const {ne,reps,display,nodes}=m,rule=rule7(),sub=subdivision()
   const focus=z=>nonlinear&&[4,8,9,10].includes(z)
   const rich=annular?rule.flatMap(([p,w])=>[0,1,2,3].map(i=>[p.map((v,j)=>i===3?(1-v)/2:(v+Number(j===i))/2),w/4])):sub
   const count=Z.reduce((v,z)=>v+(focus(z)?rich.length:z>=4&&z<=10?7:0),0)
   const x=array(6*count),y=array(6*count),start=new Int32Array(ne),end=new Int32Array(ne),weights=array(count),three=array(3*ne)
   const cut=m.punch?.edgeH>1?(root.PMIPMPunch||require('./pm-ipm-punch')).cutting(m,m.punch):null
   const degradation=cut?array(count):null,edgeProbe=cut?array(3*ne):null
   let h=0,minJ=1,curved=0,refined=0,edgeArea=0
   for(let i=0;i<ne;i++){
     const ids=display.subarray(6*reps[i],6*reps[i]+6)
     const z=Z[i],iron=z>=4&&z<=10,local=focus(z)
     const arc=m.arc.has(ids[3])||m.arc.has(ids[4])||m.arc.has(ids[5])
     const xy=Array.from(ids,k=>nodes[k])
     const flat=2*area[i]
     if(arc){
       curved++
       let aa=0
       for(let k=0;k<3;k++){
         const J=shape(xy,probe[k],X,Y,18*i+6*k)
         if(!(J>0))return null
         aa+=J/6;three[i*3+k]=J/6;minJ=Math.min(minJ,J/flat)
       }
       area[i]=aa
     }else three.fill(area[i]/3,i*3,i*3+3)
     if(!iron)continue
     if(cut)for(let j=0;j<3;j++)edgeProbe[3*i+j]=cut(xy,probe[j])
     if(local)refined++
     start[i]=h
     for(const [l,w] of local?rich:rule){
       const J=shape(xy,l,x,y,h*6)
       if(!(J>0))return null
       if(cut){degradation[h]=cut(xy,l);if(degradation[h])edgeArea+=J*w*.5}
       weights[h++]=J*w*.5;minJ=Math.min(minJ,J/flat)
     }
     end[i]=h
   }
   return {x,y,start,end,weights,three,minJ,curved,refined,degradation,edgeProbe,edgeArea:edgeArea*m.sectors}
 }
 // Minimum-degree ordering via element cliques. Only live neighbours
 // of an eliminated node can change degree. An incident element can
 // be subsumed into the new clique without expanding its edge pairs.
 function order(n,U){
   const sets=[],adj=Array.from({length:n},()=>[])
   for(let i=0;i<U.length;i+=6){
     const v=[]
     for(let j=i;j<i+6;j++)if(U[j]!==n&&!v.includes(U[j])){
       v.push(U[j]);adj[U[j]].push(sets.length)
     }
     sets.push(v)
   }
   const result=new Int32Array(n+1),mark=new Int32Array(n)
   const head=new Int32Array(n+1).fill(-1),next=new Int32Array(n),prev=new Int32Array(n),degree=new Int32Array(n)
   let least=n,stamp=0
   function insert(j,d){
     degree[j]=d
     prev[j]=-1;next[j]=head[d]
     if(next[j]>=0)prev[next[j]]=j
     head[d]=j
     if(d<least)least=d
   }
   function unlink(j){
     if(prev[j]===-1)head[degree[j]]=next[j]
     else next[prev[j]]=next[j]
     if(next[j]>=0)prev[next[j]]=prev[j]
   }
   for(let j=0;j<n;j++){
     let d=0;stamp++
     for(const k of adj[j])for(const i of sets[k])if(mark[i]!==stamp){mark[i]=stamp;d++}
     insert(j,d-1)
   }
   const neighborhood=new Int32Array(n)
   for(let step=0;step<n;step++){
     while(least<n&&head[least]<0)least++
     if(least===n)throw Error('invalid elimination graph')
     const j=head[least]
     result[j]=step;unlink(j);mark[j]=++stamp
     const bag=[]
     for(const k of adj[j]){
       const list=sets[k]
       if(!list)continue
       for(const i of list)if(mark[i]!==stamp){mark[i]=stamp;bag.push(i);neighborhood[i]=step+1}
       sets[k]=null
     }
     for(const i of bag){
       const neighbors=adj[i]
       let p=0,d=bag.length-1
       stamp++
       for(let z=0;z<neighbors.length;z++){
         const k=neighbors[z],list=sets[k]
         if(!list)continue
         let ext=false
         for(let r=0;r<list.length;r++){
           const h=list[r]
           if(neighborhood[h]===step+1)continue
           ext=true
           if(mark[h]!==stamp){mark[h]=stamp;d++}
         }
         if(ext)neighbors[p++]=k
         else sets[k]=null
       }
       neighbors.length=p;neighbors.push(sets.length)
       if(d!==degree[i]){unlink(i);insert(i,d)}
     }
     sets.push(bag)
   }
   result[n]=n
   return result
 }
 const api={order,basis,parts,prepare,operator,shape,geometry}
 root.PMIPMBand=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
