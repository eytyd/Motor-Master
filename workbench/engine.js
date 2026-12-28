// SPDX-License-Identifier: GPL-3.0-only
/* Motor Master 0.3. Evidence fusion never uses a statistical estimate as a hard bound. */
(function(root){
 'use strict'
 const phys=root.MMInterval || require('./interval.js'), ev=root.MMEvidence||require('./evidence.js')
 const profiles=root.MMProfiles || require('./profiles.js')
 const structure=new Set('FRAME DOUT DS DI DR DRI DAVG GAP LSTACK LFE Q IM_Q2 X_IM_BARS NWIRE NC BRANCH SY_HM RPH MASS HAX LALL LBODY DSHAFT SPLIT SLOTPITCH POLEPITCH DWIRE SY_BAR AX_N AX_AREA AX_RM AX_SIG AX_G LN_STROKE LN_GAP LN_TAU'.split(' '))
 const discrete=new Set('Q IM_Q2 X_IM_BARS NWIRE NC BRANCH M PP POLES ST_ZR SR_NS SR_NR SY_BAR LAYERS COILS PITCH NT DC_SEG AX_N ST_MICRO'.split(' '))
 const finite=Number.isFinite, has=(x,k)=>Object.hasOwn(x,k),uniq=a=>[...new Set(a)]
 const range=x=>x!=null&&typeof x==='object'&&!Array.isArray(x)
 const point=x=>x.lo===x.hi
 const scalar=x=>point(x)?x.lo:{lo:x.lo,hi:x.hi}
 const approx=(a,b)=>a===b||Math.abs(a-b)<=Math.max(1,Math.abs(a),Math.abs(b))*1e-12
 const explain=(n,nodes=[],seen=new Set())=>{
   if(!n||seen.has(n))return nodes
   seen.add(n)
   for(const dep of n.deps||[])explain(dep,nodes,seen)
   nodes.push(n);return nodes
 }
 const valid=p=>p&&finite(p.lo)&&finite(p.hi)&&p.lo<=p.hi
 function check(values,area='est',inputErrors={}){
   const known={},invalid={}
   for(const [id,x] of Object.entries(values)){
     if(x===''||x==null)continue
     if(has(inputErrors,id)){invalid[id]=inputErrors[id];continue}
     const limit=phys.limitKeys.has(id)
     if(phys.fields[id]?.choices){
       if(phys.fields[id].choices.some(([value])=>value===x))known[id]=x
       else invalid[id]='请选择有效的'+phys.fields[id].label
       continue
     }
     let problem=''
     if(range(x)&&x.lo==null&&x.hi==null&&(!limit||has(x,'lo')&&has(x,'hi')))continue
     if(typeof x==='string'&&!limit&&!phys.positive.has(id)){
       if(x.trim())known[id]=x
       continue
     }
     const {lo,hi}=range(x)?x:{lo:x,hi:x}
     if(!finite(lo)||!finite(hi))problem=limit?'请输入有效数值或补齐范围上下限':'请补齐上下限'
     else if(lo>hi)problem='下限不能大于上限'
     else if(limit&&lo<=0)problem='该参数应大于 0'
     else if(area!=='design'){
       if(['ETAN','ETA','PFN','PF','ETASYS','ETADRV','ETAG','IM_S','IM_SN_RATED','PROD','PROD_N'].includes(id)&&(lo<0||hi>1))problem='请核对比例与单位，须在 0 至 100% 内'
       else if(id==='KW'&&(lo<0||hi>1))problem='绕组系数应在 0 至 1 之间'
       else if(id==='AX_N'&&(lo!==hi||![1,2].includes(lo)))problem='工作气隙面数须为 1 或 2'
       else if(discrete.has(id)&&(!Number.isSafeInteger(lo)||!Number.isSafeInteger(hi)||lo<1))problem='计数及上下限应为正整数'
       else if(id==='POLES'&&lo===hi&&lo%2)problem='总极数应为正偶数'
       else if(id==='TEMP'&&lo<=-273.15)problem='温度不能达到绝对零度'
       else if(lo<0&&id!=='TEMP')problem='仅支持正向电动工况，请核对负值'
       else if(lo===0&&phys.positive.has(id))problem='该参数应大于 0'
     }
     if(problem)invalid[id]=problem
     else known[id]=lo===hi?lo:{lo,hi}
   }
   return {known,invalid}
 }
 function mergeSegments(nodes){
   const seg=[]
   for(let {lo,hi} of [...nodes].sort((a,b)=>a.lo-b.lo)){
     const t=seg[seg.length-1]
     if(t&&(lo<=t.hi||approx(lo,t.hi)))t.hi=Math.max(hi,t.hi)
     else seg.push({lo,hi})
   }
   return seg
 }
 function grouped(paths){
   const buckets=new Map()
   for(const p of paths){
     if(!valid(p))continue
     if(!buckets.has(p.id))buckets.set(p.id,[])
     buckets.get(p.id).push(p)
   }
   return buckets
 }
 function combine(id,nodes){
   const known=nodes.filter(p=>p.source==='输入'),hard=nodes.filter(p=>['输入','公式'].includes(p.source))
   const candidates=nodes.filter(p=>p.source==='候选'),limits=nodes.filter(p=>p.source==='界限')
   const refs=nodes.filter(p=>p.source==='样本'||p.source==='经验')
   const empirical=refs.filter(p=>p.source==='经验')
   const ranked=hard.length?hard:limits.length?limits:candidates.length?candidates:empirical.length?empirical:refs
   if(!ranked.length)return null
   const kind=hard.length?(known.length?'校核':'公式'):ranked[0].source
   let lo=Math.max(...ranked.map(p=>p.lo)),hi=Math.min(...ranked.map(p=>p.hi))
   const disjoint=lo>hi&&!approx(lo,hi)
   const conflict=!!hard.length&&disjoint
   if(lo>hi&&!disjoint)hi=lo
   // Each BLDC voltage represents its own operating condition, even when two
   // speed bands overlap. Keep their order aligned with the voltage sources.
   const perVoltage=id==='N0'&&kind==='候选'&&ranked.every(p=>p.rule.startsWith('BLDC.KV'))
   let segments=conflict?[]:hard.length?[{lo,hi}]:perVoltage?ranked.map(({lo,hi})=>({lo,hi})):mergeSegments(ranked)
   if(segments.length){lo=Math.min(...segments.map(s=>s.lo));hi=Math.max(...segments.map(s=>s.hi))}
   if(conflict){lo=null;hi=null}
   const referenceDiff=!conflict&&refs.some(n=>!segments.some(r=>(n.hi>=r.lo||approx(n.hi,r.lo))&&(n.lo<=r.hi||approx(n.lo,r.hi))))
   const label=phys.fields[id]?.label||nodes.find(n=>n.label)?.label||id
   const usedInputs=ranked.map(p=>uniq(explain(p).filter(d=>d.source==='输入').map(d=>d.id)))
   const shared=uniq(usedInputs.flat().filter(x=>usedInputs.filter(a=>a.includes(x)).length>1))
   const allExact=ranked.every(p=>explain(p).every(z=>z.source!=='输入'||z.text!=null||point(z)))
   let grade,reason
   if(conflict){grade='冲突';reason='输入或公式路径的范围没有交集。请核对原始读数、精度、端口和工况。'}
   else if(known.length&&hard.length===known.length){
     grade='参考'
     reason='显示的是你录入的数值。当前没有独立的公式结果可供校核，其他路径仅作对照。'
   }else if(hard.length){
     grade=allExact?'较高':'中等'
     reason=hard.length>1?'对同一工况下的输入和公式约束取交集，保留全部路径。':'按已填条件和公式计算。'
     reason+=allExact?'输入为确定值，等级以输入正确且前提成立为条件。':'含区间输入，按边界传播。变量间若有关联，所得范围可能偏宽。'
   }else if(kind==='界限'){grade='有条件';reason='只约束理论上限。显示的是上限本身的变化范围，不能代替实际运行值。'}
   else if(kind==='候选'){grade='有条件';reason='依赖尚未确认的工况或离散选择。结果仅是候选，不作为硬约束。'}
   else if(kind==='样本'){grade='参考';reason='来自可比记录的观测值，多个版本单列。请核对完整型号与工作条件。'}
   else{
     grade='参考'
     reason='经验路径按各自适用条件展示。重叠的经验带取并集，分离的保留间隔。单点经验式不额外假设误差。'
     if(refs.length!==empirical.length)reason+='样本原值只用于对照。'
   }
   if(shared.length)reason+='路径共用 '+shared.join('、')+'，不按独立证据加权。'
   if(hard.length>known.length&&refs.length)reason+='经验与样本只做对照，未收窄公式范围。'
   if(referenceDiff)reason+='部分参考值与主结果不重叠，已保留差异。'
   return {id,label,kind,grade,reason,lo,hi,segments,conflict,referenceDiff,shared,discrete:discrete.has(id),known:known.length>0,
     nodes,structure:structure.has(id)||!!refs.length,value:segments.length===1?scalar({lo,hi}):null}
 }
 // Conditional geometry only. Keep each sample or single predictor in its own branch.
 function conditional(paths,db,values){
   const extra=[],models=new Map(db.models.map(m=>[m.id,m]))
   const family=p=>p.source==='样本'?'row:'+p.rule:models.has(p.rule)?'fit:'+models.get(p.rule).x:null
   const uses=(p,id)=>explain(p).some(q=>q.id===id)
   const build=(id,left,right,formula,fn)=>{
     if(has(values,id))return
     for(const x of paths.filter(n=>n.id===left&&valid(n))){
       for(const y of paths.filter(n=>n.id===right&&valid(n))){
         if(!['输入','经验','样本'].includes(x.source)||!['输入','经验','样本'].includes(y.source))continue
         const sources=[x,y].filter(n=>n.source!=='输入')
         if(!sources.length||sources.length===2&&(!family(x)||family(x)!==family(y)))continue
         if(uses(x,id)||uses(y,id))continue
         if(sources.some(p=>p.source==='样本'&&!models.has(p.rule)&&!/^H[CE]/.test(p.rule)))continue
         const [lo,hi]=fn(x,y)
         if(lo<=0||!finite(hi)||lo>hi)continue
         const base=sources[0]
         extra.push({id,lo,hi,source:base.source,rule:'GEO-'+id,formula,ref:base.ref,deps:[x,y],
           note:'限同心径向内转子、单边机械气隙。按同一规格的上游证据推算，只作结构参考。'})
       }
     }
   }
   build('DR','DI','GAP','DR = DI − 2 × GAP',(x,y)=>[x.lo-2*y.hi,x.hi-2*y.lo])
   build('DI','DR','GAP','DI = DR + 2 × GAP',(x,y)=>[x.lo+2*y.lo,x.hi+2*y.hi])
   build('GAP','DI','DR','GAP = (DI − DR) / 2',(x,y)=>[(x.lo-y.hi)/2,(x.hi-y.lo)/2])
   return extra
 }

 function summary(paths,issues,tips,invalid={}){
   const results=[],checks=[],byId={}
   const usable=paths.filter(n=>!explain(n).some(p=>has(invalid,p.id)))
   for(const [id,arr] of grouped(usable)){
     if(!arr.some(n=>n.source!=='输入'))continue
     const r=combine(id,arr);if(!r)continue
     byId[id]=r
     if(r.known)checks.push(r)
     else results.push(r)
   }
   const conflicts=Object.values(byId).filter(r=>r.conflict)
   const bad=new Set(conflicts.flatMap(r=>r.nodes.flatMap(p=>explain(p).filter(t=>t.source==='输入').map(t=>t.id))))
   for(const r of [...results,...checks]){
     if(r.conflict)continue
     const linked=r.nodes.some(p=>explain(p).some(x=>bad.has(x.id)))
     if(linked||(issues.length&&!conflicts.length&&r.grade==='较高')){
       r.grade='待核实'
       r.reason=(linked?'依赖发生冲突的输入。':'存在未解决的输入或适用条件提示。')+r.reason
     }
   }
   return {results,checks,byId,conflicts,issues:uniq(issues),tips:uniq(tips),invalid}
 }
 function prepare(v,inputErrors){const {known,invalid}=check(v,'est',inputErrors)
   const issues=Object.entries(invalid).map(([id,s])=>id+'　'+s)
   return {known,invalid,issues}}
 function calculate(id,values){
   const {known,invalid,issues}=prepare(values),o=phys.calculate(id,known)
   return summary(o.paths,issues.concat(o.issues),o.tips,invalid)
 }
 function solve(db,exp,values,kind,opts={}){
   opts={...opts,rotor:profiles.rotorOf(kind,opts.rotor)}
   const {known,invalid,issues}=prepare(phys.admissible(values,kind,true,opts),opts.inputErrors)
   if(kind==='axial'&&opts.topology){
     const faces=profiles.topologies[opts.topology]?.faces
     if(!faces || (has(known,'AX_N')&&known.AX_N!==faces)){
       delete known.AX_N
       issues.push(invalid.AX_N='工作气隙面数与定转子结构不符，请核对所选组合。')
     }else if(!invalid.AX_N)known.AX_N=faces
   }
   const o=phys.solve(known,kind,opts)
   const core=summary(o.paths,issues.concat(o.issues),o.tips,invalid)
   const support={},v={...phys.admissible(known,kind,false,opts)},emptyMatch={matches:[],count:0,tips:[],issues:[],summary:[]}
   // A formula-derived power or confirmed pair count may unlock a series model.
   // Substitute the actual proof into every affected branch, never a new observation.
   for(const key of ['PN','POLES']){
     const r=core.byId[key]
     if(!has(v,key)&&!has(invalid,key)&&r?.kind==='公式'&&r.value!=null&&!core.conflicts.length&&!core.issues.length){
       const p=r.nodes.find(n=>n.source==='公式'&&approx(n.lo,r.lo)&&approx(n.hi,r.hi))
       if(p){support[key]=p;v[key]=r.value}
     }
   }
   const blocked=Object.keys(invalid).length>0
   const info=ev.collect(db,exp,v,kind,blocked?{...opts,experience:false,samples:false}:opts),match=info.match||emptyMatch
   if(blocked){
     info.issues.push('存在未完成或越界的输入，暂停经验和样本推断。请补齐上下限或清空该字段。')
     match.issues.push('筛选只使用已通过格式检查的输入。')
   }
   const rewrite=n=>n.source==='输入'&&has(support,n.id)?support[n.id]:{...n,deps:(n.deps||[]).map(rewrite)}
   const extra=info.paths.filter(n=>n.source!=='输入'&&valid(n)&&!has(invalid,n.id)&&
     (opts.samples!==false||n.source!=='样本')&&(opts.experience!==false||n.source!=='经验')).map(rewrite)
   const leaves=o.paths.filter(n=>n.source==='输入')
   const more=kind==='im3'&&opts.rotor==='inner'?conditional([...leaves,...extra],db,known):[]
   const relevant=o.paths.filter(p=>!((invalid.PP||invalid.POLES)&&p.rule.startsWith('IM.')&&p.source==='候选'))
   const merged=summary([...relevant,...extra,...more],issues.concat(o.issues),o.tips,invalid)
   if(Object.keys(support).length)match.tips=[...match.tips,'本次检索还使用了公式推导的 '+Object.keys(support).join('、')+'。']
   const dims=[...merged.results,...merged.checks].filter(r=>r.structure)
   return {...merged,rotor:opts.rotor,match,evidence:{issues:info.issues,tips:info.tips,summary:info.summary,results:dims},known}
 }
 const api={check,solve,calculate,summary,combine,explain}
 root.MMMaster=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
