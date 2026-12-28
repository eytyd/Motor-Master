// SPDX-License-Identifier: GPL-3.0-only
// Loss settings are a draft until Apply. Switching modes keeps both drafts.
(function(root){
 'use strict'
 const L=root.MMPMLosses
 const T=(zh,en)=>root.MMI18n?.lang==='en'?en:zh
 const coefficients=['kh','ke','alpha']
 const sampleTable=rows=>rows?.length===L.tableExample.lossTable.length&&rows.every((r,i)=>r.every((v,k)=>v===L.tableExample.lossTable[i][k]))
 const fmt=x=>Number.isFinite(x)?String(+x.toPrecision(5)):'—'
 const title=()=>T('损耗与效率','Losses & efficiency')
 // Keep these samples separate from the estimate picker. Only the validated
 // W/kg table and its reported density can be applied here, never a B-H loop.
 function experiments(){
   const db=root.MMExperiments,items=[]
   if(!Array.isArray(db?.records)||typeof db.reference!=='function')return items
   for(const m of db.records){
     if(!m.lossTable?.length||!m.density||m.verifiedLoss!==true)continue
     const source=db.reference(m).replace(/[\r\n]+/g,' · ')
     const fit=L.validate({source,density:m.density,lossTable:m.lossTable,frictionTorque:0,windageRef:0})
     if(fit.ok)items.push({m,...fit.settings,csv:L.lossCSV(fit.settings.lossTable)})
   }
   return items
 }
 function estimateNotice(rows){
   const g=root.MMPMMaterialView?.steel.match(rows,'lossTable')
   return g?T('这组数值与 '+g.name+' 工程估算表一致。400 Hz 以上仅作敏感性比较，请用实测损耗复核。',
     'Values match the '+g.name+' engineering estimate. Above 400 Hz use only for sensitivity studies. Verify losses against measurements.'):''
 }
 const labels={
   tableFormat:['请按 Hz,T,W/kg 输入三列数字。可选表头为 Hz,T,W/kg。','Enter three numeric columns. The optional header is Hz,T,W/kg.'],
   tableSize:['最多可输入 4096 个数据点，CSV 文件上限为 256 KiB。','Use up to 4096 data points and a CSV file of at most 256 KiB.'],
   tableValue:['频率必须为正数。磁密与损耗须同时为正数或同时为零。','Frequency must be positive. Flux density and loss must both be positive or both zero.'],
   tableDuplicate:['同一频率下的磁密值不能重复。','Each flux density must be unique within its frequency.'],
   tableOrder:['固定频率时，损耗不能随磁密增大而下降。固定磁密时，损耗不能随频率升高而下降。','Loss must not decrease with flux density at fixed frequency, or with frequency at fixed flux density.'],
   tablePoints:['至少输入两个频率，每个频率至少两个正磁密点。相邻频率的磁密范围须有正值重叠。','Use at least two frequencies, each with two or more positive flux values. Adjacent curves must overlap at positive flux.'],
   tableFrequency:['频率超出数据表范围','Frequency outside the table'],
   tableTooth:['齿磁密超出数据表范围','Tooth flux density outside the table'],
   tableYoke:['轭磁密超出数据表范围','Yoke flux density outside the table']
 }
 const describe=k=>T(...(labels[k]||labels.tableFormat))
 function tableMessage(result){
   return (result.line?T('第 '+result.line+' 行 · ','Line '+result.line+' · '):'')+describe(result.errors[0])
 }
 function layout(){
   const input=(k,l,u)=>'<label>'+l+(u?' · '+u:'')+'<input data-loss="'+k+'" type="text" '+(k==='source'?'maxlength="500"':'inputmode="decimal" maxlength="64"')+'></label>'
   const field=k=>{const [,zh,en,u]=L.fields.find(f=>f[0]===k);return input(k,T(zh,en),u)}
   const btn=(id,t,cls='')=>'<button type="button" class="'+cls+'" data-loss="'+id+'">'+t+'</button>'
   return '<div id="loss-form" translate="no"><div class="loss-main">'+
     '<div class="loss-head"><select data-loss="mode" aria-label="'+T('定子铁损模型','Stator core loss model')+'">'+
       '<option value="coefficients">'+T('铁损系数','Core loss coefficients')+'</option>'+
       '<option value="table">'+T('多频铁损数据表','Multi-frequency loss table')+'</option></select>'+
       '<div class="loss-tools" data-loss="tools"><input type="file" hidden data-loss="file" accept=".csv,.tsv,.txt">'+
       btn('import',T('导入 CSV','Import CSV'))+btn('export',T('导出 CSV','Export CSV'))+'</div>'+btn('example','','link')+'</div>'+
     '<div data-loss="catalog">'+
       '<div class="mm-source-type" data-loss="collections" hidden role="group" aria-label="'+T('内置铁损数据','Built-in loss data')+'">'+
         btn('chooseEstimate',T('工程估算','Estimates'))+btn('chooseExperiment',T('实验室实测','Lab measurements'))+'</div>'+
       '<div data-loss="estimates">'+(root.MMPMMaterialView?.steel?.html('loss')||'')+'</div>'+
       '<section class="steel-picker" data-loss="research" hidden>'+
         '<div class="loss-head"><strong>'+T('钢片试样','Steel sample')+'</strong>'+
           '<select data-loss="experiment" aria-label="'+T('实测铁损试样','Measured loss sample')+'" style="flex:1 1 210px;max-width:100%"></select>'+
           btn('experimentLoad',T('载入试样铁损','Load sample losses'))+'</div>'+
         '<div class="mm-source-type"><span>'+T('正弦磁密 · 比总损耗','Sinusoidal flux · Total specific loss')+'</span>'+
           T('选择仅预览。载入后请核对试样方向和应力。','Selection previews only. Check sample direction and stress before applying.')+'</div>'+
         '<div class="steel-body" data-loss="experimentInfo" hidden><p data-loss="experimentSummary" class="steel-source"></p>'+
           '<div class="steel-bands" data-loss="experimentBands"></div>'+
           '<p>'+T('按相邻频率的共同磁密范围插值，不外推。仅替换铁损表与密度，B–H 曲线、摩擦、风阻及其余损耗保持不变。',
             'Interpolation uses the common flux range at adjacent frequencies. No extrapolation. Only the loss table and density change. B–H, friction, windage and residual losses stay unchanged.')+'</p></div>'+
       '</section>'+
       '<p class="steel-active loss-hint" data-loss="measured" role="status" hidden></p></div>'+
     '<div class="loss-meta">'+input('source',T('来源与适用工况','Source and operating range'))+field('density')+'</div>'+
     '<div data-loss="coefficients"><div class="loss-inputs">'+coefficients.map(field).join('')+'</div>'+
       '<p class="loss-hint">'+T('按定子齿、轭的质量与峰值磁密估算磁滞和涡流损耗。合成系数仅供试算，请核对实际材料。','Tooth and yoke masses and peak flux densities set hysteresis and eddy losses. Replace sample values with coefficients for your steel.')+'</p></div>'+
     '<div data-loss="table"><p class="loss-hint" id="loss-format">'+T(
       '按频率 Hz、峰值磁密 T、比总损耗 W/kg 三列粘贴数据。可用逗号、制表符或分号分隔。相邻频率只取共同磁密范围，不外推。',
       'Paste frequency (Hz), peak flux density (T) and total specific loss (W/kg), separated by commas, tabs or semicolons. Only overlapping flux ranges are used. No extrapolation.')+'</p>'+
       '<div class="loss-data"><textarea spellcheck="false" wrap="off" autocomplete="off" data-loss="lossTable" aria-label="'+
          T('铁损数据表','Core loss data')+'" aria-describedby="loss-format" placeholder="Hz,T,W/kg"></textarea>'+
       '<div class="loss-inspector"><div class="loss-head"><select data-loss="frequency" aria-label="'+T('查看频率','Plot frequency')+'"></select><span data-loss="stats"></span></div>'+
         '<div data-loss="chart"></div></div></div>'+
       '<p data-loss="synthetic" class="loss-hint" hidden></p>'+
       '<p data-loss="preview" class="loss-hint" hidden></p>'+
       '<div data-loss="notice" role="status" hidden><span></span>'+btn('keep',T('保留原数据','Keep existing data'),'link')+'</div></div>'+
     '<div class="loss-inputs loss-bottom">'+field('frictionTorque')+field('windageRef')+input('residual',T('其余未建模损耗','Residual motor loss'),'W')+'</div>'+
     '<p class="loss-hint">'+T('摩擦转矩恒定，风阻功率随转速三次方变化。其余损耗会另行加到铁损、机械损耗和铜耗上，请扣除重复项。','Friction torque is constant. Windage power scales with speed cubed. Residual loss is added to core, mechanical and copper losses. Remove any overlap.')+'</p></div>'+
     '<div class="loss-footer"><p class="loss-error" role="alert" hidden></p><div class="loss-actions">'+btn('off',T('仅用合并损耗','Use lumped loss'))+
     btn('apply',T('应用分项损耗','Apply loss model'),'primary')+'</div></div></div>'
 }
 // Only numeric rows accepted by the solver reach this plot. Dots denote
 // table entries. Gaps below the first point stay empty.
 function plot(rows){
   const maxB=rows.at(-1)[1],maxP=rows.at(-1)[2]
   const x=b=>51+b/maxB*300,y=p=>137-p/maxP*109
   const points=rows.map(([,b,p])=>x(b).toFixed(2)+','+y(p).toFixed(2))
   let grid=''
   for(let i=0;i<=4;i++){
     const B=maxB*(i/4),P=maxP*(i/4),px=x(B),py=y(P)
     grid+='<path d="M'+px+' 28V137M51 '+py+'H351" stroke="var(--edge)" fill="none"/>'+
       '<text x="'+px+'" y="154" text-anchor="middle">'+fmt(B)+'</text>'+
       '<text x="44" y="'+(py+4)+'" text-anchor="end">'+fmt(P)+'</text>'
   }
   return '<svg viewBox="0 0 387 182" role="img" aria-label="'+T('峰值磁密与比总损耗','Peak flux density and specific loss')+'">'+
     '<g font-size="12" fill="var(--muted)">'+grid+'<text x="50" y="15">W/kg</text><text x="200" y="176" text-anchor="middle">B (T)</text></g>'+
     '<polyline points="'+points.join(' ')+'" stroke="var(--teal)" stroke-width="1.7" stroke-linejoin="round" fill="none"/>'+
     (rows.length>120?'':rows.map(([,b,p])=>'<circle cx="'+x(b)+'" cy="'+y(p)+'" r="2.9" fill="var(--teal)"><title>'+b+' T · '+p+' W/kg</title></circle>').join(''))+'</svg>'
 }
 function open({data,dialog,apply,saveFile,selected}){
   dialog(title(),layout(),true)
   const host=document.querySelector('#loss-form'),q=k=>host.querySelector('[data-loss="'+k+'"]')
   const error=host.querySelector('[role=alert]'),table=q('lossTable'),frequency=q('frequency')
   const initial=data.losses||L.example,keys=['source',...L.fields.map(f=>f[0])]
   let mode=initial.lossTable!=null?'table':'coefficients'
   const drafts={coefficients:{source:'',density:initial.density},table:{source:'',density:initial.density}}
   for(const k of keys)q(k).value=initial[k]??''
   q('residual').value=data.otherLoss??0
   q('mode').value=mode
   if(mode==='table'&&initial.lossTable?.length)table.value=L.lossCSV(initial.lossTable)
   q('export').hidden=!saveFile
   let groups=new Map(),parsed=null,previous=null,revision=0,loading=false,failed=false
   const steel=root.MMPMMaterialView?.steel
   const samples=experiments(),sample=q('experiment'),source=q('source'),density=q('density')
   const bySource=()=>samples.find(s=>s.source===source.value.trim())
   const bySelection=()=>samples.find(s=>s.m.id===sample.value)
   const matches=(s,csv)=>s&&s.density===Number(density.value)&&csv.ok&&s.csv===L.lossCSV(csv.lossTable)
   function chooseLab(lab){
     q('estimates').hidden=lab
     q('research').hidden=!lab
     for(const [key,on] of [['chooseEstimate',!lab],['chooseExperiment',lab]]){
       q(key).classList.toggle('primary',on)
       q(key).setAttribute('aria-pressed',String(on))
     }
   }
   function previewSample(){
     const s=bySelection()
     q('experimentInfo').hidden=!s
     q('experimentLoad').disabled=!s
     q('experimentBands').replaceChildren()
     q('experimentSummary').textContent=''
     if(!s)return
     const {orientation,thickness,stressMPa,doi}=s.m
     const stress=Number.isFinite(stressMPa)?(stressMPa>0?'+':'')+stressMPa+' MPa':''
     q('experimentSummary').textContent=[orientation,stress,thickness?thickness+' mm':'',
       T('报告密度 ','Reported density ')+s.density+' kg/m³',doi].filter(Boolean).join(' · ')
     const bands=new Map()
     for(const [f,b] of s.lossTable){
       if(!bands.has(f))bands.set(f,[b,b])
       bands.get(f)[1]=b
     }
     for(const [f,[lo,hi]] of bands){
       const item=document.createElement('span')
       item.textContent=f+' Hz · '+lo+'–'+hi+' T'
       q('experimentBands').append(item)
     }
   }
   function selectSample(s){
     sample.value=s?.m.id??''
     previewSample()
   }
   sample.add(new Option(T('选择试样预览…','Preview a sample…'),''))
   for(const s of samples)sample.add(new Option(s.m.name,s.m.id))
   q('collections').hidden=!samples.length
   q('chooseEstimate').onclick=()=>chooseLab(false)
   q('chooseExperiment').onclick=()=>chooseLab(true)
   sample.onchange=previewSample
   q('experimentLoad').onclick=()=>{
     const s=bySelection()
     if(!s)return
     edited()
     picker?.set(null)
     table.value=s.csv
     source.value=s.source
     density.value=s.density
     read()
   }
   const picker=steel?.bind(host,'loss',selected,g=>{
     edited()
     selectSample(null)
     table.value=L.lossCSV(g.lossTable)
     q('source').value=steel.lossReference(g)
     q('density').value=g.density
     notice(T('已载入铁损表与密度。原 B-H、机械及其余损耗未更改。','Loss table and density loaded. B-H, mechanical and residual losses are unchanged.'))
     read()
   })
   picker?.set(initial.lossTable?steel.match(initial.lossTable,'lossTable'):steel.match(data.material?.bh,'bh'))
   const current=mode==='table'&&bySource()
   const measured=matches(current,L.parseLossCSV(table.value))?current:null
   chooseLab(!!measured)
   selectSample(measured)
   function showMode(){
     for(const k of ['tools','table','catalog'])q(k).hidden=mode!=='table'
     q('coefficients').hidden=mode==='table'
     q('example').textContent=mode==='table'?T('载入合成表','Use sample table'):T('载入合成系数','Use sample values')
   }
   function showCurve(){
     const curve=groups.get(+frequency.value)
     q('chart').innerHTML=curve?plot(curve):''
   }
   function parse(){
     if(previous===table.value)return parsed
     previous=table.value
     parsed=L.parseLossCSV(previous)
     const warning=parsed.ok?(sampleTable(parsed.lossTable)?
       T('这些数据与合成表相同，仅供演示。','These values match the synthetic example. Use them for demonstration only.'):
       estimateNotice(parsed.lossTable)):''
     q('synthetic').textContent=warning
     q('synthetic').hidden=!warning
     groups=new Map()
     const current=Number(frequency.value)||selected?.result?.hz
     frequency.replaceChildren()
     frequency.hidden=!parsed.ok
     if(!parsed.ok){
       q('stats').textContent=''
       q('chart').textContent=T('输入有效数据后显示曲线','Enter valid data to see the curve')
       return parsed
     }
     for(const row of parsed.lossTable){
       if(!groups.has(row[0]))groups.set(row[0],[])
       groups.get(row[0]).push(row)
     }
     for(const hz of groups.keys())frequency.add(new Option(hz+' Hz',hz))
     if(groups.has(current))frequency.value=current
     q('stats').textContent=groups.size+T(' 个频率 · ',' frequencies · ')+parsed.lossTable.length+T(' 点',' points')
     showCurve()
     return parsed
   }
   function preview(settings){
     const box=q('preview')
     box.hidden=true
     if(!selected?.result||!settings)return
     const {g,loaded,result:r}=selected
     const {toothB,yokeB}=loaded??selected
     const l=L.solve({settings,g,toothB,yokeB,statorB:loaded?.statorB??selected.circuit?.statorB,hz:r.hz,rpm:+data.rpm,
       lossModel:data.lossModel,toothPath:selected.circuit?.toothPath})
     if(!l.ok&&!labels[l.errors[0]])return
     box.hidden=false;box.classList.toggle('loss-note',!l.ok)
     box.textContent=(loaded?T('当前带载点 · ','Current load point · '):T('当前方案 · ','Current design · '))+fmt(r.hz)+' Hz · '+
       (l.ok?T('齿部 ','Teeth ')+fmt(l.toothIron)+' W · '+T('轭部 ','Yoke ')+fmt(l.yokeIron)+' W':
         describe(l.errors[0])+' ('+fmt(l.value)+' / '+fmt(l.min)+'–'+fmt(l.max)+(l.errors[0]==='tableFrequency'?' Hz':' T')+')'+T('，重算后超界的方案会被排除。','. Designs outside the range after recalculation are excluded.'))
   }
   function read(){
     const useTable=mode==='table',csv=useTable?parse():null
     const sampleRef=useTable&&bySource(),attributed=matches(sampleRef,csv)
     const mismatch=sampleRef&&!attributed
     q('measured').hidden=!attributed
     q('measured').textContent=attributed?T('当前实测表 · ','Loaded measurement · ')+sampleRef.m.name+
       T('。原 B–H 与机械、其余损耗均保留。CSV 仅含数值，请另存来源、密度和许可。',
         '. Existing B–H, mechanical and residual losses are retained. CSV contains numbers only. Keep attribution, density and license with it.'):''
     const raw=Object.fromEntries(keys.map(k=>[k,q(k).value]))
     if(useTable)raw.lossTable=csv.ok?csv.lossTable:[]
     const r=L.validate(raw),v=q('residual').value.trim()
     const bad=!/^[+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v)||+v>1e7||(+v===0&&/[1-9]/.test(v.split(/e/i)[0]))
     for(const k of [...keys,'residual'])q(k).setAttribute('aria-invalid',String(k==='residual'?bad:r.errors.includes(k)))
     table.setAttribute('aria-invalid',String(useTable&&!csv.ok))
     if(mismatch)source.setAttribute('aria-invalid','true')
     q('apply').disabled=!r.ok||bad||loading||failed||!!mismatch
     q('off').disabled=bad
     q('export').disabled=!csv?.ok||loading||failed
     const messages=[]
     if(mismatch)messages.push(T('表格或密度与试样来源不符，请重新载入或填写实际来源。',
       'The table or density differs from the cited sample. Reload it or enter the actual source.'))
     if(useTable&&!csv.ok)messages.push(tableMessage(csv))
     if(r.errors.includes('source'))messages.push(T('请填写数据来源。','Enter the data source.'))
     for(const [k,zh,en,u,min,max] of L.fields)if(r.errors.includes(k))messages.push(T(zh,en)+' '+min+'–'+max+' '+u)
     if(bad)messages.push(T('其余损耗须为 0 至 10000000 W。','Residual loss must be 0 to 10000000 W.'))
     error.hidden=!messages.length
     error.textContent=messages.join(' ')
     if(useTable)preview(r.settings)
     return {losses:r.settings,otherLoss:v}
   }
   function notice(message='',problem=false){
     failed=problem
     q('notice').hidden=!message
     q('notice').querySelector('span').textContent=message
     q('notice').classList.toggle('loss-error',problem)
     q('keep').hidden=!problem
   }
   function edited(){
     revision++;loading=false;notice()
   }
   async function importFile(file){
     if(!file)return
     const ticket=++revision
     loading=true;notice(T('正在读取…','Reading file…'));read()
     try{
       if(file.size>262144){notice(describe('tableSize'),true);return}
       const text=await file.text()
       if(ticket!==revision||!host.isConnected||!host.closest('dialog').open)return
       const csv=L.parseLossCSV(text)
       if(!csv.ok){notice(T('未导入。','Import skipped. ')+tableMessage(csv),true);return}
       if(bySource())density.value=''
       selectSample(null)
       table.value=L.lossCSV(csv.lossTable)
       picker?.set(steel.match(csv.lossTable,'lossTable'))
       q('source').value=file.name
       notice(T('已导入 ','Imported ')+file.name+T('。请核实材料来源及钢材密度。','. Verify the source and steel density.'))
     }catch{
       if(ticket===revision)notice(T('文件读取失败。请检查文件编码。','Read failed. Check the file encoding.'),true)
     }finally{
       if(ticket===revision){loading=false;read()}
     }
   }
   q('mode').onchange=()=>{
     edited()
     for(const k of ['source','density'])drafts[mode][k]=q(k).value
     mode=q('mode').value
     for(const k of ['source','density'])q(k).value=drafts[mode][k]??''
     showMode();read()
   }
   host.addEventListener('input',e=>{
     const dropped=mode==='table'&&(e.target===table||e.target===density)&&bySource()
     if(dropped||e.target===table||loading&&e.target.matches('input[type=text],textarea'))edited()
     if(dropped){
       source.value=''
       selectSample(null)
       notice(T('表格或密度已修改。已移除实测标记，请填写新的来源并注明改动。',
         'Table or density edited. Measurement attribution cleared. Enter the source and describe your changes.'))
     }
     if(e.target===table){
       if(q('source').value===L.tableExample.source||root.MMPMGradeDB?.grades.some(g=>q('source').value===steel?.lossReference(g)))q('source').value=''
       if(picker)picker.set(steel.match(parse().lossTable,'lossTable'))
     }
     if(e.target.matches('input[type=text],textarea'))read()
   })
   frequency.onchange=showCurve
   q('keep').onclick=()=>{notice();read()}
   q('import').onclick=()=>q('file').click()
   q('file').onchange=()=>{const f=q('file').files[0];q('file').value='';importFile(f)}
   q('export').onclick=()=>{
     const csv=parse()
     if(csv.ok&&saveFile)try{saveFile(L.lossCSV(csv.lossTable),'.mm-loss.csv','text/csv;charset=utf-8')}
     catch{notice(T('未能导出 CSV。','CSV export failed.'))}
   }
   q('example').onclick=()=>{
     edited()
     const example=mode==='table'?L.tableExample:L.example
     for(const k of ['source','density'])q(k).value=example[k]
     if(mode==='table'){table.value=L.lossCSV(example.lossTable);picker?.set(null);selectSample(null)}
     else for(const k of coefficients)q(k).value=example[k]
     read()
   }
   for(const action of ['off','apply'])q(action).onclick=()=>{
     const patch=read()
     if(q(action).disabled)return
     if(action==='off')patch.losses=null
     revision++
     host.closest('dialog').close()
     apply(patch)
   }
   showMode();read()
 }
 function facts(a){
   const r=a.result,l=a.losses
   const rows=l?[['定子齿质量',l.toothMass,'kg'],['定子轭质量',l.yokeMass,'kg'],
     ...(l.mode==='table'?[]:[['磁滞损耗',l.hysteresis,'W'],['铁心涡流损耗',l.eddy,'W']]),
     ['定子齿铁损',l.toothIron,'W'],['定子轭铁损',l.yokeIron,'W'],['定子铁损',l.iron,'W'],
     ['摩擦损耗',l.friction,'W'],['风阻损耗',l.windage,'W'],['机械损耗',l.mechanical,'W']]:[]
   return [l?'分项损耗与效率':'合并损耗与效率',[...rows,[l?'其余未建模损耗':'合并附加损耗',a.otherLoss,'W'],['直流铜耗',r.copper,'W'],['电机总损耗',r.copper+a.otherLoss+(l?.total||0),'W'],['电机输入功率',r.motorPower,'W'],['驱动器损耗',r.driveLoss,'W'],['电机效率',r.efficiency*100,'%'],['系统效率',r.systemEfficiency*100,'%']]]
 }
 function notes(x){
   if(!x.losses)return ['合并损耗模式。未单独估算铁损和机械损耗，效率仅包含已输入损耗、铜耗及相应驱动器损耗。']
   if(!L.validate(x.losses).ok)return ['请核对分项损耗参数和来源。']
   const rows=x.losses.lossTable
   const lines=['损耗参数来源 · '+x.losses.source,...L.fields.filter(([k])=>!rows||!coefficients.includes(k)).map(([k,zh,en,u])=>T(zh,en)+'　'+x.losses[k]+' '+u)]
   lines.push(x.fieldModel==='loaded'?
     T('定子基波铁损采用带载齿轭峰值磁密，随电流迭代更新。','Fundamental stator core loss uses peak tooth and yoke flux densities updated at each current iteration.'):
     T('定子基波铁损采用开路齿轭峰值磁密。','Fundamental stator core loss uses peak open-circuit tooth and yoke flux densities.'))
   if(rows){
     const f=new Set(rows.map(r=>r[0]))
     if(sampleTable(rows))lines.push(T('这些数据与合成表相同，仅供演示。','These values match the synthetic example. Use them for demonstration only.'))
     const warning=estimateNotice(rows)
     if(warning)lines.push(warning)
     lines.push('铁损数据表 · '+f.size+T(' 个频率，',' frequencies, ')+rows.length+T(' 个数据点',' points')+' · '+rows[0][0]+'–'+rows.at(-1)[0]+' Hz',
       T('按峰值磁密、频率依次作双对数插值，显式零点到首个正值用线性插值。只使用相邻频率的共同磁密范围。表中比总损耗分别乘齿、轭质量，不再叠加磁滞或涡流项。',
         'Log-log interpolation uses peak flux density first, then frequency. Interpolation from an explicit origin is linear. Adjacent curves must cover the requested flux density. Total specific loss is applied to tooth and yoke masses without adding separate hysteresis or eddy terms.'),
       T('摩擦为恒转矩，风阻按转速三次方折算。未单独计算转子谐波、磁钢涡流、脉宽调制与交流铜耗。驱动器损耗仅计入系统效率。',
         'Friction torque is constant and windage scales with speed cubed. Rotor harmonics, magnet eddy loss, PWM and AC copper losses are omitted. Only system efficiency includes drive loss.'))
   }else lines.push(T('每千克磁滞损耗与频率和磁密的指数次方成正比，涡流项与频率和磁密的乘积平方成正比。摩擦为恒转矩，风阻按转速三次方折算。',
     'Hysteresis loss per kg scales with f × B^α and eddy loss with (f × B)². Friction torque is constant. Windage scales with speed cubed.'),
     '等效轴侧损耗包括定子铁损、机械损耗和其余未建模损耗。未计转子谐波、磁钢涡流、附加铁损、脉宽调制及交流铜耗。电机效率与含驱动器的系统效率分列。')
   return lines
 }
 root.MMPMLossView={open,facts,notes}
})(globalThis)
