// SPDX-License-Identifier: GPL-3.0-only
'use strict'
self.onmessage=e=>{
 try {
   const result=(e.data?.acOptimize?self.MMACOpt:e.data?.ac?{solve:e.data.refine?self.MMACFEM.refine:self.MMACFEM.solve}:e.data?.cogStudy?self.PMIPMCog:e.data?.optimize?self.PMIPMOpt:e.data?.ipm&&e.data?.converge?(e.data.phaseStudy?self.PMIPMPhase:self.PMIPMConvergence):e.data?.ipm?self.PMIPMField:self.PMFieldLink).solve(e.data,progress=>self.postMessage({progress}))
   self.postMessage({result})
 } catch (e){self.postMessage({error:String(e.message).slice(0,140)})}
}
