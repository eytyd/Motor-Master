// SPDX-License-Identifier: GPL-3.0-only
// Independent multi-point load records. Presentation never updates a candidate.
(function(root){
 'use strict'
 const L=root.MMPMLoadCheck||require('./pm-load-check.js')
 const words={
   title:'多工况验证|Load validation', bind:'新建记录|New record',example:'载入合成示例|Try sample data',
   add:'添加工况|Add point',remove:'删除|Remove',restore:'返回记录对应方案|Restore test design',replace:'新建记录|New record',
   confirm:'确认|Confirm',cancel:'取消|Cancel',convert:'按轴功率输入|Use shaft power',apply:'换算转矩|Set torque',
   source:'记录类型|Data source',bench:'样机实测|Bench test',simulation:'外部仿真|Simulation',demo:'合成示例|Synthetic example',
   name:'样机编号与记录来源|Machine ID and record source',tol:'允许偏差|Tolerance',point:'工况|Point',
   rpm:'转速|Speed',torque:'轴转矩|Shaft torque',bus:'母线电压|DC bus',coilTemp:'绕组温度|Winding temp.',magTemp:'磁钢温度|Magnet temp.',
   port:'功率测量端|Input at',dc:'直流母线|DC bus',motor:'电机端|Motor terminals',
   power:'输入功率|Input power',current:'相电流有效值|Phase RMS',iron:'铁损|Core loss',mechanical:'机械损耗|Mech. loss',
   lq:'交轴割线电感|Secant Lq',
   obs:'记录|Observed',pred:'预测|Predicted',delta:'偏差|Error',optional:'选填|Optional',
   shaft:'轴功率|Shaft power',copper:'铜耗|Copper loss',drive:'驱动器损耗|Drive loss',
   motorPower:'电机输入功率|Motor input',busPower:'母线输入功率|DC input',margin:'电压余量|Voltage margin',
   eta:'电机效率|Motor η',system:'系统效率|System η',powerTable:'预测结果|Predictions',comparison:'预测与记录|Prediction vs. observation',
   intro:'记录与所选方案绑定，随项目保存。新建记录会预填三个工况，测量值留空。|Records follow the selected design and are saved in the project. A new record starts with three load points and no observations.',
   rule:'至少填写两个不同工况。每点须记录指定端口的输入功率和相电流有效值。可选填铁损、机械损耗和每相交轴割线电感。请核对电流与相位口径，勿填线间或增量电感。|Use at least two distinct points. Record input power at the selected port and RMS phase current at each point. Core loss, mechanical loss and per-phase secant Lq are optional. Match the current and angle. Exclude line-to-line and incremental values.',
   methods:'功率、电流、损耗和电感的相对偏差 =（预测值 − 记录值）/ 记录值。系统效率含驱动器损耗。|Power, current, loss and inductance errors use (prediction − observation) / observation. System efficiency includes drive losses.',
   etaRule:'参考效率 = 轴功率 / 所选端口记录的输入功率。预测效率减去参考效率得到百分点差值，仅供对照，不重复计入容差。|Reference efficiency is shaft power divided by observed input at the selected port. Predicted minus reference efficiency is shown in percentage points (pp) and excluded from tolerance checks.',
   etaMotor:'电机效率（推导）|Motor η (derived)',etaSystem:'系统效率（推导）|System η (derived)',pp:'个百分点|pp',
   missingLoss:'“—”表示没有可比较的数值。缺少分项预测或记录时跳过该项。损耗记录为零时仅接受零预测，不显示百分比。|A dash means no numerical comparison is available. Missing predictions or observations are skipped. Zero recorded loss requires a zero prediction and has no percentage error.',
   fast:'快速模型按给定的工作剩磁计算，磁钢温度只作记录。|The quick model uses specified remanence. Magnet temperature is recorded only.',
   sample:'合成数据仅演示流程，不能作为实测或仿真证据。请新建记录录入真实数据。|Synthetic data illustrates the workflow only. Start a new record for bench or simulation data.',
   stale:'当前设计与记录不匹配。已保留原始数据，未将其用于当前方案。|The saved record belongs to a different design. Its data are retained and excluded from this design.',
   invalid:'记录的模型版本或固定参数无效。请核对原项目或新建记录。|The recorded model version or fixed inputs are invalid. Check the original project or start a new record.',
   replaceQ:'新记录将替换本项目当前的多工况记录。需要保留时请先导出项目。|This replaces the current load record. Export the project first to keep a copy.',
   removeQ:'确认删除工况|Remove point',count:'已对照|Compared',excluded:'已排除|Excluded',passed:'限内|In tolerance',maxError:'最大绝对偏差|Max. abs. error',
   status:'判定|Status',pending:'待补充|Pending',pass:'限内|In tolerance',fail:'超限|Outside tolerance',
   incomplete:'记录未完整，暂无总体结论。|Record incomplete. No overall verdict.',empty:'暂无工况，请添加。|No points yet. Add a point.',
   needSource:'请填写样机编号或记录来源并选择类型。|Enter a machine ID or source and select the data type.',
   needTol:'允许偏差应为 0% 至 100%。|Enter a tolerance between 0% and 100%.',
   needPoints:'至少需要两个不同的有效工况。|At least two distinct valid points are required.',
   bad:'请核对|Check',badPower:'请输入正的转速和轴功率。|Enter positive speed and shaft power.',
   wattsHint:'按当前转速换算一次，之后调整转速时保留转矩。|Converts at the current speed. Later speed changes keep torque fixed.',
   duplicate:'工况重复|Duplicate point',magnetic:'请核对磁钢温度和磁化曲线范围|Check magnet temperature and curve range',
   loss:'请核对损耗模型的参数和适用范围|Check loss inputs and model range',driveError:'工作点无法求解|Operating point could not be solved',
   loadedRange:'带载齿轭磁密超出 B-H 曲线，未作外推。|Loaded flux density exceeds the B-H curve. No extrapolation.',
   loadedField:'带载磁路无法求解。|Cannot solve the loaded circuit.',loadedBalance:'带载电流与铁损迭代未收敛。|Current and core loss did not converge.',
   Btooth:'带载齿部磁密|Loaded tooth flux density',Byoke:'带载定子轭磁密|Loaded stator yoke flux density',Lq:'交轴割线电感|Secant Lq',
   tableFrequency:'基波频率超出铁损表范围|Frequency outside loss table',tableTooth:'齿部磁密超出铁损表范围|Tooth flux density outside loss table',tableYoke:'定子轭磁密超出铁损表范围|Stator yoke flux density outside loss table',
   balance:'功率收支不相容|Inconsistent power balance',limits:'超出约束|Limits exceeded',phase:'相电流|Phase current',
   busLimit:'母线电流|Bus current',frequency:'基波频率|Electrical frequency',speed:'转速|Speed',voltage:'电压|Voltage',density:'电流密度|Current density',flux:'磁密|Flux density',
   portNote:'电机端为三相总有功功率，母线端为直流输入功率。|Motor input is total three-phase active power. Bus input is DC power.',
   operating:'预填工况可修改。下表为预测值，点击编号定位输入。|Edit the suggested points below. Select a number to jump to its inputs.',
   overflow:'导入记录超过工况上限，仅显示前 30 个点，无法给出总体判定。|The imported record exceeds 30 points. Only the first 30 are shown. No overall verdict is available.',
   check:'请检查数据|Check data'
 }
 const T=k=>(words[k]||words.check).split('|')[root.MMI18n?.lang==='en'?1:0]
 const E=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
 const N=value=>Number.isFinite(value)?String(+value.toPrecision(5)):'—'
 const P=value=>Number.isFinite(value)?N(value)+'%':'—'
 const D=value=>Number.isFinite(value)?(value>0?'+':'')+P(value):'—'
 const index=i=>String(i+1).padStart(2,'0')
 const units={rpm:'r/min',torque:'N·m',bus:'V',coilTemp:'°C',magTemp:'°C',power:'W',current:'A',iron:'W',mechanical:'W',lq:'µH',tol:'%',shaft:'W'}
 const conditions=['rpm','torque','bus','coilTemp','magTemp']
 const observations=['port','power','current','iron','mechanical','lq']
 const pointFields=[...conditions,...observations]
 const sourceKeys=['bench','simulation']
 const unitLabel=k=>T(k)+(units[k]?' · '+units[k]:'')
 const src=r=>r.source==='demo'||r.synthetic===true
 const pointAttr=i=>i==null?'':' data-load-point="'+i+'"'
 const btn=(key,i,primary=false)=>'<button type="button" data-load="'+key+'"'+pointAttr(i)+(primary?' class="primary"':'')+'>'+T(key)+'</button>'
 const className=b=>b===true?'ld-pass':b===false?'ld-fail':''
 // An untouched point has usable predictions but no measurements to compare.
 const blankReadings=p=>p.awaitingReadings
 // Reuse the validated power observation. This derived row never enters the
 // solver's residuals, tolerance decisions or max-error calculation.
 function efficiencyRow(p,port){
   if(!p.complete||p.excluded||!p.result?.ok||!['motor','dc'].includes(port))return null
   const input=p.rows.find(row=>row.key==='power')?.obs
   if(![p.watts,input].every(n=>Number.isFinite(n)&&n>0))return null
   const reference=p.watts/input,pred=port==='dc'?p.result.systemEfficiency:p.result.efficiency
   if(![pred,reference].every(n=>Number.isFinite(n)&&n>0&&n<=1+8*Number.EPSILON))return null
   const delta=100*(pred-reference)
   return [T(port==='dc'?'etaSystem':'etaMotor'),P(100*pred),P(100*reference),
     (delta>0?'+':'')+N(delta)+' '+T('pp')]
 }
 function evaluate(v,x,a){
   const o=L.evaluate(v,x,a)
   if(o.invalid)return o
   const points=o.points.map((p,i)=>{
     const q=o.record.points[i]
     const awaitingReadings=!p.violations.length&&p.errors.length===2&&p.errors.includes('power')&&p.errors.includes('current')&&!q.power&&!q.current&&!q.iron&&!q.mechanical&&!q.lq
     return {...p,awaitingReadings,efficiencyRow:efficiencyRow(p,q.port)}
   })
   return {...o,points}
 }
 const itemVerdict=p=>blankReadings(p)?'pending':p.excluded?'excluded':!p.complete||p.within==null?'pending':p.within?'pass':'fail'
 const overall=o=>src(o.record)?'demo':!o.complete||o.within==null?'incomplete':o.within?'pass':'fail'
 function issues(o){
   const map={source:'needSource',tol:'needTol',points:'needPoints'}
   return [...new Set((o.errors||[]).map(k=>T(k==='points'&&o.record.overflow?'overflow':map[k])))]
 }
 function warnings(p){
   const fields=[],messages=[]
   for(const k of p.errors||[]){
     if(pointFields.includes(k))fields.push(T(k))
     else messages.push(T(k==='drive'?'driveError':k))
   }
   if(fields.length&&!blankReadings(p))messages.unshift(T('bad')+' · '+fields.join(', '))
   if(p.violations?.length)messages.push(T('limits')+' · '+p.violations.map(k=>T(k==='bus'?'busLimit':k)).join(', '))
   return [...new Set(messages)]
 }
 function numbers(p){
   const r=p.result||{},loss=p.losses
   return {
     Btooth:N(p.loaded?.toothB),Byoke:N(p.loaded?.statorB),Lq:N(p.loaded?.Lq*1e6),
     shaft:N(p.watts),motorPower:N(r.motorPower),busPower:N(r.busPower),current:N(r.current),
     copper:N(r.copper),iron:N(loss?.iron),mechanical:N(loss?.mechanical),
     drive:N(r.driveLoss),margin:N(r.margin),eta:P(r.efficiency*100),system:P(r.systemEfficiency*100)
   }
 }
 const headings=['shaft','copper','iron','mechanical','drive','eta','system']
 const detailKeys=p=>['motorPower','busPower','current','margin',...(p.loaded?['Btooth','Byoke','Lq']:[])]
 const valueWithUnit=(k,n)=>T(k)+' '+n[k]+(n[k]==='—'||k==='eta'||k==='system'?'':' '+(k==='current'?'A':k==='margin'?'V':k==='Lq'?'µH':k==='Btooth'||k==='Byoke'?'T':'W'))
 function summary(o){
   return [T('count')+' '+o.counted+' / '+o.points.length,T('excluded')+' '+o.excluded,T('passed')+' '+o.passed,T('maxError')+' '+P(o.maxError)]
 }
 function field(r,k,i,disabled=false){
   const id=' data-load-field="'+k+'"'+pointAttr(i)+(disabled?' disabled':'')
   const options=k==='source'?(disabled?['demo']:sourceKeys):k==='port'?['dc','motor']:null
   const content=options?
    '<select'+id+'>'+(!options.includes(r[k])?'<option value="">—</option>':'')+options.map(v=>'<option value="'+v+'"'+(r[k]===v?' selected':'')+'>'+T(v)+'</option>').join('')+'</select>':
    '<input type="text" autocomplete="off"'+id+(k==='name'?' maxlength="100"':' inputmode="decimal" maxlength="32"')+
      (k==='iron'||k==='mechanical'||k==='lq'?' placeholder="'+T('optional')+'"':'')+' value="'+E(r[k])+'">'
   return '<label>'+unitLabel(k)+content+'</label>'
 }
 function form(r,i){
   const row=r.points[i]
   return '<section class="ld-point" data-load-card="'+i+'"><div class="ld-row"><strong>'+T('point')+' '+index(i)+'</strong>'+
     '<span data-load-badge></span>'+btn('convert',i)+btn('remove',i)+'</div>'+
     '<div data-load-action hidden></div>'+
     '<div class="ld-fields">'+pointFields.map(k=>field(row,k,i)).join('')+'</div>'+
     '<div data-load-notice></div><div data-load-details></div></section>'
 }
 function verdict(p){
   const key=itemVerdict(p)
   return '<span class="'+(key==='excluded'?'ld-fail':key==='pending'?'':className(p.within))+'">'+T(key)+'</span>'
 }
 function overview(o){
   const rows=o.points.map((p,i)=>{
     const n=numbers(p)
     return '<tr><th scope="row"><button type="button" class="link" data-load="focus" data-load-point="'+i+'" aria-label="'+T('point')+' '+index(i)+'">'+index(i)+'</button></th>'+
       headings.map(k=>'<td>'+n[k]+'</td>').join('')+'<td>'+verdict(p)+'</td></tr>'
   })
   return '<div class="ld-counts">'+summary(o).map(s=>'<span>'+s+'</span>').join('')+'</div>'+
    (rows.length?'<div class="ld-scroll" tabindex="0" role="region" aria-label="'+T('powerTable')+'"><table><thead><tr><th>#</th>'+
       headings.map(k=>'<th scope="col">'+T(k)+(k==='eta'||k==='system'?'':'<br>W')+'</th>').join('')+
       '<th>'+T('status')+'</th></tr></thead><tbody>'+rows.join('')+'</tbody></table></div>':'<p>'+T('empty')+'</p>')
 }
 function comparison(p){
   const n=numbers(p)
   const metrics=p.result?'<div class="ld-facts">'+detailKeys(p).map(k=>'<span>'+valueWithUnit(k,n)+'</span>').join('')+'</div>':''
   const rows=(p.rows||[]).map(row=>'<tr><th scope="row">'+unitLabel(row.key)+'</th><td>'+N(row.pred)+'</td><td>'+N(row.obs)+
     '</td><td class="'+(p.excluded?'':className(row.within))+'">'+D(row.delta)+'</td></tr>')
   if(p.efficiencyRow){
     const [label,...values]=p.efficiencyRow
     rows.push('<tr data-load-efficiency><th scope="row">'+label+'</th>'+values.map(v=>'<td>'+v+'</td>').join('')+'</tr>')
   }
   if(!rows.length)return metrics
   return metrics+'<div class="ld-scroll ld-compare"><table aria-label="'+T('comparison')+'"><thead><tr><th>'+T('comparison')+'</th>'+
     ['pred','obs','delta'].map(k=>'<th>'+T(k)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>'
 }
 function report(v,x,a){
   if(!v)return []
   const lines=['',T('title')+' · '+(L.method||v.method||'')]
   if(!L.matches(v,x,a))return [...lines,T(L.baseline(v)?'stale':'invalid')]
   const o=evaluate(v,x,a)
   if(o.invalid)return [...lines,T('invalid')]
   const r=o.record
   lines.push(T('source')+'   '+(src(r)?T('demo'):sourceKeys.includes(r.source)?T(r.source):'—'),
     T('name')+'   '+(r.name||'—'),T('tol')+'   '+(r.tol?r.tol+'%':'—'))
   if(src(r))lines.push(T('sample'))
   if(x.magneticModel!=='bh')lines.push(T('fast'))
   lines.push(T('rule'),T('methods'),T('etaRule'),T('portNote'),T('missingLoss'))
   for(const [i,p] of o.points.entries()){
     const point=r.points[i],n=numbers(p)
     const reading=k=>k==='port'?T(k)+' '+(['dc','motor'].includes(point[k])?T(point[k]):'—'):T(k)+' '+(point[k]?point[k]+' '+units[k]:'—')
     lines.push('',T('point')+' '+index(i)+' · '+T(itemVerdict(p)),conditions.map(reading).join(' | '),
       T('obs')+'   '+observations.map(reading).join(' | '),...warnings(p))
     if(p.result)lines.push(T('pred')+'   '+headings.map(k=>valueWithUnit(k,n)).join(' | '),detailKeys(p).map(k=>valueWithUnit(k,n)).join(' | '))
     if(p.rows?.length){
       lines.push([T('comparison'),T('pred'),T('obs'),T('delta')].join(' | '))
       for(const row of p.rows)lines.push([unitLabel(row.key),N(row.pred),N(row.obs),D(row.delta)].join(' | '))
       if(p.efficiencyRow)lines.push(p.efficiencyRow.join(' | '))
     }
   }
   lines.push('',summary(o).join(' | '),...issues(o),T(overall(o)))
   return lines
 }
 function mount(host,{state,x,a,persist,remember,restore}){
   host.innerHTML='<section class="pm-load" translate="no"></section>'
   const pane=host.firstElementChild
   const query=s=>pane.querySelector(s)
   const card=i=>query('[data-load-card="'+i+'"]')
   let editing=null,pending=null
   function draw(){
     editing=null
     pending=null
     const v=state.loadCheck
     const title='<div class="ld-row ld-head"><strong>'+T('title')+'</strong>'+btn('example')+btn(v?'replace':'bind',null,!v)+'</div>'+
       '<div data-load-prompt hidden></div>'
     if(!v){
       pane.innerHTML=title+'<p>'+T('intro')+'</p><p>'+T('rule')+'</p>'
       return
     }
     if(!L.matches(v,x,a)){
       const ref=L.baseline(v)
       pane.innerHTML=title+'<div class="ld-notice pm-load-stale" data-load-status role="status">'+
        (ref?T('stale')+' '+E(v.record?.name)+' '+btn('restore'):T('invalid'))+'</div>'
       return
     }
     const r=v.record,demo=src(r)
     pane.innerHTML=title+(demo?'<p class="ld-notice">'+T('sample')+'</p>':'<p>'+T('rule')+'</p>')+
       '<div class="ld-fields ld-meta">'+field(r,'source',null,demo)+field(r,'name')+field(r,'tol')+'</div>'+
       '<div data-load-status role="status"></div>'+
       '<h3>'+T('powerTable')+'</h3><div data-load-results></div>'+
       '<p>'+T('operating')+' '+T('methods')+' '+T('etaRule')+'</p>'+
       '<p>'+T('portNote')+' '+T('missingLoss')+(x.magneticModel==='bh'?'':' '+T('fast'))+'</p>'+
       '<div class="ld-cards">'+r.points.map((_,i)=>form(r,i)).join('')+'</div>'+
       '<div class="ld-row ld-actions"><span>'+r.points.length+' / '+L.maxPoints+'</span>'+
         (r.points.length<L.maxPoints?btn('add'): '')+'</div>'
     update()
   }
   function update(){
     const o=evaluate(state.loadCheck,x,a),status=query('[data-load-status]')
     if(o.invalid){
       status.textContent=T(o.mismatch?'stale':'invalid')
       return
     }
     const key=overall(o)
     status.innerHTML='<strong class="'+(key==='demo'||key==='incomplete'?'':className(o.within))+'">'+T(key)+'</strong> '+issues(o).join(' ')
     const results=query('[data-load-results]'),old=results.querySelector('.ld-scroll')
     const top=old?.scrollTop||0,left=old?.scrollLeft||0
     results.innerHTML=overview(o)
     const scroller=results.querySelector('.ld-scroll')
     if(scroller){scroller.scrollTop=top;scroller.scrollLeft=left}
     for(const [i,p] of o.points.entries()){
       const c=card(i)
       c.querySelector('[data-load-badge]').innerHTML=verdict(p)
       c.querySelector('[data-load-notice]').textContent=warnings(p).join(' · ')
       c.querySelector('[data-load-details]').innerHTML=comparison(p)
       for(const field of c.querySelectorAll('[data-load-field]')){
         field.setAttribute('aria-invalid',String(!blankReadings(p)&&p.errors.includes(field.dataset.loadField)))
       }
     }
   }
   function focus(i){
     const f=card(i)?.querySelector('[data-load-field="rpm"]')
     if(f){f.focus({preventScroll:true});f.scrollIntoView({block:'nearest'})}
   }
   function save(v,i){
     remember()
     state.loadCheck=v
     draw()
     persist()
     if(i!=null)focus(i)
   }
   function closeAction(){
     if(!pending)return
     const b=pending.box
     b.hidden=true
     b.innerHTML=''
     pending=null
   }
   function prompt(action,i){
     closeAction()
     const b=i==null?query('[data-load-prompt]'):card(i).querySelector('[data-load-action]')
     b.hidden=false
     b.className='ld-notice'
     pending={box:b,action,i}
     if(action==='convert'){
       const p=state.loadCheck.record.points[i],watts=Number(p.torque)*Number(p.rpm)*Math.PI/30
       b.innerHTML='<span>'+T('wattsHint')+'</span><div class="ld-row"><label>'+unitLabel('shaft')+
         '<input type="text" inputmode="decimal" maxlength="32" data-load-watts value="'+(watts>0?N(watts):'')+'"></label>'+btn('cancel')+btn('apply',i,true)+'</div><span role="alert"></span>'
       b.querySelector('input').select()
     }else{
       b.innerHTML='<span>'+(action==='remove'?T('removeQ')+' '+index(i)+'?':T('replaceQ'))+'</span> '+btn('cancel')+btn('confirm',i,true)
       b.querySelector('[data-load="cancel"]').focus({preventScroll:true})
     }
     b.scrollIntoView({block:'nearest'})
   }
   pane.addEventListener('focusout',ev=>{if(ev.target===editing)editing=null})
   pane.addEventListener('input',ev=>{
     const el=ev.target,{loadField:k,loadPoint:i}=el.dataset
     if(!k)return
     const v=state.loadCheck
     if(!v||!L.matches(v,x,a))return
     closeAction()
     const r=v.record
     let next
     if(i==null){
       if(!['name','tol','source'].includes(k)||k==='source'&&(src(r)||!sourceKeys.includes(el.value)))return
       next={...r,[k]:el.value}
     }else{
       if(!pointFields.includes(k)||!r.points[i])return
       const points=r.points.slice()
       points[i]={...points[i],[k]:el.value}
       next={...r,points}
     }
     if(editing!==el)remember()
     editing=el
     state.loadCheck={...v,record:L.record(next)}
     update()
     persist()
   })
   pane.addEventListener('click',ev=>{
     const target=ev.target.closest('[data-load]')
     if(!target||!pane.contains(target))return
     const action=target.dataset.load,i=target.dataset.loadPoint==null?null:Number(target.dataset.loadPoint)
     const v=state.loadCheck
     if(action==='cancel'){closeAction();return}
     if(action==='restore'){
       if(v&&L.baseline(v))restore(v.data)
       return
     }
     if(['bind','replace','example'].includes(action)){
       if(v){prompt(action,null);return}
       save(action==='example'?L.example(state.data,a):L.bind(state.data,a))
       return
     }
     if(action==='confirm'&&pending&&pending.i==null){
       save(pending.action==='example'?L.example(state.data,a):L.bind(state.data,a))
       return
     }
     if(!v||!L.matches(v,x,a))return
     const r=v.record,points=r.points.slice()
     const commit=idx=>save({...v,record:L.record({...r,points})},idx)
     if(action==='add'&&points.length<L.maxPoints){
       const prev=points[points.length-1]
       points.push(L.point({bus:prev?.bus||x.bus,coilTemp:prev?.coilTemp||x.temp,magTemp:prev?.magTemp||x.magnetTemp||'',port:prev?.port||'dc'}))
       commit(points.length-1)
       return
     }
     if(!Number.isInteger(i)||!points[i])return
     if(action==='remove'||action==='convert'){prompt(action,i);return}
     if(action==='focus'){focus(i);return}
     if(!pending||pending.i!==i)return
     if(action==='confirm'&&pending.action==='remove'){
       points.splice(i,1)
       commit(points.length?Math.min(i,points.length-1):null)
     }
     if(action==='apply'&&pending.action==='convert'){
       const watts=pending.box.querySelector('input').value.trim()
       const numeric=s=>/^[+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s)&&Number.isFinite(+s)&&+s>0
       const rpm=points[i].rpm,torque=Number(watts)*30/(Math.PI*Number(rpm))
       if(!numeric(watts)||!numeric(rpm)||!Number.isFinite(torque)||torque<=0){
         pending.box.querySelector('[role="alert"]').textContent=T('badPower')
         return
       }
       points[i]={...points[i],torque:String(+torque.toPrecision(12))}
       commit(i)
     }
   })
   draw()
 }
 root.MMPMLoadView={mount,report}
 if(typeof module!=='undefined'&&module.exports)module.exports=root.MMPMLoadView
})(globalThis)
