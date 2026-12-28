// SPDX-License-Identifier: GPL-3.0-only
(function(root){
 'use strict'
 const H=root.PMIPMThermal||require('./pm-ipm-thermal.js'),S=root.PMIPMSpeed||require('./pm-ipm-speed.js')
 const T=(cn,en)=>root.MMI18n?.lang==='zh'?cn:en
 const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;')
 const n=(v,d=1)=>Number.isFinite(v)?String(+v.toFixed(d)):'—'
 const unit=(v,u,d=1)=>Number.isFinite(v)?n(v,d)+' '+u:'—'
 const caption=()=>({
   current:T('电流上限','Current'),voltage:T('线电压','Voltage'),frequency:T('频率上限','Frequency'),speed:T('机械转速上限','Speed limit'),
   flux:T('齿轭磁密','Flux limit'),bus:T('母线电流','DC current'),sample:T('采样边界','Sampled boundary'),
   coil:T('绕组温度','Winding temperature'),core:T('铁芯温度','Core temperature'),magnet:T('磁钢温度','Magnet temperature'),
   map:T('请先生成或导入与当前设计、叠压系数和电流上限匹配的磁链表。','Generate or import a map for this design, stacking factor and phase current limit.'),
   mapRange:T('磁链表超范围','Outside map coverage'),alphaRange:T('超出磁钢温度系数适用范围','Outside magnet temperature data'),
   loss:T('工程缺少有效分项损耗参数。','Missing or invalid project loss model.'),
   lossRange:T('超出铁损数据范围','Outside loss data'),field:T('磁路求解失败','Circuit solve failed'),
   point:T('电流或转速无效','Invalid speed or currents'),options:T('请检查参数，温度上限应高于环境。','Check the inputs. Limits must exceed ambient temperature.'),
   geometry:T('几何或绕组无效','Invalid geometry or winding'),material:T('磁钢参数超范围','Outside magnet model'),
   runaway:T('铜耗热反馈无稳定解','Unstable copper heating'),overheat:T('温度超出计算范围','Beyond temperature range'),
   drag:T('没有正轴功率','No positive shaft power'),infeasible:T('未找到可行点','No feasible point'),iteration:T('温度未收敛','No thermal convergence'),
   unknown:T('未设置退磁阈值','No field threshold'),demag:T('反向场超限','Reverse field exceeded'),reverse:T('平均磁密反向','Mean PM field reversed'),
   below:T('低于所设阈值','Below selected threshold'),worker:T('求解器未能运行','Solver unavailable')
 })
 const reason=k=>caption()[k]||T('未通过','Failed')
 const status=r=>r?.issues?.length?r.issues.map(reason).join(' / '):r?.ok?(r.mode?reason(r.mode):T('通过已设约束','Within input limits')):reason(r?.reason)
 const fields=()=>[
   ['torque',T('电磁转矩','EM torque'),'N·m',4],['shaftTorque',T('轴端转矩','Shaft torque'),'N·m',4],
   ['shaftPower',T('轴端功率','Shaft power'),'W'],['current',T('相电流有效值','Phase RMS'),'A',3],
   ['id','Id · '+T('峰值','peak'),'A',3],['iq','Iq · '+T('峰值','peak'),'A',3],
   ['voltage',T('线电压有效值','Line RMS'),'V',3],['busCurrent',T('母线电流','DC current'),'A',3],
   ['ambientVoltage',T('环境温度线电压','Line RMS at ambient'),'V',3],['ambientMargin',T('环境温度电压余量','Voltage margin at ambient'),'V',3],
   ['coil',T('绕组温度','Winding'),'°C'],['core',T('定子铁芯温度','Stator core'),'°C'],['magnet',T('转子磁钢温度','Rotor / PM'),'°C'],
   ['coilRise',T('绕组温升','Winding rise'),'K'],['coreRise',T('铁芯温升','Core rise'),'K'],['rotorRise',T('磁钢温升','PM rise'),'K'],
   ['resistance',T('热态相电阻','Hot phase resistance'),'Ω',6],['br',T('热态剩磁','Hot Br'),'T',5],
   ['opposing',T('平均反向场','Mean reverse field'),'kA/m'],['magnetB',T('平均磁钢磁密','Mean PM flux density'),'T',4],
   ['dcCopper',T('直流铜耗','DC copper'),'W',2],['acCopper',T('交流附加铜耗','AC copper'),'W',2],
   ['circulating',T('股间环流估算','Circulating estimate'),'W',2],['caseTemp',T('机壳温度','Housing'),'°C'],['flangeW',T('法兰散热','Flange heat'),'W',2],
   ['copper',T('总铜耗','Total copper'),'W',2],['iron',T('定子铁损','Stator iron'),'W',2],['mechanical',T('机械损耗','Mechanical'),'W',2],
   ['other',T('工程附加损耗','Project extra loss'),'W',2],['rotorExtra',T('附加转子损耗','Extra rotor loss'),'W',2],
   ['rotorIron',T('转子铁损','Rotor iron'),'W',3],['magnetLoss',T('磁钢涡流','Magnet eddy'),'W',3],
   ['harmonicV',T('谐波电压','Harmonic voltage'),'V',3],['heatRejected',T('向环境散热','Heat to ambient'),'W',2],['iterations',T('迭代次数','Iterations'),'',0],['residual',T('迭代温差','Residual'),'K',6]
 ]
 function summary(p){
   if(!p)return ''
   const tag=(p.risk?' · '+reason(p.risk):'')+(p.ambientMargin<0?T(' · 同一电流在环境温度下超压',' · Same currents exceed voltage at ambient'):'')
   return '<p class="th24-state'+(!p.ok?' th24-fail':'')+'">'+status(p)+tag+'</p>'+
     (Number.isFinite(p.coil)?'<dl class="th24-data">'+fields().filter(([k])=>p[k]!==undefined).map(([k,label,u,d])=>'<div><dt>'+label+'</dt><dd>'+unit(p[k],u,d)+'</dd></div>').join('')+'</dl>':'')
 }
 function graph(r,selected=-1){
   const rows=r.rows,W=820,left=56,right=787,X=i=>left+(right-left)*i/(rows.length-1)
   const blue='#156b77',orange='#b84c19',amber='#956715',slate='#697889',text='#253949'
   const line=(x,y,a,b,color,dash='',width=1)=>'<line x1="'+x+'" x2="'+a+'" y1="'+y+'" y2="'+b+'" stroke="'+color+'" stroke-width="'+width+'" stroke-dasharray="'+dash+'"/>'
   const txt=(x,y,t,align='start',color=text)=>'<text x="'+x+'" y="'+y+'" fill="'+color+'" text-anchor="'+align+'">'+esc(t)+'</text>'
   const plot=(y,unit,series,lo,hi)=>{
     const Y=v=>y+137*(hi-v)/(hi-lo)
     let s=txt(10,y-21,unit)
     for(let j=0;j<=4;j++){
       const t=lo+(hi-lo)*j/4
       s+=line(left,Y(t),right,Y(t),'#dce4e6')+txt(left-8,Y(t)+4,n(t,unit==='°C'?0:hi<2?2:1),'end',slate)
     }
     for(const [j,[key,title,color,dash,limit]] of series.entries()){
       const x=left+213*j+9
       s+=line(x,y-25,x+26,y-25,color,dash,2.4)+txt(x+31,y-21,title)
       if(limit!=null)s+=line(left,Y(limit),right,Y(limit),color,'2,5')
       let path='',move=true
       for(const [i,row] of rows.entries()){
         if(!Number.isFinite(row[key])){move=true;continue}
         path+=(move?'M':'L')+X(i)+' '+Y(row[key])+' ';move=false
         s+='<circle cx="'+X(i)+'" cy="'+Y(row[key])+'" r="'+(i===selected?4.3:2.3)+'" fill="'+color+'"/>'
       }
       s+='<path d="'+path+'" stroke="'+color+'" stroke-width="2.3" stroke-dasharray="'+dash+'" fill="none"/>'
     }
     return s
   }
   const o=r.options,limits=[o.coilLimit,o.coreLimit,o.magnetLimit]
   const powerMax=Math.max(.001,...rows.map(p=>Math.max(p.torque||0,p.reference||0)))
   let s=plot(47,'N·m',[
     ['reference',T('固定温度上限','Fixed temperatures'),slate,'7,4'],
     ['torque',T('连续电磁转矩','Continuous EM'),blue,''],
     ['shaftTorque',T('连续轴端转矩','Continuous shaft'),amber,'4,3']
   ],0,powerMax*1.08)
   s+=plot(244,'°C',[
     ['coil',T('绕组','Winding')+' ≤ '+n(o.coilLimit)+' °C',orange,'',o.coilLimit],
     ['core',T('定子铁芯','Stator')+' ≤ '+n(o.coreLimit)+' °C',blue,'',o.coreLimit],
     ['magnet',T('转子磁钢','Rotor / PM')+' ≤ '+n(o.magnetLimit)+' °C',amber,'',o.magnetLimit]
   ],Math.min(0,o.ambient),Math.max(...limits)*1.06)
   for(let i=0;i<=4;i++)s+=txt(left+(right-left)*i/4,405,n(o.maxRpm*i/4,0),'middle')
   s+=txt(right,426,'r/min','end',slate)
   if(selected>=0)s+=line(X(selected),45,X(selected),385,'#8c9aab','4,4')
   const width=(right-left)/(rows.length-1)
   for(const [i,p] of rows.entries())s+='<rect data-heat-index="'+i+'" x="'+(X(i)-width*.5)+'" y="35" width="'+width+'" height="356" fill="transparent"><title>'+n(p.rpm)+' r/min · '+status(p)+'</title></rect>'
   return '<svg viewBox="0 0 '+W+' 438" width="'+W+'" height="438" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+
     T('热约束与连续转矩','Continuous torque and thermal limits')+'" font-family="Segoe UI, Microsoft YaHei, sans-serif" font-size="13"><rect width="100%" height="100%" fill="white"/>'+s+'</svg>'
 }
 function warming(r){
   if(!r)return ''
   if(!r.ok)return '<p>'+T('检查指定工况、损耗表或温度范围。','Check the current vector, loss table or temperature range.')+' '+esc(r.error||r.reason)+'</p>'
   const end=r.rows.at(-1),spec=[['coil','#b56100',T('绕组','Winding')],['core','#126678',T('定子','Stator')],['magnet','#923e6a',T('磁钢','Magnet')],['caseTemp','#545853',T('机壳','Case')],['plateTemp','#58873e',T('法兰','Flange')]]
   const names={slotCoil:T('槽内绕组','In-slot winding'),endCoil:T('端部绕组','End winding'),tooth:T('定子齿','Teeth'),core:T('定子轭','Yoke'),rotorCore:T('转子铁心','Rotor core'),shaft:T('轴','Shaft'),frontCover:T('前端盖','Front cover'),rearCover:T('后端盖','Rear cover'),magnet:T('磁钢','Magnets')}
   if(r.axial){
     for(const [prefix,cn,en] of [['slot','槽内绕组','In-slot winding'],['end','端部','End turn'],['tooth','齿','Teeth'],['yoke','轭','Yoke'],['case','机壳','Housing']])
       for(const [part,a,b] of [['Front','前','front'],['Middle','中','middle'],['Rear','后','rear']])names[prefix+part]=T(cn+' · '+a,en+' · '+b)
     names.plateInner=T('安装板内区','Mount, inner');names.plateOuter=T('安装板外区','Mount, outer')
   }
   if(r.CNodes)spec[1][2]=names.core
   if(r.CNodes)spec.push(['endCoil','#967246',names.endCoil],['slotCoil','#4d6c9b',names.slotCoil])
   const local=r.CNodes?'<details><summary>'+T('局部温度 · 终值与峰值','Local temperatures · final and peak')+'</summary><div class="th24-scroll"><table><thead><tr><th>'+T('节点','Node')+'</th><th>'+T('终值','Final')+' °C</th><th>'+T('峰值','Peak')+' °C</th></tr></thead><tbody>'+r.nodeNames.map((k,i)=>'<tr><th>'+(names[k]||spec.find(a=>a[0]===k)?.[2]||esc(k))+'</th><td>'+n(r.final[i],2)+'</td><td>'+n(Math.max(...r.rows.map(v=>v[k])),2)+'</td></tr>').join('')+'</tbody></table></div></details>'+(r.firstLocalLimit?'<p>'+T('局部首次越限 ','First local limit ')+(names[r.firstLocalLimit.node]||esc(r.firstLocalLimit.node))+' · '+unit(r.firstLocalLimit.time,'s')+'</p>':''):''
   const lo=r.ambient,hi=Math.max(lo+1,...r.rows.map(v=>Math.max(...spec.map(([k])=>v[k]))))
   const x=t=>50+620*t/end.time,y=v=>192-(v-lo)/(hi-lo)*170
   let s='<svg viewBox="0 0 720 228" style="display:block;width:100%;max-width:980px" role="img" aria-label="'+T('瞬态温度','Transient temperatures')+'" font-size="12">'
   for(let i=0;i<=4;i++){
     const b=lo+(hi-lo)*i/4,t=end.time*i/4
     s+='<path stroke="#a1a7ab" opacity=".38" d="M50 '+y(b)+'H670"/><text x="43" y="'+(y(b)+4)+'" text-anchor="end" fill="currentColor">'+n(b)+'°</text><text x="'+x(t)+'" y="216" text-anchor="middle" fill="currentColor">'+n(t/60,1)+' min</text>'
   }
   for(const [k,c]of spec)s+='<polyline fill="none" stroke="'+c+'" stroke-width="2" points="'+r.rows.map(v=>x(v.time)+','+y(v[k])).join(' ')+'"/>'
   const detail=r.thermalOnly?'<p class="th24-notice">'+T('指定电流的热计算，未校核转矩、电压和退磁安全性。','Thermal replay at prescribed currents. Torque, voltage and demagnetisation limits are unchecked.')+
     (r.steady?.[0]?' '+T('带载稳态，绕组 / 轭 / 磁钢 ','Loaded equilibrium, winding / yoke / magnet ')+['coil','core','magnet'].map(k=>unit(r.steady[0][k],'°C')).join(' / '):'')+'</p>':''
   return detail+s+'</svg><p>'+spec.map(([k,c,name])=>'<b style="color:'+c+'">'+name+' '+unit(end[k],'°C')+'</b>').join('　')+'</p><p>'+
     (r.firstLimit?T('首次超过温限的采样时刻 ','First sampled exceedance ')+unit(r.firstLimit.time,'s')+' · '+reason(r.firstLimit.node):T('采样范围内未超过三个温限。','All three temperatures stay within the selected limits at sampled times.'))+'</p>'+local
 }
 function mount(host,{x,a,saveFile,seed,session={}}){
   const initial={...H.defaults(x,a),cooling:'fixed',thermalOnly:false,flangeMM:250,emissivity:.8,coupling:1,arcEnd:false,fluxOffset:0,acMode:'off',slotField:false,rotorField:false,graded:false,annular:false,meshGuard:false,precision:false,punch:null,adaptive:false,rotorNetwork:false,highFrequency:false,boundary:false,coverMM:9,plateK:100,plateThicknessMM:15,plateEmissivity:.4,plateGapMM:.005,statorGapMM:.01,coverGapMM:.005,timeDomain:false,axial:false,impregnation:1,flangeContact:1,contactHTC:1500,spectral:false,network11:false,harmonicLimit:false,magConductivity:625000,sheetMM:.5,rotorKh:.0168,seconds:3600,timeStep:10,cooldown:0}
   const mapReady=!!session.map
   const inputs=session.thermalInputs??={...initial,phaseLimit:Math.ceil(initial.phaseLimit*1e4)/1e4,
     ...(mapReady?{...H.mapOptions(session.map),bus:+session.speedInputs.bus,reserve:+session.speedInputs.reserve,
       ...(session.map?.slotEnergy?{magConductivity:session.speedInputs.magConductivity??625000,sheetMM:session.speedInputs.sheetMM??.5,rotorKh:session.speedInputs.rotorKh??.0168,harmonicLimit:session.speedInputs.harmonicLimit??!!session.map.ripple,arcEnd:session.speedInputs.arcEnd??true,coupling:+(session.speedInputs.coupling??1),fluxOffset:+(session.speedInputs.fluxOffset??0),acMode:session.speedInputs.acMode==='off'?'off':'slot'}:{}),
       ...(session.speedInputs.lossMode==='sura350'&&S.publicSheet(x)?{lossMode:'sura350'}:{})}:{})}
   const probe=session.probeInputs??={rpm:x.rpm,id:seed?.id??a.loaded?.id??0,iq:seed?.iq??a.loaded?.iq??0}
   let cycle=null
   let worker=null,observer=null,result=session.thermalResult,progress=null,message=''
   let cursor=session.thermalIndex??0,tip=session.probeResult??result?.probe
   const q=k=>host.querySelector('[data-heat="'+k+'"]')
   const attr=k=>' data-heat="'+k+'" '
   const gDiameter=()=>inputs.axial&&inputs.boundary?a.g.od:a.g.od+10
   const useMap=()=>inputs.source==='fem'
   const options=()=>({...Object.fromEntries(Object.keys(H.limits).map(k=>[k,+inputs[k]])),
     source:inputs.source,lossMode:inputs.lossMode,fieldLoss:useMap()&&!!inputs.fieldLoss,
     cooling:inputs.cooling,flangeMM:+inputs.flangeMM,emissivity:+inputs.emissivity,
     slotField:useMap()&&!!inputs.slotField,acMode:useMap()&&inputs.slotField&&inputs.acMode!=='off'?'slot':'off',
     spectral:useMap()&&!!inputs.spectral,network11:!!inputs.network11,timeDomain:useMap()&&!!inputs.timeDomain,axial:!!inputs.axial,
     graded:useMap()&&!!inputs.graded,annular:useMap()&&!!inputs.annular,precision:useMap()&&!!inputs.precision,punch:useMap()?inputs.punch:null,adaptive:useMap()&&!!inputs.adaptive,highFrequency:useMap()&&!!inputs.highFrequency,impregnation:+inputs.impregnation,flangeContact:+inputs.flangeContact,
     ...(inputs.cooling==='tenv'&&inputs.axial&&inputs.boundary?{boundary:true,rotorNetwork:!!inputs.rotorNetwork,coverMM:+inputs.coverMM,plateK:+inputs.plateK,
       plateThicknessMM:+inputs.plateThicknessMM,plateEmissivity:+inputs.plateEmissivity,plateGapMM:+inputs.plateGapMM,
       statorGapMM:+inputs.statorGapMM,coverGapMM:+inputs.coverGapMM}:{boundary:false,contactHTC:+inputs.contactHTC}),
     rotorField:useMap()&&!!inputs.rotorField,harmonicLimit:useMap()&&!!inputs.rotorField&&!!inputs.harmonicLimit,
     magConductivity:+inputs.magConductivity,sheetMM:+inputs.sheetMM,rotorKh:+inputs.rotorKh,timeStep:+inputs.timeStep,
     coupling:+inputs.coupling,arcEnd:!!inputs.arcEnd,controller:'contour',fluxOffset:useMap()?+inputs.fluxOffset:0})
   const mapped=()=>useMap()&&session.map&&S.matchesPlan(session.map,{x,a,options:{...H.mapOptions(session.map),...options()}})
   const action=(k,title,cls='')=>'<button type="button" '+attr(k)+' class="'+cls+'">'+title+'</button>'
   const select=(k,title,choices,value=inputs[k])=>'<label>'+title+'<select'+attr(k)+'>'+choices.map(([v,name])=>'<option value="'+esc(v)+'" '+
     (String(value)===String(v)?'selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label>'
   function input(k,title,unit,range){
     const [min,max]=range||H.limits[k],value=range&&Object.hasOwn(probe,k)?probe[k]:inputs[k]
     const fixed=!!x.material&&['alpha','brTemp'].includes(k)
     return '<label>'+title+(unit?' · '+unit:'')+'<input type="number" '+attr(k)+' min="'+min+'" max="'+max+'" step="any" required value="'+esc(value)+'"'+(fixed?' disabled':'')+'></label>'
   }
   function draw(){
     const extra=q('advanced')?.open,single=q('single')?.open
     const ints=xs=>xs.map(v=>[v,v])
     host.innerHTML='<section class="th24"><header><h3>'+T('连续转矩与温升','Continuous torque and temperature')+'</h3>'+
       '<span>'+(inputs.cooling==='tenv'?T('自然冷却与法兰散热','Enclosed housing and flange'):T('三节点稳态热路','Three-node steady state'))+'</span></header>'+
       '<p class="th24-notice">'+T('热阻与温度上限是算例假设。请用实际冷却条件、实测温升和磁钢曲线核定。结果为平均温度，不含热点或瞬态。','Thermal resistances and limits are assumptions. Calibrate with cooling data, measured rises and magnet curves. Values are averages and exclude hot spots and transients.')+'</p>'+
       '<div class="th24-grid">'+
       input('ambient',T('环境或冷却液','Ambient or coolant'),'°C')+
       input('coilLimit',T('绕组温度上限','Winding limit'),'°C')+
       input('coreLimit',T('定子铁芯上限','Core limit'),'°C')+
       input('magnetLimit',T('磁钢温度上限','Magnet limit'),'°C')+
       select('cooling',T('散热方式','Cooling'),[['fixed',T('固定热阻','Fixed resistance')],['tenv',T('封闭机壳与法兰','Enclosed case and flange')]])+
       (inputs.cooling==='tenv'?
       input('flangeMM',T('方形法兰边长','Square flange side'),'mm',[gDiameter(),5000])+input('emissivity',T('机壳发射率','Case emissivity'),'', [.02,1])+'</div>'+
       '<p>'+T('水平机壳厚 5 mm，竖直法兰厚 15 mm。按自然对流、辐射与定转子导热估算，不含风扇和水冷。','Horizontal case with a 5 mm wall and 15 mm vertical flange. Natural convection, radiation and conduction without a fan or liquid jacket.')+'</p>':
       input('rWs',T('绕组 → 铁芯','Winding → core'),'K/W')+
       input('rSa',T('铁芯 → 环境','Core → ambient'),'K/W')+
       input('rSr',T('铁芯 ↔ 转子','Core ↔ rotor'),'K/W')+
       input('rRa',T('转子 → 环境','Rotor → ambient'),'K/W')+'</div>'+
       '<p>'+T('减小对环境热阻可模拟加强冷却。四条热阻为整机等效值，不按尺寸自动估计。','Lower resistance to ambient models stronger cooling. Enter whole-machine resistances for the selected geometry.')+'</p>')+
       (useMap()&&inputs.slotField?'<div class="th24-grid">'+select('acMode',T('绕组热源','Winding heat'),[['off',T('仅直流','DC only')],['slot',T('直流与槽内交流','DC and slot AC')]])+
       (inputs.rotorField?'<label class="th24-enable"><input type="checkbox" '+attr('harmonicLimit')+(inputs.harmonicLimit?'checked':'')+'>'+T('计入谐波电压','Include harmonic voltage')+'</label>'+
         input('magConductivity',T('磁钢电导率','Magnet conductivity'),'S/m',[0,1e7])+input('sheetMM',T('转子片厚','Rotor sheet'),'mm',[.01,2])+input('rotorKh',T('磁滞系数','Hysteresis coefficient'),'W/(kg·Hz·T²)',[0,1]):'')+
       input('coupling',T('股间环流系数','Strand coupling'),'', [0,1])+
       input('fluxOffset',T('永磁磁链增量','PM linkage offset'),'mWb',[-500,500])+
       '<label class="th24-enable"><input type="checkbox" '+attr('arcEnd')+(inputs.arcEnd?'checked':'')+'>'+T('半圆端部匝长','Semicircular end turns')+'</label></div>':'')+
       '<div class="th24-grid">'+
       select('source',T('电磁模型','Magnetic model'),[['circuit',T('非线性磁路','Nonlinear circuit')],['fem',T('有限元表 + 热修正','FEM map + thermal correction')]])+
       select('lossMode',T('分项损耗','Loss model'),[['project',T('工程设置','Project settings')],['example',T('演示系数','Demo coefficients')]])+
       input('maxRpm',T('扫描终点','Sweep end'),'r/min')+select('points',T('转速点数','Speed points'),ints([7,13,21,25,37]))+'</div>'+
       (useMap()?'<div class="th24-tools">'+action('load',T('导入磁链表','Load flux map'))+action('forget',T('清除','Clear'))+
         '<input hidden type="file" accept=".json,application/json" '+attr('file')+'><small '+attr('mapInfo')+'></small></div>':'')+
       '<p data-heat="note"></p>'+
       '<details data-heat="advanced"'+(extra?' open':'')+'><summary>'+T('电流、电压、损耗分配与反向场阈值','Current, voltage, loss allocation and reverse field')+'</summary>'+
       '<div class="th24-grid">'+input('phaseLimit',T('相电流上限','Phase limit'),'A RMS')+
       input('bus',T('带载母线','DC link'),'V')+input('reserve',T('电压预留','Voltage reserve'),'%')+
       select('resolution',T('直轴初始分段','Initial d-axis divisions'),ints([16,24,32,48,64]))+
       input('rotorShare',T('杂散损耗入转子比例','Shared heat to rotor'),'%')+
       input('rotorWatts',T('额定速附加转子损耗','Extra rotor loss at rated speed'),'W')+
       input('brTemp',T('输入剩磁参考温度','Input Br temperature'),'°C')+input('alpha',T('剩磁温度系数','Br coefficient'),'%/K')+
       input('fieldLimit',T('反向场上限','Reverse field limit'),'kA/m')+'</div>'+
       '<p>'+T('机械损耗和工程附加损耗按上述比例分配给转子，其余归入定子。额外转子损耗按转速平方缩放。请避免重复计入。','Mechanical and project extra losses are split between rotor and stator. Added rotor loss scales with speed squared. Avoid double counting.')+'</p>'+
       '<p>'+T('反向场限值取工作温度范围内经验证的允许值。填 0 关闭数值门槛。平均反向场无法判断边角局部不可逆退磁。','Enter a reverse-field limit validated over the operating temperatures. Zero disables this threshold. Average field cannot establish resistance to local irreversible demagnetization.')+'</p></details>'+
       '<details data-heat="single"'+(single?' open':'')+'><summary>'+T('指定峰值电流复核','Check a fixed current vector')+'</summary>'+
       '<div class="th24-grid">'+input('rpm',T('复核转速','Probe speed'),'r/min',[0,3e5])+input('id','Id','A',[-2e5,0])+input('iq','Iq','A',[0,2e5])+
       action('test',T('单点复算','Check point'))+'</div><div data-heat="tip"></div>'+
       (inputs.cooling==='tenv'?'<h4>'+T('瞬态温升','Transient temperature rise')+'</h4><p>'+
       T('按上方电流从环境温度启动。停机段按断电静置处理。电流由用户指定，请另查电压和转速限制。','Starts at ambient with the specified currents, followed by optional unpowered cooling at standstill. Check voltage and speed limits separately.')+'</p><div class="th24-grid">'+
       '<label class="th24-enable"><input type="checkbox" '+attr('axial')+(inputs.axial?'checked':'')+'>'+T('轴向热扩散 · 21 节点','Axial heat diffusion · 21 nodes')+'</label>'+
       (inputs.axial?input('impregnation',T('浸渍比例','Impregnation fraction'),'', [0,1])+input('flangeContact',T('法兰接触面积比','Flange contact fraction'),'', [.01,1])+
         '<label class="th24-enable"><input type="checkbox" '+attr('boundary')+(inputs.boundary?'checked':'')+'>'+T('稳态与瞬态共用装配边界','Shared steady and transient boundaries')+'</label>'+
         (inputs.boundary?'<label class="th24-enable"><input type="checkbox" '+attr('rotorNetwork')+(inputs.rotorNetwork?'checked':'')+'>'+T('转子热网络 · 气隙、端腔与轴承','Rotor heat paths · gap, end cavities and bearings')+'</label>'+input('coverMM',T('端盖厚度','End cover thickness'),'mm',[.1,100])+
           input('plateK',T('安装板导热率','Plate conductivity'),'W/(m·K)',[.1,500])+
           input('plateThicknessMM',T('安装板厚度','Plate thickness'),'mm',[.1,300])+
           input('plateEmissivity',T('安装板发射率','Plate emissivity'),'', [0,1])+
           input('statorGapMM',T('定子与壳体等效气层','Stator to frame air layer'),'mm',[0,5])+
           input('coverGapMM',T('端盖与壳体等效气层','Cover to frame air layer'),'mm',[0,5])+
           input('plateGapMM',T('端盖与板等效气层','Cover to plate air layer'),'mm',[0,5])
           :input('contactHTC',T('接触传热系数','Contact conductance'),'W/(m²·K)',[1,1e6])):
       '<label class="th24-enable"><input type="checkbox" '+attr('network11')+(inputs.network11?'checked':'')+'>'+T('十一节点热网络','Eleven-node thermal network')+'</label>')+
       (inputs.highFrequency&&inputs.axial&&inputs.boundary&&useMap()?'<label class="th24-enable"><input type="checkbox" '+attr('thermalOnly')+(inputs.thermalOnly?'checked':'')+'>'+T('温升直接读取有限元损耗','Temperature from FEM losses only')+'</label>':'')+
       input('seconds',T('带载时间','Load duration'),'s',[1,86400])+input('cooldown',T('停机冷却','Cooldown'),'s',[0,86400])+input('timeStep',T('时间步长','Time step'),'s',[1,600])+
       action('cycle',T('计算温升','Run transient'))+action('cycleCSV',T('温升 CSV','Transient CSV'))+'</div><div data-heat="chart26"></div>':'')+'</details>'+
       '<div class="th24-tools">'+action('run',T('计算连续转矩','Run thermal sweep'),'primary')+
       action('cancel',T('取消','Cancel'))+action('csv',T('导出 CSV','Export CSV'))+action('svg',T('导出图表','Export chart'))+
       '<span data-heat="status" role="status"></span></div><div data-heat="results"></div>'+
       '<details><summary>'+T('计算方法与限制','Model and limitations')+'</summary><p>'+
       T('每个转速重搜电流矢量。铜阻随绕组温度更新，磁钢剩磁与定子铁损随磁钢温度迭代。固定温度曲线采用工程温度。降额率按两条电磁转矩曲线比较，负值表示热平衡后转矩增加。空缺点未找到满足约束的工作点或超出模型覆盖范围。',
       'The solver searches current vectors at each speed. Winding resistance follows winding temperature. Remanence and iron loss iterate with magnet temperature. Derating compares the two EM torque curves at each speed. A negative value indicates an increase. Gaps indicate missing data or no feasible point in the search.')+
       '</p><p>'+T('不含逆变器发热、温度依赖的铁损曲线、局部极靴失磁或完整三维传热。转速变化时热阻保持给定值。只有能量平衡和数值收敛，不能替代温升及退磁试验。','The model omits inverter heating, temperature-dependent loss curves, local magnet damage and 3D heat flow. Thermal resistances are fixed across speed. Verify temperature and demagnetization experimentally.')+'</p></details></section>'
     show()
   }
   function update(){
     const ready=mapped()
     if(useMap()){
       q('load').disabled=!!worker;q('forget').disabled=!session.map||!!worker
       q('mapInfo').textContent=ready?T('复用速度页磁链表','Shared flux map')+' · '+session.map.format+' · '+T('叠压系数 ','Stacking factor ')+
         n(session.map.stackingFactor,4)+' · '+(session.map.b2?T('分区磁密','Regional flux'):T('磁路铁损','Circuit loss')):reason('map')
     }
     q('note').textContent=(inputs.graded&&useMap()?T('三级网格磁链修正。热计算采用 L3 估算磁链与 L2 损耗场，未应用速度页双网格约束。','L3 flux projection and L2 loss fields. Thermal analysis does not enforce the dual-mesh voltage constraint.'):inputs.precision&&useMap()?T('L3 直轴校核。温度对磁链采用剩磁一阶导数，分区磁密按剩磁比例估算。','L3 axis check. Thermal feedback uses the Br tangent for linkage and Br scaling for regional flux. '):inputs.adaptive&&useMap()?T('滑移带自适应磁链表，铁损含高频扩散修正。','Sliding band adaptive map with high-frequency diffusion. '):'')+(inputs.timeDomain&&useMap()?T('时域铁损，磁链按剩磁切线近似修正。','Time-domain loss and tangent linkage correction for remanence. '):inputs.spectral&&useMap()?T('多频旋转铁损，含频率外推。','Rotating iron loss by frequency with extrapolation. '):
       inputs.lossMode==='example'?T('演示铁损及机械损耗系数，未经标定。','Synthetic iron and mechanical losses. '):!x.losses?reason('loss'):
       !+x.losses.windageRef&&!+x.losses.frictionTorque?T('工程机械损耗为零，可能低估温升。','Zero mechanical losses may understate temperature rise. '):'')+
       (!x.material?T('采用合成 B-H 和假设的剩磁温度系数。','Synthetic B-H and assumed Br coefficient. '):x.material.alphaRange?
        T('磁钢温度系数范围 ','Magnet coefficient range ')+x.material.alphaRange.join('–')+' °C. ':'')+
       (useMap()?T('固定剩磁下的磁链表叠加磁路温度增量。未经逐温度有限元验证，表内反向场仍由磁路估计。','The fixed-Br map uses circuit temperature increments. This is not a fresh FEM solve at each temperature. Reverse field remains a circuit estimate.'):'')
     q('run').disabled=q('test').disabled=!!worker
     q('cancel').hidden=!worker
     q('csv').disabled=q('svg').disabled=!result
     q('status').textContent=worker?(progress?(progress.phase==='thermal'?T('热平衡','Thermal') :T('固定温度','Reference'))+' · '+progress.done+' / '+progress.total:T('正在启动','Starting')) :
       message==='cancel'?T('已取消','Cancelled'):message==='loaded'?T('磁链表已加载','Map loaded'):message?reason(message):
       result?T('可行转速点 ','Feasible speeds ')+result.info.valid+' / '+result.rows.length:''
     q('tip').innerHTML=summary(tip)
     if(q('chart26')){
       q('chart26').innerHTML=warming(cycle)
       if(cycle?.ok&&cycle.rotorNetwork){
         const z=cycle.rows[cycle.rows.length-1]
         q('chart26').innerHTML+='<p>'+T('末步气隙换热系数 ','Final gap coefficient ')+n(z.gapHTC,2)+' W/(m²·K) · '+T('端腔温度 ','End cavity temperatures ')+n(z.endAirFront,1)+' / '+n(z.endAirRear,1)+' °C · '+T('转子热平衡残差 ','Rotor energy residual ')+n(z.rotorBalanceJ,4)+' J</p>'
       }
       q('cycle').disabled=!!worker
       q('cycleCSV').disabled=!cycle?.ok
     }
   }
   function inspect(){
     if(!result)return
     const p=result.rows[cursor]
     q('speed').value=cursor
     q('chart').innerHTML=graph(result,cursor)
     q('detail').innerHTML='<div class="th24-kpi">'+[
       [T('固定温度','Fixed temperature'),unit(p.reference,'N·m',3)],
       [T('连续电磁转矩','Continuous EM'),unit(p.torque,'N·m',3)],
       [T('电磁转矩降额','EM derating'),unit(p.derating,'%',2)],
       [T('最紧约束','Limiting factor'),status(p)]
     ].map(([k,v])=>'<div><small>'+k+'</small><b>'+v+'</b></div>').join('')+'</div>'+
       (p.ok?summary(p):'')+(p.held?'<details><summary>'+T('保持固定温度曲线原电流时的热平衡','Equilibrium at the original reference currents')+'</summary>'+summary(p.held)+'</details>':'')
   }
   function show(){
     const box=q('results')
     if(!result){box.replaceChildren();update();return}
     const {rows,options:o,info}=result
     box.innerHTML='<div class="th24-pair">'+select('speed',T('查询转速','Probe speed'),rows.map((p,i)=>[i,n(p.rpm)+' r/min']),cursor)+
       '<span>'+T('相电流上限 ','Phase cap ')+unit(result.phase,'A RMS',3)+' · '+T('线电压上限 ','Line limit ')+unit(result.available,'V',2)+
       '<br>'+T('温度限制点 ','Thermal limits ')+info.thermal+' / '+rows.length+' · '+T('采样峰值轴功率 ','Peak sampled shaft power ')+unit(info.maxPower,'W')+'</span></div>'+
       (info.coldVoltage?'<p class="th24-notice">'+info.coldVoltage+T(' 个热平衡点按相同电流、环境温度重算时超压。高转速需另行核对冷态升速路径。',' operating points exceed the voltage limit at ambient with the same currents. Check the cold acceleration path separately.')+'</p>':'')+
       '<div data-heat="chart"></div><div data-heat="detail"></div><details><summary>'+T('逐点降额与温度','Derating and temperatures by speed')+'</summary>'+
       '<div class="th24-scroll"><table><thead><tr>'+['r/min',T('约束','Limit'),T('参考','Ref.')+' N·m',T('连续','Cont.')+' N·m',T('降额','Derating')+' %',
       'A RMS',T('绕组','Coil')+' °C',T('铁芯','Core')+' °C',T('磁钢','PM')+' °C','H · kA/m'].map(t=>'<th>'+t+'</th>').join('')+
       '</tr></thead><tbody>'+rows.map(p=>'<tr>'+[n(p.rpm),status(p),n(p.reference,4),n(p.torque,4),n(p.derating,2),n(p.current,2),n(p.coil),n(p.core),n(p.magnet),n(p.opposing)].map(t=>'<td>'+t+'</td>').join('')+'</tr>').join('')+
       '</tbody></table></div></details>'
     inspect();update()
   }
   function stop(){
     worker?.terminate();worker=null;observer?.disconnect();observer=null;progress=null
   }
   function clear(){
     stop();cycle=null;message='';session.thermalResult=result=null;session.probeResult=tip=null
   }
   function request(){
     for(const t of host.querySelectorAll('input[type="number"]'))if(!t.checkValidity()){
       message='options';const d=t.closest('details');if(d)d.open=true;t.focus();return null
     }
     if(useMap()&&!mapped()){message='map';return null}
     return {x,a,map:useMap()?session.map:null,options:options(),probe:{rpm:+probe.rpm,id:+probe.id,iq:+probe.iq}}
   }
   function run(){
     clear()
     const data=request()
     if(!data){show();return}
     let url
     const fail=()=>{stop();message='worker';show()}
     try{
       const source=root.PMFieldSource+';\nself.onmessage=e=>{try{const result=self.PMIPMThermal.solve(e.data,p=>self.postMessage({progress:p}));self.postMessage({result})}catch(err){self.postMessage({error:true})}}'
       url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}))
       const active=worker=new Worker(url)
       observer=new MutationObserver(()=>{if(!host.isConnected)stop()})
       observer.observe(document.body,{childList:true,subtree:true})
       active.onerror=active.onmessageerror=()=>{if(worker===active)fail()}
       active.onmessage=e=>{
         if(worker!==active)return
         if(!host.isConnected){stop();return}
         if(e.data.progress){progress=e.data.progress;update();return}
         stop()
         if(!e.data.result?.ok){message=e.data.result?.reason||'worker';show();return}
         session.thermalResult=result=e.data.result
         session.probeResult=tip=result.probe
         cursor=session.thermalIndex=Math.min(result.rows.length-1,Math.round(x.rpm*(result.rows.length-1)/result.options.maxRpm))
         show()
       }
       active.postMessage(data);show()
     }catch{fail()}finally{if(url)URL.revokeObjectURL(url)}
   }
   host.addEventListener('input',e=>{
     const k=e.target.dataset.heat
     if(Object.hasOwn(probe,k)){
       stop();cycle=null;probe[k]=e.target.value;session.probeResult=tip=null
       if(result)result.probe=null
       message='';update();return
     }
     if(!Object.hasOwn(inputs,k))return
     clear();inputs[k]=e.target.type==='checkbox'?e.target.checked:e.target.value
     if(k==='cooling'||k==='axial'||k==='boundary'){draw();return}
     if(k==='source'){
       if(useMap()&&session.map)Object.assign(inputs,{graded:false,annular:false,meshGuard:false,precision:false,punch:null,adaptive:false,rotorNetwork:false,highFrequency:false,boundary:false,timeDomain:false,spectral:false},H.mapOptions(session.map))
       draw()
     }else show()
   })
   host.addEventListener('change',async e=>{
     const k=e.target.dataset.heat
     if(k==='speed'&&result){cursor=session.thermalIndex=+q('speed').value;inspect();return}
     if(k!=='file'||worker)return
     const file=e.target.files[0]
     if(!file)return
     e.target.value=''
     let map
     try{if(file.size<=4194304)map=JSON.parse(await file.text())}catch{}
     if(worker||!host.isConnected||!useMap())return
     clear()
     const opt=H.mapOptions(map)
     if(!opt||!S.matchesPlan(map,{x,a,options:opt})){
       session.map=null;session.imported=false;message='map';show();return
     }
     session.map=map;session.imported=true
     Object.assign(inputs,{graded:false,annular:false,meshGuard:false,precision:false,punch:null,adaptive:false,rotorNetwork:false,highFrequency:false,boundary:false,timeDomain:false,spectral:false},opt,{fluxOffset:0},opt.spectral?{lossMode:'sura350'}:{})
     session.speedInputs={...S.defaults(x,a),...session.speedInputs,graded:false,annular:false,meshGuard:false,precision:false,punch:null,adaptive:false,rotorNetwork:false,highFrequency:false,boundary:false,timeDomain:false,spectral:false,...opt,...(opt.spectral?{lossMode:'sura350'}:{})}
     message='loaded';draw()
   })
   host.addEventListener('click',e=>{
     const k=e.target.closest('button')?.dataset.heat
     if(k==='run')run()
     if(k==='cancel'){clear();message='cancel';show()}
     if(k==='load')q('file').click()
     if(k==='forget'){
       clear();session.map=null;session.imported=false;draw()
     }
     if(k==='cycle'){
       const data=request()
       cycle=null
       if(data){
         const stages=[{...data.probe,seconds:+inputs.seconds}]
         if(+inputs.cooldown>0)stages.push({off:true,rpm:0,seconds:+inputs.cooldown})
         cycle=inputs.thermalOnly&&data.options.highFrequency&&data.options.boundary?
           root.PMIPMSource.solve({...data,stages}):H.transient({...data,stages})
       }
       update()
     }
     if(k==='cycleCSV'&&cycle?.ok)saveFile((cycle.boundary?root.PMIPMBoundary:cycle.axial?root.PMIPMAxial:cycle.CNodes?root.PMIPMThermalNetwork:root.PMIPMTransient).csv(cycle),cycle.thermalOnly?'.ipm-temperature-fem.csv':'.ipm-temperature.csv','text/csv;charset=utf-8')
     if(k==='test'){
       message='';const data=request()
       if(data){
         session.probeResult=tip=H.point({...data,...data.probe})
         if(result)result.probe=tip
       }
       update()
     }
     if(result&&k==='csv')saveFile(H.csv(result),'.ipm-thermal.csv','text/csv;charset=utf-8')
     if(result&&k==='svg')saveFile(graph(result),'.ipm-thermal.svg','image/svg+xml;charset=utf-8')
     const idx=e.target.dataset.heatIndex
     if(result&&idx!=null){cursor=session.thermalIndex=+idx;inspect()}
   })
   host.addEventListener('translate-panel',draw)
   draw()
 }
 root.PMIPMThermalView={mount,graph}
 if(typeof module!=='undefined'&&module.exports)module.exports=root.PMIPMThermalView
})(globalThis)
