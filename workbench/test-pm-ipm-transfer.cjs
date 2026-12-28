// SPDX-License-Identifier: GPL-3.0-only
'use strict'
const assert=require('node:assert/strict')
const T=require('./pm-ipm-transfer'),g={Q:60,poles:10}
const x=Array.from({length:144},(_,i)=>Math.PI*i/6)
const cog=x.map(u=>.5*Math.cos(2*u)),pred=x.map((u,i)=>2+cog[i]+Math.sin(u))
const measure=x.map((u,i)=>pred[i]+.2*Math.sin(u)+.3*Math.sin(2*u)+.07)
const check=x.map((u,i)=>pred[i]+Math.sin(u)+.13*Math.sin(u/2))
const fit=T.identify(pred,cog,measure,g)
const out=T.apply(check,cog,fit,g)
assert.ok(Math.abs(fit.terms[0].gain-.2)<1e-9)
for(const [i,v] of out.entries())assert.ok(Math.abs(v-check[i]-.4*Math.sin(x[i])-.3*Math.sin(2*x[i]))<1e-9)
assert.throws(()=>T.apply(check,cog,fit,{...g,poles:8}))
assert.throws(()=>T.apply(check,cog.slice(1),fit,g))
assert.throws(()=>T.identify(pred,cog,[1,2],g))
console.log('Residual transfer, load sensitivity, DC preservation and geometry guards passed')
