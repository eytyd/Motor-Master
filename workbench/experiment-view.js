// SPDX-License-Identifier: GPL-3.0-only
// Specific loss, loss per volume and polarisation are deliberately separate views.
(function(root){
 'use strict'
 const T=(zh,en)=>root.MMI18n.lang==='en'?en:zh
 const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
 const fmt=v=>Number.isFinite(v)?String(+v.toPrecision(6)):'—'
 const mm=root.MMExperiments
 const option=(k,n)=>'<option value="'+k+'">'+esc(n)+'</option>'
 function families(){
   const labels={UFSC:T('UFSC · 多频铁损与回线','UFSC · loss maps & loops'),
     HEFMAG:T('HEFMAG · 硅钢回线','HEFMAG · FeSi loops'),
     Stress:T('Dias · 受压铁损','Dias · compression'),
     Ribbon:T('HEFMAG · 非晶与纳米晶','HEFMAG · ribbons')}
   return '<select data-ms="family" aria-label="'+T('数据来源','Source')+'">'+option('',T('全部数据来源','All sources'))+
     Object.entries(labels).map(([k,label])=>option(k,label+' · '+mm.records.filter(m=>m.family===k).length)).join('')+'</select>'
 }
 function grid(points,mode,graph){
   // Graph arguments, labels and data order travel together.
   const labels={loss:['Bₚ (T)','P (W/kg)'],amp:['Hₚ (A/m)','Bₚ (T)'],loop:['H (A/m)','B (T)'],polar:['H (A/m)','J (T)']}[mode]
   return graph(points).replace('H (A/m)',labels[0]).replace('B (T)',labels[1])
     .replace('aria-label="B–H"','aria-label="'+labels.join(' · ')+'"')
 }
 function render(box,m,{graph,metric,modelInfo,saveFile}){
   const query=k=>box.querySelector('[data-exp="'+k+'"]')
   const sample=m.family==='UFSC',fe=m.family==='HEFMAG',stress=m.family==='Stress'
   const label=sample?T('可用作多频铁损表','Validated loss map'):T('实测参考 · 仅查阅','Measurement · reference only')
   const source=m.source+' · '+m.license
   const line=(k,value,u)=>metric(k,fmt(value)+' '+u)
   const meta=sample?line(T('取样角度','Cut angle'),m.angle,'°')+line(T('应力','Stress'),m.stressMPa,'MPa')+
       line(T('试片厚度','Thickness'),m.thickness,'mm')+line(T('报告密度','Reported density'),m.density,'kg/m³'):
     fe?line(T('频率','Frequency'),m.frequency,'Hz')+line('Jₚ',m.peakJ,'T')+line(T('周期能量','Cycle energy'),m.energyJm3,'J/m³')+line(T('体积损耗','Volumetric loss'),m.lossWm3,'W/m³'):
     stress?line(T('压应力','Compression'),m.stressMPa,'MPa')+line('Bₚ · '+m.frequency+' Hz',m.peakB,'T')+line(T('比损耗','Specific loss'),m.lossWkg,'W/kg')+line(T('标准差','Std. deviation'),m.lossStdWkg,'W/kg'):
     line(T('厚度','Thickness'),m.thicknessUm,'µm')+line(T('频率','Frequency'),new Set(m.ribbonTable.map(r=>r[0])).size,T(' 组',' bands'))+metric(T('工况','Points'),m.ribbonTable.length)
   box.innerHTML='<div class="mb-head"><h3>'+esc(m.name)+'</h3><b class="ex-tag">'+label+'</b></div>'+
     '<small>'+esc(source)+'</small><dl>'+meta+'</dl><p>'+esc(T(m.notes,m.notesEn||m.notes))+'</p>'+
     '<div class="ex-data"></div><div class="mb-actions"><button type="button" data-exp="credit">'+T('数据来源与许可','Data credits')+'</button></div>'
   query('credit').onclick=()=>modelInfo('measurements')
   const data=box.querySelector('.ex-data')
   // Use a lazy table for 10,000-point traces; no decimation of the underlying array.
   function showTable(host,heads,rows){
     host.innerHTML='<details class="ms-data"><summary>'+T('查看数据','View data')+' · '+rows.length+'</summary><div></div></details>'
     const details=host.firstChild
     details.ontoggle=()=>{
       if(!details.open||details.querySelector('table'))return
       details.firstElementChild.innerHTML='<table><thead><tr>'+heads.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+
         rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
     }
   }
   if(stress){
     showTable(data,[T('重复试验','Repeat'),'W/kg'],m.replicatesWkg.map((v,i)=>[['B','C','D'][i],v]))
     return
   }
   if(!sample&&!fe){
     data.innerHTML='<div data-exp="ribbons"></div><div data-exp="values"></div>'
     const table=query('ribbons')
     table.innerHTML='<table class="ex-ribbon"><thead><tr><th>Hz</th><th>Jₚ (T)</th><th>J/m³</th><th>W/m³</th></tr></thead><tbody>'+
       m.ribbonTable.map(r=>'<tr>'+r.map(x=>'<td>'+fmt(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
     return
   }
   const views=sample?[['loss',T('比铁损','Specific loss')],['loop',T('实测回线','B–H loops')],['amp',T('幅值轨迹','Peak locus')]]:
     [['loop',T('磁密 B–H','Flux B–H')],['polar',T('极化 J–H','Polarisation J–H')]]
   data.innerHTML='<div class="ex-row"><div role="group" class="ex-mode">'+views.map(([k,title])=>'<button type="button" data-chart="'+k+'">'+title+'</button>').join('')+
     '</div><select aria-label="'+T('曲线工况','Curve condition')+'" data-exp="band"></select></div>'+
     '<div data-exp="chart"></div><small data-exp="caption"></small><div data-exp="values"></div><div data-exp="lookup"></div>'
   let mode=views[0][0]
   const band=query('band')
   function curve(){
     const hz=+band.value,cycle=m.cycles?.[hz]
     let points,headers,description
     if(mode==='loss'){
       points=m.lossTable.filter(row=>row[0]===hz).map(r=>r.slice(1))
       headers=['Bₚ (T)','W/kg']
       description=T('实测范围 ','Measured range ')+fmt(points[0][0])+'–'+fmt(points.at(-1)[0])+' T · '+hz+' Hz'
     }else if(mode==='amp'){
       points=m.amplitudeTable.filter(r=>r[0]===hz).map(r=>[r[2],r[3]])
       headers=['Hₚ (A/m)','Bₚ (T)']
       description=T('每条动态回线分别取 H、B 的半峰峰值。两峰不必同时出现。不可替代静态磁化曲线。','Half peak-to-peak H and B from each cycle. Peaks can occur at different times. Not a static magnetisation law.')
     }else{
       points=sample?cycle.points:mode==='polar'?m.loopJ:m.loop
       headers=['H (A/m)',mode==='polar'?'J (T)':'B (T)']
       description=sample?cycle.frequency+' Hz · '+fmt(cycle.energyJkg)+' J/kg · '+T('积分相对差 ','Loop integral difference ')+fmt(100*cycle.relativeError)+'%':T('完整一个周期，按采样顺序保留双支。','One complete cycle in acquisition order.')
     }
     query('chart').innerHTML=grid(points,mode,graph)
     query('caption').textContent=description
     showTable(query('values'),headers,points)
   }
   function choose(id){
     mode=id
     for(const b of data.querySelectorAll('[data-chart]'))b.setAttribute('aria-pressed',String(b.dataset.chart===mode))
     band.hidden=!sample
     if(sample)band.innerHTML=mode==='loop'?m.cycles.map((c,i)=>option(i,c.frequency+' Hz · '+fmt(c.peakB)+' T')).join(''):mm.bands(m).map(b=>option(b.hz,b.hz+' Hz')).join('')
     query('lookup').hidden=mode!=='loss'
     if(mode==='loss'&&[50,100].includes(+query('hz')?.value))band.value=query('hz').value
     curve()
   }
   for(const b of data.querySelectorAll('[data-chart]'))b.onclick=()=>choose(b.dataset.chart)
   band.onchange=()=>{
     curve()
     if(mode==='loss'&&query('hz')){query('hz').value=band.value;query('hz').oninput()}
   }
   if(sample)lookup(query('lookup'),m,saveFile)
   choose(mode)
 }
 function lookup(host,m,saveFile){
   const loss=root.MMPMLosses,rows=m.lossTable
   const validated=loss.validate({lossTable:rows,density:m.density,source:mm.reference(m),frictionTorque:0,windageRef:0})
   if(!validated.ok||!m.verifiedLoss)return
   const fields=validated.settings.lossTable
   host.innerHTML='<div class="ex-lookup"><label>'+T('频率 · Hz','Frequency · Hz')+'<input type="number" step="any" data-exp="hz" min="50" max="100" value="50"></label>'+
     '<label>'+T('峰值磁密 · T','Peak flux · T')+'<input type="number" step="any" data-exp="flux" min="0" value="1"></label>'+
     '<output data-exp="answer" aria-live="polite"></output></div>'+
     '<small>'+T('采用与设计求解器相同的对数插值。仅在实测范围内查询。请在永磁方案的「损耗与效率 → 多频铁损数据表」中载入并核对密度。','Uses the design solver’s log interpolation within measured limits. Load this sheet in PM → Losses & efficiency → Multi-frequency loss table and check density.')+'</small>'+
     '<div class="mb-actions"><button type="button" class="primary" data-exp="csv">'+T('导出铁损 CSV','Export loss CSV')+'</button><small>'+T('CSV 不含密度，分发须附来源与许可。','CSV excludes density. Include source and license when sharing.')+'</small></div>'
   const [f,b]=host.querySelectorAll('input'),result=host.querySelector('output')
   function update(){
     const h=f.valueAsNumber,t=b.valueAsNumber
     const band=host.parentElement.querySelector('[data-exp=band]')
     if(band.options.length&&[50,100].includes(h)&&+band.value!==h){band.value=String(h);band.onchange();return}
     const found=loss.specificLoss(fields,h,t)
     result.classList.toggle('ms-fail',!found.ok)
     result.textContent=found.ok?fmt(found.wattsPerKg)+' W/kg · '+(fields.some(([freq,flux])=>freq===h&&flux===t)?T('实测','Measured'):T('插值','Interpolated')):
       found.min==null?T('请输入正数','Positive values required'):T('超出范围 ','Outside ')+fmt(found.min)+'–'+fmt(found.max)+(found.errors[0]==='tableFrequency'?' Hz':' T')
   }
   f.oninput=b.oninput=update;update()
   host.querySelector('button').onclick=()=>saveFile(loss.lossCSV(fields),' · '+m.id+'.mm-loss.csv','text/csv')
 }
 root.MMExperimentView={families,render}
})(globalThis)
