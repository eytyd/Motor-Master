// SPDX-License-Identifier: GPL-3.0-only
// Post-process the physical FEM mesh. Coordinates are mm, A_z is Wb/m,
// B is curl A, constant on each P1 triangle and affine inside each P2
// parent triangle. Never average gradients across a material interface.
(function(root){
 'use strict'
 const colours=['#172d60','#22559c','#1888c3','#11b3be','#52cc96','#b3dc6f','#f9db5c','#ffa039','#e55227','#a81738']
 const materials=['#f0f6f8','#efbe78','#e8dacf','#f0f6f8','#d0dce2','#d0dce2','#d0dce2','#d0dce2','#a3c7d6','#a4d5c6','#ccd2e6','#f0f6f8','#f0f6f8']
 const names=['气隙及极间|Air / interpole','磁钢|Magnet','绕组|Winding','槽口及槽楔|Slot mouth / wedge','齿肩|Tooth tip','齿身|Tooth','定子轭|Stator yoke','转子轭|Rotor yoke','外磁桥|Outer bridge','中柱|Center post','极靴|Pole shoe','内端磁障|Inner barrier','外端磁障|Outer barrier']
 const pal=colours.map(s=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16)))
 const bins=180,N=48,clamp=(x,a,b)=>Math.min(Math.max(x,a),b)
 const fix=v=>+v.toFixed(4)
 function colour(i){
   const z=i*(pal.length-1)/bins,k=Math.min(pal.length-2,Math.floor(z))
   return '#'+pal[k].map((a,j)=>Math.round(a+(pal[k+1][j]-a)*(z-k)).toString(16).padStart(2,'0')).join('')
 }
 const row=(x,y)=>fix(x)+','+fix(y)
 const path=(d,attr)=>d?'<path '+attr+' d="'+d+'"/>':''
 const stroke=(d,c,w,o=1)=>path(d,'fill="none" stroke="'+c+'" stroke-width="'+w+'" stroke-opacity="'+o+'" stroke-linecap="round" vector-effect="non-scaling-stroke"')
 // A straight-sided six-node element is stored as four display cells.
 // Recover its quadratic polynomial in barycentric coordinates u (B),
 // v (C) to evaluate both field components, including at the probe.
 function quadratic(tri,az){
   if(tri.length%12)return
   const a=new Float64Array(5*tri.length/12)
   for(let i=0,k=0;i<tri.length;i+=12,k+=5){
     const A=tri[i],B=tri[i+4],C=tri[i+8],D=tri[i+1],E=tri[i+5],F=tri[i+2]
     if(tri[i+3]!==D||tri[i+6]!==F||tri[i+7]!==E||tri[i+9]!==D||tri[i+10]!==E||tri[i+11]!==F)return
     const b=az[B]-az[A],c=az[C]-az[A],d=az[D]-az[A],f=az[F]-az[A]
     a[k]=4*d-b;a[k+1]=4*f-c
     a[k+2]=b-a[k];a[k+3]=c-a[k+1];a[k+4]=4*(az[E]-az[A]-d-f)
   }
   return a
 }
 // Uniform subdivision keeps the two traces of a shared P2 edge identical.
 // Reuse one local triangular lattice rather than refining the solution mesh.
 function subdivisions(n){
   const points=[],cells=[]
   for(let j=0;j<=n;j++)for(let i=0;i<=n-j;i++){
     const u=i/n,v=j/n,w=1-u-v,k=points.length
     points.push([u,v,w,w*(2*w-1),u*(2*u-1),v*(2*v-1),4*u*w,4*u*v,4*v*w])
     if(i+j<n)cells.push(k,k+1,k+n+1-j)
     if(i+j<n-1)cells.push(k+1,k+n+2-j,k+n+1-j)
   }
   return {points,cells}
 }
 const refinement=subdivisions(4)
 // Half-open intervals assign a line through a vertex to just one side.
 function contours(m,count,centers){
   const {x,y,az,tri,low,high,p2}=m
   if(!(high>low)||!Number.isInteger(count)||count<1||count>128)return ''
   const step=(high-low)/count
   let d='',X=x,Y=y,V=az,parent=0
   const fixed=(i,j)=>m.rim?.has(Math.min(i,j)*az.length+Math.max(i,j))
   function onRim(i,j){
     if(!p2)return fixed(i,j)
     const [u,v,w]=refinement.points[i],[s,t,r]=refinement.points[j]
     const A=tri[parent],B=tri[parent+4],C=tri[parent+8]
     const D=tri[parent+1],E=tri[parent+5],F=tri[parent+2]
     return !u&&!s&&fixed(A,F)&&fixed(F,C)||!v&&!t&&fixed(A,D)&&fixed(D,B)||!w&&!r&&fixed(B,E)&&fixed(E,C)
   }
   function segment(a,b,c){
     if(V[a]>V[b])[a,b]=[b,a]
     if(V[b]>V[c])[b,c]=[c,b]
     if(V[a]>V[b])[a,b]=[b,a]
     if(V[a]===V[c])return
     const first=Math.max(0,Math.floor((V[a]-low)/step+.5))
     for(let j=first;j<count;j++){
       let h=low+(j+.5)*step
       if(m.rim?.size&&Math.abs(h)<=2*Number.EPSILON*(high-low))h=0
       if(h>V[c])break
       if(h<=V[a])continue
       // Keep physical zero crossings. Avoid repainting a prescribed
       // zero-potential perimeter as a separate flux line.
       if(h===0&&V[b]===0&&V[c]===0&&onRim(b,c))continue
       const i=h<=V[b]?a:b,k=i===a?b:c
       const u=(h-V[a])/(V[c]-V[a]),v=(h-V[i])/(V[k]-V[i])
       const px=X[a]+u*(X[c]-X[a]),py=Y[a]+u*(Y[c]-Y[a])
       const qx=X[i]+v*(X[k]-X[i]),qy=Y[i]+v*(Y[k]-Y[i])
       const p=row(px,py),q=row(qx,qy)
       if(p!==q){
         d+='M'+p+'L'+q
         if(centers)centers.push((px+qx)/2,(py+qy)/2)
       }
     }
   }
   if(!p2){
     for(let i=0;i<tri.length;i+=3)segment(tri[i],tri[i+1],tri[i+2])
     return d
   }
   const {points,cells}=refinement
   X=new Float64Array(points.length);Y=new Float64Array(points.length);V=new Float64Array(points.length)
   for(let i=0;i<tri.length;i+=12){
     const A=tri[i],B=tri[i+4],C=tri[i+8],D=tri[i+1],E=tri[i+5],F=tri[i+2]
     // The P2 Bernstein control values bound the polynomial even where a
     // curved edge has a maximum beyond both endpoints and its midpoint.
     const a=az[A],b=az[B],c=az[C],ab=2*az[D]-(a+b)/2,bc=2*az[E]-(b+c)/2,ca=2*az[F]-(c+a)/2
     const first=Math.max(0,Math.floor((Math.min(a,b,c,ab,bc,ca)-low)/step+.5))
     if(first>=count||low+(first+.5)*step>Math.max(a,b,c,ab,bc,ca)+2*Number.EPSILON*(high-low))continue
     parent=i
     for(let t=0;t<points.length;t++){
       const [u,v,w,aa,bb,cc,dd,ee,ff]=points[t]
       X[t]=w*x[A]+u*x[B]+v*x[C];Y[t]=w*y[A]+u*y[B]+v*y[C]
       V[t]=aa*a+bb*b+cc*c+dd*az[D]+ee*az[E]+ff*az[F]
     }
     for(let t=0;t<cells.length;t+=3)segment(cells[t],cells[t+1],cells[t+2])
   }
   return d
 }
 function prepare(map){
   const {xy,az,tri,b,region}=map||{},nn=az?.length,ne=b?.length
   if(!nn||!ne||2*nn!==xy?.length||3*ne!==tri?.length||ne!==region?.length||nn>1e6||ne>1e6)return null
   let R=0,peak=0,low=Infinity,high=-Infinity
   for(let i=0;i<nn;i++){
     R=Math.max(R,Math.hypot(xy[2*i],xy[2*i+1]))
     low=Math.min(low,az[i]);high=Math.max(high,az[i])
   }
   if(!(R>0)||!Number.isFinite(R)||!Number.isFinite(high-low))return null
   const x=new Float64Array(nn),y=new Float64Array(nn),pair=[]
   const scale=472/R
   for(let i=0;i<nn;i++){
     x[i]=500+xy[2*i]*scale;y[i]=500-xy[2*i+1]*scale
     pair.push(row(x[i],y[i]))
   }
   const table=Array.from({length:N*N},()=>[])
   const bucket=v=>clamp(Math.floor(v*N/1000),0,N-1)
   const edge=new Map()
   let borders='',mesh=''
   function side(i,j,r){
     const u=Math.min(i,j)*nn+Math.max(i,j)
     const prev=edge.get(u)
     if(prev===undefined)edge.set(u,r)
     else{
       const line='M'+pair[i]+'L'+pair[j]
       if(prev!==r)borders+=line
       else mesh+=line
       edge.delete(u)
     }
   }
   for(let e=0;e<ne;e++){
     const i=tri[3*e],j=tri[3*e+1],k=tri[3*e+2]
     if(pair[i]==null||pair[j]==null||pair[k]==null||!Number.isInteger(region[e])||!materials[region[e]]||!Number.isFinite(b[e])||b[e]<0)return null
     const left=bucket(Math.min(x[i],x[j],x[k])),right=bucket(Math.max(x[i],x[j],x[k]))
     const top=bucket(Math.min(y[i],y[j],y[k])),bottom=bucket(Math.max(y[i],y[j],y[k]))
     for(let u=top;u<=bottom;u++)for(let v=left;v<=right;v++)table[u*N+v].push(e)
     const r=region[e]>=11?0:region[e]>=4?4:region[e]===3?0:region[e]
     side(i,j,r);side(j,k,r);side(k,i,r)
     if(b[e]>b[peak])peak=e
   }
   const rim=new Set()
   for(const key of edge.keys()){
     const i=Math.floor(key/nn),j=key%nn
     borders+='M'+pair[i]+'L'+pair[j]
     if(az[i]===0&&az[j]===0)rim.add(key)
   }
   const limit=Math.max(.25,Math.ceil(b[peak]*4)/4),p2=quadratic(tri,az)
   const magnets=[]
   if(Array.isArray(map.magnets))for(const bar of map.magnets){
     if(!Array.isArray(bar)||bar.length!==4||!bar.every(Number.isFinite))continue
     const [cx,cy,mx,my]=bar
     if(Math.hypot(cx,cy)<=R&&Math.abs(Math.hypot(mx,my)-1)<1e-6)magnets.push([500+scale*cx,500-scale*cy,mx,-my])
   }
   function fills(heat=true){
     const d=Array(heat?bins+1:materials.length).fill('')
     for(let e=0;e<ne;e++){
       const j=e*3
       const idx=heat?Math.round(b[e]/limit*bins):region[e]
       d[idx]+='M'+pair[tri[j]]+'L'+pair[tri[j+1]]+' '+pair[tri[j+2]]+'Z'
     }
     return '<g shape-rendering="crispEdges">'+d.map((t,i)=>path(t,'fill="'+(heat?colour(i):materials[i])+'"')).join('')+'</g>'
   }
   function local(e,px,py){
     const k=p2?12*(e>>2):3*e,i=tri[k],j=tri[k+(p2?4:1)],l=tri[k+(p2?8:2)]
     const ax=x[j]-x[i],ay=y[j]-y[i],cx=x[l]-x[i],cy=y[l]-y[i]
     const det=ax*cy-ay*cx,u=((px-x[i])*cy-(py-y[i])*cx)/det,v=(ax*(py-y[i])-ay*(px-x[i]))/det
     let du=az[j]-az[i],dv=az[l]-az[i],value=az[i]+u*du+v*dv
     if(p2){
       const t=5*(e>>2),uu=p2[t+2],vv=p2[t+3],uv=p2[t+4]
       value=az[i]+u*(p2[t]+u*uu+v*uv)+v*(p2[t+1]+v*vv)
       du=p2[t]+2*u*uu+v*uv;dv=p2[t+1]+2*v*vv+u*uv
     }
     // The screen y axis points down. Return B in physical Cartesian axes.
     const s=-1000*scale/det,bx=s*(ax*dv-cx*du),by=s*(cy*du-ay*dv)
     return {e,region:region[e],b:p2?Math.hypot(bx,by):b[e],az:value,bx,by}
   }
   function sample(px,py){
     if(!(px>=0&&px<=1000&&py>=0&&py<=1000))return
     for(const e of table[bucket(py)*N+bucket(px)]){
       const i=tri[e*3],j=tri[e*3+1],k=tri[e*3+2]
       const ax=x[j]-x[i],ay=y[j]-y[i],bx=x[k]-x[i],by=y[k]-y[i]
       const det=ax*by-ay*bx,u=((px-x[i])*by-(py-y[i])*bx)/det,v=(ax*(py-y[i])-ay*(px-x[i]))/det
       if(u>=-1e-9&&v>=-1e-9&&u+v<=1+1e-9)return local(e,px,py)
     }
   }
   function center(e){
     const i=tri[3*e],j=tri[3*e+1],k=tri[3*e+2]
     return [(x[i]+x[j]+x[k])/3,(y[i]+y[j]+y[k])/3]
   }
   return {x,y,az,b,region,tri,low,high,peak,limit,mesh,borders,rim,fills,center,sample,p2,scale,magnets}
 }
 // Arrows are annotations only. B is sampled independently from curl A
 // on the contour. Its sign never depends on a triangle's drawing order.
 function arrows(m,centers,showPM,showB,zoom=1,cx=500,cy=500){
   const pm=showPM?m.magnets:[]
   let gold='',white=''
   for(const [x,y,u,v] of pm){
     const s=1/Math.sqrt(zoom)
     const at=(a,b)=>row(x+s*(a*u-b*v),y+s*(a*v+b*u))
     gold+='M'+at(12,0)+'L'+at(1,7)+' '+at(1,3)+' '+at(-11,3)+' '+at(-11,-3)+' '+at(1,-3)+' '+at(1,-7)+'Z'
   }
   if(showB){
     // Choose one nearby line segment per grid centre in the visible area.
     // The spacing stays legible under zoom. Rebuild at 1x for SVG export.
     const pitch=78/zoom,half=500/zoom,sites=new Map()
     for(let i=0;i<centers.length;i+=2){
       const x=centers[i],y=centers[i+1]
       if(Math.abs(x-cx)>half||Math.abs(y-cy)>half)continue
       const u=Math.round((x-500)/pitch),v=Math.round((y-500)/pitch)
       const d=(x-500-u*pitch)**2+(y-500-v*pitch)**2,key=u*512+v
       if(d<(.36*pitch)**2&&d<(sites.get(key)?.d??Infinity))sites.set(key,{x,y,d})
     }
     for(const {x,y} of sites.values()){
       if(pm.some(([a,b])=>(a-x)**2+(b-y)**2<24**2/zoom))continue
       const f=m.sample(x,y)
       if(!f||f.b<.02)continue
       const s=1/(zoom*Math.hypot(f.bx,f.by)),u=f.bx*s,v=-f.by*s
       const at=(a,b)=>row(x+a*u-b*v,y+a*v+b*u)
       white+='M'+at(8,0)+'L'+at(-6,6)+' '+at(-3,0)+' '+at(-6,-6)+'Z'
     }
   }
   const pen=' stroke="#081e34" stroke-width="1.35" stroke-linejoin="round" vector-effect="non-scaling-stroke"'
   return path(white,'fill="#fff"'+pen)+path(gold,'fill="#ffcb22"'+pen)
 }
 function mount(host,map,{zh=false,saveFile,order=1,regionNames=names}={}){
   const T=(a,b)=>zh?a:b
   const m=prepare(map)
   host.replaceChildren()
   if(!m){host.textContent=T('未获取有效的磁场网格。','No valid field mesh.');return}
   const q=k=>host.querySelector('[data-flux-'+k+']')
   const btn=(k,v,label=v)=>'<button type="button" data-flux-'+k+' title="'+label+'" aria-label="'+label+'">'+v+'</button>'
   const title=T('二维磁密与磁力线','Flux density and field lines')
   const toggle=(k,v,on)=>'<button type="button" data-flux-'+k+' aria-pressed="'+on+'">'+v+'</button>'
   const reg=i=>regionNames[i].split('|')[zh?0:1]
   const tick=i=>(m.limit*i/4).toFixed(2)
   const gradient='linear-gradient(to right,'+colours.join(',')+')'
   const guide=T('滚轮缩放，拖动平移。点击或用方向键取样。','Wheel to zoom, drag to pan. Click or use arrow keys to probe.')
   const hasPM=m.magnets.length>0
   const keyPM=T('黄色箭头表示磁钢充磁方向。','Gold arrows show magnetization. ')
   const keyB=T('白色箭头表示局部磁密 B 的方向，带载时包含电枢反应。','White arrows show the local direction of B, including armature reaction under load.')
   const notes=m.p2?T('云图和峰值取自子三角形中心。探针在点击位置对二阶磁矢势求导。磁力线按二阶插值加密。','Colors and peaks use subtriangle centers. The probe evaluates the local gradient and the lines use refined quadratic interpolation. '):T('云图颜色表示单元磁密幅值。','Density colors show element |B|. ')
   host.innerHTML='<div class="pm-flux16">'+
     '<div class="flux-heading"><strong>'+title+'</strong><span>'+m.b.length.toLocaleString(zh?'zh-CN':'en-US')+(order===2?T(' 显示图元',' display cells'):T(' 单元',' elements'))+'</span>'+
       (saveFile?btn('save',T('截面 SVG','Full SVG')):'')+'</div>'+
     '<div class="flux-tools">'+toggle('heat',T('磁密云图','Density'),true)+toggle('lines',T('磁力线','Field lines'),true)+toggle('mesh',T('网格','Mesh'),false)+
       toggle('flow',T('磁场方向','B direction'),hasPM)+(hasPM?toggle('pm',T('充磁方向','Magnetization'),true):'')+
       '<label>'+T('等值线级数','Levels')+'<select data-flux-count>'+[6,10,16,24,32].map(c=>'<option'+(c===(hasPM?16:10)?' selected':'')+'>'+c+'</option>').join('')+'</select></label></div>'+
     '<div class="flux-body"><div data-flux-board tabindex="0" role="group" aria-label="'+title+'. '+guide+'">'+
       '<svg data-flux-svg aria-label="'+title+'" role="img" viewBox="0 0 1000 1000">'+
       '<g data-flux-face></g><g data-flux-wire></g><g data-flux-bounds>'+stroke(m.borders,'#11283c',.85,.92)+'</g><g data-flux-curves></g><g data-flux-arrows></g>'+
       '<circle data-flux-marker cx="0" cy="0" r="0" fill="none" stroke="#fff" stroke-width="2.2" vector-effect="non-scaling-stroke" />'+
       '<circle data-flux-dot cx="0" cy="0" r="0" fill="#152534" stroke="#152534" stroke-width=".7" vector-effect="non-scaling-stroke" /></svg></div>'+
     '<div class="flux-stats"><div data-flux-scale><strong>|B| · T</strong><div class="flux-gradient" style="background:'+gradient+'"></div>'+
       '<div class="flux-ticks">'+[0,1,2,3,4].map(i=>'<span>'+tick(i)+'</span>').join('')+'</div></div>'+
       '<div class="flux-zoom">'+btn('minus','−',T('缩小','Zoom out'))+'<span data-flux-factor></span>'+btn('plus','+',T('放大','Zoom in'))+btn('fit',T('复位','Fit'))+'</div>'+
       '<div class="flux-head">'+(m.p2?T('采样峰值','Sample peak'):T('全域峰值','Peak |B|'))+'<b>'+m.b[m.peak].toFixed(4)+' T</b></div>'+
       btn('peak',T('定位峰值','Locate peak'))+
       '<div class="flux-point"><strong>'+(m.p2?T('二阶场取样','Quadratic field probe'):T('单元取样','Element probe'))+'</strong><div data-flux-read aria-live="polite"></div></div>'+
       '<p data-flux-interval></p><p>'+guide+'</p></div></div>'+
     '<p class="flux-notes" data-flux-key></p><p class="flux-notes">'+notes+T('磁力线为磁矢势 A<sub>z</sub> 的等值线。峰值可能受尖角及网格影响。','Field lines follow contours of the magnetic vector potential A<sub>z</sub>. Local peaks depend on corners and mesh resolution.')+'</p></div>'
   const board=q('board'),svg=q('svg'),options={heat:true,lines:true,mesh:false,flow:hasPM,pm:hasPM},centers=[]
   let zoom=1,cx=500,cy=500,drag=null,probe=m.center(m.peak)
   function fill(){
     q('face').innerHTML=m.fills(options.heat)
     q('scale').hidden=!options.heat
   }
   function directions(){
     const flow=options.lines&&options.flow
     q('arrows').innerHTML=arrows(m,centers,options.pm,flow,zoom,cx,cy)
     q('key').hidden=!options.pm&&!flow
     q('key').textContent=(options.pm?keyPM:'')+(flow?keyB:'')
   }
   function curves(){
     centers.length=0
     const d=options.lines?contours(m,+q('count').value,centers):''
     q('curves').innerHTML=stroke(d,'#fff',2.1,.67)+stroke(d,'#091a30',1.08,.95)
     q('flow').disabled=!options.lines
     directions()
     q('count').disabled=!options.lines
     q('interval').hidden=!options.lines
     q('interval').innerHTML='ΔA<sub>z</sub>　'+((m.high-m.low)*1000/(+q('count').value)).toPrecision(4)+' mWb/m'
   }
   function wire(){
     q('wire').innerHTML=options.mesh?stroke(m.mesh,'#112437',.45,.48):''
   }
   for(const [key,paint] of Object.entries({heat:fill,lines:curves,mesh:wire,flow:directions,pm:directions})){
     const button=q(key)
     if(!button)continue
     button.onclick=()=>{
       options[key]=!options[key]
       button.setAttribute('aria-pressed',options[key])
       paint()
     }
   }
   q('count').onchange=curves
   function inspect(){
     const [px,py]=probe,o=m.sample(px,py)
     const r=1000/zoom/(board.clientWidth||465)
     for(const [key,s] of [['marker',4.2],['dot',2.8]]){
       const circle=q(key)
       circle.setAttribute('cx',px);circle.setAttribute('cy',py)
       circle.setAttribute('r',o?s*r:0)
     }
     const component=(k,v)=>'<span>B<sub>'+k+'</sub>　'+v.toFixed(4)+' T</span>'
     q('read').innerHTML=o?'<span>'+reg(o.region)+' · #'+(o.e+1)+'</span><b>|B|　'+o.b.toFixed(4)+' T</b>'+component('x',o.bx)+component('y',o.by)+'<span>A<sub>z</sub>　'+(1000*o.az).toFixed(4)+' mWb/m</span>':T('求解域外','Outside domain')
   }
   function move(){
     const h=500/zoom
     cx=clamp(cx,h,1000-h);cy=clamp(cy,h,1000-h)
     svg.setAttribute('viewBox',[cx-h,cy-h,2*h,2*h].join(' '))
     q('factor').textContent=zoom.toFixed(1)+'×'
     q('minus').disabled=zoom===1;q('plus').disabled=zoom===20
     inspect();directions()
   }
   function change(f,x=cx,y=cy){
     const z=clamp(zoom*f,1,20)
     cx=x+(cx-x)*zoom/z;cy=y+(cy-y)*zoom/z
     zoom=z;move()
   }
   q('plus').onclick=()=>change(1.5)
   q('minus').onclick=()=>change(1/1.5)
   q('fit').onclick=()=>{zoom=1;cx=cy=500;probe=m.center(m.peak);move()}
   q('peak').onclick=()=>{zoom=6;probe=m.center(m.peak);[cx,cy]=probe;move()}
   function pointer(e){
     const box=svg.getBoundingClientRect()
     return [cx+((e.clientX-box.left)/box.width-.5)*1000/zoom,cy+((e.clientY-box.top)/box.height-.5)*1000/zoom]
   }
   board.onwheel=e=>{
     if(e.ctrlKey||!e.deltaY)return
     if(zoom===1&&e.deltaY>0||zoom===20&&e.deltaY<0)return
     e.preventDefault();change(e.deltaY<0?1.2:1/1.2,...pointer(e))
   }
   board.onpointerdown=e=>{
     if(drag||e.button!==0)return
     board.focus({preventScroll:true})
     board.setPointerCapture(e.pointerId)
     drag={x:e.clientX,y:e.clientY,cx,cy,id:e.pointerId,pan:false}
   }
   board.onpointermove=e=>{
     if(drag?.id!==e.pointerId)return
     const dx=e.clientX-drag.x,dy=e.clientY-drag.y
     if(Math.hypot(dx,dy)>3)drag.pan=true
     if(!drag.pan)return
     const k=1000/zoom/svg.getBoundingClientRect().width
     cx=drag.cx-dx*k;cy=drag.cy-dy*k;move()
   }
   board.onpointerup=e=>{
     if(drag?.id!==e.pointerId)return
     if(!drag.pan){probe=pointer(e);inspect()}
     drag=null
   }
   board.onpointercancel=board.onlostpointercapture=()=>{drag=null}
   board.onkeydown=e=>{
     const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
     if(d){
       const h=500/zoom,k=(e.shiftKey?12:2)/zoom
       probe=[clamp(probe[0]+d[0]*k,cx-h,cx+h),clamp(probe[1]+d[1]*k,cy-h,cy+h)]
       inspect()
     }else if(e.key==='+'||e.key==='=')change(1.5)
     else if(e.key==='-')change(1/1.5)
     else if(e.key==='Home')q('fit').click()
     else return
     e.preventDefault()
   }
   if(saveFile)q('save').onclick=()=>{
     const palette=colours.map((v,i)=>'<stop offset="'+i/(colours.length-1)+'" stop-color="'+v+'"/>').join('')
     const legend='<defs><linearGradient id="flux-scale">'+palette+'</linearGradient></defs>'+
       '<rect x="100" y="1004" width="800" height="18" rx="2" fill="url(#flux-scale)"/>'+
       [0,1,2,3,4].map(i=>'<text x="'+(100+200*i)+'" y="1050" text-anchor="middle">'+tick(i)+' T</text>').join('')
     const top=options.heat?1080:1000,keys=[options.pm&&keyPM,options.lines&&options.flow&&keyB].filter(Boolean)
     const height=top+(keys.length?keys.length*24+12:0)
     const labels=keys.map((s,i)=>'<text x="500" y="'+(top+18+24*i)+'" text-anchor="middle" font-size="17">'+s+'</text>').join('')
     const vector='<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="'+height+'" viewBox="0 0 1000 '+height+'" role="img" aria-label="'+title+'"><title>'+title+'</title>'+
       '<rect width="100%" height="100%" fill="white"/>'+['face','wire','bounds','curves'].map(k=>q(k).innerHTML).join('')+
       '<desc>'+q('key').textContent+'</desc>'+arrows(m,centers,options.pm,options.lines&&options.flow)+
       '<g fill="#172a3d" font-family="Segoe UI, sans-serif" font-size="21">'+(options.heat?legend:'')+labels+'</g></svg>'
     saveFile(vector,T(' · 磁场分布.svg',' · Flux map.svg'),'image/svg+xml;charset=utf-8')
   }
   fill();curves();move()
   return {
     // Locate a displayed subtriangle, which need not coincide with the
     // integration-point maximum reported by the solver.
     locate(region){
       let j=-1
       for(let i=0;i<m.b.length;i++)if(m.region[i]===region&&(j<0||m.b[i]>m.b[j]))j=i
       if(j<0)return false
       zoom=8;probe=m.center(j);[cx,cy]=probe;move()
       return true
     },
     destroy(){host.replaceChildren()}
   }
 }
 const api={mount,prepare,contours,arrows}
 root.PMFieldPlot=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
