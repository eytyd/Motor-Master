// SPDX-License-Identifier: GPL-3.0-only
// Independent, cancellable IPM field study. No worker output is persisted.
(function(root){
 'use strict'
 const T=(cn,en)=>root.MMI18n?.lang==='zh'?cn:en
 const rad=Math.PI/180
 // The screening circuit in pm-ipm.js has a fixed stacking factor.
 const circuitFill=.95
 const finite=Number.isFinite
 const format=(v,m=1,n=3)=>finite(v)?(v*m).toFixed(n):'—'
 const pct=(u,v)=>finite(u)&&finite(v)&&Math.abs(v)>1e-12?(u-v)/Math.abs(v)*100:null
 const percent=v=>finite(v)?(v>0?'+':'')+format(v,1,2)+'%':'—'
 const fields=[['Ld','Ld','µH',1e6],['Lq','Lq','µH',1e6],['torque','T','N·m',1],['psiD','ψd','mWb',1e3],['psiQ','ψq','mWb',1e3],['openD','ψd(0,0)','mWb',1e3]]
 const scanFields=()=>[['stressTorque',T('气隙应力转矩','Stress torque'),'N·m',1],['cogging',T('齿槽转矩','Cogging'),'N·m',1],['harmonicTorque',T('气隙谐波转矩','Harmonic torque'),'N·m',1],['virtualTorque',T('虚功转矩','Virtual work'),'N·m',1],...fields.slice(0,5)]
 const increments=[['Ldd','Ldd','µH',1e6],['Lqq','Lqq','µH',1e6],['Ldq','Ldq','µH',1e6],['Lqd','Lqd','µH',1e6],['psiD0','ψd(0,Iq)','mWb',1e3],['openQ','ψq(0,0)','mWb',1e3]]
 const regions=()=>[['bridge',8,T('外磁桥','Outer bridge')],['web',9,T('中柱','Center post')],['shoe',10,T('极靴','Pole shoe')],['barrierInner',11,T('内端磁障','Inner barrier')],['barrierOuter',12,T('外端磁障','Outer barrier')]]
 const label=([,name,unit])=>name+' · '+unit
 const table=(head,rows)=>'<div class="if-table"><table><thead><tr>'+head.map(t=>'<th scope="col">'+t+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map((v,i)=>i?'<td>'+v+'</td>':'<th scope="row">'+v+'</th>').join('')+'</tr>').join('')+'</tbody></table></div>'
 const option=(v,name,chosen)=>'<option value="'+v+'"'+(String(chosen)===String(v)?' selected':'')+'>'+name+'</option>'
 const button=(k,v,attr='')=>'<button type="button" data-if="'+k+'" '+attr+'>'+v+'</button>'
 const topology=g=>g.layerGap>0?T('双层 V 形','Double V'):g.structure==='vee'?T('V 形','V-shaped'):T('一字形','Flat')
 function compare(analysis,r,cols=fields){
   const source=T('解析初筛','Circuit')
   const names=[source,T('有限元','FEM')+(r.samples>1?T('均值',' mean'):''),T('相对初筛','vs circuit')]
   const grid=r.compare&&r.compare.ok!==false
   if(grid)names.push(T('粗网格','Coarse'),T('网格变化','Mesh change'))
   return table([T('指标','Metric'),...names],cols.map(([k,title,u,m])=>{
     const a=analysis?.[k],v=r[k],b=r.compare?.[k]
     return [title+' · '+u,format(a,m,4),'<b>'+format(v,m,4)+'</b>',percent(pct(v,a)),...(grid?[format(b,m,4),percent(pct(v,b))]:[])]
   }))
 }
 function stressSummary(r){
   const mean=r.samples>1,stats=r.stress,cog=r.coggingStats
   const grid=r.compare,peak=mean?stats.peakToPeak:null
   const row=(title,v,w)=>[title,format(v,1,5),...(grid?[format(w,1,5),format(v-w,1,5)]:[])]
   const lines=[row(r.torqueMethod?T('气隙虚功','Gap virtual work'):T('气隙应力','Gap stress'),stats.mean,grid?.stressTorque),
     row(T('dq 磁链','dq linkage'),r.torque,grid?.torque),
     row(T('空载齿槽','No-load cogging'),cog.mean,grid?.cogging)]
   if(r.arkkio){
     lines.push(row(T('径向积分','Arkkio'),r.arkkio.mean,grid?.arkkio?.mean))
     if(mean)lines.push(row(T('径向积分齿槽峰峰值','Arkkio cogging p-p'),r.arkkioOpen.peakToPeak,grid?.arkkioOpen?.peakToPeak))
   }
   if(mean)lines.push(row(T('带载峰峰值','Loaded peak-to-peak'),peak,grid?.stress.peakToPeak),
     row(T('齿槽峰峰值','Cogging peak-to-peak'),cog.peakToPeak,grid?.coggingStats.peakToPeak))
   const skip=mean&&r.id===0&&r.iq===0
   if(r.virtual){
     lines.push(row(T('虚功法','Virtual work'),r.virtual.mean,grid?.virtual?.mean))
     if(!skip)lines.push(row(T('虚功法峰峰值','Virtual work peak-to-peak'),r.virtual.peakToPeak,grid?.virtual?.peakToPeak))
   }
   const n=r.rows.length,area=mean?format(r.span,1/rad,3)+'° · '+n+T(' 点',' points'):format(r.angle,1/rad,3)+'°'
   if(skip)lines.splice(3,1)
   if(r.harmonic){
     lines.push(row(T('双圆周谐波','Two-ring harmonics'),r.harmonicTorque,grid?.harmonicTorque))
     if(mean&&!skip)lines.push(row(T('谐波法峰峰值','Harmonic peak-to-peak'),r.harmonic.peakToPeak,grid?.harmonic?.peakToPeak))
   }
   return '<h3>'+T('麦克斯韦应力转矩','Maxwell stress torque')+' · '+area+'</h3>'+
     table(['N·m',mean?T('周期统计','Period statistics'):T('当前位置','Current angle'),...(grid?[T('粗网格','Coarse'),T('差值','Difference')]:[])],lines)+
     (mean?'<p>'+(!skip?T('应力转矩脉动 ','Stress torque ripple ')+format(stats.ripple,1,2)+(finite(stats.ripple)?'%':'')+'　·　':'')+
     T('与隔点采样均值差 ','Mean change vs. every other sample ')+format(stats.halfStep,1,5)+' N·m</p>':'')+
     '<p>'+T('在气隙内积分径向和切向磁密的乘积，独立计算转子电磁转矩。空载齿槽转矩来自相同位置的零电流场解。','Radial and tangential flux densities are integrated over the gap to compute rotor torque. Cogging uses zero current at the same angles.')+'</p>'+
     '<p class="'+(mean&&n>=12?'':'if-warn')+'">'+(mean?T('脉动为采样峰峰值除以均值绝对值。建议比较 12 和 24 点及相邻网格。稀疏采样可能遗漏峰值。','Ripple is the sampled range over the absolute mean. Compare 12 and 24 samples and adjacent meshes. Sparse samples can miss peaks.'):T('单点不能给出平均转矩和脉动。选择 12 或 24 个位置后重新运行。','Select 12 or 24 rotor positions and run again to estimate average torque and ripple.'))+'</p>'
 }
 function localTable(r,g){
   if(!r.rows[0].zone)return ''
   const h=root.PMIPMLocal.harmonics(r.rows,g,r.span)
   if(!h.length)return '<p class="if-warn">'+T('增加角度采样数以分辨槽谐波。','Increase angle samples to resolve the slot harmonic.')+'</p>'
   return '<h4>'+T('局部转矩谐波','Local torque harmonics')+' · mN·m</h4>'+
     table([T('电阶次','Order'),T('幅值','Amplitude'),T('槽口','Opening'),T('齿尖','Tip'),T('齿身','Tooth'),T('空载','Open'),T('负载增量','Load increment')],
       h.map(t=>[t.order,...[t.total.amp,...t.zones.map(v=>v.along),t.open.along,t.increment.along].map(v=>format(v,1000,3))]))+
     (h[0].saturation?'<h4>'+T('磁钢偏置下的饱和分量','Saturation at magnet bias')+' · mN·m</h4>'+
       table([T('电阶次','Order'),T('切线外推','Tangent'),T('非线性差','Nonlinear change'),T('槽口','Mouth'),T('齿尖','Tip'),T('齿身','Tooth')],
       h.map(t=>[t.order,...[t.frozen.along,t.saturation.along,...t.saturationZones.map(v=>v.along)].map(v=>format(v,1000,3))]))+
       '<p>'+T('非线性差为带载应力减去从空载切线场外推的应力。局部分区显示该差值在各气隙位置的贡献。','Nonlinear change is loaded stress minus the estimate using open-circuit incremental permeability. The regions split this difference.')+'</p>':'')+
     '<p>'+T('气隙各区的有符号投影相加为总幅值。空载与负载增量为另一种分解。','Signed projections of the three air-gap regions sum to the amplitude. Open circuit and load increment give a second decomposition.')+'</p>'
 }
 function diagnostics(r){
   const m=r.rows[0].gapModes,orders=r.torqueOrders
   const info=T('相对磁轴的起始角偏移 ','Shift from magnetic datum ')+format(r.origin.mechanical,1/rad,3)+T('° 机械角 · ','° mechanical · ')+format(r.origin.electrical,1/rad,3)+T('° 电角度','° electrical')
   const mode=m?'<p>'+T('从气隙内两条圆周的磁矢势独立计算转矩。两种积分共用同一有限元场。表中为起始角贡献最大的空间谐波。','Torque is also evaluated from the potential on two circles in the same FEM field. These spatial harmonics contribute most at the first position.')+'</p>'+
     table([T('机械空间阶次','Spatial order'),T('转矩贡献 · N·m','Torque contribution · N·m')],m.terms.map(t=>[t.order,format(t.torque,1,6)])):'<p>'+T('气隙不能完整覆盖两条采样圆周。','Two complete sampling circles are unavailable.')+'</p>'
   const temporal=orders.length?'<p>'+T('以扫描起点为零，按电角度列出应力转矩的主要余弦分量。最高可分辨阶次的相位可能无法确定。','Dominant cosine terms of stress torque use electrical angle from the scan start. Phase at the Nyquist frequency is indeterminate.')+'</p>'+
     table([T('电谐波阶次','Electrical order'),T('幅值 · N·m','Amplitude · N·m'),T('相位 · °','Phase · °')],orders.map(t=>[format(t.order,1,2),format(t.amplitude,1,6),format(t.phase,1,2)])):''
   return '<p>'+info+'</p><details data-if="spectrum"><summary>'+T('转矩频谱与空间谐波','Torque spectrum and spatial harmonics')+'</summary>'+temporal+(r.virtual?'<p>'+T('虚功法将同步扫描磁共能的机械角导数加到 dq 转矩上。数值微分会放大网格误差，建议加密采样后比较。','Virtual work adds the mechanical derivative of coenergy along the scan to dq torque. Differentiation amplifies mesh noise. Check a finer scan.')+'</p>':'')+mode+'</details>'
 }
 function csv(r,analysis){
   const metrics=[...fields,...increments,...scanFields().slice(0,4)].map(([k])=>k)
   const reg=regions().map(([k])=>k),details=['area','peakT','meanT','beyondArea','saturatedArea',...(r.meshInfo?.punch?['effectiveMu','differentialMu','minMuD']:[])]
   const info=['id_peak_A','iq_peak_A','start_deg','samples','stacking_factor']
   const header=['source',...info,'level','angle_deg',...metrics.map(k=>k+(k.startsWith('L')?'_H':['torque','cogging','stressTorque','harmonicTorque','virtualTorque'].includes(k)?'_Nm':'_Wb')),
     'stress_pp_Nm','stress_ripple_pct','cogging_pp_Nm','half_step_change_Nm','bridge_Wb','post_Wb','bar_Wb','bar2_Wb','nominal_start_deg','shift_elec_deg','harmonic_pp_Nm','harmonic_ripple_pct','virtual_pp_Nm','virtual_ripple_pct','coenergy_J','origin','datum_mech_deg','datum_elec_deg',...reg.flatMap(k=>details.map(d=>k+'_'+d+(d.endsWith('T')?'':'_m2')))]
   if(r.torqueMethod)header.push('gap_VW_Nm','Arkkio_Nm','open_Arkkio_Nm')
   if(r.meshInfo?.gapMesh?.annular)header.push('annular_Maxwell_Nm')
   const lines=[header.join(',')]
   function write(source,p,level,angle,local=false){
     const sampled=source!=='screening'
     const numbers=[r.id,r.iq,sampled?r.angle/rad:null,sampled?r.samples:null,sampled?r.stackingFactor:circuitFill,level,angle,...metrics.map(k=>p?.[k]),
       p?.stress?.peakToPeak,p?.stress?.ripple,p?.coggingStats?.peakToPeak,p?.stress?.halfStep,
       ...['bridge','web','bar','bar2'].map(k=>local&&(k!=='web'||r.regions?.web?.area>0)?r.leakage?.[k]:null),
       sampled?r.start/rad:null,sampled?r.origin.electrical/rad:null,p?.harmonic?.peakToPeak,p?.harmonic?.ripple,p?.virtual?.peakToPeak,p?.virtual?.ripple,p?.coenergy,sampled?r.origin.mode:null,
       finite(angle)?angle-r.origin.mechanical/rad:null,finite(angle)?(angle-r.origin.mechanical/rad)*r.polePairs:null,
       ...reg.flatMap(k=>details.map(d=>local&&r.regions?.[k]?.area>0?r.regions[k][d]:null))]
     if(r.torqueMethod)numbers.push(p?.gapTorque??p?.stress?.mean,p?.arkkioTorque??p?.arkkio?.mean,p?.openArkkio??p?.arkkioOpen?.mean)
     if(r.meshInfo?.gapMesh?.annular)numbers.push(p?.annulusTorque)
     lines.push([source,...numbers.map(n=>finite(n)||['magnetic','belt','return'].includes(n)?n:'')].join(','))
   }
   if(analysis)write('screening',analysis)
   write('fem',r,r.level)
   if(r.compare&&r.compare.ok!==false)write('coarse',r.compare,r.level-1)
   for(const [j,p] of r.rows.entries())write('position',p,r.level,p.angle/rad,!j)
   return lines.join('\r\n')+'\r\n'
 }
 function phaseTable(d){
   if(!d)return '<p class="if-warn">'+T('24 和 48 点可能始终在同一网格位置采样，遗漏滑移带波动。请用 192 点复核。','Sampling at 24 and 48 positions can miss grid-synchronous ripple. Check at 192 positions before relying on the peaks.')+'</p>'
   const h=[T('网格','Mesh'),T('每段网格数','Cells per scan'),T('脉动率','Ripple')+' %',T('齿槽峰峰','Cogging p–p')+' N·m',T('带载采样差','Loaded sampling Δ')+' %',T('零流采样差','Open sampling Δ')+' %',T('带载同阶','Loaded at grid order')+' N·m',T('零流同阶','Open at grid order')+' N·m']
   return '<h4>'+T('角度加密 · 每档 192 个位置','Dense scan · 192 positions per grid')+'</h4>'+
     '<div class="if-scroll"><table><thead><tr>'+h.map(k=>'<th>'+k+'</th>').join('')+'</tr></thead><tbody>'+
     d.levels.map(s=>'<tr><th>L'+s.level+'</th><td>'+s.gridOrder+'</td>'+[s.ripple,s.cog,s.ppChange,s.cogChange,s.gridLoad,s.gridOpen].map(v=>'<td>'+format(v,1,4)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+
     '<p>'+T('采样差取奇、偶两组 96 点相对完整曲线峰峰值的最大变化。同阶幅值为与每段滑移网格数相同阶次的谐波，只用于排查数值误差。若每段经过 96 个或更多网格，当前采样仍不足。','Sampling Δ compares each alternating 96-point subset with the full peak-to-peak range. Amplitudes at the grid order help identify numerical artifacts. With 96 or more cells per scan, this check is still undersampled.')+'</p>'+
     '<button type="button" data-if="phaseExport">'+T('导出全部 576 个位置','Export all 576 positions')+'</button>'
 }
 function convergence(c){
   if(!c)return ''
   const title='<h3>'+T('独立收敛检查','Independent convergence check')+'</h3>'
   if(!c.ok)return title+'<p class="if-warn">'+T('数据无效','Invalid series')+' · '+c.reason+'</p>'
   const labels={mean:T('平均转矩','Mean torque'),flux:T('磁链矢量','Flux vector'),pp:T('转矩峰峰值','Torque p–p'),cog:T('齿槽峰峰值','Cogging p–p'),trace:T('带载波形','Loaded trace'),openTrace:T('空载波形','Open trace')}
   return title+'<p class="'+(c.passed?'':'if-warn')+'">'+(c.passed?T('通过数值检查','Numerical checks passed'):T('尚未收敛','Unresolved')+' · '+c.failed.join(' / '))+'</p>'+
     '<div class="if-scroll"><table><thead><tr><th>%</th><th>L1 → L2</th><th>L2 → L3</th><th>24 → 48</th><th>'+T('限值','Limit')+'</th></tr></thead><tbody>'+
     Object.entries(labels).map(([k,name])=>'<tr><th>'+name+'</th>'+[c.coarse,c.fine,c.angular,c.limits].map(v=>'<td>'+format(v[k],1,2)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+
     '<div class="if-scroll"><table><thead><tr><th>'+T('网格','Mesh')+'</th><th>'+T('平均转矩','Mean torque')+' N·m</th><th>'+T('脉动率','Ripple')+' %</th><th>'+T('零流峰峰','Zero-current p–p')+' N·m</th><th>ψd · mWb</th><th>ψq · mWb</th></tr></thead><tbody>'+
     c.levels.map((v,i)=>'<tr><th>'+['L1','L2','L3','L2 · 48'][i]+'</th><td>'+format(v.mean,1,4)+'</td><td>'+format(Math.abs(v.mean)>1e-8?100*v.pp/Math.abs(v.mean):null,1,3)+'</td><td>'+format(v.cog,1,4)+'</td><td>'+format(v.d,1000,4)+'</td><td>'+format(v.q,1000,4)+'</td></tr>').join('')+'</tbody></table></div>'+
     (c.gaps?'<p>'+T('气隙周向分度','Air-gap divisions')+' · '+c.gaps.join(' → ')+'　'+T('径向层数','Radial layers')+' · 3 → 5 → 7</p>':'')+
     (c.trace?.ok?'<p>'+T('末档齿槽基阶复谐波差值，按峰峰值归一','Final change in the complex slot harmonic, relative to peak-to-peak torque')+' · '+T('带载','Loaded')+' '+format(c.trace.fine.harmonic,1,3)+'% · '+T('空载','Open')+' '+format(c.trace.fine.openHarmonic,1,3)+'% · '+T('限值','Limit')+' 2%</p>':'')+
     phaseTable(c.dense)+
     '<p>'+T('误差按细网格归一，转矩分母下限 0.1 N·m。波形按逐点均方根差评估。变化放大时额外检查趋势。表中角度列为 L2，L3 另核对奇偶半步。结果显示 L2 的 24 点。','Relative to finer values with a 0.1 N·m floor. Trace errors use pointwise RMS differences. Increasing changes trigger a trend check. The angle column uses L2. L3 is checked against both half-step sets. Shown results are L2 at 24 positions.')+'</p>'
 }
 function mount(host,{x,a,seed,saveFile}){
   const g=a.g
   const gcd=(a,b)=>b?gcd(b,a%b):a
   const cogPitch=360*gcd(g.Q,g.poles)/(g.Q*g.poles)
   const comparison={}
   const grades=root.PMHighField?.grades||[]
   const punchKeys=Object.keys(root.PMIPMPunch.defaults)
   const defaults={...root.PMIPMPunch.defaults,study:'field',sliding:false,annular:false,phaseStudy:false,converge:false,virtualGap:false,poleStudy:false,steelMode:'linear',layers:false,sideBySide:false,coupled:false,ironRule7:false,steelChoice:'design',minimumOpening:g.opening,limit:48,tolerance:1,skew:0,lossPct:1,resolveGap:false,id:seed?.id??a.loaded.id,iq:seed?.iq??a.loaded.iq,angle:0,origin:'magnetic',samples:1,stacking:.97,level:2,compare:false}
   let controls={...defaults},worker=null,observer=null,progress=null,result=null,analysis=null,message=null,plot=null,metric='stressTorque',axis='datum'
   const q=k=>host.querySelector('[data-if="'+k+'"]')
   function stop(){
     worker?.terminate();worker=null
     observer?.disconnect();observer=null;progress=null
   }
   function invalidate(){
     stop();result=analysis=message=null
     plot?.destroy();plot=null
     q('results').replaceChildren();q('results').hidden=true
     update()
   }
   function punchInput(){
     return Object.fromEntries(punchKeys.map(k=>[k,+controls[k]]))
   }
   function profile(){
     const P=root.PMIPMPunch,pts=P.outline(g,punchInput())
     if(!pts)return T('槽形不适用，请检查尺寸。','Check the slot dimensions.')
     const R=g.bore/2,W=Math.max(g.slotWidth,g.slotBottom||0)+2,H=g.slotDepth+2
     const path=pts.map(([x,y])=>[x-R,-y].join(',')).join(' ')
     const zoom=1.2*Math.max(W,H)
     return '<svg xmlns="http://www.w3.org/2000/svg" style="width:100%;max-width:420px;height:114px;display:block" role="img" aria-label="'+T('冲片槽形预览','Slot profile')+'" viewBox="-1 '+(-W/2)+' '+H+' '+W+'">'+
       '<rect x="-1" y="'+(-W/2)+'" width="'+H+'" height="'+W+'" rx=".25" fill="#90a5af"/>'+
       '<polygon fill="#fcfaf1" points="'+path+'" stroke="#415665" stroke-width="'+zoom/550+'"/>'+
       '<circle cx="'+(-R)+'" cy="0" r="'+R+'" fill="#fcfaf1"/></svg>'
   }
   function configure(){
     const cog=controls.study==='cogging'
     for(const k of ['id','iq','angle','origin','samples','sliding','annular','converge','resolveGap','limit','tolerance','skew','lossPct','minimumOpening']){
       const hidden=cog!==['limit','tolerance','skew','lossPct','minimumOpening'].includes(k)
       q(k).parentElement.style.display=hidden?'none':''
       q(k).disabled=hidden
     }
     for(const k of ['open','design','field-help','angle-help'])q(k).hidden=cog
     q('cog-help').hidden=q('opening-help').hidden=!cog
     q('run').textContent=cog?T('扫描齿槽转矩','Scan cogging torque'):T('运行有限元','Run FEM')
   }
   function update(){
     const b=grades.find(v=>v.id===controls.steelChoice)
     const bh=b?.bh??x.material?.bh
     const select=q('steelMode')
     select.querySelector('[value="approach"]').disabled=!root.PMIPMSteel.prepare(bh,'approach').ok
     select.querySelector('[value="exponential"]').disabled=!root.PMIPMSteel.prepare(bh,'exponential').ok
     q('pole-help').hidden=controls.steelMode!=='approach'&&!controls.poleStudy
     select.querySelector('[value="monotone"]').disabled=!root.PMIPMSteel.valid(bh)
     if(select.selectedOptions[0]?.disabled)select.value=controls.steelMode='linear'
     q('override').hidden=!b
     q('override').textContent=b?b.name+' · '+format(b.bh.at(-1)[0],1,3)+' T · '+T('仅替换本次场解的铁心曲线，超过此磁密时外推。磁钢、损耗参数及项目不变。','Only this solve uses the selected steel curve. Higher flux density requires extrapolation. Magnet, losses and project stay unchanged.'):''
     q('steel').hidden=!!b
     q('run').disabled=!!worker
     q('cancel').hidden=!worker
     q('csv').disabled=!result
     const check=controls.study==='field'&&controls.converge
     q('phaseStudy').disabled=!check
     q('phaseStudy').parentElement.style.display=check?'':'none'
     if(!check)q('phaseStudy').checked=controls.phaseStudy=false
     const slide=controls.study==='field'&&controls.sliding
     q('annular').disabled=!slide
     q('die').hidden=!slide
     if(slide)q('profile').innerHTML=profile()
     for(const k of punchKeys)q(k).disabled=!slide||g.slotShape!=='rect'&&['taper','radius'].includes(k)
     for(const k of ['samples','level','sliding'])q(k).disabled=check||(k!=='level'&&controls.study==='cogging')
     for(const k of ['virtualGap','poleStudy','resolveGap','ironRule7'])q(k).disabled=slide||(k==='resolveGap'&&controls.study==='cogging')
     q('compare').disabled=check||+controls.level===1
     if(q('compare').disabled)q('compare').checked=controls.compare=false
     const status=q('status')
     status.classList.toggle('if-error',!!message?.error)
     status.textContent=worker?(finite(progress?.opening)?T('正在比较槽口宽度 ','Comparing slot opening ')+format(progress.opening,1,4)+' mm':progress?.coarse?T('正在校核粗网格','Checking coarser mesh'):T('正在求解非线性磁场','Solving nonlinear field'))+(finite(progress?.i)&&finite(progress?.n)?' · '+progress.i+' / '+progress.n:'…'):message?T(message.cn,message.en)+(message.error?' · '+message.error:''):''
   }
   function paint(){
     plot?.destroy();plot=null
     if(!['rect','trap'].includes(g.slotShape)){
       host.textContent=T('内埋式有限元支持矩形槽和梯形槽，请先改变定子槽型。','IPM FEM requires a rectangular or trapezoidal stator slot. Change the slot shape to continue.')
       return
     }
     const number=(k,text,min,max)=>'<label>'+text+'<input data-if="'+k+'" type="number" min="'+min+'" max="'+max+'" step="any" required></label>'
     const select=(k,text,choices)=>'<label>'+text+'<select data-if="'+k+'">'+choices.map(([v,t])=>option(v,t,controls[k])).join('')+'</select></label>'
     host.innerHTML='<div class="if-row"><strong>'+topology(g)+T(' · 二阶三角形单元',' · Quadratic triangles')+'</strong>'+
       button('design',T('设计点','Design point'))+button('open',T('空载','Open circuit'))+'</div>'+
       '<div class="if-controls">'+
       select('study',T('计算项目','Study'),[['field',T('带载与空载','Field analysis')],['cogging',T('齿槽转矩专项','Cogging torque')]])+
       select('steelChoice',T('有限元 B–H 曲线','FEM B–H curve'),[['design',T('沿用方案','Use design')],...grades.map(v=>[v.id,v.name])])+
       select('steelMode',T('磁化曲线处理','B–H interpolation'),[['linear',T('原始折线','Piecewise linear')],['monotone',T('极化强度单调插值','Monotone polarization')],['approach',T('同材料高场渐近外推','High-field asymptote')],['exponential',T('指数饱和外推','Exponential saturation')]])+
       select('limit',T('每齿槽周期点数上限','Max steps per cogging cycle'),[12,24,48,96].map(n=>[n,n]))+
       number('tolerance',T('角度收敛阈值 · %','Angular tolerance · %'),0,10)+
       number('lossPct',T('基波允许衰减 · %','Allowed EMF loss · %'),0,100)+
       number('minimumOpening',T('槽口宽度搜索下限 · mm','Minimum opening · mm'),.1,g.opening+1e-9)+
       number('skew',T('总斜槽机械角 · °','Total skew · ° mechanical'),0,cogPitch+1e-9)+
       number('id','Id · A',-1e5,1e5)+number('iq','Iq · A',-1e5,1e5)+number('angle',T('起始机械角 · °','Start angle · °'),-360,360)+
       select('origin',T('角度基准','Angle datum'),[['magnetic',T('磁轴','Magnetic axis')],['belt',T('相带首边','Phase belt')],['return',T('线圈回边','Return side')]])+
       select('level',T('网格密度','Mesh'),[[1,T('1 · 标准','1 · Standard')],[2,T('2 · 加密','2 · Fine')],[3,T('3 · 精细','3 · Finer')]])+
       select('samples',T('转子位置','Rotor positions'),[[1,T('单个位置','Single angle')],...[4,8,12,16,24,48,96].map(n=>[n,n+T(' 点 / 周期',' per period')])])+
       number('stacking',T('叠压系数','Stacking factor'),.9,1)+'</div>'+
       '<p data-if="pole-help" hidden>'+T('开路与带载均使用同一细化网格。高场渐近选项根据同一材料末两点外推极化强度，外推段未经实测。','Open and loaded solves share one refined mesh. The high-field option extrapolates polarization from the last two samples of this steel. The tail is unmeasured.')+'</p>'+
       '<p data-if="cog-help">'+T('自动设置零电流，细化气隙和磁桥。收敛阈值为 0 时扫描至上限。最大斜槽角为一个齿槽周期 ','Zero current and local gap refinement are automatic. A tolerance of zero uses all positions. Maximum skew is one cogging period ')+format(cogPitch,1,5)+'°</p>'+
       '<p data-if="opening-help">'+T('当前槽口宽度 ','Slot opening ')+format(g.opening,1,4)+T(' mm。调低下限可额外求解下限和中间宽度，筛选空载峰峰值最低的方案。请按嵌线工艺选择下限。',' mm. Lower the minimum to compare two more widths and minimize unskewed cogging. Check wire insertion limits.')+'</p>'+
       '<p data-if="field-help">'+T('相电流按峰值输入。扫描在最小对称周期内等角度取样。','Enter phase peak currents. A scan samples one symmetry period at equal mechanical angles.')+'</p>'+
       '<p data-if="angle-help">'+T('相带首边按双层绕组的 A 相矢量和半槽距换算。回边基准按整距与实际跨距之差换算。横轴可在基准机械角、电角度与实际机械角之间切换。','The phase belt uses the double-layer phase A vector and half a slot. The return side uses full pitch minus coil span. The plot can show mechanical or electrical angles from the selected datum, or the effective mechanical angle.')+'</p>'+
       '<div class="if-row"><label class="if-check"><input type="checkbox" data-if="compare">'+T('对比前一级网格','Compare coarser mesh')+'</label>'+
       '<label class="if-check"><input type="checkbox" data-if="sliding">'+T('旋转滑移带 · 曲边二阶与局部积分','Sliding band · curved P2 and local quadrature')+'</label>'+
       '<label class="if-check"><input type="checkbox" data-if="annular">'+T('谐波解析滑移带与 28 点局部积分','Harmonic air gap and 28-point local quadrature')+'</label>'+
       '<label class="if-check"><input type="checkbox" data-if="converge">'+T('独立收敛检查 · 标准 120 个位置','Convergence · 120 standard positions')+'</label>'+
       '<label class="if-check"><input type="checkbox" data-if="phaseStudy">'+T('加密转角 · 每档 192 点，共 576 点，耗时较长','Dense scan · 192 positions per mesh, 576 total, slower')+'</label>'+
       '<label class="if-check"><input type="checkbox" data-if="resolveGap">'+T('细化齿顶、磁桥与气隙','Refine tooth tips, bridges and gap')+'</label>'+
       '<label class="if-check"><input type="checkbox" data-if="layers">'+T('分层绕组与局部谐波','Layered winding and local harmonics')+'</label>'+
       '<label class="if-check"><input type="checkbox" data-if="virtualGap">'+T('气隙虚功与齿尖加密','Gap virtual work and tooth-tip refinement')+'</label>'+
       '<label class="if-check"><input type="checkbox" data-if="poleStudy">'+T('磁钢工作点与磁桥局部加密','Magnet operating point and bridge refinement')+'</label>'+
       '<label class="if-check"><input type="checkbox" data-if="sideBySide">'+T('槽宽方向左右分层','Side-by-side coil sides')+'</label>'+
       '<label class="if-check"><input type="checkbox" data-if="coupled">'+T('局部饱和耦合 · 分层与七点积分','Local saturation · layered, seven-point')+'</label>'+
       '<label class="if-check"><input type="checkbox" data-if="ironRule7">'+T('铁心七点积分','Seven-point iron integration')+'</label>'+
       button('run',T('运行有限元','Run FEM'),'class="primary"')+button('cancel',T('取消','Cancel'),'hidden')+
       button('csv',T('结果 CSV','Results CSV'),'disabled')+'</div>'+
       '<div data-if="die" hidden><strong>'+T('本次有限元冲片与切边','Laminations and cut edges for this solve')+'</strong><div class="if-controls">'+
       number('tip',T('齿尖高 · mm','Tooth tip · mm'),.1,6)+number('taper',T('槽肩斜角 · °','Shoulder · °'),0,60)+number('radius',T('槽底圆角 · mm','Bottom fillet · mm'),0,99)+
       number('edgeDepth',T('切边影响深度 · mm','Cut depth · mm'),.02,3)+number('edgeH',T('切边 H 倍率','Edge H multiplier'),1,50)+'</div><div style="overflow:hidden" data-if="profile"></div><p>'+
       T('直槽可设槽肩与槽底圆角。H 倍率按深度二次衰减至 1，默认不启用切边退化。仅用于场解，绕组及初筛尺寸不变。','Shoulder and fillet apply to rectangular slots. H decays quadratically to the bulk value. A multiplier of 1 disables degradation. Winding and screening inputs stay fixed.')+'</p></div>'+
       '<p data-if="steel"></p><p data-if="override" hidden></p><p role="status" data-if="status"></p><div data-if="results" hidden></div><div data-if="external"></div>'
     root.PMIPMReference.mount(q('external'),g,comparison)
     q('steel').textContent=(x.material?T('材料 · ','Material · ')+x.material.name:T('使用合成 B-H 曲线。可在“材料与磁路”中指定钢材。','Synthetic B–H data. Select a steel under Materials for a design check.'))+
       '　Br '+format(x.br)+' T · μr '+format(x.material?.muR??1.05)+'　'+
       T('初筛叠压系数固定为 ','The screening circuit uses a fixed stacking factor of ')+format(circuitFill,1,2)+T('。','.')
     for(const k of Object.keys(controls)){
       const input=q(k)
       if(k==='minimumOpening')input.value=controls[k]
       else if(input.type==='checkbox')input.checked=controls[k]
       else input.value=finite(controls[k])?Number(controls[k].toPrecision(9)):controls[k]
       input.oninput=()=>{controls[k]=input.type==='checkbox'?input.checked:input.value;if(k==='virtualGap'&&controls[k])q('poleStudy').checked=controls.poleStudy=true
         if(k==='converge'&&controls[k]){
           q('level').value=controls.level=2
           q('samples').value=controls.samples=24
           q('sliding').checked=controls.sliding=true
         }
         if(k==='sliding'||k==='converge'&&controls[k])q('annular').checked=controls.annular=controls.sliding
         if((k==='sliding'||k==='converge')&&controls[k]){
           for(const name of ['virtualGap','poleStudy','coupled','layers','sideBySide'])q(name).checked=controls[name]=true
         }
         if((k==='poleStudy'||k==='virtualGap'||k==='sliding'||k==='converge')&&controls[k]){
           for(const name of ['resolveGap','ironRule7'])q(name).checked=controls[name]=true
           if(!q('steelMode').querySelector('[value="approach"]').disabled)q('steelMode').value=controls.steelMode='approach'
         }
         if(k==='study')configure();invalidate()}
     }
     configure()
     function preset(empty){
       for(const k of ['id','iq']){
         controls[k]=empty?0:defaults[k]
         q(k).value=Number(controls[k].toPrecision(9))
       }
       invalidate()
     }
     q('design').onclick=()=>preset(false)
     q('open').onclick=()=>preset(true)
     q('run').onclick=run
     q('cancel').onclick=()=>{invalidate();message={cn:'已取消计算。',en:'Solve cancelled.'};update()}
     q('csv').onclick=()=>{
       if(!result)return
       const raw=result.series?root.PMIPMCogView.csv(result):csv(result,analysis)
       const band=result.meshInfo?.gapMesh?.sliding
       const out=raw.trimEnd().split(/\r?\n/).map((s,i)=>s+(band?(i?(result.meshInfo.gapMesh.annular?',harmonic_P2,':',sliding_P2,')+(result.meshInfo.refined?result.meshInfo.gapMesh.localPoints||12:7):',air_gap,local_iron_gauss_points'):'')+(controls.sideBySide?(i?',side-by-side':',coil_sides'):'')+','+(i?[band||controls.ironRule7||controls.coupled?7:3,controls.steelMode,controls.steelChoice].join(','):'iron_gauss_points,bh_interpolation,bh_record')+(result.meshInfo?.punch?','+(i?punchKeys.map(k=>result.meshInfo.punch[k]):punchKeys).join(','):'')).join('\r\n')+'\r\n'
       saveFile(out,result.series?'.cogging.csv':'.ipm-fem.csv','text/csv;charset=utf-8')
     }
     if(result)show()
     update()
   }
   function run(){
     invalidate()
     if(!Object.keys(controls).every(k=>q(k).checkValidity())){
       message={cn:'请检查电流、转角及叠压系数的范围。',en:'Check the current, angle and stacking factor ranges.',error:'input'}
       update();return
     }
     const id=+controls.id,iq=+controls.iq
     const cogStudy=controls.study==='cogging'
     const b=grades.find(v=>v.id===controls.steelChoice)
     const z=cogStudy||b||controls.steelMode!=='linear'?{ok:false}:root.MMPMDesign.platform.point({x,a,id,iq})
     analysis=z.ok?{...z,openD:z.psiPM,openQ:0}:null
     const punch=!cogStudy&&controls.sliding?root.PMIPMPunch.plan(g,punchInput()):null
     if(!cogStudy&&controls.sliding&&!punch){
       message={cn:'请核对齿尖、槽肩、槽底圆角与可用槽深。',en:'Check the tip, shoulder, fillet and usable slot depth.',error:'punch'}
       update();return
     }
     const request={punch,graded:!cogStudy&&controls.sliding,annular:!cogStudy&&controls.sliding&&controls.annular,sliding:!cogStudy&&controls.sliding,localIron:!cogStudy&&controls.sliding,converge:!cogStudy&&controls.converge,phaseStudy:!cogStudy&&controls.converge&&controls.phaseStudy,virtualGap:controls.virtualGap,poleStudy:controls.poleStudy,ipm:true,cogStudy,sideBySide:controls.sideBySide,layers:controls.sideBySide||controls.layers||controls.coupled,coupled:controls.coupled,slotTorque:controls.sideBySide||controls.layers||controls.coupled,divider:x.sep??.15,ironRule7:controls.ironRule7||controls.coupled,steelMode:controls.steelMode,minimumOpening:+controls.minimumOpening,resolveGap:controls.virtualGap||controls.resolveGap,limit:+controls.limit,lossPct:+controls.lossPct,skew:+controls.skew*rad,tolerance:+controls.tolerance,x:b?{...x,material:{...x.material,bh:b.bh}}:x,a:{g,turns:a.turns,branch:a.branch,pitch:a.pitch,inductances:{end:a.inductances.end}},
       id,iq,origin:controls.origin,angle:+controls.angle*rad,level:+controls.level,samples:+controls.samples,stackingFactor:+controls.stacking,compare:controls.compare}
     const fail=error=>{stop();message={cn:'未得到场解',en:'Field solve failed',error:String(error||'worker').slice(0,130)};update()}
     let url
     try{
       if(!root.PMFieldSource)return fail('source')
       url=URL.createObjectURL(new Blob([root.PMFieldSource],{type:'text/javascript'}))
       const active=worker=new Worker(url)
       // Stop immediately when changing topology, candidate, tab or page.
       observer=new MutationObserver(()=>{if(!host.isConnected)stop()})
       observer.observe(document.body,{childList:true,subtree:true})
       active.onerror=()=>{if(worker===active)fail('worker')}
       active.onmessage=ev=>{
         if(active!==worker)return
         if(!host.isConnected){stop();return}
         const {result:r,progress:p,error}=ev.data
         if(p){progress=p;update();return}
         if(!r?.ok||error){fail(error||r?.error);return}
         stop();result={...r,polePairs:g.poles/2}
         message={cn:'求解完成，初筛工作点保持不变。',en:'Solved. The design point is unchanged.'}
         update();show()
       }
       worker.postMessage(request);update()
     }catch{fail('worker')}finally{if(url)URL.revokeObjectURL(url)}
   }
   function chart(){
     const r=result,[k,title,unit,m]=scanFields().find(f=>f[0]===metric)
     const scale=axis==='electrical'?g.poles/2:1
     const points=r.rows.map(o=>[(axis==='actual'?o.angle:o.angle-r.origin.mechanical)/rad*scale,o[k]])
     if(points.some(([a,y])=>!finite(a)||!finite(y))||!finite(r[k])){q('chart').textContent=T('当前电流下此量不可用。','Unavailable at this current.');return}
     const mean=r[k],xs=points.map(([v])=>v),ys=points.map(([,v])=>v)
     const start=Math.min(...xs),span=r.span/rad*scale
     const end=[start+span,ys[0]]
     const lo=Math.min(...ys),hi=Math.max(...ys),amp=Math.max(Math.abs(hi-mean),Math.abs(lo-mean),1e-8/m)
     const X=v=>100+(v-start)*532/(span||1),Y=v=>84-(v-mean)*62/amp
     const name=title+' · '+unit
     let svg='<svg role="img" aria-label="'+name+'" viewBox="0 0 664 186">'
     for(const y of [mean+amp,mean,mean-amp]){
       svg+='<path d="M100 '+Y(y)+'H633" stroke="'+(y===mean?'var(--teal)':'var(--edge)')+'" stroke-dasharray="5 3"/><text x="92" y="'+(Y(y)+4)+'" text-anchor="end">'+format(y,m,5)+'</text>'
     }
     svg+='<polyline points="'+[...points,end].map(([v,y])=>X(v)+','+Y(y)).join(' ')+'" stroke="#266289" fill="none" stroke-width="2"/>'
     for(const [j,[v,y]] of points.entries()){
       svg+='<circle cx="'+X(v)+'" cy="'+Y(y)+'" fill="#266289" r="3.7"><title>'+format(v)+'° · '+format(y,m,6)+' '+unit+'</title></circle>'
       if(points.length<=5||!j||j===points.length-1||j===Math.floor(points.length/2))
         svg+='<text x="'+X(v)+'" y="174" text-anchor="middle">'+format(v,1,2)+'°</text>'
     }
     q('chart').innerHTML=svg+'</svg><p>'+T('均值 ','Mean ')+format(mean,m,5)+' '+unit+'　·　'+T('采样峰峰值 ','Sampled peak-to-peak ')+format(hi-lo,m,5)+' '+unit+'</p>'
   }
   function show(){
     const r=result,report=q('results'),scan=r.samples>1
     report.hidden=false
     if(r.series){
       report.innerHTML=root.PMIPMCogView.show(r)
       return
     }
     const local=regions().filter(([k])=>r.regions?.[k]?.area>0)
     const stats=local.map(([k,tag,title])=>{
       const s=r.regions[k]
       const mu=r.meshInfo?.punch?[s.effectiveMu,s.differentialMu,s.minMuD].map(v=>format(v,1,1)):[]
       return [button('locate-'+tag,title,'class="link"'),format(s.area,1e6,2),format(s.meanT),format(s.peakT),tag>=11?'—':format(s.saturatedArea/s.area,100,1)+'%',tag>=11?'—':format(s.beyondArea/s.area,100,1)+'%',...mu]
     })
     const quantities=[...(g.layerGap>0?[['bar',T('外层磁钢','Outer magnet')],['bar2',T('内层磁钢','Inner magnet')]]:[['bar',T('磁钢','Magnet')]]),['bridge',T('外磁桥','Outer bridge')],...(g.structure==='vee'?[['web',T('中柱','Center post')]]:[])]
     const links=quantities.map(([k,t])=>t+' <b>'+format(r.leakage?.[k],1e3,5)+' mWb</b>').join('　')
     const grid=r.compare&&r.compare.ok!==false
     const changed=grid&&[...fields.slice(0,3),['stressTorque']].some(([k])=>Math.abs(pct(r[k],r.compare[k]))>5)
     report.innerHTML=
       '<div class="if-row"><h3>'+T('磁链、电感与电磁转矩','Flux linkage, inductance and torque')+'</h3>'+
       '<span>Id / Iq　'+format(r.id)+' / '+format(r.iq)+' A · '+r.samples+T(' 个位置',scan?' positions':' position')+'</span></div>'+
       compare(analysis,r)+
       (!analysis&&controls.steelChoice==='design'&&controls.steelMode==='linear'?'<p class="if-warn">'+T('解析初筛超出适用范围，仅列出有限元。','The circuit solver is out of range. Only FEM results are shown.')+'</p>':'')+
       (grid?'<p>'+T('网格变化以较粗一级为基准。两级接近仅说明网格敏感性较低。','Mesh change is relative to the coarser mesh. Agreement alone does not establish accuracy.')+'</p>':'')+
       (changed?'<p class="if-warn">'+T('两级网格的电感或转矩变化超过 5%，请继续核对网格。','Inductance or torque changes by more than 5% between meshes. Check refinement.')+'</p>':'')+
       '<p>'+(scan?T('T 为各转角 dq 电磁转矩的算术平均值。用单点参考结果校核时，请切换至相同机械角的单个位置。','T is the arithmetic mean of dq torque over the sampled rotor positions. Use the same single angle for comparison with a single-point reference.'):T('T 为起始机械角的单位置 dq 电磁转矩，受齿槽相对位置影响。选择多个转子位置可查看旋转周期采样均值。','T is single-position dq torque at the starting angle and depends on slot alignment. Select multiple rotor positions for a sampled mean over the rotation period.'))+'</p>'+
       '<p>'+T('Ld 以相同 Iq 下的零 Id 磁链为基准。Lq = ψq / Iq。分母为零时，场解的割线电感留空。','Ld uses the zero-Id linkage at the same Iq. Lq = ψq / Iq. FEM secants are blank for a zero denominator.')+'</p>'+
       stressSummary(r)+root.PMIPMCogView.split(r.split)+localTable(r,g)+diagnostics(r)+
       '<details><summary>'+T('增量电感与磁链截距','Differential inductance and linkage intercepts')+'</summary>'+compare(analysis,r,increments)+
       '<p>'+T('每相端部漏感 ','End leakage per phase ')+format(r.end,1e6,4)+' µH · '+(a.inductances.endDetail?.method==='diamond-image'?T('菱形端部 · 镜像法','Diamond ends · image method'):T('等效圆环','Equivalent loop'))+'</p></details>'+
       '<h3>'+T('局部饱和与漏磁','Local saturation and leakage')+' · '+format(r.angle,1/rad,2)+'°</h3>'+
       '<p>'+T('以下分区与云图均对应起始机械角。点击部位名称可放大该分区的磁密峰值位置。','The regions and map use the starting angle. Select a region to zoom to its highest displayed flux density.')+'</p>'+
       table([T('部位','Region'),T('面积 · mm²','Area · mm²'),T('均值 · T','Mean · T'),T('峰值 · T','Peak · T'),'> 1.8 T',T('曲线外','Beyond B–H'),...(r.meshInfo?.punch?['μr','μdiff',T('最小 μdiff','Min μdiff')]:[])],stats)+
       (r.meshInfo?.punch?'<p>'+T('分区相对磁导率为调和平均。单槽面积 ','Harmonic means of relative permeabilities. Slot area ')+format(r.meshInfo.slotAreaMM2,1,3)+' mm² · '+T('受切边影响的面积 ','Affected steel area ')+format(r.meshInfo.edgeArea,1e6,3)+' mm²</p>':'')+
       '<p>'+T('百分比为该分区面积占比。1.8 T 是筛查阈值，饱和程度取决于材料。','Percentages are area fractions within each region. The 1.8 T threshold is a screening aid. Saturation depends on the steel.')+'</p>'+
       '<p class="if-links">'+T('每极平均绝对磁通　','Mean absolute flux per pole　')+links+'</p>'+
       (r.pole&&r.openPole?'<h3>'+T('永磁体工作点','Magnet operating point')+'</h3>'+
       table([T('励磁','Excitation'),T('平均 B∥ · T','Mean B∥ · T'),T('最小 H∥ · kA/m','Min H∥ · kA/m'),'B∥ < 0',T('桥柱磁通比','Bridge + web ratio'),'∂ψd/∂Br · mWb/T'],[r.openPole,r.pole].map((b,i)=>[i?T('带载','Loaded'):T('开路','Open circuit'),format(b.meanB),format(b.minH,.001,1),format(b.negativeArea,100,3)+'%',format(b.bridgeRatio,100,2)+'%',format(b.dPsiD,1e3,4)]))+
       '<p>'+T('沿充磁方向取样。桥柱截面磁通绝对值之和除以各层磁钢截面磁通之和，仅作漏磁诊断。负磁密区域需另按材料退磁曲线核查。','Sampled along the magnetization axis. The ratio compares unsigned bridge and web flux with total magnet cuts. Check regions with negative B against the magnet demagnetization curve.')+'</p>':'')+
       '<div data-if="map"></div>'+
       convergence(r.convergence)+
       (r.meshInfo?.gapMesh?.annular?'<p>'+T('谐波解析滑移带 · 正频率项 ','Harmonic air gap · positive modes ')+r.meshInfo.gapMesh.orders+' · '+T('虚功与环内应力最大差 ','Max virtual work vs annular stress difference ')+Math.max(...r.rows.map(v=>Math.abs(v.stressTorque-v.annulusTorque))).toExponential(2)+' N·m</p>':'')+
       (r.meshInfo?.gapMesh?.sliding?'<p>'+T('滑移带虚功 · 曲边单元 ','Sliding band virtual work · curved elements ')+r.meshInfo.curved+' · '+T('局部加密积分单元 ','Locally integrated elements ')+r.meshInfo.refined+' · min J/J₀ '+format(r.meshInfo.minJacobianRatio)+'</p>':'')+
       (r.meshInfo?.gapMesh?.resolveGap?'<p>'+T('气隙圈节点数 ','Air-gap nodes per ring ')+r.meshInfo.gapMesh.steps+' · '+T('径向分层 ','Radial layers ')+r.meshInfo.gapMesh.layers+'</p>':'')+
       '<p>'+format(r.nodes,1,0)+T(' 个节点',' nodes')+'　·　'+format(r.elements,1,0)+T(' 个单元',' elements')+'　·　'+
       T('未知量 ','Unknowns ')+format(r.meshInfo?.unknowns,1,0)+'　·　'+T('最低网格质量 ','Min. quality ')+format(r.meshInfo?.minQuality)+'　·　'+T('最大迭代次数 ','Max iterations ')+format(r.iterations,1,0)+'　·　'+T('残差 ','Residual ')+(finite(r.residual)?r.residual.toExponential(2):'—')+'</p>'+
       '<p>'+T('铁心单元积分点 ','Integration points per iron element ')+r.meshInfo.ironPoints+
       (['extended','approach','exponential'].includes(r.steelMode)?'　·　'+T('高于原表上限的面积 ','Iron above original table ')+format(r.highFieldFraction,100,3)+'%　·　'+T('等效曲线上限 ','Effective curve limit ')+format(r.curveLimit)+' T':'')+'</p>'+
       '<p>'+T('铁心磁密峰值 ','Peak |B| in steel ')+format(r.peakT)+' T　·　'+T('铁心曲线外推面积 ','Steel area beyond B–H ')+format(r.extrapolatedFraction,100,3)+'%　'+T('曲线以外按恒定极化强度延伸。','Magnetic polarization is held constant beyond the curve.')+'</p>'+
       (scan?'<h3>'+T('同步转角扫描','Synchronous rotor scan')+' · '+T('机械周期 ','Period ')+format(r.span,1/rad,3)+'°</h3>'+
       '<label class="if-picker">'+T('纵轴','Metric')+'<select data-if="metric">'+scanFields().map(f=>option(f[0],label(f),metric)).join('')+'</select></label>'+
       '<label class="if-picker">'+T('横轴','Angle')+'<select data-if="axis">'+[['datum',T('基准机械角','Datum · mechanical')],['electrical',T('基准电角度','Datum · electrical')],['actual',T('实际机械角','Effective · mechanical')]].map(([v,t])=>option(v,t,axis)).join('')+'</select></label>'+
       '<div data-if="chart"></div>'+
       '<details><summary>'+T('逐位置数据','Position data')+'</summary>'+
       table([T('基准机械角 · °','Datum · °m'),T('基准电角度 · °','Datum · °e'),T('实际机械角 · °','Effective · °m'),...scanFields().map(label)],r.rows.map(v=>[format(v.angle-r.origin.mechanical,1/rad,3),format(v.angle-r.origin.mechanical,g.poles/2/rad,3),format(v.angle,1/rad,3),...scanFields().map(([k,,,m])=>format(v[k],m,4))]))+'</details>':'')+
       '<p>'+T('该页独立校核当前结构，结果请单独导出。离开本页或更换方案会清除本次场解。','This check uses the selected design. Export results separately. Leaving this tab or changing designs clears the solution.')+'</p>'
     if(q('phaseExport'))q('phaseExport').onclick=()=>saveFile(root.PMIPMPhase.csv(r.convergence.dense),'.ipm-positions.csv','text/csv;charset=utf-8')
     plot=root.PMFieldPlot.mount(q('map'),r.map,{saveFile,order:2,zh:root.MMI18n?.lang==='zh'})
     for(const [,tag] of local){
       const link=q('locate-'+tag)
       link.disabled=!plot
       link.onclick=()=>{if(plot?.locate(tag))q('map').scrollIntoView({block:'center'})}
     }
     if(scan){
       q('axis').onchange=()=>{axis=q('axis').value;chart()}
       q('metric').onchange=()=>{metric=q('metric').value;chart()}
       chart()
     }
   }
   host.addEventListener('translate-panel',paint)
   paint()
 }
 root.MMPMIPMFieldView={mount,csv}
})(globalThis)
