// SPDX-License-Identifier: GPL-3.0-only
// Standalone SVG (including its labels and colours) can be saved without CSS.
(function(root){
 'use strict'
 const phases=['A','B','C']
 const ink='#173c54',muted='#4f6d81'
 const colors={A:['#1467ab','#d9ebfb'],B:['#b94815','#fde5d6'],C:['#00796a','#cff0e9']}
 const connections={Y:'星形 Y','Δ':'三角形 Δ',independent:'独立相',YY:'双星形 YY'}
 const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
 const icon=(name,n=16)=>root.MWView?.icon(name,n)||''
 const fmt=(v,n=4)=>Number.isFinite(v)?String(Number(v.toFixed(n))):'—'
 const phaseColor=phase=>colors[phase][0]
 const letter=c=>c.sign===1?c.phase:c.phase.toLowerCase()
 const label=(x,y,t,size=13,color=ink,weight=600)=>
   '<text x="'+x+'" y="'+y+'" dy=".34em" fill="'+color+'" font-size="'+size+'" font-weight="'+weight+'" text-anchor="middle">'+esc(t)+'</text>'
 const line=(d,color,thick=2)=>'<path d="'+d+'" stroke="'+color+'" stroke-width="'+thick+'" stroke-linejoin="round" stroke-linecap="round" fill="none"/>'
 const circle=(x,y,r,color,edge='none')=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+color+'" stroke="'+edge+'" stroke-width="1.7"/>'
 const pi=Math.PI,xy=(r,t)=>[fmt(r*Math.sin(t),2),fmt(-r*Math.cos(t),2)]
 function wedge(inner,outer,angle,span,color){
   const a=angle-span/2,b=angle+span/2
   const arc=(r,d,t)=>'A'+r+' '+r+' 0 0 '+d+' '+xy(r,t)
   return '<path d="M'+xy(inner,a)+arc(inner,1,b)+'L'+xy(outer,b)+arc(outer,0,a)+'Z" fill="'+color+'"/>'
 }
 function junction(conn){
   // A1/B1/C1 are phase starts. In delta each phase ends at the
   // beginning of the next phase, including the closing C2/A1 node.
   const delta=conn==='Δ'
   if(!delta&&conn!=='Y'){
     if(conn==='YY')return label(0,-9,'双星形 YY',14)+label(0,11,'仅记录',12,muted)
     if(conn!=='independent')return label(0,-9,'接法',13,muted)+label(0,11,'待指定',16)
     return phases.map((ph,i)=>{
       const y=20*(i-1)
       return label(-29,y,ph+'1')+line('M-15 '+y+'h30',phaseColor(ph),3)+label(29,y,ph+'2')
     }).join('')
   }
   const nodes=[[0,-30],[33,23],[-33,23]]
   const arms=nodes.map((pt,i)=>line('M'+pt+'L'+(delta?nodes[(i+1)%3]:[0,7]),phaseColor(phases[i]),4))
   const labels=delta?['C2·A1','A2·B1','B2·C1']:['A1','B1','C1']
   return arms.join('')+nodes.map(([x,y])=>circle(x,y,4,'#fff',ink)).join('')+
     (delta?label(0,8,'Δ',16):circle(0,7,4,ink))+
     label(0,-44,labels[0],11)+label(28,36,labels[1],11)+label(-28,36,labels[2],11)
 }
 function diagram(l,p){
   const {Q,POLES,LAYERS,PITCH}=l,dual=LAYERS===2
   const axial=p.kind==='axial',outer=!axial&&p.rotor==='outer'
   const location=axial?'轴向 · 单工作面':outer?'外转子':'内转子'
   const name=Q+' 槽 '+POLES+' 极 · '+location+' · '+(dual?'双层':'单层')+' · 跨 '+PITCH+' 槽'
   const conn=Object.hasOwn(connections,p.CONN)?connections[p.CONN]:'接法待定'
   const pitch=2*pi/Q,pole=2*pi/POLES
   let ring=circle(0,0,155,'#f3f7fa','#d9e5ec')+circle(0,0,60,'#fff','#d9e5ec')
   for(let i=0;i<POLES;i++){
     const a=pole*i,r=outer?139:76
     ring+=wedge(r-12,r+12,a,pole*.97,i%2?'#d2e0ec':'#385a76')
     if(pole*r>12)ring+=label(...xy(r,a),i%2?'S':'N',11,i%2?ink:'#fff')
   }
   const bands=outer?[[98,123],[70,96]]:[[93,119],[121,146]]
   function side(ch,idx,theta){
     const [left,right]=dual?bands[idx]:outer?[70,123]:[93,146]
     const r=(left+right)/2,arc=r*pitch,ph=ch.toUpperCase(),pos=ph===ch
     if(!colors[ph])return ''
     const [dark,pale]=colors[ph]
     const fill=pos?dark:pale
     return wedge(left,right,theta,pitch-Math.min(2/r,pitch*.11),fill)+
       (arc>=11?label(...xy(r,theta),ch,Math.min(17,Math.floor(arc*.84)),pos?'white':dark,700):'')
   }
   const interval=Math.max(1,Math.ceil(Q/42))
   for(const s of l.slots){
     const a=pitch*(s.slot-1)
     const number=(s.slot-1)%interval===0&&(s.slot===1||s.slot<=Q-interval+1)
     ring+='<g><title>'+s.slot+' 槽 · '+esc(s.top)+(dual?' / '+esc(s.bottom):'')+'</title>'+
       side(s.top,0,a)+(dual?side(s.bottom,1,a):'')+
       (number?label(...xy(168,a),s.slot,Q>36?11:13,s.slot===1?'#075b52':muted):'')+'</g>'
   }
   const seq=l.sequence.match(/.{1,36}/g)||[]
   const turns=[p.BRANCH&&'每相 '+fmt(p.BRANCH)+' 路',p.NC&&'每线圈 '+fmt(p.NC)+' 匝',p.NT&&'每支路 '+fmt(p.NT)+' 匝'].filter(Boolean).join(' · ')
   const h=445+18*seq.length+(turns?18:0)
   const trial=(!p.M||!p.PITCH||!p.LAYERS)?'试排 · ':''
   return '<svg id="windingDiagram" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+esc(name)+'" viewBox="0 0 370 '+h+'" width="370" height="'+h+'" font-family="Segoe UI,Microsoft YaHei UI,sans-serif">'+
     '<title>'+esc(name)+' · '+conn+'</title><rect width="370" height="'+h+'" rx="12" fill="#f8fafc"/>'+
     label(185,18,name,13)+
     '<g transform="translate(185,202)">'+ring+junction(p.CONN)+'</g>'+
     label(185,391,conn+' · '+(dual?(outer?'外圈上层，内圈下层':'内圈上层，外圈下层'):'单层槽边'),12)+
     label(185,410,'从 1 槽顺时针读 · 大写正向，小写反向'+(dual?'':'，- 为回边'),12,muted,400)+
     '<g font-family="Consolas,monospace">'+seq.map((s,i)=>label(185,431+18*i,s,14)).join('')+'</g>'+
     (turns?label(185,h-32,turns,Math.min(12,332/turns.length),muted):'')+
     label(185,h-14,trial+'kw = '+fmt(l.kw)+' · N/S 仅示磁极交替',11,muted,400)+'</svg>'
 }
 // Unroll the end turns across the seam. Repeated slot numbers to the right
 // of Q carry the return edges of wrapped coils, never additional coils.
 function unroll(l){
   const {Q,LAYERS,PITCH}=l
   const step=34,max=Math.max(Q,...l.coils.map(c=>c.end+(c.end<c.start?Q:0)))
   const x=n=>(n-.5)*step,dx=LAYERS===2?7:0
   // Keep diagonal paths apart even on large spans.
   const rise=Math.max(41,3*PITCH),height=rise+91
   let slots='',turns='',sides=''
   for(let n=1;n<=max;n++){
     slots+='<rect x="'+(n-1)*step+'" y="1" width="'+(step-1)+'" height="'+(height-2)+'" rx="3" fill="'+(n>Q?'#dce5ec':'#f3f7fa')+'"/>'+
       label(x(n),13,1+(n-1)%Q,12,muted)
   }
   function edge(at,ph,sign){
     const color=phaseColor(ph),top=sign>0
     return line('M'+at+' 70V105',color,2.7)+
       line('M'+(at-4)+' '+(top?84:93)+'l4 '+(top?6:-6)+' 4 '+(top?-6:6),color)+
       label(at,118,top?ph:ph.toLowerCase(),14,color,700)
   }
   l.coils.forEach(c=>{
     const a=x(c.start)-dx,b=x(c.end+(c.end<c.start?Q:0))+dx
     const path='M'+a+' 70L'+(a+b)/2+' '+(70-rise)+'L'+b+' 70'
     turns+=line(path,'white',4.5)+line(path,phaseColor(c.phase))
     sides+=edge(a,c.phase,c.sign)+edge(b,c.phase,-c.sign)
   })
   return '<div class="wv-unroll" tabindex="0" role="region" aria-label="绕组展开图，可横向滚动"><svg width="'+max*step+'" height="'+height+'" aria-label="各槽的线圈边与跨距" role="img">'+slots+'<g transform="translate(0,'+(rise-41)+')">'+turns+sides+'</g></svg></div>'+
     '<p>箭头表示各相的参考方向。'+(dx?'左列为上层，右列为下层。':'')+(max>Q?'深灰底为重复槽号，连接跨过末槽的回边。':'')+'交叉处不相连。</p>'
 }
 function branches(l,p){
   const known=!!p.BRANCH&&!!l.branches?.A?.length
   const rows=phases.map(ph=>{
     const groups=known?l.branches[ph]:[l.coils.filter(c=>c.phase===ph)]
     return groups.map((g,j)=>'<div class="wv-path" style="--phase:'+phaseColor(ph)+'"><b>'+ph+' 相'+(groups.length>1?' · '+(j+1):'')+'</b><div>'+
       (known?'<em>'+ph+'1</em>':'')+
       g.map(c=>'<span>'+esc(letter(c))+' '+(c.sign>0?c.start+'→'+c.end:c.end+'→'+c.start)+'</span>').join('')+
       (known?'<em>'+ph+'2</em>':'')+'</div></div>').join('')
   }).join('')
   return rows+'<p>每项按参考电流的去边槽号 → 回边槽号列出。'+(known?'同相各支路并联在同一对端点间，列出一种可行排序。':'支路数未指定，按相列出各线圈。')+'</p>'
 }
 function harmonics(l){
   return '<div class="wv-spectrum">'+l.harmonics.map(({order,kw})=>
     '<div><span>'+esc(order)+' 次</span><i><i style="width:'+fmt(100*Math.min(1,Math.max(0,kw)),2)+'%"></i></i><b>'+fmt(kw)+'</b></div>').join('')+'</div>'+
     '<p>给出各次空间谐波的绕组系数幅值。实际反电势还取决于对应的磁场谐波。</p>'
 }
 function html(l,p={}){
   if(!l?.ok)return ''
   const conn=p.CONN==='Y'?'A2、B2、C2 并为星点，A1、B1、C1 引出。':
     p.CONN==='Δ'?'A1 与 C2、B1 与 A2、C1 与 B2 分别相接，形成三个线端。':
     p.CONN==='independent'?'各相首末端单独引出。':
     p.CONN==='YY'?'双星形仅记录，未划分两套星点或生成端接方案。':'未指定接法，暂不连接各相端点。'
   const facts=[
     ['每极每相槽数 q',fmt(l.q)],['槽电角度',fmt(l.angle,2)+'°'],['每相线圈数',String(l.coils.length/3)],
     ['节距系数 kp',fmt(l.kp)],['分布系数 kd',fmt(l.kd)],['电磁重复单元',fmt(l.periods)],
     ['槽极最小公倍数',fmt(l.cogging)],['可选并联支路',l.parallel.join('、')||'待核实']
   ]
   const part=(id,title,content)=>'<details data-winding-part="'+id+'"><summary>'+title+icon('down')+'</summary>'+content+'</details>'
   return '<section class="card winding-view"><div class="row"><h2>'+icon('pulse',18)+'绕组排布</h2>'+
     '<button type="button" data-act="saveWinding" class="link">'+icon('download')+'导出 SVG</button></div>'+
     '<div class="wv-main">'+diagram(l,p)+'<div class="wv-meta"><div class="wv-kw"><span>基波绕组系数 k<sub>w</sub></span><strong>'+fmt(l.kw)+'</strong></div>'+
     '<dl>'+facts.map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl>'+
     '<div class="wv-legend">'+phases.map(ph=>'<b style="--phase:'+phaseColor(ph)+'">'+ph+' 相</b>').join('')+'</div>'+
     '<p>'+conn+'</p></div></div>'+
     '<p class="wv-note">相序按线圈起始边排列。N、S 仅示磁极交替，不表示实际转子位置。'+(p.kind==='axial'?'图示为单个定子盘，双定子须另核对两面的观察方向和接线。':'')+'</p>'+
     part('slots','线圈展开图',unroll(l))+part('branches','分相线圈与接线',branches(l,p))+part('harmonics','谐波绕组系数',harmonics(l))+'</section>'
 }
 root.MMWindingView={html}
 if(typeof module!=='undefined'&&module.exports)module.exports=root.MMWindingView
})(globalThis)
