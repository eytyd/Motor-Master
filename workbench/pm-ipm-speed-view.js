// SPDX-License-Identifier: GPL-3.0-only
// Temporary nonlinear current-locus study. No field result or shaft rating
// is attached to the editor's operating point.
(function(root){
 'use strict'
 const S=root.PMIPMSpeed||(typeof require==='function'&&require('./pm-ipm-speed.js'))
 const T=(zh,en)=>root.MMI18n?.lang==='zh'?zh:en
 const finite=Number.isFinite
 const n=(v,d=2)=>finite(v)?String(+v.toFixed(d)):'—'
 const label=(r,k,d=2)=>n(r?.[k],d)
 const pct=v=>finite(v)?n(v*100,1)+'%':'—'
 const mark=(v,u,d=2)=>finite(v)?n(v,d)+' '+u:'—'
 const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
 const modes=()=>({
   mtpa:'MTPA',weakening:T('弱磁','Field weakening'),mtpv:'MTPV',minCurrent:T('最小电流','Min. current'),
   flux:T('磁密上限','Flux limit'),voltage:T('电压上限','Voltage limit'),bus:T('母线限流','DC limit'),
   range:T('材料曲线边界','B-H limit'),current:T('电流上限','Phase limit'),speed:T('超出轴限速','Above speed limit'),
   frequency:T('超出基波频率上限','Above frequency limit'),infeasible:T('未找到可行点','No feasible point'),
   balance:T('磁路未收敛','Circuit did not converge'),stall:T('堵转，轴端转矩及效率留空','Stall, no shaft torque or efficiency'),
   partial:T('未计铁损和机械损耗','Iron and mechanical losses omitted'),
   tableFrequency:T('频率超出铁损表','Frequency outside loss table'),
   tableTooth:T('齿部磁密超出铁损表','Tooth flux outside loss table'),
   tableYoke:T('轭部磁密超出铁损表','Yoke flux outside loss table'),
   drag:T('损耗超过转换功率','Losses consume the converted power')
 })
 function mode(p){
   if(!p)return '—'
   const names=modes(),v=names[p.mode]||names.infeasible
   return p.ok?v:p.mode==='infeasible'?v:T('不可行 · ','Unavailable · ')+v
 }
 const names=()=>({
   torque:[T('电磁转矩','EM torque'),'N·m'],shaftTorque:[T('轴端转矩','Shaft torque'),'N·m'],
   converted:[T('转换功率','Converted power'),'W'],shaftPower:[T('轴端功率','Shaft power'),'W'],
   motorPower:[T('电机输入','Motor input'),'W'],busPower:[T('母线功率','DC input'),'W'],
   id:['Id','A'],iq:['Iq','A'],angle:[T('电流超前角','Advance'),'°'],
   current:[T('相电流有效值','Phase RMS'),'A'],voltage:[T('线电压有效值','Line RMS'),'V'],
   margin:[T('电压余量','Headroom'),'V'],busCurrent:[T('母线电流','DC current'),'A'],
   fundamentalV:[T('基波线电压','Fundamental line voltage'),'V'],harmonicV:[T('谐波线电压','Harmonic line voltage'),'V'],
   ironHysteresis:[T('铁心磁滞损耗','Iron hysteresis'),'W'],ironClassical:[T('经典涡流损耗','Classical eddy loss'),'W'],
   ironExcess:[T('附加铁损','Excess iron loss'),'W'],minorClassical:[T('其中短轴涡流损耗','Minor-axis share of eddy loss'),'W'],
   highClassical:[T('其中高次涡流损耗','Higher-order share of eddy loss'),'W'],
   rotorIron:[T('转子铁损','Rotor iron loss'),'W'],magnetLoss:[T('磁钢涡流损耗','Magnet eddy loss'),'W'],
   dcCopper:[T('直流铜耗','DC copper'),'W'],acCopper:[T('交流附加铜耗','AC copper'),'W'],
   skin:[T('集肤损耗','Skin effect'),'W'],proximity:[T('股内邻近损耗','Strand proximity'),'W'],circulating:[T('股间环流估算','Circulating estimate'),'W'],
   copper:[T('总铜耗','Total copper'),'W'],iron:[T('定子铁损','Stator iron loss'),'W'],
   mechanical:[T('机械损耗','Mechanical loss'),'W'],other:[T('其他损耗','Other loss'),'W'],
   motorLoss:[T('电机总损耗','Motor loss'),'W'],driveLoss:[T('逆变器损耗','Drive loss'),'W'],
   efficiency:[T('电机效率','Motor efficiency'),'%'],systemEfficiency:[T('系统效率','System efficiency'),'%'],
   bridgeB:[T('等效磁桥磁密','Equivalent bridge density'),'T'],toothB:[T('齿部磁密','Tooth flux density'),'T'],yokeB:[T('轭部磁密','Yoke flux density'),'T']
 })
 const metrics=['efficiency','systemEfficiency','motorLoss','copper','dcCopper','acCopper','iron','rotorIron','magnetLoss','fundamentalV','harmonicV','ironHysteresis','ironClassical','ironExcess','minorClassical','highClassical','mechanical','driveLoss','shaftPower']
 const series=()=>({
   output:[T('转矩与功率','Torque and power'),['torque','shaftTorque'],['shaftPower','converted']],
   limits:[T('电流与电压','Current and voltage'),['current','busCurrent'],['voltage']],
   dq:[T('交直轴电流与效率','dq currents and efficiency'),['id','iq'],['efficiency','systemEfficiency']],
   loss:[T('损耗与效率','Losses and efficiency'),['copper','iron','mechanical','driveLoss'],['efficiency','systemEfficiency']]
 })
 const color=['#176a70','#cc5b22','#405fba','#865b90']
 const control={mtpa:'#287769',weakening:'#c67719',mtpv:'#435bb6',bus:'#ad4770',flux:'#985723'}
 const val=(p,k)=>!finite(p?.[k])?null:p[k]*(k.endsWith('fficiency')?100:1)
 const f=(x,u)=>u==='%'?n(x,1)+'%':mark(x,u,3)
 function heat(t){
   const ramp=[[235,242,248],[144,201,202],[43,150,148],[22,92,117],[29,51,88]]
   t=Math.max(0,Math.min(1,t))*4
   const i=Math.min(3,Math.floor(t)),a=ramp[i],b=ramp[i+1]
   return 'rgb('+a.map((v,j)=>Math.round(v+(b[j]-v)*(t-i))).join(',')+')'
 }
 function graph(r,view='output',metric='efficiency'){
   const rows=r.rows,loads=r.options.loads,titles=names()
   const [title,up,down]=series()[view],unit=titles[metric][1]
   const L=73,W=666,dx=W/rows.length,X=i=>L+dx*(i+.5),H=625
   const text=(x,y,s,anchor='start',size=12,fill='#253746',weight=400)=>
     '<text x="'+x+'" y="'+y+'" text-anchor="'+anchor+'" font-size="'+size+'" fill="'+fill+'" font-weight="'+weight+'">'+esc(s)+'</text>'
   const box=(x,y,w,h,c,data='',tip='')=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'" '+data+
     (tip?'><title>'+esc(tip)+'</title></rect>':'/>')
   const line=(x,y,x1,y1,c='#d9e2e6',dash='')=>'<path d="M'+x+' '+y+'L'+x1+' '+y1+'" stroke="'+c+'" stroke-width="1" stroke-dasharray="'+(dash||'none')+'"/>'
   const axis=y=>{
     let a='',k=Math.min(6,rows.length-1)
     for(let i=0;i<=k;i++){
       const idx=Math.round(i*(rows.length-1)/k)
       a+=text(X(idx),y,n(rows[idx].rpm,0),'middle')
     }
     return a+text(L-10,y,'r/min','end')
   }
   function panel(y,keys){
     const h=92,unit=titles[keys[0]][1],top=keys[0]==='current'?r.limit:keys[0]==='voltage'?r.available:null
     const values=keys.flatMap(k=>rows.map(p=>val(p,k))).filter(finite)
     const lo=Math.min(...values,0),hi=unit==='%'?100:Math.max(...values,top||0,0)
     const step=(hi-lo||1)/3,Y=v=>y+h-(v-lo)*h/(step*3)
     let a=box(L,y,W,h,'#f8fafb')+text(L-10,y-10,unit,'end',12,'#374b5d',700)
     for(let j=0;j<=3;j++){
       const v=lo+j*step,b=Y(v)
       a+=line(L,b,L+W,b,Math.abs(v)<1e-10?'#a5b6bf':'#dce4e8')+text(L-10,b+4,n(v,Math.abs(v)>=100?0:2),'end')
     }
     if(finite(top))a+=line(L,Y(top),L+W,Y(top),'#a34d25','5 4')
     let left=L
     for(const [j,k] of keys.entries()){
       const name=titles[k][0],c=color[j]
       a+=box(left,y-19,14,3,c)+text(left+19,y-13,name,'start',12,c,600)
       left+=Math.max(128,name.length*7.5+34)
       let d='',next='M'
       for(const [i,p] of rows.entries()){
         const v=val(p,k)
         if(v==null){next='M';continue}
         d+=next+n(X(i),3)+' '+n(Y(v),3)
         next='L'
         a+='<circle cx="'+X(i)+'" cy="'+Y(v)+'" r="2" fill="'+c+'"/>'
       }
       if(d)a+='<path d="'+d+'" stroke="'+c+'" stroke-width="2.15" fill="none" stroke-linejoin="round"/>'
     }
     if(!values.length)a+=text(L+W/2,y+h/2,T('没有可用数据','No available data'),'middle')
     if(r.info.voltageBase>0&&r.info.voltageBase<=r.options.maxRpm){
       const knee=X((rows.length-1)*r.info.voltageBase/r.options.maxRpm)
       a+=line(knee,y,knee,y+h,'#6a6c7c','3 3')
     }
     return a
   }
   let content=box(0,0,764,H,'white')+text(15,18,title,'start',14,'#1f3542',700)+
     text(L+W,18,(r.fieldMap?T('有限元磁链表 · 电磁转矩包络','FEM flux map · EM torque envelope'):T('非线性磁路 · 电磁转矩包络','Nonlinear circuit · EM torque envelope'))+' · '+n(r.options.bus)+' V','end',12)+panel(51,up)+panel(182,down)
   rows.forEach((v,i)=>{
     content+=box(L+i*dx,282,dx-.35,7,v.ok?(control[v.mode]||'#788692'):'#e3e7e9')+
       box(L+i*dx,30,dx,260,'transparent','data-spt="'+i+','+(loads-1)+'"',n(v.rpm,1)+' r/min · '+mode(v)+
         (v.ok?' · '+mark(v.torque,'N·m',3):''))
   })
   content+=axis(306)
   let left=L
   for(const key of [...new Set(rows.filter(p=>p.ok).map(p=>p.mode))]){
     const textValue=modes()[key]||key
     content+=box(left,321,11,7,control[key]||'#788692')+text(left+16,329,textValue)
     left+=Math.max(85,textValue.length*7+33)
   }
   const data=rows.flatMap(p=>p.cells.map(c=>val(c,metric))).filter(finite)
   const lo=data.length?Math.min(...data):0,hi=data.length?Math.max(...data):0
   // More contrast at high efficiencies. The legend uses the same
   // nonlinear color transform and linear physical tick positions.
   const shade=t=>heat(unit==='%'?t*t*t:t)
   const ht=174,dy=ht/loads
   content+=text(15,362,titles[metric][0]+' · '+unit,'start',14,'#1f3542',700)+
     text(L+W,362,T('纵轴为该转速下的电磁转矩占比','Vertical axis · fraction of local peak EM torque'),'end',12)
   for(let j=0;j<loads;j++){
     const y=375+(loads-1-j)*dy
     content+=text(L-9,y+dy/2+4,pct((j+1)/loads),'end',11)
     rows.forEach((v,i)=>{
       const p=v.cells[j],a=val(p,metric),t=a==null?null:hi===lo?.6:(a-lo)/(hi-lo)
       const tip=n(v.rpm,1)+' r/min · '+(p?.ok?mark(p.torque,'N·m',3)+' · '+(a==null?modes()[p.status]||'—':f(a,unit)):mode(p||v))
       content+=box(L+i*dx,y,dx-.55,dy-.65,t==null?'#e3e7e9':shade(t),'data-spt="'+i+','+j+'"',tip)
     })
   }
   content+=axis(568)
   for(let i=0;i<80;i++)content+=box(L+3*i,582,3.2,9,shade(i/79))
   content+=text(L,606,data.length?f(lo,unit):'—')+text(L+240,606,data.length?f(hi,unit):'—','end')
   if(data.length&&unit==='%')content+=text(L+120,606,f((lo+hi)/2,unit),'middle')
   content+=box(L+292,582,13,9,'#e3e7e9')+text(L+310,591,T('无数据或不可行','Unavailable'))
   content+=text(L+W,606,r.lossType==='partial'?T('未计铁损和机械损耗','Iron and drag omitted'):
     r.options.lossMode==='example'?T('合成损耗系数','Synthetic loss coefficients'):r.fieldMap?r.options.fieldLoss?T('有限元分区磁密','FEM regional flux'):T('损耗由磁路估算','Circuit loss estimate'):T('工程损耗参数','Project loss data'),'end')
   return '<svg viewBox="0 0 764 '+H+'" width="764" height="'+H+'" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+esc(title)+'" font-family="Segoe UI, Microsoft YaHei, sans-serif">'+content+
     '<g visibility="hidden" data-spline="" pointer-events="none">'+line(0,30,0,290,'#9baab4')+
     '<rect data-spbox="" x="'+(-dx/2)+'" width="'+dx+'" height="'+dy+'" stroke="#d76d13" stroke-width="2.4" fill="none"/></g></svg>'
 }
 const options=(rows,selected)=>rows.map(([k,v])=>'<option value="'+k+'" '+(String(k)===String(selected)?'selected':'')+'>'+esc(v)+'</option>').join('')
 function mount(host,{x,a,saveFile,session={}}){
   const defaults={...S.defaults(x,a),source:'circuit',radii:4,angles:10,positions:4,stackingFactor:.95,fieldLoss:false,slotField:false,rotorField:false,precision:false,graded:false,annular:false,meshGuard:false,punch:null,adaptive:false,rotorNetwork:false,highFrequency:false,boundary:false,timeDomain:false,spectral:false,harmonicLimit:false,magConductivity:625000,sheetMM:.5,rotorKh:.0168,acMode:'off',arcEnd:false,coupling:1,controller:'contour',fluxOffset:0,
     acWatts:0,acRpm:x.rpm,acRms:a.loaded?Math.hypot(a.loaded.id,a.loaded.iq)/Math.SQRT2:1}
   let fieldMap=session.map??null,imported=!!session.imported,reserveEdited=!!session.reserveEdited
   function share(){
     if(session.map!==fieldMap){
       session.thermalResult=session.probeResult=null
       if(session.thermalInputs&&fieldMap)Object.assign(session.thermalInputs,{
         source:'fem',graded:!!fieldMap.graded,annular:!!fieldMap.annular,precision:!!fieldMap.precision,punch:fieldMap.punch,adaptive:!!fieldMap.adaptive,rotorNetwork:!!fieldMap.adaptive,highFrequency:!!fieldMap.highFrequency,boundary:!!fieldMap.highFrequency,timeDomain:!!fieldMap.timeDomain,axial:!!fieldMap.timeDomain,spectral:!!fieldMap.spectrum,network11:!!fieldMap.spectrum,lossMode:inputs.lossMode,phaseLimit:fieldMap.identity.limit,stackingFactor:fieldMap.stackingFactor,fieldLoss:!!fieldMap.b2,slotField:!!fieldMap.slotEnergy,rotorField:!!fieldMap.ripple,harmonicLimit:!!fieldMap.ripple&&!!inputs.harmonicLimit,magConductivity:+inputs.magConductivity,sheetMM:+inputs.sheetMM,rotorKh:+inputs.rotorKh,acMode:inputs.acMode,coupling:+inputs.coupling,arcEnd:!!inputs.arcEnd,fluxOffset:+inputs.fluxOffset,
         acWatts:+inputs.acWatts,acRms:+inputs.acRms,acRpm:+inputs.acRpm,
         bus:+inputs.bus,reserve:+inputs.reserve
       })
       if(session.thermalInputs&&!fieldMap)Object.assign(session.thermalInputs,{source:'circuit',fieldLoss:false,slotField:false,rotorField:false,precision:false,graded:false,annular:false,meshGuard:false,punch:null,adaptive:false,rotorNetwork:false,highFrequency:false,boundary:false,timeDomain:false,spectral:false,harmonicLimit:false,acMode:'off',fluxOffset:0})
     }
     session.map=fieldMap;session.imported=imported
   }
   const useFEM=()=>inputs.source==='fem'
   const settings=()=>Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,k==='punch'?(useFEM()&&inputs.precision?v:null):['precision','graded','annular','meshGuard','fieldLoss','slotField','rotorField','spectral','timeDomain','highFrequency','adaptive','rotorNetwork','harmonicLimit'].includes(k)?useFEM()&&!!v:
     ['lossMode','source','controller','acMode','arcEnd'].includes(k)?v:k==='fluxOffset'&&!useFEM()?0:+v]))
   const matches=()=>useFEM()&&S.matchesPlan(fieldMap,{x,a,options:settings()})
   let inputs=session.speedInputs={...defaults,phaseLimit:Math.min(1e5,Math.ceil(defaults.phaseLimit*1e4)/1e4),...session.speedInputs},result=null,worker=null,observer=null,runState='ready',done=0
   let view='output',metric='efficiency',rowIndex=0,loadIndex=0
   const q=k=>host.querySelector('[data-speed="'+k+'"]')
   const attr=k=>' data-speed="'+k+'" '
   const select=(key,title,list,value)=>'<label>'+title+'<select'+attr(key)+'>'+options(list,value)+'</select></label>'
   const input=(k,title,min,max)=>'<label>'+title+'<input'+attr(k)+'type="number" min="'+min+'" max="'+max+'" step="any" required value="'+esc(inputs[k])+'"></label>'
   const button=(key,title,cls='')=>'<button type="button" class="'+cls+'"'+attr(key)+'>'+title+'</button>'
   const hint=()=>inputs.annular?T('谐波解析气隙在负直轴附近追加满电流采样。双网格限压时同时检查 L2 和 L3 的可行区间，按 L3 转矩选流。','The harmonic air gap uses extra full-current samples near negative Id. The dual voltage limit checks feasible arcs on both L2 and L3 and maximizes L3 torque.'):inputs.graded?T('在开路和满电流圆五个角度追加 L1、L3 场解，按磁共能修正磁链。双网格限压要求 L2 与 L3 预测均在线电压以内。','Add L1 and L3 solves at open circuit and five current-circle angles. Coenergy corrects the flux map. The optional voltage constraint checks both L2 and L3.') :inputs.precision?T('开路和满负直轴点用 L3 求解，对 L2 磁链表加磁共能修正。钢片扩散逐谐波计算。切边退化仅在 H 倍率大于 1 时启用。','L3 open and negative d-axis solves correct L2 flux via coenergy. Sheet diffusion is evaluated by harmonic. Cut-edge degradation starts above 1× H.'):inputs.adaptive?T('曲边二阶滑移带。按满电流圆磁链斜率和曲率追加场解。铁损考虑高频磁扩散，表外结果仍为外推。','Curved P2 sliding band. Additional FEM samples follow linkage gradients and curvature near the current limit. High-frequency diffusion is included. Losses outside the table are extrapolations.'):inputs.highFrequency?T('由槽内磁场的一、二阶时间差分估算有效频率。弱磁区复核满电流圆与电压边界交点。','Slot field differences estimate the effective frequency. The current circle is checked against the voltage limit.') :inputs.timeDomain?T('采用磁桥局部细化、同材料高场外推和三分量时域铁损。50–2500 Hz 以外为外推。','Refined bridges, high-field extrapolation and time-domain iron loss. The three loss terms extrapolate beyond 50–2500 Hz. ')+(fieldMap?.pm?' ψd₀ = '+n(1e3*fieldMap.values[0][0],4)+' mWb · ∂ψd₀/∂Br = '+n(1e3*fieldMap.pm[0][0],4)+' mWb/T':''):inputs.spectral?T('左右分层，负直轴加密。按齿、轭和转子材料点分解旋转磁场。铁损采用 M350-50A 的 1 T 曲线，50–2500 Hz 外为外推。基波电压约束按需切换至含谐波。','Side-by-side coils and extra points near negative Id. Tooth, yoke and rotor spectra use a 1 T M350-50A fit extrapolated outside 50–2500 Hz. The voltage limit can include harmonics.'):
     inputs.lossMode==='example'?T('使用合成铁损、摩擦及风阻系数。仅供演示。','Synthetic iron, friction and windage coefficients for illustration only.'):
     x.losses?T('铁损和机械损耗来自工程。超出铁损表范围的效率留空。','Project loss settings. Efficiency is blank outside the iron-loss table.'):
     T('工程未设置铁损和机械损耗。轴端功率和效率可能偏高。','The project omits iron and mechanical losses. Shaft output and efficiency may be overstated.')
   function draw(){
     const numberList=v=>v.map(t=>[t,String(t)])
     host.innerHTML='<section class="sp23"><div class="sp23-head"><h3>'+T('转速范围与控制限制','Speed range and drive limits')+'</h3><span>'+
       (useFEM()?T('二级网格 · 叠压系数 ','Level 2 · stacking factor ')+'<span data-speed="pack"></span>':T('非线性磁路初筛','Nonlinear circuit estimate'))+'</span></div>'+
       '<div class="sp23-fields sp23-source">'+
       select('source',T('电磁模型','Field model'),[['circuit',T('磁路初筛','Circuit screening')],['fem',T('自主有限元磁链表','2D FEM flux map')]],inputs.source)+
       (useFEM()?select('radii',T('非零电流半径','Current radii'),numberList([3,4,6]),inputs.radii)+
         select('angles',T('电流角点数','Current angles'),numberList([7,10,13]),inputs.angles)+
         select('positions',T('转子位置数','Rotor positions'),numberList(inputs.rotorField?[8,12]:[4,8,12]),inputs.positions)+
         input('stackingFactor',T('有限元叠压系数','FEM stacking factor'),.9,1)+
         '<label class="th24-enable"><input type="checkbox"'+attr('fieldLoss')+(inputs.fieldLoss?'checked':'')+'>'+
           T('有限元磁密估算铁损','Estimate iron loss from FEM flux density')+'</label>':
         '<p class="sp23-brief">'+T('按非线性磁路估算。弱磁区可能低估电压或高估转矩，可选用有限元磁链表重新搜索。','The circuit can underestimate voltage or overpredict torque in field weakening. Use the FEM map to repeat the search.')+'</p>')+'</div>'+
       (useFEM()?'<div class="sp23-actions sp23-map-tools">'+button('load',T('导入磁链表','Load flux map'))+
         button('save',T('导出磁链表','Save flux map'))+button('forget',T('清除表','Clear map'))+
         '<input type="file" hidden accept=".json,application/json"'+attr('file')+'><small'+attr('mapInfo')+'></small></div>':'')+
       '<div class="sp23-fields">'+
       input('maxRpm',T('最高转速','Max. speed')+' · r/min',1,300000)+input('bus',T('带载母线','DC link')+' · V',.1,3000)+
       input('phaseLimit',T('相电流上限','Phase limit')+' · A RMS',.001,100000)+input('reserve',T('额外电压预留','Voltage reserve')+' · %',0,40)+
       select('points',T('转速点数','Speed points'),numberList([13,21,25,49,81]),inputs.points)+
       select('loads',T('负载档数','Load steps'),numberList([4,6,8,12]),inputs.loads)+
       select('resolution',T('直轴初始分段','Initial d-axis divisions'),numberList([24,40,64,96]),inputs.resolution)+
       select('lossMode',T('分项损耗','Loss model'),[['project',T('工程设置','Project settings')],['example',T('演示系数','Demo coefficients')]],inputs.lossMode)+'</div>'+
       '<div class="sp23-fields">'+
       select('controller',T('弱磁搜索','Field weakening'),[['contour',T('电压与电流交点','Constraint intersections')],['classic',T('原直轴扫描','Original d-axis scan')]],inputs.controller)+
       select('acMode',T('交流附加铜耗','AC winding loss'),[['off',T('不计附加量','DC only')],...(useFEM()?[['slot',T('分层槽内磁场','Layered slot field')]]:[]),['reference',T('外部单点','External point')]],inputs.acMode)+
       '<label class="th24-enable"><input type="checkbox"'+attr('arcEnd')+(inputs.arcEnd?'checked':'')+'>'+T('采用半圆端部匝长','Semicircular end turns')+'</label>'+
       (useFEM()?input('fluxOffset',T('永磁磁链增量','PM linkage offset')+' · mWb',-500,500):'')+
       (inputs.acMode==='slot'?input('coupling',T('股间环流系数','Strand coupling')+' · 0–1',0,1):'')+
       (useFEM()?'<label class="th24-enable"><input type="checkbox"'+attr('rotorField')+(inputs.rotorField?'checked':'')+'>'+T('转子损耗与电压谐波','Rotor losses and voltage harmonics')+'</label>':'')+
       (useFEM()&&inputs.rotorField&&S.publicSheet(x)?'<label class="th24-enable"><input type="checkbox"'+attr('spectral')+(inputs.spectral?'checked':'')+'>'+T('深度弱磁与多频旋转铁损','Deep field weakening and rotating iron loss')+'</label>':'')+
       (useFEM()&&inputs.timeDomain?'<label class="th24-enable"><input type="checkbox"'+attr('highFrequency')+(inputs.highFrequency?'checked':'')+'>'+T('高频线束损耗与弱磁工作点复核','High-frequency bundle loss and weakening check')+'</label>':'')+
       (useFEM()&&inputs.highFrequency?'<label class="th24-enable"><input type="checkbox"'+attr('adaptive')+(inputs.adaptive?'checked':'')+'>'+T('滑移带与自适应弱磁磁链图','Sliding band and adaptive flux map')+'</label>':'')+
       (useFEM()&&inputs.adaptive?'<label class="th24-enable"><input type="checkbox"'+attr('precision')+(inputs.precision?'checked':'')+'>'+T('L3 直轴校核与逐阶高频铁损','L3 d-axis check and harmonic iron loss')+'</label>':'')+
       (useFEM()&&inputs.precision?'<label class="th24-enable"><input type="checkbox"'+attr('graded')+(inputs.graded?'checked':'')+'>'+T('三级气隙网格与电流圆磁链校核','Three air-gap meshes and current-circle checks')+'</label>':'')+
       (useFEM()&&inputs.graded?'<label class="th24-enable"><input type="checkbox"'+attr('annular')+(inputs.annular?'checked':'')+'>'+T('谐波解析滑移带与负直轴加密','Harmonic air gap and negative Id refinement')+'</label>':'')+
       (useFEM()&&inputs.graded?'<label class="th24-enable"><input type="checkbox"'+attr('meshGuard')+(inputs.meshGuard?'checked':'')+'>'+T('同时约束 L2 与 L3 线电压','Constrain both L2 and L3 line voltages')+'</label>':'')+
       (useFEM()&&inputs.precision?'<details><summary>'+T('冲片与切边','Laminations and cut edges')+'</summary><div class="sp23-fields">'+
       [['tip',T('齿尖高 · mm','Tooth tip · mm'),.1,6],['taper',T('槽肩斜角 · °','Shoulder · °'),0,60],['radius',T('槽底圆角 · mm','Bottom fillet · mm'),0,99],['edgeDepth',T('切边影响深度 · mm','Cut depth · mm'),.02,3],['edgeH',T('切边 H 倍率','Edge H multiplier'),1,50]].map(([k,v,l,h])=>'<label>'+v+'<input type="number" required step="any" data-punch="'+k+'" min="'+l+'" max="'+h+'" value="'+esc(inputs.punch[k])+'" '+(a.g.slotShape!=='rect'&&['taper','radius'].includes(k)?'disabled':'')+'></label>').join('')+'</div></details>':'')+
       (useFEM()&&inputs.spectral?'<label class="th24-enable"><input type="checkbox"'+attr('timeDomain')+(inputs.timeDomain?'checked':'')+'>'+T('磁桥加密与时域旋转铁损','Bridge refinement and time-domain iron loss')+'</label>':'')+
       (useFEM()&&inputs.rotorField?
       '<label class="th24-enable"><input type="checkbox"'+attr('harmonicLimit')+(inputs.harmonicLimit?'checked':'')+'>'+T('谐波计入电压约束','Include harmonics in voltage limit')+'</label>'+
       input('magConductivity',T('磁钢电导率','Magnet conductivity')+' · S/m',0,1e7)+input('sheetMM',T('转子片厚','Rotor lamination')+' · mm',.01,2)+input('rotorKh',T('转子磁滞系数','Rotor hysteresis coefficient')+' · W/(kg·Hz·T²)',0,1):'')+
       (inputs.acMode==='reference'?input('acRms',T('标定相电流','Reference phase RMS')+' · A',.001,1e5)+input('acRpm',T('标定转速','Reference speed')+' · rpm',1,3e5)+input('acWatts',T('三相附加铜耗','3-phase excess loss')+' · W',0,1e7):'')+'</div>'+
       (useFEM()&&inputs.rotorField?'<p class="sp23-guide">'+T('按转子材料点计算交变损耗，电压限制可计入同步磁链波动。仅采用正弦电流，未含 PWM。','Tracks rotor material points. The voltage constraint may include synchronous flux ripple. Assumes sinusoidal currents and excludes PWM.')+'</p>':'')+
       (inputs.acMode==='slot'?'<p class="sp23-guide">'+T('按双层绕组与槽绝缘重建磁链表。0 代表理想换位，1 代表同列平行股线不换位。磁链增量仅用于独立标定，默认 0。','Rebuilds the map with two layers and slot insulation. Use 0 for ideal transposition and 1 for untwisted parallel strands. Leave linkage offset at zero unless calibrated.')+'</p>':'')+
       (inputs.acMode==='reference'?'<p class="sp23-guide">'+T('按当前绕组温度下的实测或仿真值标定。附加电阻随转速平方变化。','Use measured or simulated loss at project winding temperature. Excess resistance scales with speed squared.')+'</p>':'')+
       '<p class="sp23-guide"'+attr('limits')+'></p><p class="sp23-guide"'+attr('hint')+'></p>'+
       '<div class="sp23-actions">'+button('run',T('计算转速特性','Run speed sweep'),'primary')+button('cancel',T('取消','Cancel'))+
       button('csv',T('导出 CSV','Export CSV'))+button('svg',T('导出图表','Export chart'))+
       '<span role="status"'+attr('status')+'></span></div>'+
       '<div'+attr('results')+'hidden></div><details class="sp23-notes"><summary>'+T('控制策略和适用范围','Control strategy and scope')+'</summary><p>'+
       T('固定绕组和给定温度下，搜索 Id ≤ 0、Iq ≥ 0 的正向电动工况。转矩曲线取同时满足限流、限压、基波频率及齿轭磁密约束的最大电磁转矩。MTPA 为电流圆上的最大转矩点，弱磁段受电压和电流共同限制。仅当电压边界上的局部转矩最大且电流有余量时标为 MTPV。',
         'The winding and temperatures stay fixed. The search covers forward motoring with Id ≤ 0 and Iq ≥ 0. Peak EM torque is subject to phase and DC current, voltage, frequency and tooth/yoke flux limits. MTPA maximizes torque on the current circle. Field weakening uses both the voltage and current boundaries. MTPV requires a local torque maximum on the voltage boundary with current headroom.')+'</p><p>'+
       T('按各转速下最大电磁转矩的比例求最小电流工作点。纵轴相同的色块可能对应不同转矩。竖虚线标出满电流 MTPA 的理论电压拐点。电流和电压曲线的横虚线标出各自的相电流、线电压上限。母线先限流时，实际拐点可更低。',
         'Part loads minimize current for a fraction of the local maximum EM torque, so equal fractions can represent different torques. The vertical dashed line marks the full-current MTPA voltage knee. Horizontal dashes mark phase-current and line-voltage limits. The DC current limit can intervene earlier.')+'</p><p>'+
       T('输入为相电流有效值，Id、Iq 为相峰值。电压采用线间有效值，额外预留在工程可用电压比例上扣除。电机效率按轴端功率除以电机输入估算，系统效率另计固定逆变器效率。未校核温升、机械强度、退磁及高频附加损耗。最高转速仅为扫描上限。请加密网格复算，并用有限元或试验验证。',
         'The current limit is phase RMS. Id and Iq are phase peaks. The reserve reduces the project’s available line RMS voltage. Motor efficiency uses shaft output divided by motor input. System efficiency includes a fixed inverter efficiency. Thermal limits, mechanical strength, demagnetization and high-frequency losses need separate checks. The sweep end is not a speed rating. Refine the sampling and verify against FEM or measurements.')+'</p></details></section>'
     if(result)show()
     update()
   }
   function update(){
     if(useFEM()){
       q('pack').textContent=inputs.stackingFactor
       const ready=matches(),count=(1+inputs.radii*inputs.angles)*(+inputs.positions+(inputs.slotField?1:0))+(inputs.graded?(inputs.annular?2*(1+root.PMIPMEdge.indices(inputs).length):12):inputs.precision?2:0)*inputs.positions
       q('load').disabled=!!worker
       q('save').disabled=!ready||!!worker
       q('forget').disabled=!fieldMap||!!worker
       q('mapInfo').textContent=(ready?(imported?T('将使用导入的磁链表，请确认数据来源。','Using imported flux data. Verify the source.'):
         T('磁链表可复用。','Flux map ready to reuse.')):(inputs.adaptive?T('至少求解 ','Run at least '):T('需要求解 ','Run '))+count+
         T(' 次磁场，可能需要数分钟。可取消。',' field solves. This can take several minutes and can be cancelled.'))+(ready&&fieldMap.adaptive?' · '+T('电流圆新增角度 ','Extra current angles ')+fieldMap.edge.length+' · '+T('最大修正前差值 ','Max midpoint discrepancy ')+mark(1000*Math.max(0,...fieldMap.edge.map(v=>v.error)),'mWb',4):'')
     }
     q('limits').textContent=T('实际限流取输入、工程和电流密度上限的最小值','Effective phase limit after project and current density caps')+
       ' · '+mark(Math.min(defaults.phaseLimit,+inputs.phaseLimit),'A RMS',3)+'　'+T('可用线电压','Usable line voltage')+' · '+
       mark(x.util/100*(1-(+inputs.reserve)/100)*(+inputs.bus)/Math.SQRT2,'V RMS',2)+
       (x.busLimit?'　'+T('母线限流','DC limit')+' · '+x.busLimit+' A':'')+
       (x.hzLimit?'　'+x.hzLimit+' Hz':'')+(x.speedLimit?'　'+x.speedLimit+' r/min':'')
     q('hint').textContent=(useFEM()?inputs.fieldLoss?
       T('使用有限元平均磁链与分区磁密估算转矩、电压、定子铁损与齿轭磁密上限。','FEM linkage and regional flux density feed torque, voltage, stator iron loss and flux limits. '):
       T('转矩和电压使用周期平均有限元磁链。铁损、齿轭磁密限值仍用磁路估算。','Torque and voltage use period-averaged FEM linkage. Iron loss and tooth/yoke screening still use circuit flux. '):'')+hint()+' '+(!x.material?T('未指定材料，使用合成磁化曲线。','Synthetic B-H curve in use.'):'')
     q('run').disabled=!!worker
     q('cancel').disabled=!worker
     q('csv').disabled=q('svg').disabled=!result
     const state={ready:'',axis:T('直轴细网格','D-axis fine mesh')+' '+done,edge:T('满电流圆加密','Current circle refinement')+' '+done,mapping:T('磁场采样','FEM solves')+' '+done+'/'+((1+inputs.radii*inputs.angles)*inputs.positions),
       mismatch:T('表格或尺寸、材料、绕组、电流上限及采样设置不匹配。','Invalid map or mismatched geometry, materials, winding, current limit or sample counts.'),
       loaded:T('磁链表已加载','Flux map loaded'),running:T('求解中','Solving')+' '+done+'/'+inputs.points,
       stopped:T('已取消','Cancelled'),invalid:T('输入超出范围','Check the input ranges'),
       failed:T('求解失败，请检查材料与参数','Solve failed. Check the material and inputs.'),
       complete:result?T('可行转速点','Feasible speeds')+' '+result.info.valid+'/'+result.rows.length:''}
     q('status').textContent=state[runState]
     q('results').hidden=!result
   }
   function stop(){
     worker?.terminate();worker=null;observer?.disconnect();observer=null
   }
   function run(){
     stop();result=null;done=0
     if(![...host.querySelectorAll('input')].every(t=>t.checkValidity())){
       runState='invalid';update();return
     }
     const options=settings(),reuse=matches()
     let url
     const fail=()=>{stop();runState='failed';update()}
     try{
       const source=root.PMFieldSource+';\nself.onmessage=e=>{try{const result=self.PMIPMSpeed.solve(e.data,p=>self.postMessage({progress:p}));self.postMessage({result})}catch(err){self.postMessage({error:true})}}'
       url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}))
       const active=worker=new Worker(url)
       observer=new MutationObserver(()=>{if(!host.isConnected)stop()})
       observer.observe(document.body,{childList:true,subtree:true})
       active.onerror=()=>{if(worker===active)fail()}
       active.onmessage=e=>{
         if(worker!==active)return
         if(e.data.progress){const p=e.data.progress;done=p.n?p.i+'/'+p.n:p.done;runState=p.phase==='axis'||p.phase==='edge'?p.phase:p.phase==='field'?'mapping':'running';update();return}
         if(!e.data.result?.ok){fail();return}
         stop();result=e.data.result;runState='complete'
         if(result.fieldMap){fieldMap=result.fieldMap;if(!reuse)imported=false;share()}
         rowIndex=Math.min(options.points-1,Math.round((options.points-1)*x.rpm/options.maxRpm))
         loadIndex=options.loads-1
         show();update()
       }
       runState=useFEM()&&!reuse?'mapping':'running';update()
       active.postMessage({x,map:reuse?fieldMap:null,a:{g:a.g,turns:a.turns,inductances:{end:a.inductances.end},kw:a.kw,series:a.series,mlt:a.mlt,mltArc:a.mltArc,R20:a.R20,pitch:a.pitch,resistance:a.resistance,
         control:a.control,wire:a.wire,strands:a.strands,branch:a.branch},options})
     }catch{fail()}finally{if(url)URL.revokeObjectURL(url)}
   }
   function show(){
     const r=result,s=r.info,rows=r.rows,loads=r.options.loads,fields=names()
     const stat=(t,v,h)=>'<div><span>'+t+'</span><b>'+v+'</b><small>'+h+'</small></div>'
     const rpm=v=>mark(v,'r/min',0)
     const title=T('电磁转矩占比','Fraction of peak Te')
     const cells=rows.flatMap(p=>p.cells).filter(c=>c.ok)
     const high=cells.filter(c=>Math.abs(c.bridgeB)>r.bhLimit)
     const warning=r.fieldMap?T('有限元磁链插值不代表逐点复核。请在二维有限元页采用相同峰值电流和 0.95 叠压系数加密转角复查。表中单次场解超出 B-H 曲线的最大铁心面积占比 ',
       'FEM linkage is interpolated. Check the selected currents in 2D FEM at finer angular sampling and 0.95 stacking. Peak iron area beyond B-H in any map solve ').replace('0.95',String(r.fieldMap.stackingFactor))+pct(r.fieldMap.maxIron)+'.':
       T('磁路初筛可能低估弱磁区所需电压。请在二维有限元中用相同 Id、Iq 复核磁链、转矩及电压余量。',
       'The circuit can underestimate voltage during field weakening. Check flux linkage, torque and voltage margin with 2D FEM at the same Id and Iq.')
     const excess=high.length?' '+high.length+'/'+cells.length+T(' 个工况的等效磁桥磁密超过 B-H 表上限 ',' points exceed the bridge B-H table limit of ')+n(r.bhLimit,3)+
       T(' T，采用末点极化延拓。',' T. The model holds polarization at its last tabulated value.'):''
     q('results').innerHTML='<p class="sp23-warning">'+warning+excess+'</p><div class="sp23-kpis">'+
       stat(T('MTPA 电压拐点','MTPA voltage knee'),rpm(s.voltageBase),s.busBase!=null?T('同电流理论限流点','DC at same currents')+' · '+rpm(s.busBase):T('满电流理论值','At full phase current'))+
       stat(T('采样峰值轴功率','Peak sampled output'),mark(s.peakPower,'W',1),rpm(s.peakRpm))+
       stat(T('最高采样电机效率','Best sampled efficiency'),pct(s.peakEfficiency),rpm(s.effRpm)+' · '+mark(s.effTorque,'N·m',2))+'</div>'+
       '<div class="sp23-pair">'+select('view',T('包络曲线','Envelope curves'),Object.entries(series()).map(([k,v])=>[k,v[0]]),view)+
       select('metric',T('负载图谱','Load map'),metrics.map(k=>[k,fields[k][0]]),metric)+'</div>'+
       '<div class="sp23-chart"'+attr('chart')+'></div><div class="sp23-pair">'+
       select('rpm',T('查询转速','Probe speed'),rows.map((p,i)=>[i,rpm(p.rpm)]),rowIndex)+
       select('load',title,Array.from({length:loads},(_,j)=>[j,pct((j+1)/loads)]),loadIndex)+'</div>'+
       '<div'+attr('probe')+'></div><details class="sp23-notes"><summary>'+T('逐点包络数据','Speed envelope table')+'</summary><div class="sp23-scroll"><table><thead><tr>'+
       ['r/min',T('控制区','Control'),'Te · N·m','Id · A','Iq · A','A RMS','V RMS',T('轴端 W','Shaft W'),T('电机效率','Motor η')].map(t=>'<th>'+t+'</th>').join('')+
       '</tr></thead><tbody>'+rows.map(p=>'<tr>'+[n(p.rpm,1),mode(p),label(p,'torque',3),label(p,'id'),label(p,'iq'),label(p,'current'),label(p,'voltage'),label(p,'shaftPower',1),pct(p.efficiency)].map(t=>'<td>'+t+'</td>').join('')+'</tr>').join('')+
       '</tbody></table></div></details>'
     plot()
   }
   // A boundary check at fixed current. It neither changes control nor
   // extrapolates the magnetic table beyond the current limit.
   function marginPanel(r,rpm){
     if(!r.fieldMap?.timeDomain||!r.winding)return ''
     const m=r.fieldMap,poles=a.g.poles,hz=rpm*poles/120,w=2*Math.PI*hz
     const I=Math.SQRT2*r.limit,point=S.interpolator(m)(I,0)
     if(!point?.pm)return ''
     const cu=root.PMIPMCopper.evaluate(r.winding,hz,poles,r.limit,x.temp,point.localB)
     if(!cu)return ''
     const line=Math.sqrt(1.5),offset=(r.options.fluxOffset??0)*.001
     const margin=change=>r.available-line*Math.hypot(I*cu.R,w*(point.psiD+offset+point.pm[0]*x.br*change))
     const emf=line*w*Math.hypot(m.values[0][0]+offset,m.values[0][1])
     const band=[margin(-.01),margin(0),margin(.01)]
     const crosses=Math.min(...band)<=0&&Math.max(...band)>=0
     const item=(a,v,k)=>'<div><dt>'+a+'</dt><dd>'+n(v,4)+' '+k+'</dd></div>'
     const row=r.rows.find(t=>t.rpm===rpm)
     const check=row&&m.highFrequency?'<div data-speed="boundary29"><h4>'+T('满电流边界与线束损耗','Current limit and bundle loss')+'</h4><dl class="sp23-values">'+
       item(T('负直轴剩余磁链','Residual d flux'),point.psiD*1000,'mWb')+
       item(T('电压交点 Iq','Iq at voltage limit'),row.circleIq,'A')+
       (m.precision?item(T('电压变化率','Voltage sensitivity'),row.dTdV,'N·m/V')+item('−1% V',row.lowVTe,'N·m')+item('+1% V',row.highVTe,'N·m'):'')+
       (m.annular&&row.limitMesh?item(T('限压网格等级','Limiting mesh level'),row.limitMesh,'')+item(T('L2 与 L3 电压差','L2 to L3 voltage difference'),row.lineSpread,'V'):'')+
       (m.graded?item('L1 · '+T('线电压','Line voltage'),row.meshV1,'V')+item('L2 · '+T('线电压','Line voltage'),row.meshV2,'V')+item('L3 · '+T('线电压','Line voltage'),row.meshV3,'V')+item(T('双网格电压余量','Dual-mesh voltage margin'),row.meshMargin,'V'):'')+
       item(T('交点转矩','Torque at crossing'),row.circleTe,'N·m')+
       item(T('开路有效频率','Open-field frequency'),row.openHz,'Hz')+
       item(T('增量有效频率','Incremental frequency'),row.incrementHz,'Hz')+
       item(T('线束有效比例','Bundle penetration'),row.penetration,'')+'</dl>'+
       (row.voltageSensitive?'<p class="sp23-warning">'+T('线电压限值变化 ±1% 时，满流交点可能消失或转矩变化超过 5%。','A 1% line voltage change can remove the crossing or change torque by over 5%.')+'</p>':'')+
       (row.brSensitive?'<p class="sp23-warning">'+T('剩磁变化 ±1% 时满流交点可能消失或转矩变化超过 5%。','A 1% change in remanence can remove the crossing or change torque by over 5%.')+'</p>':'')+
       (r.winding.squareFits===false?'<p>'+T('等铜面积方束宽于半槽，渗透深度按等效线束估算，请核查实际排布。','The equal-area square bundle exceeds the half-slot width. Verify the actual winding layout.')+'</p>':'')+'</div>':''
     return check+'<div data-speed="margin"><h4>'+T('开路反电势与弱磁电压裕量','Open-circuit EMF and field-weakening margin')+' · '+n(rpm,1)+' r/min</h4>'+
       '<dl class="sp23-values">'+item(T('开路线间基波','Open-circuit line fundamental'),emf,'V RMS')+
       item('Id',-I,'A')+item('∂ψd/∂Br',point.pm[0]*1000,'mWb/T')+
       item(T('标称裕量','Nominal margin'),band[1],'V')+item(T('剩磁 −1%','Br −1%'),band[0],'V')+item(T('剩磁 +1%','Br +1%'),band[2],'V')+'</dl>'+
       (crosses?'<p class="sp23-warning">'+T('剩磁假设变化会使该点跨过电压上限，请核查实测反电势及热态磁链。','The assumed variation crosses the voltage limit. Verify measured EMF and hot linkage.')+'</p>':'')+
       '<p>'+T('按峰值电流全部用于负直轴、Iq 为零复核。裕量为线电压上限减基波有效值，正值表示尚有余量。±1% 按剩磁切线估算，保持电阻不变。此项独立于所选负载，不改变控制、谐波或热约束。','At peak negative d current with Iq zero, margin is the line limit minus the fundamental RMS. Br variations use the tangent at fixed resistance. This check is independent of selected load and leaves all control settings unchanged.')+'</p></div>'
   }
   function probe(){
     const r=result,row=r.rows[rowIndex],p=row.cells[loadIndex]||row
     q('rpm').value=rowIndex;q('load').value=loadIndex
     const cursor=q('chart').querySelector('[data-spline]')
     cursor.setAttribute('visibility','visible')
     cursor.setAttribute('transform','translate('+(73+(rowIndex+.5)*666/r.rows.length)+' 0)')
     cursor.querySelector('rect').setAttribute('y',375+(r.options.loads-loadIndex-1)*174/r.options.loads)
     const fields=names(),status=modes()[p.status]
     const extrapolated=Math.abs(p.bridgeB)>r.bhLimit?T(' · 磁桥超出 B-H 表',' · Bridge beyond B-H table'):''
     const warning=(p.outsideTable?T(' · 铁损含外推',' · Iron loss extrapolated'):'')+(r.winding?.compressed?T(' · 股线层高不足，需核对排布',' · Tight strand pack, verify layout'):'')
     const header='<p class="sp23-mode"><b>'+mode(p)+warning+'</b>'+(status?' · '+status:'')+extrapolated+'</p>'
     q('probe').innerHTML=header+(!p.ok?'':'<dl class="sp23-values">'+Object.keys(fields).filter(k=>p[k]!==undefined).map(k=>{
       const [name,u]=fields[k]
       return '<div><dt>'+name+'</dt><dd>'+f(val(p,k),u)+'</dd></div>'
     }).join('')+'</dl>')+marginPanel(r,row.rpm)
   }
   function plot(){
     q('chart').innerHTML=graph(result,view,metric);probe()
   }
   host.addEventListener('click',e=>{
     const k=e.target.closest('button')?.dataset.speed
     if(k==='load')q('file').click()
     if(k==='forget'){stop();fieldMap=null;imported=false;share();result=null;runState='ready';draw()}
     if(k==='save'&&matches())saveFile(JSON.stringify(fieldMap)+'\n','.ipm-flux-map.json','application/json;charset=utf-8')
     if(k==='run')run()
     if(k==='cancel'){stop();runState='stopped';update()}
     if(result&&k==='csv')saveFile(result.options.spectral?S.csv(result).replace('outsideTable_W','outsideTable').replaceAll('fem-spatial-rms',result.options.timeDomain?'fem-vector-time':'fem-rotating-spectrum'):S.csv(result),'.ipm-speed.csv','text/csv;charset=utf-8')
     if(result&&k==='svg')saveFile(graph(result,view,metric),'.ipm-speed.svg','image/svg+xml;charset=utf-8')
     const ij=e.target.dataset.spt
     if(result&&ij){[rowIndex,loadIndex]=ij.split(',').map(Number);probe()}
   })
   host.addEventListener('input',e=>{
     const k=e.target.dataset.speed
     const key=e.target.dataset.punch
     if(inputs.precision&&key&&Object.hasOwn(root.PMIPMPunch.defaults,key)){
       inputs.punch={...inputs.punch,[key]:+e.target.value}
       fieldMap=null;imported=false;share();stop();result=null;runState='ready';q('results').replaceChildren();update();return
     }
     if(Object.hasOwn(defaults,k)){
       inputs[k]=e.target.type==='checkbox'?e.target.checked:e.target.value
       if(k==='graded'||k==='annular'){
         if(k==='graded')inputs.annular=inputs.graded
         inputs.meshGuard=inputs.annular;fieldMap=null;imported=false;share();stop();result=null;runState='ready';draw();return
       }
       if(k==='precision'){
         inputs.graded=inputs.annular=inputs.meshGuard=false
         inputs.punch=inputs.precision?{...root.PMIPMPunch.defaults}:null
         if(inputs.precision){
           inputs.controller='contour';inputs.fluxOffset=0
           if(2*a.g.Q/a.g.poles>12)inputs.positions=12
         }
         fieldMap=null;imported=false;share();stop();result=null;runState='ready';draw();return
       }
       if(['adaptive','spectral','timeDomain','highFrequency','rotorField','source'].includes(k)||k==='fieldLoss'&&!inputs.fieldLoss){inputs.graded=inputs.annular=inputs.meshGuard=inputs.precision=false;inputs.punch=null}
       if(k==='adaptive'){
         if(inputs.adaptive){inputs.controller='contour';inputs.fluxOffset=0}
         fieldMap=null;imported=false;share();stop();result=null;runState='ready';draw();return
       }
       if(k==='spectral'||k==='timeDomain'||k==='highFrequency'){
         inputs.adaptive=false
         if(k!=='highFrequency')inputs.highFrequency=false
         else if(inputs.highFrequency)inputs.controller='contour'
         if(k==='spectral')inputs.timeDomain=false
         if(inputs.spectral)Object.assign(inputs,{fieldLoss:true,slotField:true,arcEnd:true,harmonicLimit:false,acMode:'slot',lossMode:'sura350',radii:3,angles:10,positions:2*a.g.Q/a.g.poles>=24?12:8,fluxOffset:0})
         fieldMap=null;imported=false;share();stop();result=null;runState='ready';draw();return
       }
       if(k==='rotorField'){
         inputs.adaptive=inputs.highFrequency=inputs.timeDomain=inputs.spectral=false
         inputs.harmonicLimit=inputs.rotorField
         if(inputs.rotorField){
           inputs.fieldLoss=inputs.slotField=inputs.arcEnd=true;inputs.acMode='slot'
           inputs.positions=Math.max(+inputs.positions,2*a.g.Q/a.g.poles>=24?12:8)
         }
         fieldMap=null;imported=false;share();stop();result=null;runState='ready';draw();return
       }
       if(k==='acMode'&&inputs.acMode==='slot'){inputs.slotField=inputs.fieldLoss=inputs.arcEnd=true}
       if(k==='fieldLoss'&&!inputs.fieldLoss||k==='source'&&!useFEM()){
         inputs.slotField=inputs.rotorField=inputs.adaptive=inputs.highFrequency=inputs.timeDomain=inputs.spectral=inputs.harmonicLimit=false
         if(inputs.acMode==='slot')inputs.acMode='off'
       }
       if(k==='fieldLoss'||k==='stackingFactor'||k==='acMode'&&inputs.slotField&&!fieldMap?.slotEnergy){fieldMap=null;imported=false;share()}
       if(k==='acMode'||k==='fieldLoss'){stop();result=null;runState='ready';draw();return}
       if(k==='reserve')reserveEdited=session.reserveEdited=true
       if(k==='source'){
         if(!reserveEdited)inputs.reserve=useFEM()?4:0
         stop();result=null;runState='ready';draw();return
       }
       stop();runState='ready';result=null;q('results').replaceChildren();update()
     }
   })
   host.addEventListener('change',async e=>{
     if(e.target.dataset.speed==='file'){
       const file=e.target.files[0]
       if(!file||worker)return
       e.target.value=''
       let parsed
       try{if(file.size<=4194304)parsed=JSON.parse(await file.text())}catch{}
       if(!host.isConnected||worker||!useFEM())return
       result=null;fieldMap=null;imported=false
       if(['IPM-FEM-0.25','IPM-FEM-0.26','IPM-FEM-0.27','IPM-FEM-0.28','IPM-FEM-0.29','IPM-FEM-0.30','IPM-FEM-0.31','IPM-FEM-0.32','IPM-FEM-0.33'].includes(parsed?.format)){
         const plan=root.PMIPMThermal.mapOptions(parsed)
         if(plan&&S.matchesPlan(parsed,{x,a,options:plan})){
           Object.assign(inputs,{precision:false,graded:false,annular:false,meshGuard:false,punch:null,adaptive:false,rotorNetwork:false,highFrequency:false,boundary:false,timeDomain:false,spectral:false},plan,{fluxOffset:0},plan.spectral?{lossMode:'sura350'}:{})
           fieldMap=parsed;imported=true;runState='loaded';share();draw();return
         }
       }
       if(S.matchesPlan(parsed,{x,a,options:settings()})){fieldMap=parsed;imported=true;runState='loaded'}
       else runState='mismatch'
       share();update();return
     }
     if(!result)return
     switch(e.target.dataset.speed){
       case 'view':view=e.target.value;plot();break
       case 'metric':metric=e.target.value;plot();break
       case 'rpm':rowIndex=+e.target.value;probe();break
       case 'load':loadIndex=+e.target.value;probe();break
     }
   })
   host.addEventListener('translate-panel',draw)
   draw()
 }
 root.PMIPMSpeedView={mount,graph}
 if(typeof module!=='undefined'&&module.exports)module.exports=root.PMIPMSpeedView
})(globalThis)
