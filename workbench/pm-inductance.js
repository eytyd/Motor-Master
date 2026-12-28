// SPDX-License-Identifier: GPL-3.0-only
// Unsaturated positive-sequence phase inductance, radial SPM, automatic double
// layer, equal parallel currents. Dimensions in mm, output in H.
// Derivations, conventions and references are in pm-inductance.md.
(function(root){
  'use strict'
  const winding=root.MMWindingLayout||require('./winding-layout.js')
  const pi=Math.PI,mu0=4e-7*pi,neck=.8
  const pos=v=>Number.isFinite(v)&&v>0
  const fail=error=>({ok:false,error})

  // Signed side-current phasors of a balanced three-phase set. Each layer
  // carries one coil side. Sum their steps around the circumference, then
  // remove the mean MMF (no net radial flux). Cache only scalar moments.
  const layoutCache=new Map()
  function moments(Q,poles,pitch){
    const id=Q+'/'+poles+'/'+pitch
    if(layoutCache.has(id))return layoutCache.get(id)
    const w=winding.solve({Q,POLES:poles,PITCH:pitch,LAYERS:2})
    if(!w.ok)return null
    const axes='AcBaCb',c=[1,.5,-.5,-1,-.5,.5],s=[0,1,1,0,-1,-1]
    let x=0,y=0,sx=0,sy=0,square=0,coupling=0
    for(const slot of w.slots){
      const a=axes.indexOf(slot.top),b=axes.indexOf(slot.bottom)
      x+=c[a]+c[b]
      y+=s[a]+s[b] // y unit is sqrt(3)/2
      sx+=x;sy+=y;square+=x*x+.75*y*y
      coupling+=c[a]*c[b]+.75*s[a]*s[b]
    }
    if(x!==0||y!==0)return null
    const v=square/Q-(sx/Q)**2-.75*(sy/Q)**2
    const entry={v,coupling:coupling/Q,kw:w.kw}
    if(layoutCache.size>=64)layoutCache.delete(layoutCache.keys().next().value)
    layoutCache.set(id,entry)
    return entry
  }

  // Gauss-Legendre quadrature. The caller splits the two layers at equal
  // area, the U-bottom tangent and any large exponential width changes.
  const nodes=[.1834346424956498,.525532409916329,.7966664774136267,.9602898564975363]
  const weights=[.362683783378362,.3137066458778873,.2223810344533745,.1012285362903763]
  function integral(fn,a,b){
    const mid=(a+b)/2,r=(b-a)/2
    let sum=0
    for(let j=0;j<4;j++){
      const d=r*nodes[j]
      sum+=weights[j]*(fn(mid-d)+fn(mid+d))
    }
    return r*sum
  }

  // t is distance from the bottom towards the mouth. u = integral dt/width
  // removes the 1/width singularity at the base of a round-bottom slot.
  // Cross-sectional area A(u) is the integral of width dt. The wedge is
  // above both conducting layers, carrying the full enclosed ampere-turns.
  function cavity(shape,w,b,height,wedge,coupling){
    const h=height-wedge
    let u,area,mid,start=0,slope=0
    if(shape==='u'){
      const r=w/2,r2=r*r
      start=pi/4
      u=t=>t<r?Math.asin(Math.sqrt(t/w)):start+(t-r)/w
      area=z=>{
        if(z>=start)return pi*r2/2+(z-start)*w*w
        // Stable series for theta - sin(theta) cos(theta) near the bottom.
        const t=2*z,v=t*t
        return r2*(t<.01?t*v*(2/3-v*(2/15-4*v/315)):t-.5*Math.sin(2*t))
      }
      let lo=0,hi=u(h),target=area(hi)/2
      for(let i=0;i<48;i++){
        const z=(lo+hi)/2
        if(area(z)<target)lo=z
        else hi=z
      }
      mid=(lo+hi)/2
    }else{
      slope=(w-b)/height
      if(slope===0){
        u=t=>t/w;area=z=>w*w*z;mid=u(h)/2
      }else{
        u=t=>Math.log1p(slope*t/b)/slope
        area=z=>b*b*Math.expm1(2*slope*z)/(2*slope)
        mid=Math.log1p(slope*area(u(h))/(b*b))/(2*slope)
      }
    }
    const active=u(h),total=area(active)
    // The lower side fills first. In the upper layer the flux links all
    // lower turns plus the fraction of upper turns below the integration
    // plane. Include the dot product of the two signed phase currents.
    function energy(z){
      const fraction=2*area(z)/total
      if(fraction<=1)return fraction*fraction
      const top=fraction-1
      return 1+top*top+2*coupling*top
    }
    function part(a,b){
      const count=Math.max(1,Math.ceil(Math.abs(slope*(b-a))))
      if(!Number.isFinite(count)||count>64)return NaN
      let sum=0
      for(let i=0;i<count;i++)sum+=integral(energy,a+(b-a)*i/count,a+(b-a)*(i+1)/count)
      return sum
    }
    const cuts=[0,mid,active]
    if(start>0&&start<active)cuts.splice(start<mid?1:2,0,start)
    let body=0
    for(let i=1;i<cuts.length;i++)body+=part(cuts[i-1],cuts[i])
    return {body,wedge:u(height)-active,area:total}
  }

  // Replace the pair of end turns by one equivalent air loop of the
  // same total length. Use a round bundle of equal area per coil side.
  // Maxwell's coaxial-loop mutual inductance at the bundle's geometric
  // mean distance approximates its self inductance. The AGM expansion
  // below evaluates ((2-k²)K(k)-2E(k))/k without subtracting large terms.
  function endLoop(length,sideArea){
    const r=length/(2*pi),d=Math.exp(-.25)*Math.sqrt(sideArea/pi)
    const hyp=Math.hypot(2*r,d),k=2*r/hyp
    let a=1,b=d/hyp,sum=0,weight=1
    for(let i=0;i<16;i++){
      const c=i===0?k*k/(2*(1+b)):(a-b)/2
      sum+=weight*c*c
      const next=(a+b)/2
      b=Math.sqrt(a*b);a=next;weight*=2
      if(c<1e-14*a)break
    }
    return mu0*r*1e-3*pi*sum/(a*k)
  }

  // End-turn partial inductance for a balanced distributed winding. The
  // series-turn factor is applied AFTER the geometry-only calculation.
  // See pm-ipm-end.md for the current convention and limits of the image.
  const endCache=new Map()
  function endGeometry(g,pitch,length,area){
    const {Q,poles,bore,slotDepth,slotWidth:w,wedge=0,slotShape='rect'}=g
    const b=slotShape==='trap'?g.slotBottom:w
    // Split the conducting trapezoid into two equal-area sides. y is
    // measured from the bottom towards the mouth, as in cavity().
    const h=slotDepth-neck-wedge,slope=(w-b)/(slotDepth-neck)
    const middle=area/(b+Math.sqrt(b*b+slope*area))
    const moment=y=>y*y*(b/2+slope*y/3)
    const inner=bore/2+slotDepth-2*(moment(h)-moment(middle))/area
    const outer=bore/2+slotDepth-2*moment(middle)/area
    const dr=outer-inner,theta=pitch*2*pi/Q
    const gmd=Math.exp(-.25)*Math.sqrt(area/(2*pi))
    // Both halves of one end run on a changing radius. Solve for axial
    // rise at the crown while exactly preserving the entered turn length.
    const arc=z=>integral(t=>Math.hypot(dr,(inner+dr*t)*theta,2*z),0,1)
    if(length<=arc(0))return {method:'loop',reason:'short'}
    const n=Math.max(32,2*Math.ceil(length/gmd))
    if(n>192)return {method:'loop',reason:'slender'}
    let lo=0,hi=length/2
    for(let i=0;i<42;i++){
      const z=(lo+hi)/2
      if(arc(z)<length)lo=z
      else hi=z
    }
    const rise=(lo+hi)/2,points=[]
    for(let i=0;i<n;i++){
      const t=(i+.5)/n,r=inner+dr*t,c=Math.cos(theta*t),s=Math.sin(theta*t)
      points.push({x:r*c,y:r*s,z:rise*(1-Math.abs(2*t-1)),
        dx:(dr*c-r*theta*s)/n,dy:(dr*s+r*theta*c)/n,dz:(t<.5?2:-2)*rise/n})
    }
    const {slots}=winding.solve({Q,POLES:poles,PITCH:pitch,LAYERS:2})
    const phi=slots.map(({top})=>'AcBaCb'.indexOf(top))
    const cosine=[1,.5,-.5,-1,-.5,.5]
    let direct=0,image=0,self=0
    // Every end is a rotation of the first. Fold the two equivalent
    // offsets +/-j using reciprocity; count a diametric pair just once.
    for(let j=0;j<=Math.floor(Q/2);j++){
      let weight=0
      for(let i=0;i<Q;i++)weight+=cosine[Math.abs(phi[i]-phi[(i+j)%Q])]
      if(!weight)continue
      if(j&&2*j!==Q)weight*=2
      const c=Math.cos(2*pi*j/Q),s=Math.sin(2*pi*j/Q)
      let a=0,bm=0
      for(const p of points){
        const x=c*p.x-s*p.y,y=s*p.x+c*p.y,dx=c*p.dx-s*p.dy,dy=s*p.dx+c*p.dy
        for(let k=0;k<n;k++){
          const q=points[k]
          const d2=(q.x-x)**2+(q.y-y)**2+gmd*gmd
          const xy=q.dx*dx+q.dy*dy,zz=q.dz*p.dz
          a+=(xy+zz)/Math.sqrt(d2+(q.z-p.z)**2)
          // Ideal high-permeability end plane. Mirror the path, including
          // the direction of its axial differential, not its current sign.
          bm+=(xy-zz)/Math.sqrt(d2+(q.z+p.z)**2)
        }
      }
      direct+=a*weight;image+=bm*weight
      if(j===0)self=(a+bm)*weight
    }
    return {method:'diamond-image',n,inner,outer,rise,gmd,direct,image,self}
  }
  function endIPM(g,pitch,length,area,series,loop){
    if(g.slotShape==='u')return {method:'loop',reason:'slot',end:loop}
    const key=[g.Q,g.poles,g.bore,g.slotShape,g.slotWidth,g.slotBottom,g.slotDepth,g.wedge,pitch,length].join('/')
    if(!endCache.has(key)){
      if(endCache.size>=256)endCache.delete(endCache.keys().next().value)
      endCache.set(key,endGeometry(g,pitch,length,area))
    }
    const v=endCache.get(key)
    if(v.method==='loop')return {...v,end:loop}
    // mm to m, two equal stack ends, three balanced phase currents.
    // Each coil represents n_turns / branches = 3 * series / Q.
    const f=1e-3*mu0/(4*pi)*(2/3)*(3*series/g.Q)**2
    const direct=f*v.direct,image=f*v.image,self=f*v.self
    const end=direct+image
    return {...v,direct,image,self,mutual:end-self,end}
  }

  // Complex side-current phasors repeat every Q mechanical orders. Folding
  // +n and -n here retains counter-rotating and sub-synchronous waves.
  function spectrum(m,Q,poles,pitch){
    if(m.orders)return m.orders
    const slots=winding.solve({Q,POLES:poles,PITCH:pitch,LAYERS:2}).slots
    const axes='AcBaCb',c=[1,.5,-.5,-1,-.5,.5],s=[0,1,1,0,-1,-1]
    const phasors=slots.map(({top,bottom})=>{
      const i=axes.indexOf(top),j=axes.indexOf(bottom)
      return [c[i]+c[j],(s[i]+s[j])*Math.sqrt(.75)]
    })
    const orders=new Float64Array(Q)
    for(let n=1;n<=Q/2;n++){
      let cx=0,sx=0,cy=0,sy=0
      for(let j=0;j<Q;j++){
        const angle=2*pi*n*j/Q,u=Math.cos(angle),v=Math.sin(angle)
        const [x,y]=phasors[j]
        cx+=x*u;sx+=x*v;cy+=y*u;sy+=y*v
      }
      orders[Q-n]=orders[n]=2*(cx*cx+sx*sx+cy*cy+sy*sy)
    }
    m.orders=orders
    return orders
  }
  // Layered annulus with the current sheet spread over the slot body.
  // Slot neck and wedge energy are accounted for separately. All series
  // terms are nonnegative. Cache geometry-only results across windings.
  const ringCache=new Map()
  function ring(m,g,pitch,muR,carter){
    const {Q,poles,bore,slotWidth:w,gap,magnet,rotor}=g
    const key=[Q,poles,pitch,bore,w,gap,magnet,rotor,muR,carter].join('/')
    if(ringCache.has(key))return ringCache.get(key)
    const s=rotor==='outer'?1:-1,R=bore/2
    const extra=(carter-1)*(gap+magnet/muR)
    const rs=R-s*extra,rm=R+s*gap,rb=rm+s*magnet
    if(!(rs>0&&rm>0&&rb>0&&w<bore))return null
    const ga=Math.abs(Math.log1p(s*(gap+extra)/rs))
    const pm=Math.abs(Math.log1p(s*magnet/rm))
    const alpha=Math.asin(w/bore),p=poles/2
    const orders=spectrum(m,Q,poles,pitch)
    const limit=Math.min(131072,Math.max(8192,Math.ceil(100/alpha)))
    // An extremely small aperture would otherwise give false precision.
    if(alpha*limit<12)return null
    let main=0,differential=0
    for(let n=1;n<=limit;n++){
      const e=orders[n%Q]
      if(e<1e-24)continue
      const sinc=Math.sin(n*alpha)/(n*alpha)
      const u=Math.tanh(n*ga),z=muR/Math.tanh(n*pm)
      const energy=e*sinc*sinc*(z+u)/((1+z*u)*2*pi*Q*n)
      if(n===p)main=energy
      else differential+=energy
    }
    const data={main,differential,limit,spread:Math.sin(p*alpha)/(p*alpha)}
    if(ringCache.size>=256)ringCache.delete(ringCache.keys().next().value)
    ringCache.set(key,data)
    return data
  }

  // Screening proxy for saturated tooth shoes. The transverse iron
  // section of each lip is 0.95 * neck. J at 10 kA/m is a high-field
  // reference, never inferred by extending an incomplete steel table.
  function tipOpening(g,bh,Bg){
    const width=g.slotWidth,opening=g.opening
    if(!Array.isArray(bh)||!pos(Bg)||opening>=width)return {width:opening}
    let prevB=-1,prevH=-1
    for(const row of bh){
      if(!Array.isArray(row)||row.length!==2||!Number.isFinite(row[0])||!Number.isFinite(row[1])||row[0]<=prevB||row[1]<=prevH)return {width:opening}
      prevB=row[0];prevH=row[1]
    }
    const i=bh.findIndex(v=>v[1]>=10000)
    if(i<1)return {width:opening}
    const [b,h]=bh[i-1],[b1,h1]=bh[i]
    const j=b+(b1-b)*(10000-h)/(h1-h)-mu0*10000
    if(!pos(j))return {width:opening}
    const demand=Bg*(width-opening)/(2*.95*neck)
    return {width:Math.max(opening,width-2*.95*neck*j/Bg),demand,reference:j}
  }

  function solve(input){
    const {g,series,kw,pitch,muR,carter,mlt}=input||{}
    if(g?.structure!=='spm'||!['inner','outer'].includes(g.rotor))return fail('geometry')
    const {Q,poles,bore,gap,magnet,stack,opening,slotWidth:w,slotDepth,wedge=0,slotShape:shape='rect'}=g
    const b=shape==='trap'?g.slotBottom:w,height=slotDepth-neck
    if(!['rect','trap','u'].includes(shape)||![bore,gap,magnet,stack,opening,w,b,slotDepth,height,muR,carter,mlt].every(pos)||
       !Number.isFinite(wedge)||wedge<0||wedge>=height||opening>w||opening>=bore||
       shape==='u'&&height<w/2-1e-12||carter<1||mlt<=2*stack)return fail('geometry')
    if(![Q,poles,series,pitch].every(Number.isSafeInteger)||pitch<1||series<1||!pos(kw)||kw>1)return fail('winding')
    const m=moments(Q,poles,pitch)
    if(!m||Math.abs(m.kw-kw)>1e-6)return fail('winding')
    const D=bore+(g.rotor==='inner'?-gap:gap),p=poles/2
    const aperture=Math.asin(opening/bore),fill=Q*aperture/pi
    if(D<=0||fill>=1)return fail('geometry')
    // Carter is defined for the combined air + magnet reluctance here.
    const effectiveGap=carter*(gap+magnet/muR)
    const length=stack*1e-3
    // N = (Q/3) * coil turns / parallel paths. Turns and branch count
    // are already represented by series. No further division is required.
    const scale=mu0*length*3*series**2/Q
    const gapScale=scale*pi*D/(Q*effectiveGap)
    // Spread each current step linearly over the actual opening. The
    // fundamental receives a sinc factor. Replacing a step with a ramp
    // preserves its mean and subtracts width * |step|² / 6 from energy.
    const pair=2*(1+m.coupling)
    const spectral=input.model==='spectral'
    if(input.model!=null&&!spectral&&input.model!=='uniform')return fail('range')
    const ringData=spectral?ring(m,g,pitch,muR,carter):null
    if(spectral&&!ringData)return fail('geometry')
    const apertureFactor=ringData?.spread??Math.sin(p*aperture)/(p*aperture)
    const fundamental=(Q*kw*apertureFactor/(pi*p))**2
    const main=spectral?scale*ringData.main:gapScale*fundamental
    const differential=spectral?scale*ringData.differential:gapScale*(m.v-fill*pair/6-fundamental)
    const slotData=cavity(shape,w,b,height,wedge,m.coupling)
    const slotBody=scale*slotData.body
    const tip=spectral?tipOpening(g,input.bh,input.Bg):{width:opening}
    const slotOpening=scale*pair*neck/tip.width
    const slotWedge=scale*pair*slotData.wedge
    const slot=slotBody+slotOpening+slotWedge
    const loop=3*series**2/Q*endLoop(mlt-2*stack,slotData.area/2)
    const radius=(mlt-2*stack)/(2*pi),h=height-wedge
    const endWeight=spectral&&pitch===1?Math.max(0,Math.min(1,2*h/radius-1)):0
    const airEnd=endWeight>0?loop*(1-endWeight)+endWeight*3*series**2/Q*mu0*1.2*pi*radius**2/h*.001:loop
    if(input.endModel!=null&&(input.endModel!=='ipm'||g.rotor!=='inner'))return fail('range')
    const endDetail=input.endModel==='ipm'?endIPM(g,pitch,mlt/2-stack,slotData.area,series,loop):null
    const end=endDetail?endDetail.end:airEnd
    const total=main+differential+slot+end
    if(![effectiveGap,main,slot,slotBody,end,total].every(pos)||
       ![differential,slotOpening,slotWedge].every(v=>Number.isFinite(v)&&v>=0))return fail('range')
    // PM 0.10. Project the unsaturated part of the shoe onto orthogonal
    // current sheets. The two sheet widths give bounds on recoverable
    // energy, with the physical neck handled separately. Bias is frozen
    // for a given open-circuit operating temperature (pm-local.md).
    let local
    const c=input.circuit,bh=input.bh
    if(['local','network','spatial','adaptive','coupled'].includes(input.saturationModel)&&spectral&&c?.polar&&c.toothPath&&Array.isArray(bh)&&bh.length>1){
      const k=bh.findIndex(row=>row[1]>=10000)
      if(k>0){
        const [b0,h0]=bh[k-1],[b1,h1]=bh[k]
        const limit=b0+(b1-b0)*(10000-h0)/(h1-h0)-mu0*10000
        const demand=c.B1/0.95*Math.hypot(1,(w-opening)/(2*neck))
        const peak=Math.max(c.toothB,c.statorB)
        const j=bh.findIndex(row=>row[0]>=peak)
        if(!pos(demand)||!pos(limit)||j<1)return fail('range')
        const [b2,h2]=bh[j-1],[b3,h3]=bh[j]
        const field=h2+(h3-h2)*(peak-b2)/(b3-b2)
        const headroom=Math.max(0,1-field/10000)
        const u=Math.min(1,limit/demand)
        const split=u*Math.sqrt(1-u*u)
        const fd=2/pi*(Math.asin(u)+split),fq=2/pi*(Math.asin(u)-split)
        const narrow=ring(m,{...g,slotWidth:opening},pitch,muR,carter)
        if(!narrow)return fail('geometry')
        const sheet=Math.max(0,scale*(narrow.main+narrow.differential-ringData.main-ringData.differential))
        const throat=Math.max(0,scale*pair*neck/opening-slotOpening)
        const shoulderGain=(fd-fq)*(sheet+throat)
        const commonGain=headroom*fq*(sheet+throat)
        if(![commonGain,shoulderGain].every(t=>Number.isFinite(t)&&t>=0))return fail('range')
        local={local:true,shoulderGain,commonGain,headroom,fd,fq,sheet,throat,shoulderDemand:demand,shoulderLimit:limit,
          active:total-end,rotorShare:(main+differential)/(total-end)}
      }
    }
    if(local&&['network','spatial','adaptive','coupled'].includes(input.saturationModel)){
      const network=root.MMPMNetwork||require('./pm-network.js')
      const branches=network.prepare(g,local,c,bh)
      if(!branches)return fail('range')
      local={...local,network:true,branches}
      if(['spatial','adaptive','coupled'].includes(input.saturationModel)){
        const spatial=root.MMPMSpatial||require('./pm-spatial.js')
        const coupled=input.saturationModel==='coupled'
        const model=spatial.prepare({g,c,bh,pitch,muR,carter,coupled,l:{...local,main,differential,effectiveGap,slotOpening,tipDemand:tip.demand}})
        if(!model)return fail('range')
        local.spatial=model
        if(input.saturationModel==='adaptive'||coupled){
          const mesh=root.MMPMAdaptive||require('./pm-adaptive.js')
          local.adaptive=mesh.prepare({g,c,pitch,muR,carter,l:{...local,main,differential,effectiveGap,slotOpening,tipDemand:tip.demand}})
          if(!local.adaptive)return fail('range')
        }
      }
    }
    return {ok:true,...local,main,slot,end,differential,total,slotBody,slotOpening,slotWedge,
      effectiveGap,coupling:m.coupling,apertureFactor,...(endDetail?{endDetail}:{}),
      ...(spectral?{spectral,orders:ringData.limit,sheetWidth:w,tipWidth:tip.width,tipDemand:tip.demand,
        tipReference:tip.reference,uncorrectedOpening:scale*pair*neck/opening,endWeight,loop}:{} )}
  }
  const api={solve,tipOpening}
  root.MMPMInductance=api
  if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
