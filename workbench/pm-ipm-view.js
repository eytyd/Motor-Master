// SPDX-License-Identifier: GPL-3.0-only
// Interior PM results and an isolated current-angle study for a fixed build.
(function(root){
 'use strict'
 const mode=p=>p.mode==='weakening'?'限压弱磁':'最大转矩电流比'
 const explore=x=>x.structure==='vee'?'以所填磁极覆盖率、外磁桥厚及 V 形夹角为中心搜索。锁定整套参数可固定选中尺寸。':'以所填磁极覆盖率及外磁桥厚为中心搜索。锁定整套参数可固定选中尺寸。'
 function facts(a){
   const z=a.loaded,c=a.circuit,i=a.inductances,vee=a.g.structure==='vee'
   const bridge=p=>[['外磁桥磁密',p.bridgeB,'T'],...(vee?[['中间磁桥磁密',p.webB,'T']]:[]),['磁桥漏磁比',p.leakFraction==null?NaN:p.leakFraction*100,'%']]
   return [
     ['电流与转矩 · '+mode(z),[
       ['电流超前角',z.advance,'°'],['直轴峰值电流',z.id,'A'],['交轴峰值电流',z.iq,'A'],
       ['直轴峰值电压',z.vd,'V'],['交轴峰值电压',z.vq,'V'],['MTPA 所需线电压有效值',z.mtpaVoltage,'V'],
       ['永磁转矩',z.pmTorque,'N·m'],['磁阻转矩',z.relTorque,'N·m'],['磁阻转矩占比',100*z.relTorque/z.torque,'%'],
       ['直轴磁链',1e3*z.psiD,'mWb'],['交轴磁链',1e3*z.psiQ,'mWb'],['同交轴电流下的零直轴磁链',1e3*z.psiD0,'mWb']]],
     ['内埋磁路 · 开路',[
       ['开路相磁链峰值',1e3*z.psiPM,'mWb'],['线间基波 Ke',a.ke,'V/(kr/min)'],['每极基波磁通',a.phi*1e3,'mWb'],
       ['空间基波幅值',c.B1,'T'],['卡特系数',c.carter,''],['齿部磁密初估',c.toothB,'T'],['定子轭磁密',c.statorB,'T'],...bridge(c)]],
     ['内埋磁路 · 带载',[
       ['合成基波磁密',z.Bg,'T'],['直轴气隙基波',z.Bd,'T'],['交轴气隙基波',z.Bq,'T'],['带载齿部磁密',z.toothB,'T'],['带载定子轭磁密',z.statorB,'T'],['带载转子背铁磁密',z.rotorB,'T'],['极间铁心磁密',z.neckB,'T'],['极靴磁密',z.capB,'T'],['磁化曲线上限',c.bMax,'T'],...bridge(z)]],
     ['双轴电感 · 每相',[
       ['直轴割线电感',z.Ld*1e6,'µH'],['交轴割线电感',z.Lq*1e6,'µH'],['凸极比 Lq / Ld',z.Lq/z.Ld,''],
       ['直轴增量电感',z.incD*1e6,'µH'],['交轴增量电感',z.incQ*1e6,'µH'],['交叉增量电感',z.incDQ*1e9,'nH'],
       ['直轴主电感',z.mainD*1e6,'µH'],['交轴主电感',z.mainQ*1e6,'µH'],['总漏感',z.leakage*1e6,'µH'],
       ['槽漏感',i.slot*1e6,'µH'],['端部漏感',i.end*1e6,'µH'],['差漏感',i.differential*1e6,'µH']]]
   ]
 }
 const profileWarning=x=>x.structure==='vee'&&(x.layerGap||x.barrierRadius||x.barrierAngle)?
   '已有四台单层电机的误差统计不适用于此结构。请用二维有限元复核，并与同几何工况的试验或仿真对照。':''
 function notes(x){
   return [
     '内转子，对称内埋磁钢沿厚度方向平行充磁。三相 Y 接双层绕组，正弦 FOC。外磁桥厚限定磁槽包络与转子外圆的最小距离。',
     ...(x.layerGap?['双层 V 形共用夹角、磁极覆盖率、磁钢厚度和端部参数。初筛将两层磁势串联，层间漏磁和局部饱和需用二维有限元复核。']:[]),
     ...(x.barrierAngle||x.barrierRadius?['斜壁和圆角在原磁槽内切出。初筛按实际最小桥厚和磁障面积估算磁导。']:[]),
     profileWarning(x)||'快速磁路模型与 Motor-CAD 对比的 4 台电机共 20 个带载点中，Ld、Lq 及电磁转矩的平均绝对百分比误差分别为 26.0%、6.3% 和 20.6%。数据仅适用于这批工况的初筛。',
     ...(x.ipmSearch==='explore'?[explore(x)]:[]),
     ...(x.ipmSearch==='explore'?[x.structure==='vee'?'逐项变化磁极覆盖率 ±6 个百分点、外磁桥厚 ±0.2 mm、V 形夹角 ±10°，跳过越界值。':'逐项变化磁极覆盖率 ±6 个百分点、外磁桥厚 ±0.2 mm，跳过越界值。']:[]),
     '以基波稳态磁路估算磁桥漏磁与凸极效应。退磁、温升和转子强度需独立校核。',
     ...(x.structure==='vee'&&(x.barrierInner||x.barrierOuter)?['磁极覆盖率限定磁槽外形。初筛将两端空气磁导并联，磁钢偏移引起的局部差异请用二维有限元复核。']:[]),
     '先搜索满足轴功率需求的最小电流点。若该点线电压超限，在负直轴电流区继续搜索可行的弱磁点。',
     '电流采用相峰值，超前角从正 q 轴向负 d 轴量取。Ld = [ψd(Id,Iq) − ψd(0,Iq)] / Id，Lq = ψq / Iq。电流为零时取对应极限。',
     '永磁转矩按同一 Iq 下的 ψd(0,Iq) 折算，磁阻转矩为总电磁转矩减去该项。分量随磁链口径变化。',
     '电流角扫描仅校核所选方案。手动试算不修改设计输入，计算书记录自动求解的工作点。',
     '磁桥超出磁化曲线时保持末点极化，按真空磁导率延伸。',
     ...(x.structure==='vee'&&!x.layerGap?['两片磁钢共用磁桥支路。外磁桥与中间磁桥按相同磁密估算，未求解各处局部峰值。']:[]),
     ...(x.material?[
       '材料组合 · '+x.material.name+'。来源 · '+x.material.source,
       '磁钢 20 ℃ 剩磁 '+x.material.br20+' T，温度系数 '+x.material.alpha+' %/℃，按 '+x.magnetTemp+' ℃ 线性修正为 '+Number(x.br.toFixed(5))+' T。'
     ]:['未指定材料时采用合成 B-H 曲线，仅供初筛。'])
   ]
 }
 const T=(zh,en)=>root.MMI18n?.lang==='en'?en:zh
 const fmt=(v,d=4)=>Number.isFinite(v)?String(+v.toPrecision(d)):'—'
 const rad=Math.PI/180
 function sweep({x,a,rpm,peak}){
   const points=Array.from({length:46},(_,i)=>{
     const deg=i*2
     const id=-peak*Math.sin(deg*rad),iq=deg===90?0:peak*Math.cos(deg*rad)
     return {rpm,id,iq,deg}
   })
   const {rows}=root.MMPMDesign.platform.sweep({x,a,points})
   return points.map((p,i)=>({...rows[i],...p}))
 }
 function csv(study){
   const {rpm,probe,rows}=study
   const line=(p,k)=>[k,rpm,p.deg,p.id,p.iq,p.ok?'ok':'unavailable',...(p.ok?[p.torque,p.pmTorque,p.relTorque,p.voltage,p.available,p.current,p.Ld,p.Lq,p.psiD,p.psiQ,p.psiD0,p.copper,p.incD,p.incQ,p.incDQ,p.vd,p.vq]:Array(17).fill(''))].join(',')
   return ['type,rpm,advance_deg,Id_peak_A,Iq_peak_A,status,T_em_Nm,T_pm_Nm,T_rel_Nm,V_LL_Vrms,V_available_LL_Vrms,I_phase_Arms,Ld_H,Lq_H,psiD_Wb,psiQ_Wb,psiD0_Wb,P_cu_W,Ldd_H,Lqq_H,Ldq_H,Vd_peak_V,Vq_peak_V',line(probe,'probe'),...rows.map(p=>line(p,'scan'))].join('\r\n')
 }
 function chart(rows,probe){
   const good=[probe,...rows.filter(p=>p.ok)]
   const top=Math.max(1e-6,...good.map(p=>p.torque))*1.06,bottom=Math.min(0,...good.map(p=>p.torque))
   const limit=probe.available,volts=Math.max(limit,...good.map(p=>p.voltage))*1.06
   const X=a=>61+a*462/90,H=t=>202-170*t,Y=t=>H((t-bottom)/(top-bottom)),V=v=>H(v/volts)
   const ink='var(--teal)',blue='#3965ac'
   let grid=''
   for(let i=0;i<=4;i++){
     const v=i/4,y=H(v)
     grid+='<path d="M61 '+y+'H523" stroke="var(--edge)"/><text x="54" y="'+(y+4)+'" fill="'+ink+'" text-anchor="end">'+fmt(bottom+v*(top-bottom),3)+'</text><text x="530" y="'+(y+4)+'" fill="'+blue+'">'+fmt(v*volts,3)+'</text>'
   }
   for(let a=0;a<=90;a+=15)grid+='<text text-anchor="middle" x="'+X(a)+'" y="224">'+a+'°</text>'
   const curve=(k,y,color)=>{
     let gap=true,d=''
     for(const p of rows){
       if(!p.ok){gap=true;continue}
       d+=(gap?'M':'L')+X(p.deg)+' '+y(p[k])
       gap=false
     }
     return '<path fill="none" stroke="'+color+'" stroke-width="2.4" stroke-linejoin="round" d="'+d+'"/>'
   }
   const marker=probe.deg!==null&&probe.deg>=0&&probe.deg<=90&&Math.hypot(probe.id,probe.iq)>0
   const x=X(probe.deg)
   return '<svg viewBox="0 0 588 236" role="img" aria-label="'+T('固定电流幅值下的转矩与线电压','Torque and line voltage at constant current magnitude')+'">'+
     '<g fill="var(--muted)" font-size="13"><text x="61" y="18" fill="'+ink+'">'+T('电磁转矩','Torque')+' · N·m</text><text x="523" y="18" fill="'+blue+'" text-anchor="end">'+T('线电压','Line voltage')+' · V RMS</text>'+grid+'</g>'+
     '<path d="M61 '+V(limit)+'H523" stroke="'+blue+'" stroke-dasharray="6 4" stroke-width="1.5"/>'+
     curve('voltage',V,blue)+curve('torque',Y,ink)+
     (marker?'<path d="M'+x+' 32V202" stroke="var(--ink)" stroke-width="1.3"/><g stroke="#fff" stroke-width="1.5"><circle r="5" fill="'+blue+'" cx="'+x+'" cy="'+V(probe.voltage)+'"/><circle r="5" fill="'+ink+'" cx="'+x+'" cy="'+Y(probe.torque)+'"/></g>':'')+
     '</svg>'
 }
 const sessions=new WeakMap()
 function mount(host,{a,x,saveFile}){
   const q=k=>host.querySelector('[data-ipm="'+k+'"]')
   const initial={id:a.loaded.id,iq:a.loaded.iq,rpm:x.rpm}
   const s=sessions.get(a)||{...initial}
   sessions.set(a,s)
   let study,draft
   const display=v=>Number.isFinite(v)?fmt(v,8):''
   function show(){
     const input=(k,label)=>'<label>'+label+'<input type="number" step="any" data-ipm="'+k+'" value="'+display(s[k])+'"></label>'
     host.innerHTML='<div class="ip-head"><strong>'+T('固定绕组 · 相峰值','Fixed winding · phase peaks')+'</strong><button type="button" data-ipm="rated" class="link">'+T('恢复设计点','Reset to design point')+'</button><button type="button" data-ipm="export">'+T('导出扫描 CSV','Export sweep CSV')+'</button></div>'+
       '<div class="ip-form">'+input('id','Id · A')+input('iq','Iq · A')+input('rpm',T('转速','Speed')+' · r/min')+
       '<button type="button" data-ipm="run" class="primary">'+T('计算工作点','Evaluate')+'</button></div>'+
       '<p data-ipm="status" role="status"></p><div data-ipm="body"><div data-ipm="chart"></div>'+
       '<label class="ip-angle">'+T('超前角','Advance')+'<input type="range" min="0" max="90" step="0.1" data-ipm="angle"><output data-ipm="advance"></output></label>'+
       '<p data-ipm="caption"></p><div class="pm-facts" data-ipm="probe"></div></div>'+
       '<p>'+T('超前角从正 q 轴向负 d 轴量取。横轴每 2° 计算一次，虚线为可用线电压。拖动滑块按当前幅值试算。试算不会改变设计点。','Advance runs from +q toward −d. The sweep samples every 2°. The dashed line marks available line voltage. Drag the slider to probe at constant current. The design point stays unchanged.')+'</p>'
     q('export').hidden=!saveFile
     if(draft){
       for(const k of ['id','iq','rpm'])q(k).value=draft[k]
       pending()
     }else run()
   }
   function stop(msg){
     q('body').hidden=true
     q('export').disabled=true
     q('status').textContent=msg
   }
   function setInput(data){
     draft=null
     Object.assign(s,data)
     for(const k of ['id','iq','rpm'])if(k in data)q(k).value=display(data[k])
   }
   function run(peakOverride){
     const {id,iq,rpm}=s
     if(![id,iq,rpm].every(Number.isFinite)||Math.hypot(id,iq)>1e5||rpm<0||rpm>300000){
       stop(T('请填写有效数值。相电流峰值上限为 100000 A，转速范围为 0–300000 r/min。','Enter finite values. Peak phase current must be at most 100000 A and speed between 0 and 300000 r/min.'))
       return
     }
     const p=root.MMPMDesign.platform.point({a,x,rpm,id,iq})
     if(!p.ok){
       stop((p.message?root.MMI18n.display(p.message):T('该点无法求解。请检查电流与材料数据的适用范围。','No solution for this point. Check current and material data coverage.'))+' ('+p.error+')')
       return
     }
     const peak=peakOverride??Math.hypot(id,iq)
     const deg=peak?Math.atan2(-id,iq)/rad:null
     const probe={...p,id,iq,deg}
     const rows=study&&study.peak===peak&&study.rpm===rpm?study.rows:sweep({x,a,rpm,peak})
     study={rows,peak,rpm,probe}
     q('body').hidden=false
     q('export').disabled=false
     const margin=p.available-p.voltage,J=a.J*(p.current/a.result.current)
     const busCurrent=p.torque>=0?(p.torque*rpm*Math.PI/30+p.copper)/((x.busMin??x.bus)*x.driveEff/100):NaN
     const warnings=[]
     if(margin< -1e-6)warnings.push(T('所需线电压超限','Voltage exceeds available voltage'))
     if(p.current>x.phaseLimit||J>x.jMax)warnings.push(T('相电流或电流密度超限','Phase current or current density limit exceeded'))
     if(busCurrent>x.busLimit)warnings.push(T('母线电流超限','Bus current limit exceeded'))
     if(rpm>x.speedLimit||rpm*a.g.poles/120>x.hzLimit)warnings.push(T('转速或基波频率超限','Speed or frequency limit exceeded'))
     if(p.toothB>1.95||p.yokeB>1.9)warnings.push(T('齿部或轭部磁密超出初筛上限','Tooth or yoke flux density exceeds the screening limit'))
     if(Math.abs(p.bridgeB)>a.circuit.bMax)warnings.push(T('磁桥超出 B-H 曲线，已按末点极化延伸','Bridge flux density exceeds B-H data. Final polarization held constant'))
     if(p.torque<0)warnings.push(T('负转矩未估算回馈母线电流','Regenerative bus current unavailable at negative torque'))
     if(rows.some(v=>!v.ok))warnings.push(T('缺失点留空','Gaps mark unavailable points'))
     if(deg!==null&&(deg<0||deg>90))warnings.push(T('当前点在扫描角度范围外','Probe lies outside the sweep'))
     q('status').textContent=warnings.join(' · ')
     q('chart').innerHTML=chart(rows,probe)
     q('angle').disabled=!peak
     q('angle').value=deg??0
     q('advance').textContent=deg===null?'—':fmt(deg)+'°'
     q('caption').textContent=T('相电流峰值 ','Peak phase current ')+fmt(peak)+' A · '+T('可用线电压 ','Available line voltage ')+fmt(p.available)+' V RMS'
     const values=[
       ['torque',T('电磁转矩','Electromagnetic torque'),p.torque,'N·m'],
       ['voltage',T('所需线电压','Line voltage'),p.voltage,'V RMS'],
       ['pmTorque',T('永磁转矩','PM torque'),p.pmTorque,'N·m'],
       ['margin',T('电压余量','Voltage margin'),margin,'V RMS'],
       ['relTorque',T('磁阻转矩','Reluctance torque'),p.relTorque,'N·m'],
       ['copper',T('直流铜耗','DC copper loss'),p.copper,'W'],
       ['Ld','Ld',1e6*p.Ld,'µH'],['Lq','Lq',1e6*p.Lq,'µH'],
       ['psiD','ψd',1e3*p.psiD,'mWb'],['psiQ','ψq',1e3*p.psiQ,'mWb'],
       ['psiD0','ψd(0, Iq)',1e3*p.psiD0,'mWb'],['J',T('电流密度','Current density'),J,'A/mm²'],
       ['incD','Ldd',1e6*p.incD,'µH'],['incQ','Lqq',1e6*p.incQ,'µH'],
       ['incDQ','Ldq',1e6*p.incDQ,'µH'],['leakFraction',T('磁桥漏磁比','Bridge leakage fraction'),p.leakFraction==null?NaN:p.leakFraction*100,'%'],
       ['toothB',T('定子齿磁密','Tooth flux density'),p.toothB,'T'],['yokeB',T('最大轭部磁密','Peak yoke flux density'),p.yokeB,'T'],
       ['bridgeB',T('磁桥磁密','Bridge flux density'),p.bridgeB,'T'],['bus',T('母线平均电流','Average bus current'),busCurrent,'A']
     ]
     q('probe').innerHTML='<dl>'+values.map(([k,label,v,u])=>'<div><dt>'+label+'</dt><dd data-ipm-value="'+k+'">'+fmt(v,5)+' '+u+'</dd></div>').join('')+'</dl>'
   }
   function read(){
     draft=null
     for(const k of ['id','iq','rpm'])if(q(k).value!==display(s[k]))s[k]=q(k).valueAsNumber
     run()
   }
   function pending(){
     draft=Object.fromEntries(['id','iq','rpm'].map(k=>[k,q(k).value]))
     stop(T('输入已更改。按回车重新计算。','Inputs changed. Press Enter to recalculate.'))
   }
   host.addEventListener('input',ev=>{
     const k=ev.target.dataset.ipm
     if(k==='angle'&&study&&study.peak){
       const deg=Number(q('angle').value),i=study.peak
       setInput({id:-i*Math.sin(deg*rad),iq:deg===90?0:i*Math.cos(deg*rad)})
       run(i)
     }else if(['id','iq','rpm'].includes(k))pending()
   })
   host.addEventListener('keydown',ev=>{
     if(ev.key==='Enter'&&['id','iq','rpm'].includes(ev.target.dataset.ipm)){ev.preventDefault();read()}
   })
   host.addEventListener('click',ev=>{
     switch(ev.target.dataset.ipm){
       case 'run':read();break
       case 'rated':setInput(initial);run();break
       case 'export':if(study&&!q('export').disabled)saveFile(csv(study),'.mm-ipm.csv','text/csv;charset=utf-8');break
     }
   })
   host.addEventListener('translate-panel',show)
   show()
 }
 root.MMPMIPMView={mount,facts,notes,mode,explore,csv,profileWarning}
 if(typeof module!=='undefined'&&module.exports)module.exports=root.MMPMIPMView
})(globalThis)
