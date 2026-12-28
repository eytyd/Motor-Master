// SPDX-License-Identifier: GPL-3.0-only
// Read-only, geometry-matched sinusoidal references. Never modify a project,
// feed these observations into the magnetic model or include them in grid CSV.
(function(root){
 'use strict'
 const words={
   title:'正弦有限元对照|Sinusoidal FEA comparison',point:'点|Point',open:'带入图谱|Show on map',
   lead:'以下数据为项目附带的只读记录。Id、Iq 采用相电流基波峰值。带入时会按需扩大图谱电流圆。|These project references are read-only. Id and Iq use fundamental phase peaks. Showing a point expands the current circle when needed.',
   six:'此处外部仿真采用正弦电流，与六步换相工况分开比较。|These references use sinusoidal currents. Six-step commutation is outside this comparison.',
   metric:'物理量|Quantity',model:'当前模型|Model',fea:'有限元|FEA',error:'偏差|Error',
   check:'双轴判定|Joint check',both:'两轴同时|Both axes',pass:'通过|Pass',failLd:'超限|Fail',na:'不可比|N/A',
   passCount:'通过|Passed',failCount:'超限|Failed',skipCount:'不可比|Unavailable',
   worst:'最大绝对偏差|Max absolute error',details:'查看磁链明细|Inspect flux linkages',
   rule:'当 Ld、Lq 各自的绝对相对偏差均不超过 5% 时，该点双轴达标。点选编号查看磁链明细。|A point passes the joint check when both absolute percentage errors are at most 5%. Select a point number to inspect its flux linkages.',
   flux:'参考 Te 由有限元带载磁链复算，为单位置基波转矩。|Reference Te is the fundamental torque calculated from the on-load FEA flux linkages at one rotor position.',
   mean:'参考 Te 为有限元周期平均虚功转矩。|Reference Te is the cycle-averaged virtual work torque from FEA.',
   mixed:'参考 Te 的计算方式见各点明细。|See each point for the reference torque method.',
   missing:'轴电流为零、参考电感无效或求解失败时，该轴不可比。任一轴不可比时不作双轴判定。|An axis is unavailable at zero axis current, with an invalid reference or if the solve fails. The joint check requires both axes.',
   crossTitle:'交叉磁链斜率|Cross-saturation slopes',
   pair:'点对|Pair',slope:'差分|Slope',step:'电流步长|Step',sign:'符号|Signs',
   same:'同号|Same',opposite:'异号|Opposite',
   agree:'同号点对|Matching signs',valid:'有效点对|Valid pairs',mae:'平均绝对差|Mean absolute difference',
   crossRule:'同一试验方式下，保持一个轴电流不变，对另一轴相邻点作差。只列步长至少 0.1 A 的点对。符号按未舍入值比较，任一斜率为零时不判。|Each pair uses the same test method and holds one current fixed. Only adjacent points at least 0.1 A apart are shown. Signs use unrounded values. A zero slope has no sign verdict.',
   crossAccuracy:'同号不代表幅值准确。平均绝对差按两种斜率的所有有效点对等权计算，包括零斜率。|Matching signs do not guarantee accurate magnitudes. The mean absolute difference gives equal weight to all valid pairs in both directions, including zero slopes.',
   crossNote:'有限步长和磁链导出精度会影响斜率。请与图谱中单点增量 Ldq 分开解读。|Step size and flux linkage rounding affect these slopes. Compare them separately from the incremental Ldq at a single point.',
   loadEnd:'带载端|Loaded linkage',baseEnd:'基准端|Reference linkage',
   contribution:'对磁链差偏差的贡献（百分点）|Contributions to the linkage change error (percentage points)',
   rounding:'磁链和电感的导出位数不同，合计值可能与 Ld 偏差略有差异。|Rounding of exported flux linkages and inductances can cause small differences from the reported Ld error.',
   rate:'偏差 =（当前模型 − 有限元）/ 有限元。有限元值为零或缺少可比值时显示横线。|Error = (model − FEA) / FEA. A dash indicates a zero denominator or missing data.',
   inductance:'Ld、Lq 均为每相割线电感。ψd₀ 表示保持 Iq 不变且 Id 为零时的直轴磁链。|Ld and Lq are per-phase secant inductances. ψd₀ is d-axis linkage at zero Id and the same Iq.',
   difference:'Id ≠ 0 时，Ld = (ψd − ψd₀) / Id。两端磁链相近时，两端误差之差相对于磁链差可能很大，导致 Ld 的相对偏差放大。|For nonzero Id, Ld = (ψd − ψd₀) / Id. When the linkages are close, the difference in endpoint errors can be large relative to the linkage change, amplifying the percentage error in Ld.',
   delta:'磁链差|Linkage change',invalid:'此点超出当前模型求解范围。|This point is outside the current model range.',
   dirty:'请先更新图谱或恢复设计点。|Update the grid or restore the design point first.',
   fail:'无法带入，请核对图谱范围。|Could not show this point. Check the map range.'
 }
 const t=k=>words[k].split('|')[root.MMI18n?.lang==='zh'?0:1]
 const fmt=(v,d=7)=>Number.isFinite(v)?String(+v.toPrecision(d)):'—'
 const finite=Number.isFinite
 const quantity=[
   ['psiD','ψd · mWb',1e3],['psiD0','ψd₀ · mWb',1e3],['delta','Δψd · mWb',1e3],['psiQ','ψq · mWb',1e3],
   ['Ld','Ld · µH',1e6],['Lq','Lq · µH',1e6],['torque','Te · N·m',1]
 ]
 const signed=(v,n=6)=>finite(v)?(v>0?'+':'')+fmt(v,n):'—'
 const scaled=(v,f,n)=>finite(v)?fmt(v*f,n):'—'
 function percent(v,ref){
   if(!finite(v)||!finite(ref)||ref===0)return null
   const p=100*((v-ref)/ref)
   return finite(p)?p:null
 }
 const tolerance=5
 // Do not reject an exact 5% pair after the binary floating-point division.
 const passes=p=>Math.abs(p)<=tolerance+100*Number.EPSILON
 function errorText(p){
   if(!finite(p))return '—'
   if(!passes(p)&&+fmt(Math.abs(p),4)===tolerance)return p<0?'&lt;−5%':'&gt;+5%'
   return signed(p,4)+'%'
 }
 const change=o=>finite(o.psiD)&&finite(o.psiD0)?o.psiD-o.psiD0:NaN
 function difference(p,r,k){
   if(k==='Ld'&&(!r.id||!(r.Ld>0)||!finite(change(p))||!finite(change(r))||!change(r)))return null
   if(k==='Lq'&&(!r.iq||!(r.Lq>0)))return null
   return k==='delta'?percent(change(p),change(r)):percent(p[k],r[k])
 }
 function row(p,r,[k,label,scale]){
   const show=o=>scaled(k==='delta'?change(o):o[k],scale)
   return '<tr data-reference-field="'+k+'"><th scope="row">'+label+'</th><td>'+show(p)+'</td><td>'+show(r)+'</td><td>'+errorText(difference(p,r,k))+'</td></tr>'
 }
 function contributions(p,r){
   const delta=change(r)
   if(!r.id||!finite(delta)||!delta)return ''
   const load=100*(p.psiD-r.psiD)/delta,base=100*(r.psiD0-p.psiD0)/delta
   if(!finite(load)||!finite(base))return ''
   return '<div class="mr-endpoints"><span>'+t('contribution')+'</span><b>ψd · '+t('loadEnd')+' '+signed(load,4)+'</b>'+
     '<b>ψd₀ · '+t('baseEnd')+' '+signed(base,4)+'</b></div><p>'+t('rounding')+'</p>'
 }
 // Compare secants on the identical two points in each data set. Do not
 // mix a cycle result with a single-position solution at the same currents.
 function slopes(points){
   const rows=[]
   let valid=0,absolute=0,judged=0,matching=0
   const tol=1e-7
   const headings=[t('pair'),t('slope'),t('step')+' · A',t('model')+' · nH',t('fea')+' · nH','Δ · nH',t('sign')]
   for(const [fixed,axis,flux,name] of [['id','iq','psiD','Δψd/ΔIq'],['iq','id','psiQ','Δψq/ΔId']]){
     const ordered=points.map(({r,p},i)=>({r,p,i})).filter(({r})=>finite(r.id)&&finite(r.iq))
       .sort((a,b)=>a.r[axis]-b.r[axis])
     for(const a of ordered){
       const same=b=>a.r.torqueMethod===b.r.torqueMethod&&Math.abs(a.r[fixed]-b.r[fixed])<=tol
       const line=ordered.filter(same)
       const b=line.find(o=>o.r[axis]-a.r[axis]>tol)
       if(!b)continue
       const step=b.r[axis]-a.r[axis]
       if(step<.1-tol)continue
       // Repeated coordinates make the reference ambiguous.
       if(line.some(o=>o!==a&&Math.abs(o.r[axis]-a.r[axis])<=tol||o!==b&&Math.abs(o.r[axis]-b.r[axis])<=tol))continue
       const slope=k=>finite(a[k][flux])&&finite(b[k][flux])?(b[k][flux]-a[k][flux])*1e9/step:NaN
       const model=slope('p'),ref=slope('r')
       const sign=!finite(model)||!finite(ref)||!model||!ref?'na':Math.sign(model)===Math.sign(ref)?'same':'opposite'
       const delta=model-ref
       if(finite(delta)){valid++;absolute+=Math.abs(delta)}
       if(sign!=='na')judged++
       if(sign==='same')matching++
       const values=[name,fmt(step,5),signed(model,5),signed(ref,5),signed(delta,5),t(sign)]
       rows.push('<tr data-cross-sign="'+sign+'"><th scope="row">'+(a.i+1)+' → '+(b.i+1)+'</th>'+
         values.map((v,j)=>'<td data-label="'+headings[j+1]+'">'+v+'</td>').join('')+'</tr>')
     }
   }
   if(!rows.length)return ''
   const stats='<div class="mr-cross-stats"><span>'+t('mae')+' <b data-cross-mae>'+(valid?fmt(absolute/valid,6)+' nH':'—')+'</b></span>'+
     '<span>'+t('valid')+' <b data-cross-pairs>'+valid+'</b></span>'+
     '<span>'+t('agree')+' <b data-cross-agree>'+(judged?matching+' / '+judged:'—')+'</b></span></div>'
   return '<details class="mr-cross"><summary>'+t('crossTitle')+' ('+rows.length+')</summary>'+stats+'<p>'+t('crossAccuracy')+'</p><p>'+t('crossRule')+
     '</p><div class="mr-table"><table aria-label="'+t('crossTitle')+'"><thead><tr>'+headings.map(h=>'<th scope="col">'+h+'</th>').join('')+
     '</tr></thead><tbody>'+rows.join('')+'</tbody></table></div><p>'+t('crossNote')+'</p></details>'
 }
 function overview(points){
   const counts=(key,error,label)=>{
     const eligible=points.filter(z=>z[key]!=='na'),na=points.length-eligible.length
     const count=eligible.filter(z=>z[key]==='pass').length
     const worst=error&&eligible.length?Math.max(...eligible.map(z=>Math.abs(z[error]))):null
     return '<div data-reference-summary="'+key+'"><strong>'+label+'</strong><span>'+t('passCount')+' <b>'+count+'</b></span>'+
       '<span>'+t('failCount')+' <b>'+(eligible.length-count)+'</b></span>'+
       (na?'<span>'+t('skipCount')+' <b>'+na+'</b></span>':'')+
       (worst==null?'':'<span class="mr-worst">'+t('worst')+' <b>'+errorText(worst).replace('+','')+'</b></span>')+'</div>'
   }
   const headings=[t('point'),'Id · A','Iq · A',t('model')+' Ld · µH',t('fea')+' Ld · µH',
     'Ld '+t('error'),'Lq '+t('error'),'Te '+t('error'),t('check')]
   const summary='<div class="mr-stats">'+counts('status','e','Ld ±5%')+counts('lq','q','Lq ±5%')+
     counts('both',null,t('both'))+'</div>'
   const na=points.some(z=>z.both==='na')
   const rows=points.map(({p,r,e,q,status,lq,both},i)=>{
     const values=[signed(r.id),signed(r.iq),scaled(p.Ld,1e6,6),scaled(r.Ld,1e6,6),errorText(e),
       errorText(q),errorText(difference(p,r,'torque')),t(both==='fail'?'failLd':both)]
     return '<tr data-reference-verdict="'+status+'" data-reference-lq="'+lq+'" data-reference-both="'+both+'"><th scope="row"><button type="button" class="link" data-reference-detail="'+i+
       '" aria-label="'+t('details')+' · '+t('point')+' '+(i+1)+'">'+(i+1)+'</button></th>'+
       values.map((v,j)=>'<td data-label="'+headings[j+1]+'">'+v+'</td>').join('')+'</tr>'
   }).join('')
   const flux=points.filter(({r})=>r.torqueMethod==='flux').length
   return summary+'<p>'+t('rule')+(na?' '+t('missing'):'')+' '+t(!flux?'mean':flux===points.length?'flux':'mixed')+
     '</p><div class="mr-table mr-overview"><table aria-label="'+t('check')+
     '"><thead><tr>'+headings.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>'
 }
 function mount(host,{mapHost,a,x,record}){
   host.setAttribute('translate','no')
   host.classList.add('pm-map-check')
   host.replaceChildren()
   if(!record?.points?.length)return
   const solve=root.MMPMDQ.point
   const points=record.points.map(r=>{
     const {id,iq}=r
     const model=solve({a,x,id,iq})
     const zero=id===0?model:solve({a,x,id:0,iq})
     const p={...(model.ok?model:{}),psiD0:zero.ok?zero.psiD:undefined}
     const e=difference(p,r,'Ld'),q=difference(p,r,'Lq')
     const verdict=v=>v==null?'na':passes(v)?'pass':'fail'
     const status=verdict(e),lq=verdict(q)
     const both=status==='na'||lq==='na'?'na':status==='pass'&&lq==='pass'?'pass':'fail'
     return {r,p,e,q,status,lq,both}
   })
   const cards=points.map(({p,r},i)=>{
     const label=t('point')+' '+(i+1)+'　Id '+signed(r.id)+' A　Iq '+signed(r.iq)+' A'
     return '<section><details'+(i===0?' open':'')+'><summary>'+label+'</summary>'+
       (!p.ok?'<p role="alert">'+t('invalid')+'</p>':'')+
       '<div class="mr-table"><table aria-label="'+label+'"><thead><tr>'+
       ['metric','model','fea','error'].map(k=>'<th scope="col">'+t(k)+'</th>').join('')+
       '</tr></thead><tbody>'+quantity.map(q=>row(p,r,q)).join('')+'</tbody></table></div><p data-reference-torque>'+
       t(r.torqueMethod==='flux'?'flux':'mean')+'</p>'+contributions(p,r)+'</details>'+
       '<button type="button" data-map-reference="'+i+'" aria-label="'+t('open')+' · '+label+'"'+(p.ok?'':' disabled')+'>'+t('open')+'</button>'+
       '<p role="alert"></p></section>'
   })
   const panel=document.createElement('details')
   panel.innerHTML='<summary>'+t('title')+' ('+cards.length+')　<span></span></summary>'+
     '<p>'+t('lead')+(a.control==='six'?' '+t('six'):'')+'</p>'+overview(points)+slopes(points)+cards.join('')+
     '<p>'+t('rate')+'</p><p>'+t('inductance')+' '+t('difference')+'</p>'
   panel.querySelector('summary span').textContent=String(record.name??'')
   host.append(panel)
   panel.addEventListener('click',e=>{
     const jump=e.target.closest('[data-reference-detail]')
     if(jump){
       const detail=panel.querySelectorAll(':scope > section > details')[+jump.dataset.referenceDetail]
       if(detail){
         detail.open=true
         detail.querySelector('summary').focus({preventScroll:true})
         detail.scrollIntoView({block:'nearest'})
       }
       return
     }
     const b=e.target.closest('[data-map-reference]')
     if(!b||b.disabled)return
     const r=record.points[+b.dataset.mapReference]
     const q=s=>mapHost.querySelector(s)
     const field=k=>q('[data-map-input="'+k+'"]')
     const action=k=>q('[data-map="'+k+'"]')
     const msg=b.nextElementSibling
     msg.textContent=''
     if(action('export').disabled){msg.textContent=t('dirty');return}
     const peak=Math.hypot(r.id,r.iq)
     if(!finite(peak)||peak>1e5){msg.textContent=t('fail');return}
     // The grid limit field shows eight significant digits. Request the
     // exact radius even for a point just touching the displayed circle.
     if(peak>=Number(field('limit').value)*(1-6e-8)){
       field('limit').value=String(peak)
       action('run').click()
       if(action('export').disabled){msg.textContent=t('fail');return}
     }
     for(const k of ['id','iq'])field(k).value=String(r[k])
     action('probe').click()
     if(q('[data-map-point-error]').textContent){msg.textContent=t('fail');return}
     const probe=action('probe')
     probe.focus({preventScroll:true})
     probe.scrollIntoView({block:'center'})
   })
 }
 root.MMPMMapCheckView={mount}
 if(typeof module!=='undefined'&&module.exports)module.exports=root.MMPMMapCheckView
})(globalThis)
