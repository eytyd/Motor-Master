// SPDX-License-Identifier: GPL-3.0-only
// Motor Master MM-NOES-1. Original screening scenarios, no manufacturer curves.
// For assumptions, dimensions, equations and limitations see docs/steel-model.md.
(function(root){
 'use strict'
 const modelVersion='MM-NOES-1',license='GPL-3.0-only'
 const mu0=4e-7*Math.PI,density=7650
 const frequencies=[10,25,50,60,100,150,200,300,400,500,600,700,800,1000,1200,1500,2000,2500,3000]
 const table=rows=>Object.freeze(rows.map(row=>Object.freeze(row)))
 const round=(x,n)=>Number(x.toFixed(n))

 // J (T) is polarization. Both the field solver and the CSV reader need B (T).
 // Leave a positive slope in J(H) even at the highest field.
 function magnetization(s){
   const js=2.02+.10*s
   const field=j=>(.94+.42*s)*(90*j+12*j**3+840*(j/1.5)**14/(1-(j/js)**16))
   const points=[]
   function add(j,h){points.push([round(j+mu0*h,9),round(h,6)])}
   for(let i=0;i<=38;i++)add(i/20,field(i/20))
   // Sample the asymptote by H. Never evaluate the singularity at Js.
   for(const h of [45000,60000,80000,105000,135000,165000,200000]){
     let lo=1.9,hi=js
     for(let i=0;i<42;i++){
       const j=(lo+hi)/2
       if(field(j)<h)lo=j
       else hi=j
     }
     add((lo+hi)/2,h)
   }
   return table(points)
 }

 // Iron loss in W/kg. Anchor the model at 50 Hz and *J* = 1.5 T.
 // The three positive terms scale with f, f² and f^1.5, respectively.
 function lossMap(bh,thickness,p15_50,s,maxHz){
   const b0=bh[30][0],rho=(.52-.30*s)*1e-6
   const eddy=(Math.PI*thickness*1e-3*50*b0)**2/(6*rho*density)
   const excess=.12*p15_50,hysteresis=p15_50-eddy-excess
   const rows=[]
   for(const hz of frequencies){
     if(hz>maxHz)break
     const f=hz/50,limit=hz<=800?38:hz<=1500?34:28
     for(let i=0;i<=limit;i++){
       if(i>1&&i%2)continue
       const b=bh[i][0],r=b/b0
       const p=hysteresis*f*r**1.75+eddy*(f*r)**2+excess*(f*r)**1.5
       rows.push([hz,b,round(p,8)])
     }
   }
   return table(rows)
 }

 function grade(code){
   const cn=/^(35|50)W(\d+)$/.exec(code),thin=!cn
   const thickness=Number(cn?cn[1]:code.slice(3))/100
   // The W suffix is the loss class, not a typical sample measurement.
   // Thin strip scenarios deliberately have no assigned commercial grade.
   const p15_50=cn?Number(cn[2])/100:round(1.4+20*thickness**2,2)
   const s=(p15_50-2)/11,bh=magnetization(s),maxHz=thin?3000:thickness===.35?1500:1000
   const lossTable=lossMap(bh,thickness,p15_50,s,maxHz)
   const aliases=cn?['B'+cn[1]+'A'+cn[2],cn[1]+'A'+cn[2]]:['薄片','thin strip',thickness.toFixed(2)+' mm']
   // Optional search hints only for coincident thickness / loss codes.
   if(cn&&cn[2]!=='230')aliases.push('M'+cn[2]+'-'+cn[1]+'A')
   const scope=thin?'薄片假设 / hypothetical strip':'W 等级 / W class'
   const provenance=thin?'Motor Master · thickness scenario':'Motor Master · nominal thickness and loss class'
   const edition=modelVersion+' · 工程估算 / Estimate'
   return Object.freeze({
     id:(cn?'cn-':'')+code.toLowerCase(),code,name:code,family:'NOES',aliases:Object.freeze(aliases),
     kind:'estimate',license,modelVersion,provenance,edition,source:code+' · '+scope+' · '+edition+' · '+license,
     url:'docs/steel-model.md',thin,thickness,density,p15_50,anchorB:bh[30][0],bh,lossTable,
     limits:Object.freeze({maxH:bh.at(-1)[1],minHz:frequencies[0],maxHz}),
     notesZh:(thin?'无厂牌薄片假设。':'仅按标称厚度与损耗等级建模，别名只供检索。')+
       'J = 1.5 T、50 Hz 锚点 '+p15_50.toFixed(2)+' W/kg。磁化、密度和损耗均为工程估算，未实测。超过 400 Hz 仅供敏感性比较，定型需换用实测数据。',
     notes:(thin?'Hypothetical thin strip. ':'Nominal thickness and loss class only. Aliases are search hints. ')+
       'Anchor at J = 1.5 T, 50 Hz: '+p15_50.toFixed(2)+' W/kg. Magnetization, density and losses are estimates. Above 400 Hz use only for sensitivity studies. Verify with measurements.'
   })
 }
 const grades=Object.freeze([
   '35W270','35W230','35W250','35W300','50W350','50W400','50W470','50W600','50W800','50W1300',
   'MM-020','MM-015','MM-010'
 ].map(grade))
 const api=Object.freeze({grades,modelVersion,license})
 root.MMPMGradeDB=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
