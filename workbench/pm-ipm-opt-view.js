// SPDX-License-Identifier: GPL-3.0-only
// The optimization panel owns only a temporary run. The editor adopts a
// verified design and peak currents, never serialized FEM outputs.
(function(root){
 'use strict'
 const T=(cn,en)=>root.MMI18n?.lang==='zh'?cn:en
 const num=(v,d=2,m=1)=>Number.isFinite(v)?String(+((v*m).toFixed(d))):'—'
 const phases=()=>({
   baseline:T('基线求解','Baseline'),search:T('迭代搜索','Search'),verify:T('加密网格复核','Fine mesh verification'),cycle:T('周期应力复核','Cycle stress check')
 })
 const reasons=()=>({
   options:T('请检查输入范围及优化变量。','Check the inputs and optimization variables.'),
   geometry:T('尺寸超限或结构干涉','Invalid geometry'),
   slot:T('槽满率超限','Slot fill limit'),
   loss:T('无法计算损耗','Loss calculation failed'),
   field:T('未得到场解','Field solve failed'),
   current:T('相电流超限','Phase current limit'),
   voltage:T('线电压超限','Voltage limit'),
   bus:T('母线电流超限','DC current limit'),
   density:T('电流密度超限','Current density limit'),
   toleranceGeometry:T('公差尺寸无法通过原几何与设计初筛','Tolerance sample failed geometry or design screening'),
   safeTorque:T('保守平均转矩余量不足','Guarded mean torque reserve is too low'),
   safeRipple:T('保守转矩脉动超限','Guarded ripple cap exceeded'),
   ripple:T('转矩脉动超限','Ripple cap exceeded'),
   cycleTorque:T('周期平均转矩余量不足','Insufficient cycle mean reserve'),
   torque:T('转矩余量不足','Insufficient torque reserve'),
   infeasible:T('没有方案通过复核。请检查下方试算记录，调整约束或开放更多变量。','No design passed verification. Check the trial log and adjust the limits or allow more variables.'),
   baseline:T('基线求解失败','Baseline solve failed'),
   convergence:T('求解未收敛','Solver did not converge'),
   windings:T('绕组无法排入','No winding fits'),
   worker:T('无法运行优化计算。','Could not run the optimizer.'),
   apply:T('无法重建对应的锁定方案，已保留原设计。','The locked design could not be reproduced. The original design is unchanged.')
 })
 const reason=k=>k?.startsWith('part-')?T('第二工况 · ','Point 2 · ')+reason(k.slice(5)):Object.hasOwn(reasons(),k)?reasons()[k]:T('未通过','Failed')
 const fields=[
   ['torque','torque_Nm','电磁转矩','EM torque','N·m',4],
   ['cycleSamples','cycle_samples','周期采样点','Cycle samples','',0],
   ['cycleTorque','cycle_stress_Nm','周期平均应力转矩','Mean stress torque','N·m',4],
   ['cycleRipple','cycle_ripple_pct','应力转矩脉动','Stress ripple','%',3],
   ['cycleMargin','cycle_reserve_pct','周期转矩余量','Mean torque reserve','%',2],
   ['cycleVoltage','cycle_fundamental_V','周期基波线电压','Cycle fundamental RMS','V',3],
   ['cycleBusCurrent','cycle_bus_A','周期母线电流','Mean DC current','A',3],
   ['cyclePP','cycle_pp_Nm','额定峰峰值','Rated peak-to-peak','N·m',5],
   ['cycleEfficiency','cycle_efficiency_pct','额定电机效率估算','Est. rated motor efficiency','%',2],
   ['pilotRipple','pilot_ripple_pct','粗网格试算脉动','Coarse ripple estimate','%',3],
   ['partRpm','part_rpm','第二点转速','Point 2 speed','r/min',2],
   ['partId','part_id_peak_A','第二点 Id 峰值','Point 2 Id peak','A',4],
   ['partIq','part_iq_peak_A','第二点 Iq 峰值','Point 2 Iq peak','A',4],
   ['partGoal','part_goal_Nm','第二点转矩目标','Point 2 torque goal','N·m',4],
   ['partCycleTorque','part_cycle_stress_Nm','第二点平均应力转矩','Point 2 mean stress torque','N·m',4],
   ['partCyclePP','part_cycle_pp_Nm','第二点峰峰值','Point 2 peak-to-peak','N·m',5],
   ['partCycleRipple','part_cycle_ripple_pct','第二点转矩脉动','Point 2 ripple','%',3],
   ['partMargin','part_reserve_pct','第二点转矩余量','Point 2 torque reserve','%',2],
   ['partVoltage','part_fundamental_V','第二点基波线电压','Point 2 fundamental RMS','V',3],
   ['partBusCurrent','part_dc_A','第二点母线电流','Point 2 DC current','A',3],
   ['partCopper','part_copper_W','第二点铜耗','Point 2 copper loss','W',2],
   ['partEfficiency','part_efficiency_pct','第二点电机效率估算','Est. point 2 motor efficiency','%',2],
   ['meanCopper','mean_copper_W','两点平均铜耗','Mean copper loss','W',2],
   ['maxRipple','max_ripple_pct','两点最大转矩脉动','Worst ripple','%',3],
   ['magnetVolume','magnet_volume_cm3','磁钢总体积','Magnet volume','cm³',3],
   ['activeVolume','active_envelope_cm3','有效段包络体积','Active envelope','cm³',2],
   ['paretoRank','pareto_rank','非支配层级','Pareto rank','',0],
   ['barrierInner','barrier_inner_mm','内端磁障设定','Inner barrier setting','mm',3],
   ['barrierOuter','barrier_outer_mm','外端磁障设定','Outer barrier setting','mm',3],
   ['width2','inner_piece_width_mm','内层磁钢单片宽度','Inner PM width','mm',3],
   ['safeTorque','min_guarded_rated_Nm','额定保守平均转矩最小值','Min. guarded rated torque','N·m',4],
   ['safePartTorque','min_guarded_part_Nm','第二点保守平均转矩最小值','Min. guarded point 2 torque','N·m',4],
   ['safeMargin','min_guarded_rated_reserve_pct','额定最小保守余量','Min. rated reserve','%',3],
   ['safePartMargin','min_guarded_part_reserve_pct','第二点最小保守余量','Min. point 2 reserve','%',3],
   ['worstCopper','max_mean_copper_W','最大两点平均铜耗','Worst mean copper loss','W',2],
   ['guardRipple','max_guarded_ripple_pct','最大保守脉动','Worst guarded ripple','%',3],
   ['searchGoal','search_goal_Nm','预留公差的搜索目标','Search torque with tolerance allowance','N·m',4],
   ['caseCount','case_count','尺寸样本数','Geometry samples','',0],
   ['target','required_Nm','含损耗需求','Required incl. losses','N·m',4],
   ['goal','goal_Nm','含余量目标','Goal incl. reserve','N·m',4],
   ['margin','reserve_pct','转矩余量','Torque reserve','%',2],
   ['Ld','Ld_H','Ld','Ld','µH',2,1e6],
   ['Lq','Lq_H','Lq','Lq','µH',2,1e6],
   ['psiD','psiD_Wb','ψd','ψd','mWb',3,1e3],
   ['psiQ','psiQ_Wb','ψq','ψq','mWb',3,1e3],
   ['current','current_rms_A','相电流有效值','Phase RMS','A',3],
   ['id','id_peak_A','Id 峰值','Id peak','A',4],
   ['iq','iq_peak_A','Iq 峰值','Iq peak','A',4],
   ['advance','advance_deg','电流超前角','Current advance','°',2],
   ['voltage','line_rms_V','线电压有效值','Line RMS','V',3],
   ['available','available_V','可用线电压','Available line RMS','V',3],
   ['busCurrent','dc_A','母线电流','DC current','A',3],
   ['copper','copper_W','铜耗','Copper loss','W',2],
   ['J','J_A_per_mm2','电流密度','Current density','A/mm²',3],
   ['fill','fill_pct','槽满率','Slot fill','%',2],
   ['turns','turns_per_coil','每线圈匝数','Turns per coil','',0],
   ['strands','strands','并绕股数','Strands','',0],
   ['wire','wire_mm','单股裸径','Wire diameter','mm',3],
   ['stack','stack_mm','叠长','Stack length','mm',3],
   ['magnet','magnet_mm','磁钢厚度','Magnet thickness','mm',3],
   ['width','piece_width_mm','磁钢单片宽度','Width per magnet','mm',3],
   ['arc','coverage_pct','磁极覆盖率','Pole coverage','%',2]
 ]
 const title=([,,cn,en,u])=>T(cn,en)+(u?' · '+u:'')
 const value=(row,[k,,,,,d,m])=>num(row[k],d,m)
 const select=keys=>keys.split(' ').map(k=>fields.find(f=>f[0]===k))
 const verified=r=>r.ok&&r.level===2&&r.stage==='verify'&&r.data
 function candidates(r){return r.ok?r.candidates.filter(verified):[]}
 function picked(result,row){
   return row.stage==='verify'&&row.ok?candidates(result).findIndex(r=>fields.every(([k])=>r[k]===row[k]))+1:0
 }
 function csv(x,a,result){
   const g=a.g
   const failed=result.robust?['failed_sample']:[]
   const exported=result.robust?fields:fields.filter(f=>!robustFields.includes(f[0]))
   const lines=[['structure','slots','poles','rpm','stage','mesh','pass','reason','candidate',...failed,...exported.map(f=>f[1])].join(',')]
   for(const row of result.rows){
     lines.push([g.structure,g.Q,g.poles,x.rpm,row.stage,row.level,row.ok?1:0,row.reason||'',picked(result,row)||'',
       ...(result.robust?[row.failedCase||'']:[]),...exported.map(([k])=>Number.isFinite(row[k])?row[k]:'')].join(','))
   }
   return lines.join('\r\n')+'\r\n'
 }
 const sampleName=k=>k==='wide'?T('气隙＋ / 磁钢− / 叠长−','Gap+ / PM− / stack−'):
   k==='narrow'?T('气隙− / 磁钢＋ / 叠长＋','Gap− / PM+ / stack+'):T('标称','Nominal')
 const sampleColumns=[
   ['gap','gap_mm','单边气隙','Gap','mm',4],
   ...select('magnet stack cycleTorque cycleRipple partCycleTorque partCycleRipple'),
   ['safeTorque','guarded_rated_Nm','额定保守转矩','Guarded rated','N·m',4],
   ['safePartTorque','guarded_part_Nm','第二点保守转矩','Guarded point 2','N·m',4],
   ['safeMargin','guarded_rated_reserve_pct','额定保守余量','Guarded rated reserve','%',3],
   ['safePartMargin','guarded_part_reserve_pct','第二点保守余量','Guarded point 2 reserve','%',3],
   ['upperRipple','guarded_rated_ripple_pct','额定保守脉动','Guarded rated ripple','%',3],
   ['upperPartRipple','guarded_part_ripple_pct','第二点保守脉动','Guarded point 2 ripple','%',3],
   ...select('meanCopper cycleVoltage partVoltage cycleBusCurrent partBusCurrent')
 ]
 function sampleCSV(x,result,controls){
   const cols=[...sampleColumns,...select('id iq partRpm partId partIq goal partGoal cycleSamples cyclePP partCyclePP available copper partCopper cycleEfficiency partEfficiency')]
   const head=['trial','candidate','scenario','pass','reason','rpm','torque_error_pct','ripple_error_pct','gap_tol_mm','magnet_tol_mm','stack_tol_mm','reserve_pct','ripple_cap_pct']
   const lines=[[...head,...cols.map(f=>f[1])].join(',')],o=result.robustOptions
   result.rows.forEach((r,i)=>{
     for(const c of r.cases||[])lines.push([i+1,picked(result,r)||'',c.scenario,c.reason?0:1,c.reason||'',x.rpm,
       o.torqueError,o.rippleError,o.gapTolerance,o.magnetTolerance,o.stackTolerance,+controls.margin,+controls.rippleLimit,
       ...cols.map(([k])=>Number.isFinite(c[k])?c[k]:'')].join(','))
   })
   return lines.join('\r\n')+'\r\n'
 }
 function sampleTable(result){
   if(!result.robust)return ''
   const samples=result.rows.flatMap((r,i)=>(r.cases||[]).map(c=>({i,c,id:picked(result,r)})))
   if(!samples.length)return ''
   return '<details data-opt="caseLog"'+(result.ok?'':' open')+'><summary>'+T('尺寸样本复核','Tolerance checks')+' · '+samples.length+'</summary>'+
     '<p>'+T('相同试算编号的电流固定。＋和 − 分别表示增加和减去所设公差。两工况各自判断需求与余量。','Each trial keeps currents fixed across samples. The + and − signs add or subtract the chosen tolerances. Reserve is checked at each load.')+'</p>'+
     '<div class="opt-scroll"><table><thead><tr><th scope="col">'+T('试算 / 方案','Trial / design')+'</th><th scope="col">'+T('尺寸组合','Sample')+'</th><th scope="col">'+T('检查','Check')+'</th>'+
     sampleColumns.map(f=>'<th scope="col">'+title(f)+'</th>').join('')+'</tr></thead><tbody>'+
     samples.map(({i,id,c})=>'<tr><th scope="row">'+(i+1)+' / '+(id||'—')+'</th><td>'+sampleName(c.scenario)+'</td><td>'+
       (c.reason?reason(c.reason):T('通过','Pass'))+'</td>'+sampleColumns.map(f=>'<td>'+value(c,f)+'</td>').join('')+'</tr>').join('')+
     '</tbody></table></div></details>'
 }
 const plainCriteria=['meanCopper','maxRipple','magnetVolume','activeVolume']
 const guardedCriteria=['worstCopper','guardRipple','magnetVolume','activeVolume']
 const robustFields=['safeTorque','safePartTorque','safeMargin','safePartMargin','worstCopper','guardRipple','searchGoal','caseCount']
 function compare(result,priority){
   const ids=candidates(result),base=result.baseline,multi=result.pareto
   if(!base||!Number.isFinite(base.torque))return ''
   const criteria=result.robust?guardedCriteria:plainCriteria
   if(!criteria.includes(priority))priority=criteria[0]
   const designs=multi?ids.slice().sort((l,r)=>l[priority]-r[priority]):ids
   const cells=[base,...designs]
   const summary=select('torque target goal margin turns strands wire current stack magnet width arc Ld Lq copper')
   const cycle=designs.some(r=>r.cycleSamples)
   if(cycle)summary.splice(1,0,...select('cycleTorque cyclePP cycleRipple cycleMargin'))
   if(multi){
     summary.unshift(...select(criteria.join(' ')))
     summary.splice(9,0,...select('partCycleTorque partCyclePP partCycleRipple partMargin'))
     if(result.robust)summary.splice(4,0,...select('safeTorque safeMargin safePartTorque safePartMargin caseCount'))
   }
   if(cells.some(v=>v.barrierInner||v.barrierOuter))summary.push(...select('barrierInner barrierOuter'))
   if(cells.some(v=>v.width2))summary.push(...select('width2'))
   function row(f){
     const key=f[0],values=designs.map(v=>v[key])
     const metric=multi&&criteria.includes(key)&&designs.length>0
     const best=Math.min(...values),high=Math.max(...values)
     return '<tr><th scope="row">'+title(f)+'</th>'+cells.map((c,i)=>{
       const highlight=metric&&i&&c[key]===best&&high>best
       return '<td'+(highlight?' class="opt-min"':'')+'>'+
         (i&&value(c,f)!==value(base,f)?'<b>'+value(c,f)+'</b>':value(c,f))+'</td>'
     }).join('')+'</tr>'
   }
   const heading=designs.map((v,i)=>'<th scope="col"><button class="'+(i?'':'primary')+'" type="button" data-apply="'+ids.indexOf(v)+'">'+
     T('采用方案 ','Apply ')+(ids.indexOf(v)+1)+'</button></th>').join('')
   const extra=fields.filter(f=>(result.robust||!robustFields.includes(f[0]))&&!summary.includes(f)&&!['paretoRank','pilotRipple'].includes(f[0])&&
     (cycle||!f[0].startsWith('cycle'))&&(multi||!f[0].startsWith('part')&&!criteria.includes(f[0]))&&
     !['width2','barrierInner','barrierOuter'].includes(f[0]))
   const front=multi&&designs.length?'<div class="opt-row"><label>'+T('较小值在前 ','Sort ascending ')+
     '<select data-opt="priority">'+select(criteria.join(' ')).map(f=>'<option value="'+f[0]+'" '+(priority===f[0]?'selected':'')+'>'+title(f)+'</option>').join('')+'</select></label>'+
     '<span>'+T('非支配方案 ','Non-dominated ')+designs.length+' / '+T('完成周期复核 ','cycle checks ')+result.cycleChecks+'</span></div>'+
     '<p>'+T('前四行为优化目标，着色表示入选方案中的最小值。方案编号保持不变。未启用分项损耗时不估算效率。','The first four rows show the objectives. Shading marks the lowest values. Design numbers stay fixed. Efficiency requires an enabled loss model.')+'</p>':''
   return '<h3>'+T('有限元对比','FEM comparison')+(multi?' · Pareto':'')+'</h3>'+
     '<p>'+T('网格 2 · 机械角 0° · 叠压系数 0.97。电磁转矩一栏为对齐位置的 dq 值，周期复核单列。','Mesh 2 · 0° mechanical · stacking factor 0.97. EM torque is the aligned dq value. Cycle checks are listed separately.')+'</p>'+
     (cycle?'<p>'+T('入选方案同时满足对齐位置和周期平均转矩要求。周期电压按平均 dq 磁链估算基波，不含高次谐波。','Accepted designs meet both the aligned and cycle mean torque goals. Cycle voltage uses mean dq flux and excludes higher harmonics.')+'</p>':'')+
     (designs.length?'<p>'+T('采用方案会锁定尺寸和绕组，带入峰值电流并打开二维有限元。请先导出需要保留的迭代记录。','Applying a design locks its geometry and winding and opens 2D FEM with its peak currents. Export the trial log first if you want to keep it.')+'</p>':'')+
     (result.robust?'<p>'+T('以各尺寸中最大的两点平均铜耗、最大的保守脉动，以及标称磁钢和有效段包络体积排序。保守转矩、余量取各自最小值。其余波形和电气量对应标称尺寸。','Rank by worst mean copper loss, worst guarded ripple and nominal PM and active volumes. Guarded torques and reserves are minima across samples. Other wave and electrical values refer to nominal dimensions.')+'</p>':'')+
     front+'<div class="opt-scroll"><table><thead><tr><th scope="col">'+T('指标','Metric')+'</th><th scope="col">'+T('基线','Baseline')+'</th>'+heading+'</tr></thead><tbody>'+
     summary.map(row).join('')+'</tbody><tbody id="opt-details" hidden>'+extra.map(row).join('')+'</tbody></table></div>'+
     '<button type="button" data-opt="details" class="link" aria-controls="opt-details" aria-expanded="false"></button>'
 }
 function log(result){
   if(!result.rows.length)return ''
   const columns=select(result.robust?'torque searchGoal safeMargin safePartMargin worstCopper guardRipple magnetVolume activeVolume turns current stack magnet arc':result.pareto?'torque cycleTorque partCycleTorque meanCopper maxRipple pilotRipple magnetVolume activeVolume turns current stack magnet arc':'torque margin turns current stack magnet arc')
   const stages=phases()
   function check(row){
     const n=picked(result,row)
     if(n)return '<b>'+T('方案 ','Design ')+n+'</b>'
     if(row.paretoRank)return T('非支配层级 ','Pareto rank ')+row.paretoRank
     if(result.pareto&&row.ok&&!row.cycleSamples)return T('仅对齐位置','Aligned only')
     return row.reason?(row.failedCase?sampleName(row.failedCase)+' · ':'')+reason(row.reason):row.ok?T('满足约束','Within limits'):'—'
   }
   return '<details data-opt="log"'+(candidates(result).length?'':' open')+'><summary>'+T('迭代记录','Trial log')+' · '+result.rows.length+'</summary>'+
     '<div class="opt-scroll"><table><thead><tr><th scope="col">'+T('步骤','Step')+'</th><th scope="col">'+T('网格','Mesh')+'</th><th scope="col">'+T('检查','Check')+'</th>'+
     columns.map(f=>'<th scope="col">'+title(f)+'</th>').join('')+'</tr></thead><tbody>'+
     result.rows.map((row,i)=>'<tr><th scope="row">'+(i+1)+' · '+stages[row.stage]+'</th><td>'+num(row.level,0)+'</td><td>'+
       check(row)+'</td>'+columns.map(f=>'<td>'+value(row,f)+'</td>').join('')+'</tr>').join('')+
     '</tbody></table></div></details>'
 }
 function mount(host,{x,a,seed,session,adopt,saveFile}){
   const g=a.g,q=k=>host.querySelector('[data-opt="'+k+'"]')
   const switches=['turns','current','stack','magnet','pareto','barrierSearch','robust']
   const controls=session.controls??={
     turns:true,current:true,stack:true,magnet:true,margin:seed?.margin??4,stackGrowth:35,magnetChange:20,arcChange:8,cycleSamples:0,
     pareto:false,paretoBudget:5,partSpeed:80,partCurrent:60,partTorque:50,rippleLimit:0,barrierSearch:false,barrierTravel:.25,
     robust:false,torqueError:3,rippleError:20,gapTolerance:.02,magnetTolerance:.04,stackTolerance:.2,
     id:seed?.id??a.loaded.id,iq:seed?.iq??a.loaded.iq
   }
   let worker=null,observer=null,progress=null,error='',cancelled=false
   function stop(){
     worker?.terminate();worker=null
     observer?.disconnect();observer=null;progress=null
   }
   function update(){
     const result=session.result
     q('stackGrowth').disabled=!controls.stack
     q('magnetChange').disabled=q('arcChange').disabled=!controls.magnet
     q('multi').hidden=!controls.pareto
     q('multi').disabled=!controls.pareto
     q('sweep').hidden=q('sweep').disabled=!controls.robust
     q('air').hidden=g.structure!=='vee'
     q('barrierSearch').disabled=g.structure!=='vee'||!controls.magnet
     q('barrierTravel').disabled=q('barrierSearch').disabled||!controls.barrierSearch
     q('cycleSamples').options[0].disabled=controls.pareto
     if(controls.pareto&&!Number(controls.cycleSamples)){
       controls.cycleSamples=12;q('cycleSamples').value='12'
     }
     q('run').disabled=!!worker
     q('cancel').hidden=!worker
     q('csv').disabled=!result?.rows?.length
     q('samples').hidden=!result?.robust||!result.rows.some(r=>r.cases?.length)
     q('waves').hidden=!result?.pareto||!candidates(result).length
     q('progress').hidden=!worker
     const status=q('status')
     status.classList.toggle('opt-error',!!error||!!result&&!candidates(result).length)
     if(worker){
       const p=progress
       status.textContent=(phases()[p?.phase]||T('正在启动求解器','Starting solver'))+(p?.n?' · '+p.i+' / '+p.n:'…')
       if(p?.budget)status.textContent+=T(' · 方案 ',' · design ')+p.cycleChecks+' / '+p.budget
       if(p?.scenario)status.textContent+=' · '+p.caseIndex+' / '+p.caseCount+' '+sampleName(p.scenario)
       if(p?.n>0){q('progress').max=p.n;q('progress').value=p.i}
       else q('progress').removeAttribute('value')
     }else if(error)status.textContent=reason(error)
     else if(cancelled)status.textContent=T('已取消优化。','Optimization cancelled.')
     else if(result){
       const count=candidates(result).length
       status.textContent=count?T('通过加密网格复核的方案','Designs verified on the fine mesh')+' · '+count+'   /   '+
         T('线性化预估次数','Linearized estimates')+' '+num(result.checked,0):reason(result.error||'infeasible')
     }else status.textContent=''
   }
   function show(){
     const result=session.result,box=q('results')
     box.hidden=!result
     box.innerHTML=result?compare(result,session.priority)+sampleTable(result)+log(result):''
     if(q('priority')){
       q('priority').onchange=()=>{
         session.priority=q('priority').value;show();q('priority')?.focus()
       }
     }
     const details=q('details')
     if(details){
       const toggle=open=>{
         host.querySelector('#opt-details').hidden=!open
         details.textContent=open?T('收起电气明细','Hide electrical details'):T('显示电气明细','Show electrical details')
         details.setAttribute('aria-expanded',String(open))
         session.expanded=open
       }
       details.onclick=()=>toggle(!session.expanded)
       toggle(!!session.expanded)
     }
     for(const button of box.querySelectorAll('[data-apply]'))button.onclick=()=>{
       if(host.isConnected&&!adopt(candidates(result)[+button.dataset.apply],+controls.margin)){error='apply';update()}
     }
     update()
   }
   function clear(){
     stop()
     session.result=null;error='';cancelled=false
     show()
   }
   function run(){
     clear()
     const options={}
     for(const k of Object.keys(controls)){
       const input=q(k)
       if(input.matches(':disabled'))continue
       if(!input.checkValidity()){error='options';update();input.focus();return}
       if(k!=='id'&&k!=='iq')options[k]=switches.includes(k)?controls[k]:input.disabled?0:+controls[k]
     }
     const request={optimize:true,x,a,options,seed:{id:+controls.id,iq:+controls.iq}}
     function fail(){stop();error='worker';update()}
     let url
     try{
       if(!root.PMFieldSource)return fail()
       url=URL.createObjectURL(new Blob([root.PMFieldSource],{type:'text/javascript'}))
       const active=worker=new Worker(url)
       observer=new MutationObserver(()=>{if(!host.isConnected)stop()})
       observer.observe(document.body,{childList:true,subtree:true})
       active.onerror=active.onmessageerror=()=>{if(worker===active)fail()}
       active.onmessage=ev=>{
         if(active!==worker)return
         if(!host.isConnected){stop();return}
         const {result,progress:p}=ev.data
         if(p){progress=p;update();return}
         stop()
         if(!result){fail();return}
         const rows=result.rows||[]
         if(result.baseline&&!rows.some(row=>row.stage==='baseline'))rows.unshift(result.baseline)
         session.result={...result,rows,candidates:result.candidates||[]}
         show()
       }
       active.postMessage(request);update()
     }catch{fail()}finally{if(url)URL.revokeObjectURL(url)}
   }
   function paint(){
     if(!['rect','trap'].includes(g.slotShape)){
       host.textContent=T('有限元优化需要矩形槽或梯形槽。','FEM optimization requires a rectangular or trapezoidal slot.')
       return
     }
     const open=q('log')?.open
     const check=(k,t)=>'<label><input data-opt="'+k+'" type="checkbox">'+t+'</label>'
     const input=(k,t,min,max)=>'<label>'+t+'<input data-opt="'+k+'" type="number" min="'+min+'" max="'+max+'" step="any" required></label>'
     const topology=g.structure==='vee'?T('V 形','V-shaped'):T('一字形','Flat')
     host.innerHTML='<div class="opt-row"><strong>'+topology+' · '+g.Q+T(' 槽 / ',' slots / ')+g.poles+T(' 极',' poles')+'</strong>'+
       '<span>'+T('轴端需求','Shaft target')+'　'+num(a.result.torque,4)+' N·m · '+num(x.rpm)+' r/min</span></div>'+
       '<p>'+T('基线','Baseline')+'　'+a.turns+T(' 匝',' turns')+' × '+a.strands+T(' 股',' strands')+' · Ø '+num(a.wire,3)+' mm · '+
       T('叠长 ','Stack ')+num(g.stack,3)+' mm · '+T('磁钢厚 ','Magnet ')+num(g.magnet,3)+' mm · '+T('覆盖率 ','Coverage ')+num(g.arc*100)+'% · <span data-opt="steel"></span></p>'+
       '<fieldset><legend>'+T('允许优化的参数','Allow changes to')+'</legend><div class="opt-row">'+
       check('turns',T('匝数、线径与股数','Turns, wire & strands'))+check('current',T('电流 Id / Iq','Currents Id / Iq'))+
       check('stack',T('叠长','Stack length'))+check('magnet',T('磁钢厚度与宽度','Magnet thickness & width'))+'</div></fieldset>'+
       '<p>'+T('以当前方案为基线。支路、节距、槽型、磁桥及 V 形夹角保持不变。调整磁极覆盖率改变磁钢宽度。',
         'Start from the selected design. Paths, coil pitch, slot geometry, bridges and V angle stay fixed. Pole coverage controls magnet width.')+'</p>'+
       '<div class="opt-grid">'+input('margin',T('目标转矩余量 · %','Torque reserve · %'),0,15)+
       input('stackGrowth',T('最大叠长增幅 · %','Max stack increase · %'),0,60)+
       input('magnetChange',T('磁钢厚度变化 · ±%','Thickness change · ±%'),0,30)+
       input('arcChange',T('覆盖率变化 · ±百分点','Coverage change · ±pp'),0,12)+
       input('id',T('起始 Id 峰值 · A','Initial Id peak · A'),-1e5,0)+
       input('iq',T('起始 Iq 峰值 · A','Initial Iq peak · A'),1e-12,1e5)+'</div>'+
       '<p>'+T('取消勾选电流后，求解器固定使用上面输入的峰值。初筛电流与有限元设计点独立。目标转矩计入损耗和指定余量。',
         'Uncheck currents to hold the peak values above. FEM currents are independent of circuit screening. The torque goal includes losses and reserve.')+'</p>'+
       '<div class="opt-row"><label><input type="checkbox" data-opt="pareto">'+
       T('多目标优化 · Pareto','Multi-objective optimization · Pareto')+'</label></div>'+
       '<fieldset data-opt="multi"><legend>'+T('两工况周期复核','Two-point cycle checks')+'</legend>'+
       '<p>'+T('两点均检查平均应力转矩、余量、基波电压与母线电流。保留两点平均铜耗、最大脉动、磁钢用量及有效段包络体积之间的非支配方案。','Both points must meet the mean stress torque, reserve, fundamental voltage and DC current limits. Compare trade-offs in mean copper loss, worst ripple, magnet volume and active envelope.')+'</p>'+
       '<div class="opt-grid">'+
       input('partSpeed',T('第二点转速 · 额定 %','Point 2 speed · % rated'),10,100)+
       input('partCurrent',T('第二点电流 · 额定 %','Point 2 current · % rated'),10,95)+
       input('partTorque',T('第二点轴端需求 · 额定 %','Point 2 shaft torque · % rated'),10,100)+
       input('rippleLimit',T('脉动上限 · %（0 不限）','Ripple cap · % (0 off)'),0,500)+
       input('paretoBudget',T('周期复核方案数上限','Max cycle checks'),3,8)+'</div>'+
       '<div class="opt-row" data-opt="air">'+check('barrierSearch',T('探索 V 形端部磁障','Explore V-shaped end barriers'))+
       input('barrierTravel',T('单端附加长度 · mm','Extra length per end · mm'),0,2)+'</div>'+
       '<div class="opt-row">'+check('robust',T('鲁棒优化 · 尺寸公差和预测误差','Robust optimization · tolerances and prediction errors'))+'</div>'+
       '<fieldset data-opt="sweep"><legend>'+T('固定电流复核','Fixed-current checks')+'</legend>'+
       '<div class="opt-grid">'+
       input('torqueError',T('平均转矩高估 · %','Mean torque overestimate · %'),0,30)+
       input('rippleError',T('脉动低估 · %','Ripple underestimate · %'),0,80)+
       input('gapTolerance',T('单边气隙 · ±mm','Radial gap · ±mm'),0,2)+
       input('magnetTolerance',T('磁钢厚度 · ±mm','Magnet thickness · ±mm'),0,3)+
       input('stackTolerance',T('叠长 · ±mm','Stack length · ±mm'),0,10)+'</div>'+
       '<p>'+T('误差为用户设定的假设，均相对于参考值。保守平均转矩为计算值除以 (1 + 高估率)，保守脉动为计算值除以 (1 − 低估率)。两点均须满足保守转矩余量和已启用的脉动上限。','The assumed errors are relative to a reference. Divide mean torque by (1 + overestimate) and ripple by (1 − underestimate). At both loads, the adjusted values must meet the reserve and any ripple cap.')+'</p>'+
       '<p>'+T('按标称尺寸、长气隙配薄磁钢和短叠长、短气隙配厚磁钢和长叠长复核。每个工况的电流保持不变。零公差仅复核标称。最多三倍周期计算量，仅覆盖所列尺寸组合。','Check nominal dimensions, a wider gap with thinner magnets and a shorter stack, then the opposite combination. Currents stay fixed per load. Zero tolerances check nominal only. Allow up to three times the cycle work. These samples do not cover the full tolerance range.')+'</p></fieldset>'+
       '<p>'+T('第二点采用相同电流角。脉动为转矩峰峰值除以平均值绝对值。12 点可能漏掉峰值，定案前建议用 24 点或更密的扫描复核。计算可随时取消。另需独立检查温升、退磁和转子强度。','Point 2 keeps the same current angle. Ripple is peak-to-peak torque over the absolute mean. A 12-point scan can miss peaks. Recheck finalists at 24 points or more. Checks may take minutes and can be cancelled. Verify temperature rise, demagnetization and rotor strength separately.')+'</p></fieldset>'+
       '<div class="opt-row"><label>'+T('候选方案周期复核 ','Cycle check for finalists ')+
       '<select data-opt="cycleSamples"><option value="0">'+T('关闭','Off')+'</option><option value="12">12</option><option value="24">24</option></select></label>'+
       '<span>'+T('开启后增加求解时间，仅保留平均应力转矩也满足余量要求的方案。','Extra solves retain only designs that also meet the reserve on mean stress torque.')+'</span></div>'+
       '<div class="opt-row"><button type="button" class="primary" data-opt="run">'+T('开始优化','Run optimization')+'</button>'+
       '<button type="button" data-opt="cancel" hidden>'+T('取消','Cancel')+'</button>'+
       '<button type="button" data-opt="csv" disabled>'+T('迭代记录 CSV','Trial log CSV')+'</button>'+
       '<button type="button" data-opt="samples" hidden>'+T('尺寸复核 CSV','Tolerance CSV')+'</button>'+
       '<button type="button" data-opt="waves" hidden>'+T('候选波形 CSV','Waveform CSV')+'</button>'+
       '<progress hidden data-opt="progress" aria-label="'+T('优化进度','Optimization progress')+'"></progress></div>'+
       '<p role="status" data-opt="status"></p><div data-opt="results" hidden></div>'
     q('paretoBudget').step='1'
     q('steel').textContent=x.material?.name||T('合成 B-H 曲线','Synthetic B–H curve')
     for(const k of Object.keys(controls)){
       const field=q(k),toggle=switches.includes(k)
       if(toggle)field.checked=controls[k]
       else field.value=Number.isFinite(controls[k])?Number(controls[k].toPrecision(10)):controls[k]
       field.oninput=()=>{
         if(k==='pareto'){
           if(field.checked)session.singleSamples=controls.cycleSamples
           else controls.cycleSamples=q('cycleSamples').value=session.singleSamples??0
         }
         controls[k]=toggle?field.checked:field.value;clear()
       }
     }
     q('samples').onclick=()=>{
       const r=session.result
       if(r?.robust)saveFile(sampleCSV(x,r,controls),'.ipm-tolerance.csv','text/csv;charset=utf-8')
     }
     q('waves').onclick=()=>{
       const r=session.result
       if(!r?.pareto||!candidates(r).length)return
       const lines=[(r.robust?'sample,':'')+'candidate,mechanical_deg,rated_rpm,rated_id_peak_A,rated_iq_peak_A,rated_stress_Nm,part_rpm,part_id_peak_A,part_iq_peak_A,part_stress_Nm']
       for(const [i,v] of candidates(r).entries())for(const sample of v.cases||[v])for(const t of sample.traces){
         lines.push([...(r.robust?[sample.scenario]:[]),i+1,t.angle*180/Math.PI,x.rpm,v.id,v.iq,t.rated,v.partRpm,v.partId,v.partIq,t.part].join(','))
       }
       saveFile(lines.join('\r\n')+'\r\n','.ipm-wave.csv','text/csv;charset=utf-8')
     }
     q('run').onclick=run
     q('cancel').onclick=()=>{clear();cancelled=true;update()}
     q('csv').onclick=()=>{
       if(session.result?.rows?.length)saveFile(csv(x,a,session.result),'.ipm-opt.csv','text/csv;charset=utf-8')
     }
     show()
     if(q('log')&&open!=null)q('log').open=open
   }
   host.addEventListener('translate-panel',paint)
   paint()
 }
 root.MMPMIPMOptView={mount}
})(globalThis)
