// SPDX-License-Identifier: GPL-3.0-only
// Inline stroke icons for the navigation and tools.
globalThis.MWView=(()=>{
 const paths={
 panel:'M3 4h18v16H3zM9 4v16',
 ac:'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M6 6l2 2m8 8l2 2M6 18l2-2m8-8l2-2M4 12h2m12 0h2M12 4v2m0 12v2',
 pm:'M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20 M12 6a6 6 0 1 0 0 12a6 6 0 1 0 0-12 M12 2v4m0 12v4M2 12h4m12 0h4M12 10v4m-2-2h4',
 est:'M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M12 6v12M6 12h12M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
 calc:'M5 2h14v20H5zM8 5h8v4H8zM8 13h.5m3.5 0h.5m3.5 0h.5M8 17h.5m3.5 0h.5m3.5 0h.5',
 design:'M12 2v5m-2 0-6 14M14 7l6 14M3 12q9 10 18 0M15 6a3 3 0 1 0-6 0 3 3 0 0 0 6 0',
 book:'M12 6Q8 3 2 5v15q6-2 10 1 4-3 10-1V5q-6-2-10 1v15',
 folder:'M2 6V4h7l2 3h11v13H2zM2 10h20',
 save:'M3 3h14l4 4v14H3zM7 3v6h9V3M8 20v-7h8v7',
 file:'M14 2H5v20h14V7zM14 2v6h5m-11 5h8m-8 4h6',
 down:'m6 9 6 6 6-6',next:'m9 6 6 6-6 6',x:'M6 6l12 12m0-12L6 18',
 plus:'M5 12h14M12 5v14',reload:'M3 11a9 9 0 1 1 2 7M3 5v6h6',arrow:'M4 12h16m-6-6 6 6-6 6',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
 download:'M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5',upload:'M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5',
 bolt:'m13 2-9 12h7l-1 8 10-13h-8z',
 check:'m4 12 5 5L20 6',help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3l-1 1v1m0 3v.1',
 pulse:'M2 12h5l3-9 4 18 3-9h5',filter:'M3 6h4m4 0h10M3 18h10m4 0h4M7 4v4m10 8v4',
 pen:'m5 15 12-12 4 4L9 19l-6 2zM14 6l4 4',
 stack:'m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
 warn:'m12 3 10 18H2zM12 10v4m0 3v.1',box:'m12 2 10 5v10l-10 5-10-5V7zM2 7l10 5 10-5M12 12v10',
 table:'M3 4h18v16H3zM3 9h18M3 14h18M10 9v11',print:'M6 8V3h12v5M6 17H2V9h20v8h-4M6 13h12v8H6z',
 trash:'M4 6h16M6 6l1 15h10l1-15M9 6V3h6v3M10 10v7m4-7v7',
 eye:'M1 12Q12-3 23 12 12 27 1 12M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9v.2',
 swap:'M4 8h16l-4-4M20 16H4l4 4'}
 const icon=(name,size=18)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[name]+'"/></svg>'
 return {icon}
})()
