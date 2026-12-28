// SPDX-License-Identifier: GPL-3.0-only
// The map is an inspection tool. Keep its controls with the candidate in
// memory, separate from project inputs, saved observations and ranking.
(function(root){
 'use strict'
 const sessions=new WeakMap()
 const text={
   title:'Id–Iq 电流图谱|Id–Iq maps',
   export:'导出网格 CSV|Export grid CSV',
   quantity:'显示量|Quantity',radius:'峰值上限 · A|Peak limit · A',size:'网格|Grid',
   run:'更新|Update',reset:'设计点|Design point',probe:'求解|Solve',
   probeTitle:'查看工作点|Inspect point',gridLabel:'网格点|Grid point',custom:'单点解|Point solution',
   psiD:'直轴磁链 ψd|Flux linkage ψd',psiQ:'交轴磁链 ψq|Flux linkage ψq',torque:'电磁转矩 Te|Torque Te',
   Ld:'直轴割线 Ld|Secant Ld',Lq:'交轴割线 Lq|Secant Lq',Ldd:'直轴增量 Ldd|Incremental Ldd',
   Lqq:'交轴增量 Lqq|Incremental Lqq',Ldq:'交叉增量 Ldq|Cross term Ldq',
   toothB:'齿部磁密|Tooth flux density',statorB:'定子轭磁密|Stator yoke',rotorB:'转子轭磁密|Rotor yoke',
   choose:'点击色块或用方向键选点，也可输入 Id 和 Iq 求解。|Select a cell, use the arrow keys or enter Id and Iq.',
   current:'Id、Iq 均为每相基波峰值，负 Id 对应弱磁方向。|Id and Iq use fundamental phase peaks. Negative Id opposes the magnets.',
   bounds:'图谱只按电流圆取样，未检查电压、退磁、温升和机械限制。|The current circle bounds the samples. Voltage, demagnetization, thermal and mechanical limits are unchecked.',
   six:'六步驱动按基波等效，图中转矩不含换相与谐波。|Six-step operation uses the fundamental only. Torque excludes commutation and harmonics.',
   torqueNote:'图中为基波电磁转矩，未扣除损耗。|Torque is fundamental electromagnetic torque before losses.',
   linear:'快速初算使用线性磁路。若要观察磁饱和，请选择带 B-H 曲线的材料。|The quick model uses linear magnetics. Select a material with a B–H curve to study saturation.',
   spatial:'逐槽空间磁路网络|Slot-by-slot magnetic network',
   coupled:'二维网络与交叉饱和|2D network with cross-saturation',
   coupledNote:'实验模型。反向谐波计入耦合项，部分新结构的交叉方向偏差增大。建议对照二维网络和场校核。|Experimental. The reverse harmonic increased cross-slope sign errors for some new geometries. Check against the adaptive network and the field solvers.',
   coupledFallback:'二维网络未启用，请检查材料曲线与电感模型。|Check the material curve and inductance model.',
   reverseLdq:'反向谐波分量|Reverse component',
   adaptive:'二维自适应磁阻网络|Adaptive 2D reluctance network',
   nodes:'节点数|Nodes',branches:'支路数|Branches',layers:'最大径向层数|Max radial layers',
   refined:'加密槽数|Refined slots',iterations:'迭代次数|Iterations',relative:'相对残差|Relative residual',
   deltaD:'Ldd 贡献|Ldd contribution',deltaQ:'Lqq 贡献|Lqq contribution',deltaDQ:'Ldq 贡献|Ldq contribution',
   extra:'其中 · 二维项|2D term',
   adaptiveNote:'局部截面采用自适应磁阻网络求解，未进行有限元求解。加权谐波项、加权耦合项和二维项之和为逐槽支路合计，再加铁心路径贡献得到 Ldq。|A local cross-section is solved with a reluctance network. No finite element solve is performed. The weighted harmonic and coupling terms plus the 2D term give the slot network total. Add the core contribution to obtain Ldq.',
   adaptiveFallback:'当前条件未启用二维网络，请检查材料曲线和电感模型。|The 2D network is inactive. Check the material curve and inductance model.',
   slots:'计算槽数|Slots in the network',peakSlot:'峰值槽号|Peak slot number',
   harmonicLoss:'谐波漏感降幅|Harmonic leakage inductance reduction',
   slotChart:'各槽齿肩磁密估算 · T|Estimated shoulder flux density by slot · T',
   slotNote:'柱高为模型估算的磁密幅值，非有限元结果。点选槽号或用左右键查看。|The bars show model estimates of flux density magnitude. FEA data are excluded. Select a slot or use the left and right arrow keys.',
   slot:'槽号|Slot',peak:'峰值|Peak',
   spatialFallback:'当前条件未启用逐槽模型，请检查材料曲线和电感模型。|The slot-by-slot model is inactive. Check the material curve and inductance model.',
   network:'分区非线性磁路网络|Nonlinear reluctance network',
   zones:'非线性支路数|Nonlinear branches',shoeB:'齿肩峰值磁密|Peak tooth shoulder flux density',
   transfer:'增量磁通转移份额|Incremental flux transfer',residual:'磁势方程残差|MMF balance residual',
   coreLdq:'Ldq · 铁心路径|Ldq · Core path',shoeLdq:'Ldq · 齿肩支路|Ldq · Tooth shoulders',
   slotLdq:'Ldq · 逐槽支路合计|Ldq · Slot network total',
   harmonicLdq:'其中 · 谐波项|Harmonic term',mixedLdq:'其中 · 耦合项|Coupling term',
   spatialNote:'逐槽支路合计为谐波项与耦合项之和，再与铁心路径相加得到 Ldq。耦合项采用磁共能近似，符号和幅值需分别核验。|The harmonic and coupling terms make up the slot network contribution. Add the core contribution to obtain Ldq. The coupling term uses a co-energy approximation. Check sign and magnitude separately.',
   mmfUnit:'A·匝|A·turns',
   networkNote:'Ldq 为铁心路径与齿肩支路贡献之和。交叉电感的符号与大小需要独立核验。|Ldq is the sum of the core and tooth shoulder contributions. Verify its sign and magnitude independently.',
   networkFallback:'当前方案沿用主磁路饱和模型。请检查 B-H 曲线。|The main flux path model is active for this design. Check the B-H curve.',
   local:'局部饱和模型|Local saturation model',
   localNote:'齿肩方向差和叠内磁链耦合均为估算。未校核局部退磁。|The directional difference at the tooth shoulder and flux coupling in the stack are estimates. Local demagnetization remains unchecked.',
   shoulder:'齿肩电感修正量|Tooth shoulder inductance adjustment',
   fallback:'此方案未启用齿肩电感修正。|No tooth shoulder inductance correction is active for this design.',
   samples:'圆内有效点|Solved in circle',curve:'超出 B-H 曲线|Outside B–H curve',other:'无法求解|Unsolved',
   constant:'有效点数值相同|Constant across the grid',single:'仅有一个有效点|One solved point',missing:'斜纹表示该点无解。|Hatching marks unsolved points.',
   span:'自动色阶 · 有效点极差|Auto scale · solved range',fraction:'占最大绝对值|of peak magnitude',
   radiusError:'峰值上限须大于 0 且不超过 100000 A。|Peak limit must be above 0 and at most 100000 A.',
   gridError:'无法建立网格，请检查磁路和电流范围。|Cannot build this grid. Check the magnetic circuit and current range.',
   invalid:'请输入有限数值。|Enter a finite number.',outside:'Id 与 Iq 的合成峰值超出当前电流圆。|The current magnitude exceeds the grid limit.',
   pending:'当前图谱仍使用原范围，点击更新后可导出。|The current grid is unchanged. Update it before export.',
   changed:'点击求解后查看新输入的结果。|Select Solve to evaluate these inputs.',
   notes:'模型与导出说明|Model and export notes',
   inductance:'每相割线 Ld 以相同 Iq 下 Id = 0 的直轴磁链为基准。Lq = ψq / Iq。轴电流为零时取局部斜率。Ldd、Lqq 和 Ldq 分别表示 ∂ψd/∂Id、∂ψq/∂Iq 和 ∂ψd/∂Iq。|Per-phase secant Ld references the d linkage at zero Id and the same Iq. Lq = ψq / Iq. At zero axis current the local slope applies. Ldd, Lqq and Ldq denote ∂ψd/∂Id, ∂ψq/∂Iq and ∂ψd/∂Iq.',
   csv:'CSV 含全部网格点。status 列中 0 表示有效，1 表示电流圆外，2 表示超出 B-H 范围，3 表示其他求解错误。单独输入的点不写入网格。|The CSV contains all grid cells. Status 0 means valid, 1 outside the circle, 2 beyond the B–H curve and 3 another solver error. Custom probes are excluded.',
   temporary:'图谱设置随当前方案临时保留，不写入项目。|Map settings are temporary and are excluded from the project file.'
 }
 const t=key=>text[key].split('|')[root.MMI18n?.lang==='zh'?0:1]
 const fields={
   psiD:['mWb',1e3,'psi_d_mWb'],psiQ:['mWb',1e3,'psi_q_mWb'],torque:['N·m',1,'Te_Nm'],
   Ld:['µH',1e6,'Ld_sec_uH'],Lq:['µH',1e6,'Lq_sec_uH'],Ldd:['µH',1e6,'Ldd_inc_uH'],
   Lqq:['µH',1e6,'Lqq_inc_uH'],Ldq:['µH',1e6,'Ldq_inc_uH'],
   toothB:['T',1,'B_tooth_T'],statorB:['T',1,'B_stator_yoke_T'],rotorB:['T',1,'B_rotor_yoke_T']
 }
 const names=Object.keys(fields)
 const value=(p,key)=>p[key]*fields[key][1]
 const fmt=(v,n=6)=>Number.isFinite(v)?String(+v.toPrecision(n)):'—'
 const unit=key=>fields[key][0]
 const status=p=>p.ok?0:p.error==='circle'?1:p.error==='curve'?2:3
 function csv(g){
   const lines=[['id_peak_A','iq_peak_A','status',...names.map(k=>fields[k][2])].join(',')]
   for(const row of g.rows)for(const p of row){
     const vals=names.map(k=>p.ok?value(p,k):'')
     lines.push([p.id,p.iq,status(p),...vals].join(','))
   }
   return lines.join('\n')+'\n'
 }
 // Signed quantities share a zero-centred scale. Positive-only fields
 // use the solved range so small saturation changes remain visible.
 const signed=[[29,58,116],[74,148,186],[249,246,225],[233,155,63],[157,52,29]]
 const ramp=[[34,48,101],[46,96,147],[31,150,152],[117,197,135],[250,220,72]]
 const rgb=c=>'rgb('+c.join(',')+')'
 function scale(points,k){
   const vs=points.map(p=>value(p,k))
   let lo=Math.min(...vs),hi=Math.max(...vs)
   const span=hi-lo
   const flat=hi-lo<=1e-12*Math.max(1e-14,Math.abs(lo),Math.abs(hi))
   const both=!flat&&lo<0&&hi>0
   if(both){hi=Math.max(-lo,hi);lo=-hi}
   const colors=both?signed:ramp
   const style=flat?rgb(colors[2]):'linear-gradient(to right,'+colors.map(rgb).join(',')+')'
   function color(v){
     if(flat)return style
     const u=4*(v-lo)/(hi-lo),i=Math.min(3,Math.floor(u))
     return rgb(colors[i].map((c,j)=>Math.round(c+(colors[i+1][j]-c)*(u-i))))
   }
   const digits=flat?6:Math.min(14,Math.max(5,3+Math.ceil(Math.log10(Math.max(Math.abs(lo),Math.abs(hi))/(hi-lo)))))
   return {lo,hi,flat,style,color,digits,span,both}
 }
 const defaults=(a)=>({limit:a.loaded.iq,n:13})
 function mount(host,{x,a,saveFile}){
   const solver=root.MMPMDQ
   host.classList.add('pm-map')
   const query=sel=>host.querySelector(sel)
   const input=key=>query('[data-map-input="'+key+'"]')
   const btn=(key,cls='')=>'<button type="button" data-map="'+key+'" class="'+cls+'">'+t(key)+'</button>'
   const edit=key=>'<input data-map-input="'+key+'" inputmode="decimal" maxlength="32" type="text" autocomplete="off">'
   const linear=x.magneticModel==='linear'
   const l=a.inductances
   const adaptive=x.saturationModel==='adaptive'||x.saturationModel==='coupled'
   const spatial=adaptive||x.saturationModel==='spatial'
   const active=adaptive?a.loaded.network?.adaptive:spatial?a.loaded.network?.slots:a.loaded.network
   const network=!linear&&l?.spectral&&(spatial||x.saturationModel==='network')
   const local=network?'<p class="dq-local" data-map-network><strong>'+t(x.saturationModel)+'</strong>　'+
     (active?t('zones')+' '+fmt(a.loaded.network.zones)+'<br>'+t(x.saturationModel+'Note'):
       t(x.saturationModel+'Fallback'))+'</p>':
     !linear&&l?.spectral&&x.saturationModel==='local'?'<p class="dq-local"><strong>'+t('local')+'</strong>　'+
     (l?.local&&Number.isFinite(l.shoulderGain)?t('shoulder')+' '+fmt(l.shoulderGain*1e6)+' µH':t('fallback'))+
     '<br>'+t('localNote')+'</p>':''
   const options=['torque',...names.filter(k=>k!=='torque')].map(k=>'<option value="'+k+'">'+t(k)+' · '+unit(k)+'</option>').join('')
   const controls='<div class="dq-row dq-heading"><strong>'+t('title')+'</strong>'+btn('reset','link')+btn('export')+'</div>'+
     '<div class="dq-controls"><label>'+t('quantity')+'<select data-map-input="key">'+options+'</select></label>'+
     '<label>'+t('radius')+edit('limit')+'</label><label>'+t('size')+'<select data-map-input="n">'+
     [5,9,13,21,31,41].map(n=>'<option value="'+n+'">'+n+' × '+n+'</option>').join('')+'</select></label>'+btn('run','primary')+'</div>'+
     '<p class="dq-error" role="alert" data-map-limit-error></p>'
   host.innerHTML=controls+'<div class="dq-body"><div class="dq-left"><div data-map-plot></div>'+
     '<p class="dq-selected" data-map-selected></p><p class="dq-hint">'+t('choose')+'</p></div><div class="dq-right"><div class="dq-row"><strong>'+t('probeTitle')+'</strong>'+
     '<span data-map-point></span></div><div class="dq-probe"><label>Id · A'+edit('id')+'</label><label>Iq · A'+edit('iq')+'</label>'+btn('probe')+
     '</div><p class="dq-error" role="alert" data-map-point-error></p><div aria-live="polite" aria-atomic="true" data-map-readout></div></div></div>'+
     '<p data-map-counts></p><div class="dq-adaptive" data-map-adaptive hidden></div><div class="dq-slots" data-map-profile hidden></div><p class="dq-scope">'+t('current')+' '+t(a.control==='six'?'six':'torqueNote')+' '+t('bounds')+'</p>'+
     '<div data-field-link></div>'+
     (linear?'<p class="dq-linear">'+t('linear')+'</p>':'')+local+
     '<details><summary>'+t('notes')+'</summary><p>'+t('inductance')+'</p><p>'+t('csv')+' '+t('temporary')+'</p></details>'
   let s=sessions.get(a)
   if(!s || s.x!==x)s={x,key:'torque'}
   const msg=query('[data-map-limit-error]'),err=query('[data-map-point-error]')
   const out=query('[data-map-readout]'),plot=query('[data-map-plot]'),download=query('[data-map="export"]')
   function fieldNumber(key){
     const v=input(key).value.trim()
     return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v)&&Number.isFinite(+v)?+v:NaN
   }
   function draw(){
     const {g,key}=s,{rows,n,limit}=g
     const all=rows.flat(),valid=all.filter(p=>p.ok)
     const style=scale(valid,key),nu=unit(key)
     const label=v=>fmt(v,style.digits)+' '+nu
     const ratio=100*style.span/Math.max(Math.abs(style.lo),Math.abs(style.hi))
     const fraction=root.MMI18n?.lang==='zh'?t('fraction')+' '+fmt(ratio,3)+'%':fmt(ratio,3)+'% '+t('fraction')
     const legend=style.flat?'<div class="dq-flat"><i style="background:'+style.style+'"></i>'+t(valid.length===1?'single':'constant')+' · '+label(style.lo)+'</div>':
       '<div class="dq-scale" style="background:'+style.style+'"></div><div class="dq-range"><span>'+label(style.lo)+'</span><span>'+
       label((style.lo+style.hi)/2)+'</span><span>'+label(style.hi)+'</span></div>'+
       (style.both?'':'<p class="dq-hint">'+t('span')+' '+fmt(style.span,4)+' '+nu+' · '+fraction+'</p>')
     const r=fmt(limit,4)
     const cells=all.map((p,i)=>{
       if(!p.ok)return '<i class="'+(status(p)===1?'dq-out':'dq-gap')+'" aria-hidden="true"></i>'
       const v=value(p,key)
       const name='Id '+fmt(p.id)+' A · Iq '+fmt(p.iq)+' A · '+t(key)+' '+label(v)
       return '<button type="button" class="dq-cell" tabindex="-1" data-map-cell="'+i+'" aria-label="'+name+'" title="'+name+'" style="background:'+style.color(v)+'"></button>'
     }).join('')
     plot.innerHTML='<div class="dq-axes" style="--dq-n:'+n+'"><div class="dq-y"><b>Iq · A</b><span>'+r+'</span><span>0</span><span>−'+r+'</span></div>'+
       '<div class="dq-chart" role="group" aria-label="'+t(key)+' · '+nu+'">'+cells+'<i class="dq-cursor" aria-hidden="true"></i></div>'+
       '<div class="dq-x"><span>−'+r+'</span><span>0</span><span>'+r+'</span><b>Id · A</b></div></div>'+legend
     const inside=all.filter(p=>status(p)!==1).length
     const count=code=>all.filter(p=>status(p)===code).length
     query('[data-map-counts]').textContent=t('samples')+' '+valid.length+' / '+inside+
       (count(2)?'　'+t('curve')+' '+count(2):'')+(count(3)?'　'+t('other')+' '+count(3):'')+
       (inside>valid.length?'　'+t('missing'):'')
     readout()
   }
   const fields=root.PMFieldView?.mount(query('[data-field-link]'),{x,a,saveFile})
   function readout(){
     const {g,p,key}=s,{limit,n}=g
     err.textContent=''
     for(const k of ['id','iq']){
       input(k).value=fmt(p[k],8)
       input(k).removeAttribute('aria-invalid')
     }
     const x0=(1+p.id/limit)*(n-1)/2,y0=(1-p.iq/limit)*(n-1)/2
     out.hidden=false
     query('[data-map-selected]').textContent=t(key)+'　'+fmt(value(p,key),7)+' '+unit(key)
     const point=query('[data-map-point]')
     point.textContent=t(s.index==null?'custom':'gridLabel')+' · '+fmt(Math.hypot(p.id,p.iq),5)+' A'
     const mark=query('.dq-cursor')
     mark.style.left=(x0+.5)*100/n+'%'
     mark.style.top=(y0+.5)*100/n+'%'
     mark.hidden=false
     const prev=query('[data-map-cell][tabindex="0"]')
     if(prev)prev.tabIndex=-1
     const at=s.index??(Math.round(y0)*n+Math.round(x0))
     const focus=query('[data-map-cell="'+at+'"]')||query('[data-map-cell]')
     if(focus)focus.tabIndex=0
     const mesh=p.network?.adaptive
     out.innerHTML='<dl>'+names.map(k=>'<div'+(key===k?' class="dq-highlight"':'')+'><dt>'+t(k)+'</dt><dd data-map-value="'+k+'">'+
       fmt(value(p,k),7)+' '+unit(k)+'</dd></div>').join('')+
       (p.network?[['coreLdq',p.network.coreLdq*1e9,'nH'],['shoeLdq',p.network.shoeLdq*1e9,'nH'],
         ...(Number.isFinite(p.network.reverseLdq)?[['reverseLdq',p.network.reverseLdq*1e9,'nH']]:[]),
         ['shoeB',p.network.shoeB,'T'],['transfer',p.network.transfer*100,'%'],['residual',p.network.residual,t('mmfUnit')],
         ...(p.network.slots?[['slots',p.network.slots,''],['peakSlot',p.network.peakSlot,''],['harmonicLoss',p.network.harmonicLoss*1e6,'µH']]:[])].map(([k,v,u])=>
         '<div><dt>'+t(p.network.slots&&k==='shoeLdq'?'slotLdq':k)+'</dt><dd data-map-branch="'+k+'">'+fmt(v,7)+' '+u+'</dd></div>'+
         (k==='shoeLdq'&&p.network.slots?['harmonicLdq','mixedLdq'].filter(key=>Number.isFinite(p.network[key])).map(key=>
           '<div class="dq-part"><dt>'+t(key)+'</dt><dd data-map-contribution="'+key+'">'+fmt(p.network[key]*1e9,7)+' nH</dd></div>').join('')+
           (mesh?'<div class="dq-part"><dt>'+t('extra')+'</dt><dd data-map-contribution="deltaDQ">'+fmt(mesh.deltaDQ*1e9,7)+' nH</dd></div>':''):'')).join(''):'')+'</dl>'
     detail.hidden=!mesh
     detail.innerHTML=mesh?'<strong>'+t('adaptive')+'</strong><dl>'+
       ['nodes','branches','layers','refined','iterations','residual','deltaD','deltaQ','deltaDQ'].map(k=>{
         const delta=k.startsWith('delta')
         const v=delta?fmt(mesh[k]*1e9,7)+' nH':fmt(mesh[k],7)
         return '<div><dt>'+t(k==='residual'?'relative':k)+'</dt><dd data-adaptive="'+k+'">'+v+'</dd></div>'
       }).join('')+'</dl>':''
     fields?.point(p)
     profile(p.network)
   }
   const chart=query('[data-map-profile]'),detail=query('[data-map-adaptive]')
   function profile(net){
     const b=net?.slotB
     if(!Array.isArray(b)||!b.length||b.length!==net.slots||!b.every(v=>Number.isFinite(v)&&v>=0)){
       chart.hidden=true
       chart.replaceChildren()
       return
     }
     const peak=Math.max(...b),scale=Math.max(.5,Math.ceil(peak*2)/2)
     const selected=s.slotIndex??net.peakSlot-1
     const bars=b.map((v,i)=>{
       const name=t('slot')+' '+(i+1)+' · '+fmt(v)+' T'+(i+1===net.peakSlot?' · '+t('peak'):'')
       return '<button type="button" data-slot-bar="'+i+'" title="'+name+'" aria-label="'+name+'"'+
         (i+1===net.peakSlot?' class="dq-peak"':'')+' aria-pressed="'+(selected===i)+'" tabindex="'+(selected===i?'0':'-1')+
         '"><i style="height:'+100*v/scale+'%"></i><span>'+(i+1)+'</span></button>'
     }).join('')
     const previous=chart.querySelector('.dq-slot-strip')?.scrollLeft||0
     chart.hidden=false
     chart.innerHTML='<div class="dq-row"><strong>'+t('slotChart')+'</strong><output aria-live="polite"></output></div>'+
       '<div class="dq-slot-axis"><span>'+fmt(scale)+'</span><span>'+fmt(scale/2)+'</span><span>0</span></div>'+
       '<div class="dq-slot-strip" role="group" aria-label="'+t('slotChart')+'">'+bars+'</div>'+
       '<p>'+t('slotNote')+'</p>'
     chart.querySelector('.dq-slot-strip').scrollLeft=previous
     inspect(selected,false)
   }
   function inspect(index,focus){
     const bar=chart.querySelector('[data-slot-bar="'+index+'"]')
     if(!bar)return
     const prev=chart.querySelector('[aria-pressed="true"]')
     if(prev&&prev!==bar){prev.tabIndex=-1;prev.setAttribute('aria-pressed','false')}
     bar.tabIndex=0
     bar.setAttribute('aria-pressed','true')
     chart.querySelector('output').textContent=bar.title
     if(focus){
       s.slotIndex=index
       bar.focus({preventScroll:true})
       bar.scrollIntoView({block:'nearest',inline:'nearest'})
     }
   }
   chart.addEventListener('click',ev=>{
     const bar=ev.target.closest('[data-slot-bar]')
     if(bar)inspect(+bar.dataset.slotBar,true)
   })
   chart.addEventListener('keydown',ev=>{
     const i=ev.target.dataset.slotBar
     if(i==null)return
     const j={ArrowLeft:+i-1,ArrowRight:+i+1,Home:0,End:s.p.network.slots-1}[ev.key]
     if(Number.isInteger(j)){ev.preventDefault();inspect(j,true)}
   })
   function select(index){
     const {g}=s,p=g.rows[Math.floor(index/g.n)]?.[index%g.n]
     if(!p?.ok)return
     s.p=p
     s.index=index
     readout()
   }
   function probe(){
     // Preserve the exact boundary point when a displayed, rounded field
     // is unchanged. Re-parsing both fields can push a valid sample outside.
     const number=k=>input(k).value===fmt(s.p[k],8)?s.p[k]:fieldNumber(k)
     const id=number('id'),iq=number('iq')
     for(const k of ['id','iq'])input(k).setAttribute('aria-invalid',String(!Number.isFinite(fieldNumber(k))))
     const outside=Math.hypot(id,iq)>s.g.limit*(1+1e-12)
     if(!Number.isFinite(id)||!Number.isFinite(iq)||outside){
       if(outside)for(const k of ['id','iq'])input(k).setAttribute('aria-invalid','true')
       err.textContent=t(outside?'outside':'invalid')
       return
     }
     const p=solver.point({x,a,id,iq})
     if(!p.ok){err.textContent=t(p.error==='curve'?'curve':'other');return}
     s.p=p
     s.index=null
     readout()
   }
   function show(){
     input('limit').value=fmt(s.g.limit,8)
     input('n').value=String(s.g.n)
     input('key').value=s.key
     input('limit').removeAttribute('aria-invalid')
     query('.dq-body').hidden=false
     msg.textContent=''
     download.disabled=false
     draw()
   }
   function update(reset=false){
     const {limit,n}=reset?defaults(a):{
       limit:s.g&&input('limit').value===fmt(s.g.limit,8)?s.g.limit:fieldNumber('limit'),n:Number(input('n').value)
     }
     const valid=limit>0&&limit<=1e5
     const g=valid?solver.grid({x,a,limit,n}):null
     if(!g?.ok||!g.rows.some(row=>row.some(p=>p.ok))){
       msg.textContent=t(valid?'gridError':'radiusError')
       input('limit').setAttribute('aria-invalid','true')
       download.disabled=true
       if(!s.g)query('.dq-body').hidden=true
       return
     }
     const center=(n-1)/2
     s.index=g.rows[0][center]?.ok?center:center*n+center
     s.p=g.rows[Math.floor(s.index/n)][s.index%n]
     s.g=g
     sessions.set(a,s)
     show()
   }
   host.addEventListener('click',ev=>{
     const button=ev.target.closest('button')
     if(!button)return
     if(button.dataset.mapCell!=null){select(+button.dataset.mapCell);return}
     switch(button.dataset.map){
       case 'probe':probe();break
       case 'run':update();break
       case 'reset':update(true);break
       case 'export':if(s.g&&!download.disabled)saveFile(csv(s.g),'.mm-dq.csv','text/csv;charset=utf-8');break
     }
   })
   host.addEventListener('input',ev=>{
     const k=ev.target.dataset.mapInput
     if(k==='key'){
       s.key=input(k).value
       if(s.g)draw()
     }
     if(k==='limit'||k==='n'){
       input('limit').removeAttribute('aria-invalid')
       download.disabled=true
       msg.textContent=t('pending')
     }
     if(k==='id'||k==='iq'){
       input(k).removeAttribute('aria-invalid')
       query('[data-map-point]').textContent=''
       query('[data-map-selected]').textContent=''
       query('.dq-cursor').hidden=true
       fields?.point(null)
       out.hidden=true
       query('[data-map-profile]').hidden=true
       detail.hidden=true
       err.textContent=t('changed')
     }
   })
   host.addEventListener('keydown',ev=>{
     const k=ev.target.dataset.mapInput
     if(ev.key==='Enter'&&['limit','id','iq'].includes(k)){
       ev.preventDefault()
       if(k==='limit')update()
       else probe()
       return
     }
     const index=ev.target.dataset.mapCell
     if(index==null)return
     const step={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[ev.key]
     if(!step)return
     ev.preventDefault()
     const n=s.g.n
     let i=Number(index)%n,j=Math.floor(Number(index)/n)
     while(true){
       i+=step[0];j+=step[1]
       if(i<0||j<0||i>=n||j>=n)break
       if(!s.g.rows[j][i].ok)continue
       select(j*n+i)
       query('[data-map-cell][tabindex="0"]').focus({preventScroll:true})
       break
     }
   })
   if(s.g)show()
   else update(true)
 }
 root.MMPMMapView={mount,csv}
 if(typeof module!=='undefined'&&module.exports)module.exports=root.MMPMMapView
})(globalThis)
