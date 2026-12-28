// SPDX-License-Identifier: GPL-3.0-only
(function(root){
 'use strict'
 const T=(cn,en)=>root.MMI18n?.lang==='zh'?cn:en
 const rad=Math.PI/180
 const f=(v,n=4)=>Number.isFinite(v)?v.toFixed(n):'—'
 const table=(head,rows)=>'<div class="if-table"><table><thead><tr>'+head.map(v=>'<th scope="col">'+v+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map((v,i)=>i?'<td>'+v+'</td>':'<th scope="row">'+v+'</th>').join('')+'</tr>').join('')+'</tbody></table></div>'
 function graph(r){
   const n=r.rows.length,Y=v=>101-76*v/peak,X=j=>75+551*j/n
   const peak=Math.max(...r.rows.flatMap(v=>[Math.abs(v.stress),Math.abs(v.skew)]),1e-9)
   const legend=T('齿槽转矩 · N·m','Cogging torque · N·m')
   let html='<svg role="img" data-if="cog-chart" aria-label="'+legend+'" viewBox="0 0 661 226" style="width:100%;display:block;max-height:365px">'
   for(const v of [-peak,-peak/2,0,peak/2,peak]){
     html+='<path d="M75 '+Y(v)+'H626" stroke="'+(v===0?'var(--teal)':'var(--edge)')+'" stroke-dasharray="5 3"/><text x="68" y="'+(Y(v)+4)+'" fill="currentColor" font-size="12" text-anchor="end">'+f(v,5)+'</text>'
   }
   for(let i=0;i<=4;i++)html+='<text x="'+X(n*i/4)+'" y="210" text-anchor="middle" font-size="12" fill="currentColor">'+f(i*r.period/4/rad,3)+'°</text>'
   for(const [key,color] of [['stress','#217498'],...(r.skew?[['skew','#bd6d03']]:[])]){
     html+='<polyline points="'+[...r.rows,r.rows[0]].map((v,j)=>X(j)+','+Y(v[key])).join(' ')+'" stroke="'+color+'" stroke-width="2" fill="none"/>'
     r.rows.forEach((v,j)=>html+='<circle cx="'+X(j)+'" cy="'+Y(v[key])+'" r="3" fill="'+color+'"><title>'+f(v.local/rad,4)+'° · '+f(v[key],6)+' N·m</title></circle>')
   }
   return html+'</svg><p><b style="color:#217498">'+T('原始截面','Unskewed')+'</b>'+(r.skew?'　<b style="color:#bd6d03">'+T('斜槽估算','Estimated skew')+'</b>':'')+'　·　'+T('相对第一个槽中心的机械角，末点仅闭合波形。','Mechanical angle from slot 1 center. The endpoint only closes the curve.')+'</p>'
 }
 function show(r){
   const h=r.history.at(-1)
   const terms=r.series.terms.slice().sort((a,b)=>b.amplitude-a.amplitude).slice(0,10)
   return '<h3>'+T('齿槽转矩 · 独立空载扫描','Cogging torque · Independent no-load scan')+'</h3>'+
     '<p>'+T('机械周期 ','Period ')+f(r.period/rad,4)+'°　·　'+T('每转周期数 ','Cycles per turn ')+r.order+'　·　'+T('磁轴起始角 ','Magnetic start ')+f(r.align/rad,4)+'°　·　'+T('实际求解 ','Field solves ')+h.solves+'</p>'+
     '<p class="'+(r.converged?'':'if-warn')+'">'+(r.converged?T('角步长满足阈值。','Angular tolerance met.'):r.tolerance===0?T('按指定上限扫描。','Fixed angular resolution.'):T('尚未确认角步长收敛，请提高位置数上限。','Angular convergence unconfirmed. Increase the position limit.'))+T('仍需单独比较不同网格。',' Check mesh density separately.')+'</p>'+
     table([T('截面','Section'),T('采样峰峰值','Sampled range'),T('插值峰峰值','Interpolated range'),T('基波反电势保留率','Fundamental EMF retained')],
       [[T('未斜槽','Unskewed'),f(h.rawPP,6)+' N·m',f(r.pp,6)+' N·m','100%'],...(r.skew?[[T('斜槽 ','Skew ')+f(r.skew/rad,3)+'°','—',f(r.skewPP,6)+' N·m',f(100*r.skewEMF,3)+'%']]:[])])+
     '<p>'+T('按基波反电势允许衰减 ','Allowed fundamental EMF loss ')+f(r.recommended.lossPct,2)+'%　·　'+T('建议斜槽角 ','Suggested skew ')+f(r.recommended.angle/rad,4)+'°　·　'+T('预计峰峰值 ','Estimated range ')+f(r.recommended.pp,6)+' N·m　·　'+T('基波保留 ','EMF retained ')+f(100*r.recommended.emf,3)+'%</p>'+
     (r.comparison?'<p>'+T('粗网格插值峰峰值 ','Coarse interpolated range ')+f(r.comparison.pp,6)+' N·m　·　'+T('同点数网格变化 ','Mesh change at equal sampling ')+(r.comparison.change==null?'—':f(r.comparison.change,3)+'%')+'</p>':'')+
     (r.openings?'<h3 data-if="slot-search">'+T('槽口宽度初选','Slot opening study')+'</h3>'+
       table([T('槽口 · mm','Width · mm'),T('点数','Steps'),T('角度收敛','Converged'),T('未斜槽峰峰值','Unskewed range'),T('设定斜槽后','At specified skew')],r.openings.rows.map(v=>[f(v.opening,4),v.n,v.converged?'✓':'—',f(v.pp,6),f(v.skewPP,6)]))+
       '<p>'+T('未斜槽峰峰值最低的宽度 ','Lowest unskewed range at ')+f(r.openings.best.opening,4)+' mm'+(r.openings.change==null?'':' · '+f(r.openings.change,2)+'%')+T('。图和斜槽建议仍基于原槽口。请另查带载转矩、嵌线与网格收敛，方案未修改。','. The plot and skew suggestion use the original opening. Check loaded torque, wire insertion and convergence separately. The project is unchanged.')+'</p>':'')+
     graph(r)+'<p>'+T('按槽极最小公倍数求齿槽周期，利用镜像对称只解半周期。斜槽按沿轴向均匀错开叠加，忽略端部和轴向磁通，不能代替三维验证。','The slot/pole LCM sets the period. Mirror symmetry reduces the solves to half a cycle. Uniform axial skew ignores end fields and axial flux. Validate in 3D.')+'</p>'+
     '<h3>'+T('角度加密与三种转矩算法','Angular refinement and three torque estimators')+'</h3>'+
     table([T('位置','Steps'),T('场解数','Solves'),T('应力','Stress'),T('双圆周','Two rings'),T('虚功','Virtual work'),T('对称端点残差','End residual'),T('变化','Change')],r.history.map(v=>[v.n,v.solves,f(v.rawPP,6),f(v.ringPP,6),f(v.virtualPP,6),f(v.endpoint,6),v.change==null?'—':f(v.change,3)+'%']))+
     '<p>'+T('单位为 N·m。先比较同一截面的采样峰峰值，收敛判断另用八倍插值后的峰峰值和波形均方根差。对称端点残差是强制端点为零之前的最大绝对转矩。','All torques in N·m. The table compares sampled ranges. Convergence checks the range and RMS waveform difference after 8× interpolation. End residual is the largest absolute end torque before applying symmetry.')+'</p>'+
     '<h3>'+T('机械空间谐波','Mechanical harmonics')+'</h3>'+
     table([T('每转阶次','Order per turn'),T('电角阶次','Electrical order'),T('正弦系数 · N·m','Sine term · N·m'),T('幅值 · N·m','Amplitude · N·m')],terms.map(v=>[v.order,f(v.k*r.electrical,2),f(v.sine,6),f(v.amplitude,6)]))
 }
 function split(s){
   if(!s)return ''
   return '<details data-if="split"><summary>'+T('齿槽转矩与带载变化量','Cogging and load-induced change')+'</summary>'+
     '<p>'+T('每齿槽周期 ','Samples per cogging period ')+f(s.samplesPerTooth,2)+T(' 点。带载变化量是同角度下带载转矩减零电流转矩，包含电流引起的局部饱和。两分量峰峰值不能直接相加。','. The difference at fixed angles includes load-induced saturation. The two ranges are not additive.')+'</p>'+
     (s.samplesPerTooth<8?'<p class="if-warn">'+T('齿槽周期采样不足，建议使用专项扫描。','Sparse cogging samples. Use the dedicated scan.')+'</p>':'')+
     table([T('分量','Component'),T('峰峰值 · N·m','Range · N·m'),T('去均值 RMS','AC RMS')],[[T('带载','Loaded'),f(s.loadedPP,6),f(s.loadRMS,6)],[T('空载','Open circuit'),f(s.openPP,6),f(s.openRMS,6)],[T('变化量','Difference'),f(s.currentPP,6),f(s.currentRMS,6)]])+
     table([T('电角阶次','Electrical order'),T('齿槽允许阶','Cogging order'),T('带载幅值','Loaded'),T('空载幅值','Open'),T('变化量幅值','Difference')],s.harmonic.map(t=>[f(t.order,2),t.allowed?'✓':'—',f(t.load.amp,6),f(t.open.amp,6),f(t.current.amp,6)]))+'</details>'
 }
 function csv(s){
   const head=['local_mech_deg','magnetic_mech_deg','stress_Nm','raw_stress_Nm','two_ring_Nm','virtual_Nm','skew_Nm','mirrored','residual','skew_mech_deg','stacking_factor','level','steps','fundamental_order','interpolated_pp_Nm','skew_pp_Nm','skew_emf_factor','angular_tolerance_pct','angular_converged','loss_limit_pct','suggested_skew_deg','estimated_pp_Nm','estimated_emf_factor','coarse_pp_Nm','mesh_delta_pct','best_opening_mm','best_opening_unskewed_pp_Nm',...(s.openings?.rows??[]).flatMap((v,i)=>['width_mm','steps','converged','pp_Nm','skew_pp_Nm'].map(k=>'option_'+i+'_'+k))]
   return [head,...s.rows.map(v=>[v.local/rad,v.angle/rad,v.stress,v.rawStress,v.ring,v.virtual,v.skew,+v.reflected,v.residual,s.skew/rad,s.stackingFactor,s.level,s.series.positions,s.order,s.pp,s.skewPP,s.skewEMF,s.tolerance,+s.converged,s.recommended.lossPct,s.recommended.angle/rad,s.recommended.pp,s.recommended.emf,s.comparison?.pp,s.comparison?.change,s.openings?.best.opening,s.openings?.best.pp,...(s.openings?.rows??[]).flatMap(v=>[v.opening,v.n,+v.converged,v.pp,v.skewPP])])].map(row=>row.join(',')).join('\r\n')+'\r\n'
 }
 root.PMIPMCogView={csv,split,show}
})(globalThis)
