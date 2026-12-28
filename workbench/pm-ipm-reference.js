// SPDX-License-Identifier: GPL-3.0-only
// Imported results are post-processing only. No call from a field solver.
;(function(root){
 'use strict'
 const C=root.PMIPMConvergence||require('./pm-ipm-convergence')
 const wave='slots,poles,gap,id_A,iq_A,angle_deg,load_Nm,open_Nm'
 const weak='slots,poles,gap,rpm,peak_A,iq_A,psiD_Wb,psiQ_Wb,torque_Nm'
 function parse(text,g){
   const fail=reason=>({ok:false,reason})
   if(typeof text!=='string'||text.length>3145728||!g||!(g.Q>0&&g.poles>0))return fail('input')
   const [head,...lines]=text.trim().split(/\r?\n/)
   if(head!==wave&&head!==weak||lines.length<3)return fail('format')
   const rows=[],n=head.split(',').length
   for(const line of lines){
     const fields=line.split(',').map(x=>x.trim())
     if(fields.length!==n||fields.some(x=>!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(x)))return fail('format')
     const v=fields.map(Number)
     if(v.some(t=>!Number.isFinite(t)||Math.abs(t)>1e10)||!Number.isInteger(v[2])||v[2]<=0)return fail('format')
     if(v[0]!==g.Q||v[1]!==g.poles)return fail('motor')
     rows.push(v)
   }
   const fixed=rows[0]
   if(head===weak){
     if(rows.some(t=>t[4]!==fixed[4]||t[3]!==fixed[3]))return fail('current')
     const levels=rows.map(([,,gap,rpm,,iq,psiD,psiQ,torque])=>({gap,rpm,iq,psiD,psiQ,torque})).sort((a,b)=>a.gap-b.gap)
     const check=C.weakSeries(levels,fixed[4])
     return check.ok?{ok:true,kind:'weak',rpm:fixed[3],I:fixed[4],levels,check}:fail(check.reason)
   }
   const data=new Map()
   for(const [,,gap,id,iq,theta,T,zero] of rows){
     if(id!==fixed[3]||iq!==fixed[4])return fail('current')
     if(!data.has(gap))data.set(gap,{gap,theta:[],load:[],open:[]})
     const a=data.get(gap)
     a.theta.push(theta);a.load.push(T);a.open.push(zero)
   }
   if(data.size<3||data.size>32)return fail('grid')
   const series=Array.from(data.values()).sort((a,b)=>a.gap-b.gap),count=series[0].theta.length
   if(count>8192||series.some(s=>s.theta.length!==count||s.theta.some((x,j)=>Math.abs(x-j*360/count)>1e-5)))return fail('angles')
   const gcd=(a,b)=>b?gcd(b,a%b):a
   const check=C.traceSeries(series,2*g.Q/gcd(g.Q,g.poles))
   return check.ok?{ok:true,kind:'wave',id:fixed[3],iq:fixed[4],count,levels:check.levels,check}:fail(check.reason)
 }
 function csv(key,g,records,meshLab,point,I){
   const header=I==null?wave:weak
   const rows=I==null?records.filter(t=>t.source==='MC'&&t.key===key).flatMap(t=>t.load.map((v,j)=>[g.Q,g.poles,t.gap,point.id,point.iq,j*360/t.load.length,v,t.open[j]])):
     meshLab.filter(t=>t.source==='Motor-CAD'&&t.key===key&&t.ok).map(t=>[g.Q,g.poles,t.gap,t.rpm,I,t.iq,t.psiD,t.psiQ,t.torque])
   return [header,...rows.map(r=>r.join(','))].join('\r\n')+'\r\n'
 }
 const T=(zh,en)=>root.MMI18n?.lang==='zh'?zh:en
 const fmt=v=>Number.isFinite(v)?v.toFixed(4):'—'
 function show(state){
   if(!state)return ''
   if(!state.ok){
     const e={
       input:T('无法读取或超过 3 MB','Unreadable or over 3 MB'),
       motor:T('槽极组合不匹配','Different slot/pole configuration'),
       angles:T('电角度须从零起均匀递增，不重复终点','Use uniform electrical steps starting at zero, without the final duplicate'),
       current:T('工况在各档之间不一致','Operating conditions differ across grids'),
       alias:T('角度采样不足','Too few angles to resolve the harmonic')
     }
     return '<p class="if-warn">'+(e[state.reason]||T('检查表头、分度、工况及数字格式','Check the header, grids, operating point and numeric fields'))+'</p>'
   }
   const {check:a,levels:b}=state
   const names={mean:T('转矩均值','Mean torque'),pp:T('转矩峰峰','Peak to peak'),cog:T('零流峰峰','Zero-current p–p'),trace:T('带载波形','Loaded trace'),openTrace:T('空载波形','Open trace'),
     harmonic:T('带载基阶','Loaded slot harmonic'),openHarmonic:T('零流基阶','Open slot harmonic'),torque:T('电磁转矩','Torque'),psi:T('磁链矢量','Flux linkage'),iq:T('Iq / 峰值','Iq / peak')}
   return '<p class="'+(a.passed?'':'if-warn')+'"><strong>'+T('外部网格','External mesh')+' · '+(a.passed?T('通过检查','Passed'):T('待复核','Unresolved'))+'</strong> · '+b.map(r=>r.gap).join(' → ')+
     (state.kind==='wave'?' · Id / Iq = '+fmt(state.id)+' / '+fmt(state.iq)+' A · '+state.count+' '+T('点','positions'):' · '+state.rpm+' r/min · '+fmt(state.I)+' A')+'</p>'+
     '<div class="if-scroll"><table><thead><tr><th>%</th><th>'+T('前次变化','Previous')+'</th><th>'+T('末次变化','Latest')+'</th><th>'+T('角度','Angular')+'</th><th>'+T('限值','Limit')+'</th></tr></thead><tbody>'+
     Object.keys(a.limits).map(k=>'<tr class="'+(a.failed.some(v=>v.endsWith('.'+k))?'if-warn':'')+'"><th>'+names[k]+'</th>'+[a.coarse,a.fine,a.angular,a.limits].map(r=>'<td>'+fmt(r?.[k])+'</td>').join('')+'</tr>').join('')+
     '</tbody></table></div>'
 }
 function mount(host,g,state){
   host.innerHTML='<details><summary>'+T('外部网格检查 · 导入 CSV','External mesh check · Import CSV')+'</summary><p>'+
     T('各档至少三组不同分度，每次只选一个工况。使用相峰值电流，波形覆盖完整电周期，不重复终点。请自行核对几何、材料、相位和激励。','Use at least three different meshes for a single point. Use phase peak currents and one electrical period without its duplicate endpoint. Verify geometry, materials, phase and excitation separately.')+
     '</p><p>'+T('波形或限压表头','Trace or voltage-limit header')+'</p><code style="overflow-wrap:anywhere">'+wave+'<br>'+weak+'</code><p><input style="max-width:100%" type="file" accept=".csv" aria-label="'+T('外部网格 CSV','External mesh CSV')+'"></p><div role="status">'+show(state.current)+'</div><p>'+
     T('数据只用于独立检查，不会更改当前设计或求解。','Results are checked separately and never used as solver inputs.')+'</p></details>'
   const box=host.querySelector('input')
   const details=host.querySelector('details')
   details.open=!!state.current
   box.onchange=async()=>{
     const file=box.files[0]
     if(!file)return
     const seq=state.seq=(state.seq||0)+1
     let v
     try{v=parse(file.size<=3145728?await file.text():null,g)}catch{v={ok:false,reason:'input'}}
     if(!box.isConnected||seq!==state.seq)return
     state.current=v
     host.querySelector('[role=status]').innerHTML=show(v);box.value=''
   }
 }
 root.PMIPMReference={parse,csv,mount}
 if(typeof module!=='undefined'&&module.exports)module.exports=root.PMIPMReference
})(globalThis)
