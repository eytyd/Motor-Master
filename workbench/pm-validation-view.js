// SPDX-License-Identifier: GPL-3.0-only
(function(root){
 'use strict'
 const V=root.MMPMValidation
 // Use the same labels in the interactive comparison and plain-text report.
 const words={
  title:'样机验证|Validation',source:'记录类型|Data source',name:'样机编号与记录来源|Machine ID and record source',
  bench:'样机实测|Bench test',simulation:'外部仿真|Simulation',demo:'合成示例|Synthetic example',tol:'允许偏差|Tolerance',
  coilTemp:'绕组温度|Winding temp.',line:'线间直流电阻|Line-to-line DC resistance',leads:'总引线电阻|Total lead resistance',
  magTemp:'两点磁钢温度|Magnet temp. at both points',rpm1:'转速 A|Speed A',emf1:'反电势 A|Back EMF A',rpm2:'转速 B|Speed B',emf2:'反电势 B|Back EMF B',
  line20:'20 ℃ 线间电阻|Line resistance at 20 °C',raw1:'反电势 A|Back EMF A',raw2:'反电势 B|Back EMF B',holdout:'用 A 校准后预测 B|B predicted from A',
  reset:'新建记录|New record',sample:'载入合成示例|Try sample data',restore:'返回记录对应方案|Restore test design',confirm:'确认替换|Replace record',cancel:'取消|Cancel',
  replace:'当前项目只保留一组验证数据。替换前请导出需要保留的项目。|This project stores one validation record. Export the project first to keep the previous record.',
  intro:'记录随项目保存。偏差为预测值与记录值之差除以记录值，校准系数不会改写设计。|Saved with the project. Error is (prediction − observation) / observation. Calibration does not change the design.',
  fast:'请确认快速模型的工作剩磁适用于两次记录的磁钢温度。|Check that the specified remanence applies at the magnet temperature of both tests.',
  invalid:'记录对应的计算版本或固定参数无效，请另建记录。|The model version or fixed inputs are invalid. Start a new record.',
  stale:'结构、绕组、驱动或材料已改变。旧记录已保留，未用于当前方案。|Geometry, winding, drive or material changed. The saved record belongs to another design.',
  demoNote:'合成示例仅供演示，不能作为样机验证证据。|Synthetic data illustrates the workflow and provides no bench evidence.',
  emfBasis:'线间反电势读数|Line EMF measurement',fundamental:'基波有效值|Fundamental RMS',plateau:'六步导通平台值|Six-step plateau',
  dc:'三相 Y 接 · 线间直流电阻|Three-phase wye · DC resistance',oc:'开路线间反电势|Open-circuit line-to-line EMF',foc:'基波有效值|Fundamental RMS',six:'六步导通平台值|Six-step plateau',
  metrics:'偏差对照|Comparison',item:'项目|Quantity',pred:'预测|Predicted',obs:'记录|Observed',err:'偏差|Error',na:'待补充|Pending',
  pass:'偏差在限内|Within tolerance',fail:'偏差超限|Outside tolerance',raw:'原始模型|Original model',test:'独立检查 B|Holdout B',
  same:'请为 A 和 B 提供两个不同的转速。|Use different speeds for A and B.',
  temperature:'核对磁钢温度、剩磁和曲线覆盖范围。|Check magnet temperature, remanence and curve coverage.',
  eRes:'核对绕组温度和电阻。线间读数必须大于总引线电阻。|Enter winding temperature and a line resistance above total lead resistance.',
  ePoints:'两点均需正的电压和转速。|Enter positive voltage and speed at each point.',
  eTol:'允许偏差应为 0 至 100%。|Tolerance must be between 0 and 100%.',
  eSrc:'请补充样机编号或记录来源。|Add a machine ID or record source.',
  phase:'折算相电阻|Inferred phase resistance',scale:'电阻修正系数|Resistance factor',gain:'反电势修正系数|EMF factor',
  incomplete:'记录未完整，暂不判定。|Incomplete record. No verdict yet.',
  note:'仅用 A 推算反电势常数，B 用于独立检查。偏差限值由用户指定，仅适用于本记录。|Only A sets the EMF constant. B checks it independently. The selected tolerance applies only to this record.'
 }
 const T=k=>words[k].split('|')[root.MMI18n?.lang==='en'?1:0]
 const E=t=>String(t??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
 const N=x=>Number.isFinite(x)?String(+x.toPrecision(6)):'—'
 const percent=d=>(Math.abs(d)<.0001&&d!==0?d.toExponential(2):String(+d.toFixed(4)))+'%'
 const units={line:'mΩ',leads:'mΩ',coilTemp:'°C',magTemp:'°C',rpm1:'r/min',rpm2:'r/min',emf1:'V',emf2:'V',tol:'%'}
 const btn=k=>'<button type="button" data-pma="val:'+k+'">'+T(k)+'</button>'
 const pill=ok=>'<b class="check-'+(ok?'ok':'off')+'">'+T(ok?'pass':'fail')+'</b>'
 const type=(a,r)=>T(a.control==='foc'||r.emfBasis==='fundamental'?'foc':'six')
 function field(r,k){
   const sample=r.source==='demo'
   const choices=k==='emfBasis'?['plateau','fundamental']:sample?['demo']:['bench','simulation']
   const attr=' data-val="'+k+'" '+(sample?'disabled':'')
   const el=k==='source'||k==='emfBasis'?'<select'+attr+'>'+choices.map(id=>'<option value="'+id+'" '+(r[k]===id?'selected':'')+'>'+T(id)+'</option>').join('')+'</select>':
     '<input'+attr+' type="text" '+(k==='name'?'maxlength="100"':'maxlength="32" inputmode="decimal"')+' value="'+E(r[k])+'">'
   return '<label>'+T(k)+(units[k]?' · '+units[k]:'')+el+'</label>'
 }
 function summary(o){
   const facts=[]
   if(o.rScale)facts.push(T('phase')+' · 20 °C   '+N(o.phase20)+' mΩ',T('scale')+'   × '+N(o.rScale))
   if(o.keScale)facts.push('Ke (A)   '+N(o.calibratedKe)+' V/(kr/min)',T('gain')+'   × '+N(o.keScale))
   return facts
 }
 function issues(o){
   const mapping={tol:'eTol',resistance:'eRes',source:'eSrc',point1:'ePoints',point2:'ePoints',same:'same',temperature:'temperature'}
   return [...new Set(o.errors.map(k=>T(mapping[k])))]
 }
 function results(v){
   const o=V.evaluate(v)
   if(o.invalid)return T('invalid')
   const demo=o.record.source==='demo'
   const rows=o.rows.map(i=>'<tr><td>'+T(i.key)+' · '+(i.key==='line20'?'mΩ':'V')+'</td><td>'+N(i.pred)+'</td><td>'+N(i.obs)+'</td><td class="check-'+(i.within===null?'none':i.within?'ok':'off')+'">'+percent(i.delta)+'</td></tr>')
   return (rows.length?'<div class="check-scroll"><table><thead><tr>'+['item','pred','obs','err'].map(k=>'<th>'+T(k)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>':'')+
     '<div class="check-facts">'+summary(o).map(t=>'<span>'+t+'</span>').join('')+'</div>'+
     (o.complete?(demo?'<p class="check-notice">'+T('demoNote')+'</p>':'<div class="check-verdict">'+T('raw')+pill(o.rawWithin)+T('test')+pill(o.holdoutWithin)+'</div>'):
       '<p>'+T('incomplete')+' '+issues(o).join(' ')+'</p>')
 }
 function html(state,x,a,pending){
   const v=state.validation,ok=!v||V.matches(v,x,a),r=(v||V.bind(state.data,a)).record
   const part=ks=>'<div class="check-fields">'+ks.split(' ').map(k=>field(r,k)).join('')+'</div>'
   return '<section class="check-pane" translate="no"><div class="check-head"><strong>'+T('title')+'</strong>'+btn('sample')+(v?btn('reset'):'')+'</div>'+
     (pending?'<div class="check-notice">'+T('replace')+' '+btn('cancel')+btn('confirm')+'</div>':'')+
     (!ok?'<p class="check-notice">'+(V.baseline(v)?T('stale')+' '+E(r.name)+' '+btn('restore'):T('invalid'))+'</p>':
      '<p>'+T(r.source==='demo'?'demoNote':'intro')+'</p>'+part('source name tol')+
      '<h3>'+T('dc')+'</h3>'+part('line leads coilTemp')+
      '<h3>'+T('oc')+(a.control==='six'&&r.source!=='demo'?'':' · '+type(a,r))+'</h3>'+(a.control==='six'&&r.source!=='demo'?part('emfBasis'):'')+part('rpm1 emf1 rpm2 emf2')+
      (x.material?part('magTemp'):'<p>'+T('fast')+'</p>')+
      '<h3>'+T('metrics')+'</h3><div id="pm-check-results" aria-live="polite">'+(v?results(v):T('na'))+'</div><p>'+T('note')+'</p>')+'</section>'
 }
 function report(v,x,a){
   if(!v)return []
   const lines=['',T('title')+' · '+V.method]
   const o=V.evaluate(v)
   if(o.invalid)return [...lines,T('invalid')]
   if(!V.matches(v,x,a))return [...lines,T('stale')]
   const r=o.record
   lines.push(T('source')+'   '+(r.source?T(r.source):'—'),T('name')+'   '+r.name,T('oc')+' · '+type(a,r))
   if(!x.material)lines.push(T('fast'))
   for(const k of V.keys)if(k!=='magTemp'||x.material)lines.push(T(k)+'   '+(r[k]||'—')+' '+units[k])
   lines.push(T('intro'),[T('item'),T('pred'),T('obs'),T('err')].join(' | '))
   for(const row of o.rows)lines.push([T(row.key)+' ('+(row.key==='line20'?'mΩ':'V')+')',N(row.pred),N(row.obs),N(row.delta)+'%'].join(' | '))
   lines.push(...summary(o),T('note'))
   if(r.source==='demo')lines.push(T('demoNote'))
   if(!o.complete)lines.push(T('incomplete'),...issues(o))
   else if(r.source!=='demo')lines.push(T('raw')+'   '+T(o.rawWithin?'pass':'fail'),T('test')+'   '+T(o.holdoutWithin?'pass':'fail'))
   return lines
 }
 root.MMPMValidationView={html,results,report}
})(globalThis)
