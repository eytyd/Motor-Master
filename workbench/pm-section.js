// SPDX-License-Identifier: GPL-3.0-only
// Radial surface-PM section. SVG coordinates are millimetres. There are no
// fragment IDs or external styles, so several sections can share a document.
(function(root){
 'use strict'
 const pi=Math.PI,ink='#173c54',steel='#bfd4df',backIron='#25495f'
 const north='#2066a8',south='#079888',copper='#e88b45'
 const n=x=>Number(x.toPrecision(11))
 const xy=(x,y)=>n(x)+' '+n(y)
 const path=(d,fill)=>'<path d="'+d+'" fill="'+fill+'"/>'
 const line=(d,color,w)=>'<path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="'+n(w)+'" stroke-linejoin="round"/>'
 const circle=(r,color)=>'<circle r="'+n(r)+'" fill="'+color+'"/>'
 const rim=(r,color,w)=>'<circle r="'+n(r)+'" fill="none" stroke="'+color+'" stroke-width="'+n(w)+'"/>'
 const part=(name,s)=>'<g data-part="'+name+'">'+s+'</g>'
 const rotate=(angle,s)=>'<g transform="rotate('+n(angle)+')">'+s+'</g>'
 const positive=x=>Number.isFinite(x)&&x>0
 const buried=g=>g?.structure==='flat'||g?.structure==='vee'
 const validPoles=count=>Number.isInteger(count)&&count>=2&&count<=720&&count%2===0

 // One arc is at most a semicircle, even for a full-coverage two-pole rotor.
 function sector(a,b,half){
   const sin=Math.sin(half),cos=Math.cos(half)
   const edge=(r,side)=>xy(side*r*sin,-r*cos)
   const arc=(r,side)=>'A'+xy(r,r)+' 0 0 '+(side>0?1:0)+' '+edge(r,side)
   return 'M'+edge(b,-1)+arc(b,1)+'L'+edge(a,1)+arc(a,-1)+'Z'
 }

 // Section hatching is cut analytically at both circles, including the bore.
 function hatch(inner,outer,pitch,stroke,angle){
   if(outer<=inner+stroke)return ''
   let d=''
   const count=Math.floor(outer/pitch)
   for(let i=-count;i<=count;i++){
     const y=i*pitch,x=Math.sqrt(Math.max(0,outer*outer-y*y))
     const cut=Math.sqrt(Math.max(0,inner*inner-y*y))
     d+='M'+xy(-x,y)
     if(cut)d+='H'+n(-cut)+'M'+xy(cut,y)
     d+='H'+n(x)
   }
   return rotate(angle,line(d,'#f8fbfd',stroke))
 }

 function centre(outer,r,shaft,hole,t){
   // The web or support occupies only the unmodelled space between the
   // shaft and the active iron. No mounting holes or housing are inferred.
   let support=''
   if(r>shaft){
     const span=r-shaft,w=Math.min(t,span/6)
     support=circle(r,outer?'#e8eff3':'#dce6ed')
     if(outer){
       const rib=path(sector(shaft+span*.13,r-span*.10,pi/21),'#c2d2dc')
       for(let j=0;j<6;j++)support+=rotate(60*j,rib)
       support+=rim(r-span*.05,'#c2d2dc',span*.10)+rim(shaft+span*.065,'#c2d2dc',span*.13)
     }else{
       support+=hatch(shaft+w,r-w,Math.max(t*5,r/16),w*.65,-45)
     }
     support+=rim(r-w/2,'#688799',w)
   }
   const edge=Math.min(t,(shaft-hole)/5)
   let axle=circle(shaft,'#7895a8')+hatch(hole+edge,shaft-edge,Math.max(t*4,shaft/9),edge*.62,45)+
     rim(shaft-edge/2,ink,edge)
   if(hole)axle+=circle(hole,'#fff')+rim(hole+edge/2,ink,edge)
   return part(outer?'support':'hub',support)+part('shaft',axle)
 }

 function poles(count,arc,a,b,t){
   const h=pi*arc/count
   const edge=Math.min(t,(b-a)*.13,a*h*.13)
   const outline=path(sector(a,b,h),ink)
   const face=sector(a+edge,b-edge,h-edge/a)
   let s=''
   for(let i=0;i<count;i++){
     const fill=path(face,i%2?south:north)
     s+=rotate(i*360/count,outline+fill)
   }
   return part('magnets',s)
 }

 // Work in the local (tangent, outward) frame of one buried pole.
 // C is the angular extreme nearest the neighbouring pole and B is the
 // radially outermost corner. Their separation normal to the bar is t.
 // Solving |B| = r keeps the specified bridge even for a steep V.
 function pocket(g){
   const {rotor,bore,gap,magnet:t,shaft,hollow=0,poles,arc,bridge=1.2,web=1.2,vAngle=120}=g
   const vee=g.structure==='vee'
   if(rotor!=='inner')return '一字形和 V 形内埋磁钢仅支持内转子。'
   if(!validPoles(poles))return '内埋式总极数须为 2 至 720 的偶数。'
   if(![bore,gap,t,shaft].every(positive)||!Number.isFinite(hollow)||hollow<0||hollow>=shaft)
     return '请核对定子内径、气隙、磁钢厚度、轴径与轴孔。'
   if(!positive(bridge))return '外磁桥厚度须大于零。'
   if(!positive(arc)||arc>=1)return '内埋磁钢的极弧系数须大于 0 且小于 1，相邻极之间须留出铁心。'
   if(vee&&(!positive(vAngle)||vAngle>=180))return 'V 形夹角须大于 0° 且小于 180°。'
   if(vee&&!positive(web))return 'V 形两片磁钢之间的中间磁桥宽度须大于零。'
   const r=bore/2-gap-bridge
   if(r<=shaft/2+t)return '轴与外磁桥之间的径向空间不足，请减小轴径、磁桥厚度或磁钢厚度。'
   const h=pi*arc/poles,beta=vee?(180-vAngle)*pi/360:0
   if(h+beta>=pi/2)return 'V 形磁钢超出极弧包络，请增大夹角或减小极弧系数。'
   const u=Math.cos(beta),v=Math.sin(beta)
   const distance=Math.sqrt(r*r-(t*Math.sin(h+beta))**2)-t*Math.cos(h+beta)
   const x=distance*Math.sin(h),y=distance*Math.cos(h)
   if(!positive(x)||!positive(y))return '请核对磁钢的尺寸和极弧范围。'
   if(!vee){
     if(y<=shaft/2)return '一字形磁钢与轴干涉，请减小极弧系数、轴径或磁钢厚度。'
     return [[-x,y],[x,y],[x,y+t],[-x,y+t]]
   }
   const length=(x-t*v-web/2)/u
   if(!positive(length))return '中间磁桥与磁钢厚度占满了 V 形极宽，请减小中间磁桥宽度、增大夹角或极弧系数。'
   const low=y-length*v
   // Project the centre onto the short edge AD. A corner-only check
   // misses cases where the shaft touches the middle of this edge.
   const p=Math.max(0,Math.min(t,(low+t*u)*u-web/2*v))
   if(low<=0||Math.hypot(web/2+p*v,low+(t-p)*u)<=shaft/2)
     return 'V 形磁钢内端与轴干涉，请增大夹角或减小极弧系数、轴径。'
   return [[web/2+t*v,low],[x,y],[x-t*v,y+t*u],[web/2,low+t*u]]
 }
 // Return one half-pole in tangent/radial coordinates. All shaped ends
 // are carved inside the original envelope, so the original structural
 // clearances remain conservative. Add exact bridge/post extrema to the
 // polygon, independent of the FEM chord refinement.
 function endFace(P,Q,length,sign,u,v,t,slope,R,level){
   if(!length)return []
   const d=R*(1+Math.sin(slope))/Math.cos(slope)
   if(length-t*Math.tan(slope)<=1e-9||length-d<=1e-9||t-d*Math.cos(slope)<=1e-9)return null
   const pt=(s,y)=>[P[0]+sign*u*s-v*y,P[1]+sign*v*s+u*y]
   const edge=[P,pt(length-t*Math.tan(slope),0)]
   if(!R)return [...edge,pt(length,t),Q]
   const add=a=>edge.push(pt(length-d+R*Math.cos(a),t-R+R*Math.sin(a)))
   const [cx,cy]=pt(length-d,t-R)
   const extrema=[Math.atan2(v,-sign*u),Math.atan2(cy*u-cx*v,sign*(cx*u+cy*v))]
   const bounds=[-slope,...extrema.filter(x=>x> -slope+1e-7&&x<pi/2-1e-7).sort((a,b)=>a-b),pi/2]
   add(-slope)
   for(let i=1;i<bounds.length;i++){
     const start=bounds[i-1],delta=bounds[i]-start
     if(delta<1e-9)continue
     const count=Math.max(1,Math.ceil(delta*level*6/pi))
     for(let j=1;j<=count;j++)add(start+delta*j/count)
   }
   return [...edge,Q]
 }
 const airArea=profile=>Math.abs(profile.reduce((s,[x,y],i)=>{
   const [u,v]=profile[(i+1)%profile.length]
   return s+x*v-y*u
 },0))/2
 function fillPocket(g,slot,level){
   const {barrierInner:a=0,barrierOuter:b=0,barrierShift:s=0,barrierAngle:angle=0,barrierRadius:radius=0}=g
   if(![a,b,s].every(Number.isFinite)||a<0||b<0)
     return '请检查 V 形内端、外端磁障长度与磁钢偏移量。'
   if(s>b||s< -a)return '磁钢偏移超出磁槽。向外偏移不能超过外端磁障，向内不能超过内端磁障。'
   if(!Number.isFinite(angle)||angle<0||angle>60||!Number.isFinite(radius)||radius<0||radius>30)
     return '请检查磁障端壁斜角和圆角半径。'
   if((angle||radius)&&!a&&!b)return '请先设置内端或外端磁障长度。'
   const [A,C,B,D]=slot,dx=C[0]-A[0],dy=C[1]-A[1],w=Math.hypot(dx,dy)
   const inner=a+s,outer=b-s
   if(!(w-inner-outer>1e-8))return '两端磁障占满磁槽，请缩短磁障或增大磁极覆盖率。'
   const move=(p,l)=>l?[p[0]+dx*l/w,p[1]+dy*l/w]:p
   const bar=!inner&&!outer?slot:[move(A,inner),move(C,-outer),move(B,-outer),move(D,inner)]
   const [L,H,J,K]=bar,shaped=!!(angle||radius)
   const args=[dx/w,dy/w,g.magnet,angle*pi/180,radius,level]
   const airInner=shaped?endFace(L,K,inner,-1,...args):inner?[L,A,D,K]:[]
   const airOuter=shaped?endFace(H,J,outer,1,...args):outer?[H,C,B,J]:[]
   if(!airInner||!airOuter)return '斜壁或圆角超出磁障，请增大磁障长度或减小斜角和半径。'
   const outerPoint=airOuter.reduce((p,q)=>Math.hypot(...q)>Math.hypot(...p)?q:p,J)
   const innerPoint=airInner.reduce((p,q)=>q[0]<p[0]?q:p,K)
   const minBridge=g.bore/2-g.gap-Math.hypot(...outerPoint),minWeb=2*innerPoint[0]
   // Exact area reduction on a non-empty end: one triangular wedge,
   // plus tangent triangle minus sector at the filleted corner.
   const alpha=angle*pi/180
   const removed=.5*g.magnet**2*Math.tan(alpha)+radius**2*((1+Math.sin(alpha))/Math.cos(alpha)-(pi/2+alpha)/2)
   const airLength=inner+outer-(Number(inner>0)+Number(outer>0))*removed/g.magnet
   return {slot,bar,inner,outer,airInner,airOuter,outerPoint,innerPoint,minBridge,minWeb,shaped,airLength,
     innerArea:shaped?airArea(airInner):inner*g.magnet,outerArea:shaped?airArea(airOuter):outer*g.magnet}
 }
 // A second V uses the same pole angle, tilt and thickness. Translating
 // D along the d-axis by (t+gap)/cos(beta) gives that exact normal gap.
 // The inner width then follows from the shared angular limit on C.
 function inserts(g,level=10){
   const slot=pocket(g)
   if(typeof slot==='string')return slot
   if(g.structure!=='vee')return {slot,bar:slot,inner:0,outer:0}
   if(!Number.isInteger(level)||level<1||level>64)return '磁障曲线分段无效。'
   const outer=fillPocket(g,slot,level)
   if(typeof outer==='string')return outer
   const gap=g.layerGap??0
   if(!Number.isFinite(gap)||gap<0||gap>100)return '请检查 V 形层间距。'
   if(!gap)return outer
   const [A,C,,D]=slot,t=g.magnet,w=Math.hypot(C[0]-A[0],C[1]-A[1])
   const u=(C[0]-A[0])/w,v=(C[1]-A[1])/w,shift=(t+gap)/u
   const a=[A[0],A[1]-shift],d=[D[0],D[1]-shift],h=Math.tan(pi*g.arc/g.poles)
   const length=(h*a[1]-a[0])/(u-v*h)
   const p=Math.max(0,Math.min(t,d[1]*u-d[0]*v))
   if(!(positive(length)&&a[1]>0&&Math.hypot(d[0]+p*v,d[1]-p*u)>g.shaft/2))
     return '第二层磁槽与轴干涉或槽宽不足，请调整层间距、磁钢厚度或 V 形夹角。'
   const second=fillPocket(g,[a,[a[0]+u*length,a[1]+v*length],[d[0]+u*length,d[1]+v*length],d],level)
   if(typeof second==='string')return second
   return {...outer,second}
 }
 function interior(g){
   const x=inserts(g)
   return typeof x==='string'?x:x.bar
 }
 function checkIPM(g){
   if(!buried(g))return ''
   const bar=interior(g)
   return typeof bar==='string'?bar:''
 }
 function bars(count,bar,vee,t,air=''){
   const shape='M'+bar.map(([x,y])=>xy(x,-y)).join('L')+'Z'
   const edge=Math.min(t,...bar.map(([x,y],i)=>{
     const other=bar[(i+1)%bar.length]
     return .14*Math.hypot(other[0]-x,other[1]-y)
   }))
   let s=''
   for(let i=0;i<count;i++){
     const half=path(shape,air?'#fff':i%2?south:north)+line(shape,'#d6eef7',edge)
     s+=rotate(i*360/count,half+(vee?'<g transform="scale(-1 1)">'+half+'</g>':''))
   }
   return part(air||'magnets',s)
 }
 function airEnds(g,t,p){
   if(g.structure!=='vee'||!(g.barrierInner||g.barrierOuter))return ''
   return part('barriers',[p,p.second].filter(Boolean).map(v=>
     (v.inner?bars(g.poles,v.airInner,true,t,'barrier-inner'):'')+
     (v.outer?bars(g.poles,v.airOuter,true,t,'barrier-outer'):'')).join(''))
 }

  // Model the winding cavity in the same local frame as slot-geometry.js.
  // Depth includes the 0.8 mm throat. The wedge, when present, occupies
  // the first part of the cavity, not the throat.
  const throat=.8
  function slotLimits(g){
    const bad=error=>({error})
    if(!g||!['inner','outer'].includes(g.rotor))return bad('请确认开槽定子的内外转子位置。')
    const {slotShape:shape='rect',slotWidth:width,slotDepth:depth,wedge=0,opening,Q,shaft,bore,od,yoke}=g
    const outer=g.rotor==='outer',u=shape==='u',base=shape==='trap'?g.slotBottom:width
    if(!['rect','trap','u'].includes(shape))return bad('请选择矩形槽、梯形槽或圆底槽。')
    if(!Number.isInteger(Q)||Q<3||Q>360)return bad('定子槽数须为 3 至 360 的整数。')
    if(![shaft,bore,od].every(positive)||shaft>=bore||bore>=od||!Number.isFinite(od*od))
      return bad('开槽尺寸要求轴径小于定子气隙圆，气隙圆小于铁心外径。')
    if(!positive(depth)||depth<=throat)return bad('槽深必须大于槽口颈深 0.8 mm。')
    if(!positive(width)||!positive(base))return bad('槽身上宽和槽底宽必须为正数。')
    const height=Number((depth-throat).toPrecision(14)),w=width/2
    if(u&&height<w)return bad('圆底槽的槽深扣除 0.8 mm 槽口颈深后，不得小于槽宽的一半。')
    if(!Number.isFinite(wedge)||wedge<0||wedge>=height)return bad('槽楔高度应非负且小于扣除槽口颈深后的槽身高度。')
    if(!Number.isFinite(opening)||opening<0||opening>width)return bad('槽口净宽应在零与槽身上宽之间。')
    const a=pi/Q,s=Math.sin(a),c=Math.cos(a),R=bore/2,sign=outer?-1:1
    const neck=R+sign*throat,bottom=R+sign*depth
    const m=opening/2,mouthTooth=opening?2*(Math.sqrt(Math.max(0,(R-m)*(R+m)))*s-m*c):Infinity
    if(mouthTooth<=1e-10)return bad('槽口净宽达到或超过气隙圆上的槽距弦长。')
    if(outer&&(!positive(yoke)||bottom<=shaft/2||bottom-yoke<shaft/2-1e-8))
      return bad('槽深和定子轭厚超过气隙圆至轴或支座之间的径向空间。')
    // Twice the signed distance to the radial bisector between adjacent
    // slots. A straight side is extremal at an endpoint. For an outward
    // facing U slot the closest point lies on the circular cap itself.
    const neckTooth=2*neck*s-width*c
    const endTooth=u?(outer?2*((bottom+w)*s-w):neckTooth):2*bottom*s-base*c
    const tooth=Math.min(mouthTooth,neckTooth,endTooth)
    if(tooth<=1e-10)return bad((neckTooth<=endTooth?'槽肩':u?'圆底槽圆弧':'槽底')+'达到或越过相邻槽的齿距边界。')
    const shoulderRadius=Math.hypot(neck,w)
    const endRadius=u?(outer?Math.hypot(bottom+w,w):bottom):Math.hypot(bottom,base/2)
    const far=Math.max(shoulderRadius,endRadius)
    if(far>=(outer?R:od/2))return bad((shoulderRadius>=endRadius?'槽肩':'槽底')+
      (outer?'达到或越过定子气隙圆。':'达到或越过铁心外径。'))
    return {error:'',tooth,usefulY:outer?yoke:od/2-far}
  }
  const checkSlot=g=>slotLimits(g).error

 function slots(g,R,outer,t){
   // Local +y points radially outward. A parallel-sided throat intersects
   // the working circle at a chord. Do not replace the air gap by a stroke.
    const sign=outer?-1:1,m=g.opening/2,w=g.slotWidth/2,wedge=g.wedge??0
    const u=g.slotShape==='u',base=g.slotShape==='trap'?g.slotBottom/2:w
    const start=Math.sqrt((R-m)*(R+m)),neck=R+sign*throat,bottom=R+sign*g.slotDepth
    const height=Number((g.slotDepth-throat).toPrecision(14)),arc=height-w
    const Y=z=>neck+sign*z
    const curve=(radius,x,y)=>'A'+xy(radius,radius)+' 0 0 '+(outer?1:0)+' '+xy(x,y)
    const body=u?'V'+n(Y(arc))+curve(w,w,Y(arc))+'V'+n(neck):
      base===w?'V'+n(bottom)+'H'+n(w)+'V'+n(neck):
      'L'+xy(-base,bottom)+'H'+n(base)+'L'+xy(w,neck)
   const sides=m?'M'+xy(-m,start)+'V'+n(neck)+'H'+n(-w)+body+
     'H'+n(m)+'V'+n(start):'M'+xy(-w,neck)+body+'Z'
   const shape=m?sides+'A'+xy(R,R)+' 0 0 1 '+xy(-m,start)+'Z':sides
    // Inset the tapered sides along their normals. The semicircular base
    // shares its centre with every inset, including when the wedge cuts it.
    const slope=(base-w)/height,normal=Math.hypot(1,slope)
    function half(z,pad){
      if(!u)return w+z*slope-normal*pad
      if(z<=arc)return w-pad
      return Math.sqrt(Math.max(0,(height-pad-z)*(w-pad+z-arc)))
    }
    function band(from,to,pad){
      const a=half(from,pad),b=half(to,pad)
      let d='M'+xy(-a,Y(from))
      if(u&&to>arc){
        const mid=Math.max(from,arc),r=w-pad
        if(from<arc)d+='V'+n(Y(arc))
        d+=curve(r,-b,Y(to))+'H'+n(b)+curve(r,half(mid,pad),Y(mid))
        if(from<arc)d+='V'+n(Y(from))
      }else d+='L'+xy(-b,Y(to))+'H'+n(b)+'L'+xy(a,Y(from))
      return d+'Z'
    }
    // The copper field is schematic. All its hatch endpoints are within
    // the convex cavity. Individual wires appear in the packing diagram.
    const pad=Math.min(Math.min(w,base)*.18/normal,(height-wedge)*.09,2.3*t)
    const pen=Math.min(t,pad*.68),packet=band(wedge+pad,height-pad,pad)
    const lo=wedge+pad+pen,hi=height-pad-pen,x=Math.max(w,base)
    const span=2*x+hi-lo,pitch=Math.max(span/15,pen*9)
    let hatch=''
    for(let i=1;i*pitch<span;i++){
      const d=i*pitch
      const point=q=>xy((q/x-1)*half(lo+d-q,pad+pen*.5),Y(lo+d-q))
      hatch+='M'+point(Math.max(0,d-hi+lo))+'L'+point(Math.min(2*x,d))
    }
    const one=path(shape,'#fff')+(wedge?path(band(0,wedge,0),'#6c859c'):'')+
      line(sides,ink,pen)+path(packet,copper)+line(hatch,'#ffb873',pen*.76)+line(packet,'#994c23',pen*.9)
   let s=''
   for(let i=0;i<g.Q;i++)s+=rotate(i*360/g.Q-180,one)
   return part('slots',s)
 }

  function svg(g){
    const limits=slotLimits(g)
    if(limits.error)return ''
   const {od,bore,gap,yoke,slotDepth,slotWidth,opening,magnet,arc,back,shaft,Q,poles:count,hollow=0}=g
   if(![od,bore,gap,yoke,slotWidth,magnet,arc,back,shaft,slotDepth].every(positive)||
      !Number.isFinite(hollow)||hollow<0||hollow>=shaft||arc>1||
      !Number.isFinite(opening)||opening<0||opening>slotWidth||opening>=bore||slotDepth<=.8||
      !Number.isInteger(Q)||Q<3||Q>360||!validPoles(count))return ''
   const p=buried(g)?inserts(g):null
   if(typeof p==='string')return ''
   const bar=p?.bar
   const outer=g.rotor==='outer',R=bore/2,limit=od/2
   const face=R+(outer?gap:-gap),base=bar?face:face+(outer?magnet:-magnet)
   const centreR=bar?shaft/2:outer?R-slotDepth-yoke:base-back
   if(R>=limit||centreR<shaft/2-1e-8||centreR<=0||!Number.isFinite(od*1.04)||
      (outer?base>=limit:R+slotDepth>=limit))return ''

   const t=od*.00155,border=Math.min(t,gap*.55,magnet*.2,yoke*.25,back*.25)
   // Paint concentric regions from the outside inward. The face outlines
   // sit on the iron side, preserving even a sub-pixel mechanical clearance.
   const statorInner=outer?centreR:R,statorOuter=outer?R:limit
   const rotorInner=outer?base:centreR,rotorOuter=outer?limit:base
   const stator=part('stator',circle(statorOuter,steel)+circle(statorInner,'#fff')+
     rim(statorOuter-border/2,ink,border)+rim(statorInner+border/2,ink,border))
   const rotor=part('rotor',circle(rotorOuter,backIron)+circle(rotorInner,'#fff')+
     rim(rotorOuter-border/2,ink,border)+rim(rotorInner+border/2,ink,border))
   const vee=g.structure==='vee',thick=Math.min(t,(g.bridge??1.2)*.4,vee?(g.web??1.2)*.4:t,p?.second?g.layerGap*.25:t)
   const magnets=bar?bars(count,bar,vee,thick)+(p.second?part('second-layer',bars(count,p.second.bar,true,thick)):''):
     poles(count,arc,Math.min(face,base),Math.max(face,base),t)
   const air=airEnds(g,border,p)
   const core=outer?rotor+magnets+stator:bar?stator+rotor+air+magnets:stator+magnets+rotor
    const box=od*1.032,origin=-box/2
    if(!Number.isFinite(box))return ''
   const type=p?.second?'双层 V 形内埋':bar?g.structure==='vee'?'V 形内埋':'一字形内埋':'表贴'
   const label=(outer?'外转子':'内转子')+type+'永磁电机横截面，'+Q+' 槽 '+count+' 极'
   return '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+label+'" width="960" height="960" viewBox="'+
      xy(origin,origin)+' '+xy(box,box)+'" preserveAspectRatio="xMidYMid meet">'+
      '<rect x="'+n(origin)+'" y="'+n(origin)+'" width="'+n(box)+'" height="'+n(box)+'" fill="#fff"/>'+
      core+slots(g,R,outer,Math.min(t,limits.tooth*.5,limits.usefulY*.5))+
      centre(outer,centreR,shaft/2,hollow/2,t)+'</svg>'
 }
  root.MMSection={svg,checkIPM,checkSlot,slotLimits,interior,pocket,inserts}
 if(typeof module!=='undefined'&&module.exports)module.exports=root.MMSection
})(globalThis)
