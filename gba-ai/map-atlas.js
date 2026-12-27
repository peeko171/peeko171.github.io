(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const form=$('unbound-atlas-form'); if(!form)return;
  const query=$('unbound-atlas-query'),mode=$('unbound-atlas-mode'),from=$('unbound-atlas-from');
  const results=$('unbound-atlas-results'),status=$('unbound-atlas-status'),current=$('unbound-atlas-current'),stats=$('unbound-atlas-stats');
  const DATA='/gba-ai/data/',cache=new Map(),HISTORY='gbaemu-unbound-map-history-v1',FOUND='gbaemu-unbound-discoveries-v1';
  const norm=s=>String(s||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const read=k=>{try{const x=JSON.parse(localStorage.getItem(k)||'[]');return Array.isArray(x)?x:[]}catch{return[]}};
  const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
  const load=file=>{if(cache.has(file))return cache.get(file);const p=fetch(DATA+file,{cache:'force-cache'}).then(r=>{if(!r.ok)throw Error(file+' HTTP '+r.status);return r.json()});cache.set(file,p);p.catch(()=>cache.delete(file));return p;};
  const loc=()=>window.__gbaReadUnboundLocation?.()||null;
  const idOf=x=>x&&Number.isInteger(x.mapGroup)&&Number.isInteger(x.mapNumber)?x.mapGroup+'.'+x.mapNumber:null;
  const nameOf=(map,id)=>map.sections?.[id]?.name||id;
  const button=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',fn);return b;};
  const card=(title,detail)=>{const c=document.createElement('article');c.className='atlas-card';const h=document.createElement('h4');h.textContent=title;c.append(h);if(detail){const p=document.createElement('p');p.textContent=detail;c.append(p);}results.append(c);return c;};
  const found=()=>new Set(read(FOUND));
  function markFound(key,label){const wrap=document.createElement('label');wrap.className='atlas-discovery';const input=document.createElement('input');input.type='checkbox';input.checked=found().has(key);const text=document.createElement('span');text.textContent=(input.checked?'Found: ':'Mark found: ')+label;input.addEventListener('change',()=>{const set=found();input.checked?set.add(key):set.delete(key);save(FOUND,[...set]);text.textContent=(input.checked?'Found: ':'Mark found: ')+label;renderStats();});wrap.append(input,text);return wrap;}
  function renderStats(map){const visits=new Set(read(HISTORY).map(x=>x.id));stats.replaceChildren();const values=[visits.size+' sections visited'+(map?' / '+Object.keys(map.sections).length:''),read(FOUND).length+' discoveries marked'];for(const v of values){const e=document.createElement('span');e.className='atlas-stat';e.textContent=v;stats.append(e);}}
  async function trackLocation(){const x=loc(),id=idOf(x);if(!id)return;const map=await load('unbound-map.json').catch(()=>null),name=map?nameOf(map,id):id;let h=read(HISTORY);if(h[0]?.id!==id)h.unshift({id,name,at:Date.now(),x:x.x,y:x.y});else{h[0].name=name;h[0].at=Date.now();h[0].x=x.x;h[0].y=x.y;}save(HISTORY,h.slice(0,250));current.textContent='Current location: '+name+' ['+id+'] · tile '+x.x+', '+x.y;renderStats(map);}
  function sectionMatches(map,q){const n=norm(q);return Object.entries(map.sections||{}).filter(([id,s])=>!n||id===q||norm(s.name).includes(n)).slice(0,50);}
  async function showSection(map,id){
    const s=map.sections[id];if(!s)return;results.replaceChildren();
    const meta=map.sectionMetadata?.[id]||{},inbound=map.worldIndex?.reverseConnections?.[id]||[];
    const c=card(s.name+' ['+id+']',(meta.floorLabel?'Floor: '+meta.floorLabel+' · ':'Map group '+meta.mapGroup+' / map '+meta.mapNumber+' · ')+(s.connections||[]).length+' recorded exits · '+inbound.length+' incoming links.');
    c.append(button('Back to search',run),markFound('section:'+id,'visited '+s.name));
    const addLine=(parent,label,value)=>{const p=document.createElement('p');p.textContent=label+': '+value;parent.append(p);};
    addLine(c,'Data status',meta.floorLabel||'No verified floor label in source data');
    addLine(c,'Map ID',id);
    const exits=[...(s.connections||[])];
    if(exits.length){const h=document.createElement('h4');h.textContent='Recorded connections';c.append(h);for(const e of exits){const p=document.createElement('p');p.textContent=e.direction+' → '+nameOf(map,e.target)+' ['+e.target+'] · edge '+e.x+','+e.y+' → '+e.targetX+','+e.targetY+' · '+(e.traversableEdgePair?'paired edge recorded':'walkability not confirmed');c.append(p,button('Open '+nameOf(map,e.target),()=>showSection(map,e.target)));}}
    if(inbound.length){const h=document.createElement('h4');h.textContent='Incoming connections';c.append(h);for(const e of inbound.slice(0,30)){const fromId=typeof e==='string'?e:e.from||e.source||e.id;if(!fromId||!map.sections[fromId])continue;c.append(button(nameOf(map,fromId)+' ['+fromId+']',()=>showSection(map,fromId)));}}
    const caveEntries=map.caveSectionIndex?.entries||{};
    const cave=Object.entries(caveEntries).find(([,v])=>(v.mapSectionIds||[]).includes(id));
    if(cave){addLine(c,'Cave group',cave[0]+' · '+cave[1].mapSectionIds.length+' indexed map sections');for(const sid of cave[1].mapSectionIds)c.append(button('Section '+sid,()=>showSection(map,sid)));}
    const catalog=Object.values(map.locationCatalog||{}).filter(x=>(x.mapSectionIds||[]).includes(id));
    if(catalog.length)addLine(c,'Location catalog',catalog.map(x=>x.name).join(', '));
    const dataJobs=[
      ['Encounters','unbound-encounters.json',d=>(d.maps||[]).filter(x=>x.sectionId===id).flatMap(m=>Object.entries(m.encounters||{}).flatMap(([method,t])=>(t.slots||[]).map(p=>({label:p.species+' · '+method+' · Lv '+p.minLevel+'–'+p.maxLevel})) ))],
      ['Points of interest','unbound-poi.json',d=>(d.entries||[]).filter(x=>(x.mapSectionIds||[]).includes(id)).map(x=>({label:(x.type||'POI')+' · '+x.name+' · '+(x.location||'')}))],
      ['NPCs and services','unbound-npcs.json',d=>(d.entries||[]).filter(x=>(x.mapSectionIds||[]).includes(id)).map(x=>({label:(x.role||'NPC')+' · '+x.name}))],
      ['Trainers','unbound-trainers.json',d=>(d.battles||[]).filter(x=>(x.mapSectionIds||[]).includes(id)).map(x=>({label:x.trainer+' · '+x.category+' · '+(x.mode||'')}))],
      ['Hidden items','unbound-field-guide.json',d=>(d.hiddenItems||[]).filter(x=>(x.mapSectionIds||[]).includes(id)).map(x=>({label:x.item+' · '+x.location}))],
      ['Items','unbound-items.json',d=>(d.items||[]).filter(x=>(x.locations||[]).some(l=>(l.mapSectionIds||[]).includes(id))).map(x=>({label:x.name+' · '+x.category}))]
    ];
    for(const [heading,file,select] of dataJobs){try{const d=await load(file),rows=select(d);if(!rows.length)continue;const box=document.createElement('section'),h=document.createElement('h4');h.textContent=heading+' ('+rows.length+')';box.append(h);for(const row of rows.slice(0,18)){const p=document.createElement('p');p.textContent=row.label;box.append(p);}if(rows.length>18){const p=document.createElement('p');p.className='atlas-muted';p.textContent='Showing 18 of '+rows.length+' records.';box.append(p);}c.append(box);}catch{}}
    status.textContent='Location detail loaded from indexed map and game datasets. Exact tile layouts and scripted warps are not included.';
  }
  async function route(map,q){if(!q){status.textContent='Enter a destination area.';return;}const live=idOf(loc());let start=from.value.trim()||live;if(start&&!map.sections[start])start=sectionMatches(map,start)[0]?.[0];if(!start||!map.sections[start]){status.textContent='Load Unbound or enter a start map ID/area.';return;}const dest=sectionMatches(map,q);if(!dest.length){status.textContent='No destination section matched.';return;}const graph=map.routeGraph||{},prev=new Map([[start,null]]),edgeMap=new Map(),queue=[start];while(queue.length){const at=queue.shift();if(dest.some(x=>x[0]===at))break;for(const e of graph[at]||[]){if(!map.sections[e.to]||prev.has(e.to))continue;prev.set(e.to,at);edgeMap.set(e.to,e);queue.push(e.to);}}const end=dest.map(x=>x[0]).find(x=>prev.has(x));if(!end){status.textContent='No route in the recorded map-header graph. Scripted warps may be missing.';return;}const path=[];for(let x=end;x;x=prev.get(x))path.unshift(x);const c=card('Candidate route: '+nameOf(map,start)+' → '+nameOf(map,end),path.length+' map sections. Some links have unconfirmed walkability.');const line=document.createElement('div');line.className='atlas-route';path.forEach((id,i)=>{if(i){const a=document.createElement('span');a.className='atlas-route-arrow';a.textContent='→';line.append(a);}const b=button((i+1)+'. '+nameOf(map,id)+' ['+id+']',()=>showSection(map,id));b.className='atlas-route-step';line.append(b);});c.append(line);path.slice(1).forEach(id=>{const e=edgeMap.get(id);if(e){const p=document.createElement('p');p.className='atlas-muted';p.textContent=e.direction+' transition · '+(e.walkableConfirmed?'walkability confirmed':'walkability unconfirmed');c.append(p);}});status.textContent='Found a candidate route of '+path.length+' map sections.';}
  function renderWorldMap(map,q){
    results.replaceChildren();
    const sections=map.sections||{},metadata=map.sectionMetadata||{},catalog=Object.values(map.locationCatalog||{});
    const groups=new Map();
    for(const [id,section] of Object.entries(sections)){
      const meta=metadata[id]||{},group=Number.isInteger(meta.mapGroup)?meta.mapGroup:Number(id.split('.')[0])||0;
      if(!groups.has(group))groups.set(group,[]);
      groups.get(group).push({id,section,meta});
    }
    for(const rows of groups.values())rows.sort((a,b)=>(a.meta.mapNumber??Number(a.id.split('.')[1]))-(b.meta.mapNumber??Number(b.id.split('.')[1])));
    const cols=7,groupGapX=26,groupGapY=24,groupW=220,slotH=27;
    const ordered=[...groups.entries()].sort((a,b)=>a[0]-b[0]);
    const rowHeights=[];
    ordered.forEach(([,items],i)=>{const h=68+Math.ceil(items.length/5)*slotH;const row=Math.floor(i/cols);rowHeights[row]=Math.max(rowHeights[row]||0,h);});
    const rowY=[];let totalH=30;
    rowHeights.forEach((h,i)=>{rowY[i]=totalH;totalH+=h+groupGapY;});
    const totalW=cols*(groupW+groupGapX)+30,positions=new Map(),groupPositions=new Map();
    ordered.forEach(([group,items],i)=>{
      const col=i%cols,row=Math.floor(i/cols),x=15+col*(groupW+groupGapX),y=rowY[row],h=68+Math.ceil(items.length/5)*slotH;
      groupPositions.set(group,{x,y,h});
      items.forEach((item,j)=>positions.set(item.id,{x:x+17+(j%5)*37,y:y+49+Math.floor(j/5)*slotH}));
    });
    const n=norm(q),matches=new Set();
    if(n)for(const [id,item] of Object.entries(sections))if(norm(id+' '+item.name).includes(n))matches.add(id);
    if(n)for(const item of catalog)if(norm(item.name+' '+(item.aliases||[]).join(' ')).includes(n))for(const id of item.mapSectionIds||[])matches.add(id);
    const svgNS='http://www.w3.org/2000/svg',svg=document.createElementNS(svgNS,'svg');
    svg.setAttribute('viewBox','0 0 '+totalW+' '+totalH);svg.setAttribute('role','img');svg.setAttribute('aria-label','Schematic Pokémon Unbound map-section atlas; grouped by map group, not geographic coordinates.');
    svg.style.width='100%';svg.style.height='auto';svg.style.minWidth='900px';svg.style.touchAction='none';svg.style.cursor='grab';
    const viewport=document.createElementNS(svgNS,'g');svg.append(viewport);
    const make=(tag,attrs,parent=viewport)=>{const el=document.createElementNS(svgNS,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));parent.append(el);return el;};
    for(const [group,items] of ordered){
      const gp=groupPositions.get(group);
      make('rect',{x:gp.x,y:gp.y,width:groupW,height:gp.h,rx:12,fill:'currentColor','fill-opacity':'.035',stroke:'currentColor','stroke-opacity':'.24'});
      const heading=make('text',{x:gp.x+12,y:gp.y+23,fill:'currentColor','font-size':14,'font-weight':700});
      heading.textContent='MAP GROUP '+group+' · '+items.length+' sections';
    }
    const drawn=new Set();
    for(const [id] of Object.entries(sections))for(const edge of map.routeGraph?.[id]||[]){
      if(!positions.has(id)||!positions.has(edge.to))continue;
      const key=[id,edge.to].sort().join('|');if(drawn.has(key))continue;drawn.add(key);
      const a=positions.get(id),b=positions.get(edge.to);
      make('path',{d:'M '+a.x+' '+a.y+' L '+b.x+' '+b.y,fill:'none',stroke:'currentColor','stroke-opacity':'.22','stroke-width':1.5});
    }
    for(const [group,items] of ordered)for(const item of items){
      const p=positions.get(item.id),active=matches.has(item.id),catalogNames=catalog.filter(x=>(x.mapSectionIds||[]).includes(item.id)).map(x=>x.name);
      const g=make('g',{transform:'translate('+p.x+' '+p.y+')',role:'button','aria-label':item.section.name+' map section '+item.id,tabindex:0});
      g.style.cursor='pointer';g.style.opacity=n&&!active?'.28':'1';
      make('rect',{x:-14,y:-10,width:29,height:21,rx:5,fill:active?'#7c3aed':'currentColor','fill-opacity':active?'1':'.10',stroke:active?'#a78bfa':'currentColor','stroke-opacity':active?'1':'.55','stroke-width':active?2:1},g);
      const label=make('text',{x:0,y:4,'text-anchor':'middle',fill:active?'#fff':'currentColor','font-size':9,'font-weight':700},g);label.textContent=item.meta.mapNumber??item.id.split('.')[1];
      const tip=make('title',{},g);tip.textContent=item.section.name+' ['+item.id+']'+(catalogNames.length?' · '+catalogNames.join(', '):'');
      g.addEventListener('click',()=>showSection(map,item.id));
      g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();showSection(map,item.id);}});
    }
    const c=card('Borrius visual map · '+Object.keys(sections).length+' map sections', 'Schematic connection atlas grouped by map group. Nodes are clickable; lines show recorded map-header connections. It is not a geographic map and is not to scale because verified world coordinates and full tile maps are not in the source data.');
    const controls=document.createElement('div');controls.className='atlas-map-controls';
    const zoomLabel=document.createElement('span');zoomLabel.className='atlas-muted';zoomLabel.textContent='Zoom / pan · click a section to inspect it';controls.append(zoomLabel);
    let scale=1,tx=0,ty=0,drag=null;
    const apply=()=>viewport.setAttribute('transform','translate('+tx+' '+ty+') scale('+scale+')');
    const control=(label,fn)=>{const b=button(label,fn);b.className='secondary';controls.append(b);};
    control('−',()=>{scale=Math.max(.35,scale-.15);apply();});
    control('+',()=>{scale=Math.min(3,scale+.15);apply();});
    control('Reset view',()=>{scale=1;tx=0;ty=0;apply();});
    svg.addEventListener('pointerdown',e=>{if(e.target.closest('g[role="button"]'))return;drag={x:e.clientX-tx,y:e.clientY-ty};svg.setPointerCapture(e.pointerId);svg.style.cursor='grabbing';});
    svg.addEventListener('pointermove',e=>{if(!drag)return;tx=e.clientX-drag.x;ty=e.clientY-drag.y;apply();});
    const stop=()=>{drag=null;svg.style.cursor='grab';};
    svg.addEventListener('pointerup',stop);svg.addEventListener('pointercancel',stop);
    svg.addEventListener('wheel',e=>{e.preventDefault();scale=Math.max(.35,Math.min(3,scale+(e.deltaY<0?.1:-.1)));apply();},{passive:false});
    const frame=document.createElement('div');frame.className='atlas-map-frame';frame.append(svg);
    c.append(controls,frame);
    const legend=document.createElement('p');legend.className='atlas-muted';legend.textContent='Purple nodes match your search. Gray nodes are other map sections. Click any node to open its location details.';
    c.append(legend);
    if(n)status.textContent=matches.size+' map sections highlighted for “'+q+'”.';
    else status.textContent='Visual map ready: '+ordered.length+' map groups and '+Object.keys(sections).length+' map sections. Drag to pan, scroll or use buttons to zoom.';
  }
  function renderCaves(map,q){
    results.replaceChildren();const entries=Object.entries(map.caveSectionIndex?.entries||{}),n=norm(q);
    const rows=entries.filter(([name,v])=>!n||norm(name+' '+v.mapSectionIds.join(' ')).includes(n));
    for(const [name,v] of rows){
      const ids=v.mapSectionIds||[],c=card(name,ids.length+' indexed map sections · '+(v.recordedConnections||[]).length+' recorded internal/edge connections.');
      const note=document.createElement('p');note.className='atlas-muted';note.textContent='Sections are listed by source map ID, not claimed floor order. Verified floor labels are unavailable.';c.append(note);
      const grid=document.createElement('div');grid.className='atlas-cave-sections';
      for(const id of ids){const meta=map.sectionMetadata?.[id]||{},count=(map.sections[id]?.connections||[]).length;const b=button(id+' · '+count+' exits',()=>showSection(map,id));b.className='atlas-cave-section';grid.append(b);}
      c.append(grid);
      for(const edge of v.recordedConnections||[]){const p=document.createElement('p');p.textContent=edge.from+' '+edge.direction+' → '+edge.target+' · '+(edge.traversableEdgePair?'paired crossing recorded':'walkability unconfirmed');c.append(p);}
    }
    status.textContent=rows.length+' cave/underground location groups shown. This uses documented map sections and connections; missing links are not assumed to be nonexistent.';
  }
  async function run(){
    results.replaceChildren();const q=query.value.trim(),n=norm(q),kind=mode.value;status.textContent='Loading '+kind+'…';
    try{
      const map=await load('unbound-map.json');renderStats(map);
      if(kind==='locations'){const rows=sectionMatches(map,q);for(const [id,s] of rows){const c=card(s.name+' ['+id+']',(s.connections||[]).length+' outgoing · '+(map.worldIndex?.reverseConnections?.[id]||[]).length+' incoming links.');c.append(button('Inspect connections',()=>showSection(map,id)));}status.textContent=rows.length+' map sections shown.';return;}
      if(kind==='worldmap'){renderWorldMap(map,q);return;}
      if(kind==='caves'){renderCaves(map,q);return;}
      if(kind==='route'){await route(map,q);return;}
      if(kind==='compare'){const a=sectionMatches(map,q),b=sectionMatches(map,from.value.trim());if(!q||!from.value.trim()){status.textContent='Enter the first area in Search and the second area in the optional field.';return;}if(!a.length||!b.length){status.textContent='One of those areas did not match.';return;}const exits=rows=>new Set(rows.flatMap(([id,s])=>(s.connections||[]).map(e=>e.target)));const ax=exits(a),bx=exits(b),shared=[...ax].filter(id=>bx.has(id));card('Compare: '+q+' vs '+from.value.trim(),a.length+' sections / '+a.reduce((n,x)=>n+x[1].connections.length,0)+' exits versus '+b.length+' sections / '+b.reduce((n,x)=>n+x[1].connections.length,0)+' exits. Shared adjacent sections: '+(shared.length?shared.map(id=>nameOf(map,id)+' ['+id+']').join(', '):'none recorded')+'. This is graph comparison, not physical distance.');status.textContent='Map comparison complete.';return;}
      if(kind==='network'){
        const startId=(q&&sectionMatches(map,q)[0]?.[0])||idOf(loc());
        if(!startId||!map.sections[startId]){status.textContent='Load Unbound or search a starting area for the connection graph.';return;}
        const distance=new Map([[startId,0]]),queue=[startId];
        while(queue.length){const at=queue.shift(),depth=distance.get(at);if(depth>=2)continue;for(const edge of map.routeGraph?.[at]||[]){if(!map.sections[edge.to]||distance.has(edge.to))continue;if(distance.size>=25)continue;distance.set(edge.to,depth+1);queue.push(edge.to);}}
        const nodes=[...distance.keys()],svgNS='http://www.w3.org/2000/svg',svg=document.createElementNS(svgNS,'svg');
        svg.setAttribute('viewBox','0 0 640 480');svg.setAttribute('role','img');svg.setAttribute('aria-label','Recorded map connection network around '+nameOf(map,startId));svg.style.width='100%';svg.style.height='auto';svg.style.maxHeight='440px';
        const positions=new Map(),layers=[...distance.entries()].reduce((a,[id,d])=>((a[d]||=[]).push(id),a),{});
        positions.set(startId,{x:320,y:240});
        for(const depth of [1,2]){const list=layers[depth]||[],radius=depth===1?115:215;list.forEach((id,i)=>{const angle=(Math.PI*2*i/Math.max(1,list.length))-Math.PI/2;positions.set(id,{x:320+Math.cos(angle)*radius,y:240+Math.sin(angle)*radius});});}
        const drawn=new Set();
        for(const id of nodes)for(const edge of map.routeGraph?.[id]||[]){if(!positions.has(edge.to))continue;const key=[id,edge.to].sort().join('|');if(drawn.has(key))continue;drawn.add(key);const a=positions.get(id),b=positions.get(edge.to),line=document.createElementNS(svgNS,'line');line.setAttribute('x1',a.x);line.setAttribute('y1',a.y);line.setAttribute('x2',b.x);line.setAttribute('y2',b.y);line.setAttribute('stroke','currentColor');line.setAttribute('stroke-opacity','.4');line.setAttribute('stroke-width','2');svg.append(line);}
        for(const id of nodes){const p=positions.get(id),g=document.createElementNS(svgNS,'g');g.style.cursor='pointer';const circle=document.createElementNS(svgNS,'circle');circle.setAttribute('cx',p.x);circle.setAttribute('cy',p.y);circle.setAttribute('r',id===startId?'12':'8');circle.setAttribute('fill',id===startId?'currentColor':'none');circle.setAttribute('stroke','currentColor');circle.setAttribute('stroke-width','2');const label=document.createElementNS(svgNS,'text');label.setAttribute('x',p.x+12);label.setAttribute('y',p.y-10);label.setAttribute('fill','currentColor');label.setAttribute('font-size','11');label.textContent=nameOf(map,id).slice(0,24)+' ['+id+']';g.append(circle,label);g.addEventListener('click',()=>showSection(map,id));svg.append(g);}
        const c=card('Map connection network around '+nameOf(map,startId),'Topological graph of '+nodes.length+' nearby map sections. Layout is illustrative, not geographic or to scale.');c.append(svg);status.textContent='Click a node to inspect its recorded exits.';return;
      }
      if(kind==='visited'){for(const v of read(HISTORY)){const c=card(v.name+' ['+v.id+']','Last visited '+new Date(v.at).toLocaleString()+' · tile '+v.x+','+v.y);c.append(button('Inspect',()=>showSection(map,v.id)));}status.textContent=read(HISTORY).length+' locally tracked visits.';return;}
      if(kind==='encounters'){const d=await load('unbound-encounters.json'),live=idOf(loc());let rows=[];if(n){const species=Object.entries(d.bySpecies||{}).filter(([k,v])=>k.includes(n)||norm(v.species).includes(n));if(species.length)rows=species.flatMap(([,v])=>v.occurrences||[]);else rows=d.maps.filter(m=>norm(m.sectionName).includes(n)).flatMap(m=>Object.entries(m.encounters).flatMap(([method,t])=>t.slots.map(x=>({...x,mapName:m.sectionName,sectionId:m.sectionId,method}))));}else rows=d.maps.filter(m=>m.sectionId===live).flatMap(m=>Object.entries(m.encounters).flatMap(([method,t])=>t.slots.map(x=>({...x,mapName:m.sectionName,sectionId:m.sectionId,method}))));for(const x of rows.slice(0,100)){const c=card(x.species+' — '+x.mapName,(x.method||'')+' · levels '+x.minLevel+'–'+x.maxLevel+(x.sectionId?' · '+x.sectionId:''));c.append(markFound('enc:'+x.species+'|'+x.sectionId,x.species+' encounter'));}status.textContent=rows.length+' encounter records matched.';return;}
      if(kind==='items'){const d=await load('unbound-items.json');const rows=d.items.filter(x=>!n||norm(x.name+' '+(x.locations||[]).map(l=>l.label).join(' ')).includes(n));for(const x of rows.slice(0,100)){const c=card(x.name+' ('+x.category+')',(x.locations||[]).map(l=>l.label).join('; ')||'No location text.');c.append(markFound('item:'+x.key,x.name));}status.textContent=rows.length+' items matched.';return;}
      if(kind==='hidden'){const d=await load('unbound-field-guide.json');const rows=d.hiddenItems.filter(x=>!n||norm(x.item+' '+x.location).includes(n));for(const x of rows.slice(0,100)){const c=card(x.item+' — '+x.location,(x.mapSectionIds||[]).join(', ')+' · exact tile coordinates not supplied.');c.append(markFound('hidden:'+x.location+':'+x.item,x.item));}status.textContent=rows.length+' hidden item records matched.';return;}
      if(kind==='trainers'){const d=await load('unbound-trainers.json');const rows=d.battles.filter(x=>!n||norm(x.trainer+' '+x.location+' '+x.category+' '+(x.mode||'')).includes(n));for(const x of rows.slice(0,80)){const c=card(x.trainer+' — '+x.location,(x.mode||'Vanilla')+' · '+x.category+' · '+(x.team||[]).map(p=>p.name+' Lv.'+p.level).join(', '));c.append(markFound('trainer:'+x.id,x.trainer+' battle'));}status.textContent=rows.length+' trainer records matched.';return;}
      if(kind==='npcs'){const d=await load('unbound-npcs.json');const rows=d.entries.filter(x=>!n||norm(x.name+' '+x.location+' '+x.role).includes(n));for(const x of rows.slice(0,100)){const c=card('['+x.role+'] '+x.name,x.location||'Location not supplied');c.append(markFound(x.id,x.name));}status.textContent=rows.length+' NPC/service records matched. Generic dialogue and exact NPC tiles are not imported.';return;}
      if(kind==='puzzles'){const d=await load('unbound-puzzles.json');const rows=d.entries.filter(x=>!n||norm(x.name+' '+x.area+' '+x.id).includes(n));for(const x of rows){const c=card(x.name+' — '+x.area,'Related missions: '+x.relatedMissionIds.map(id=>'#'+id).join(', ')+' · tile layouts not imported.');const a=document.createElement('a');a.href=x.wikiUrl;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Open puzzle guide';c.append(a);}status.textContent=rows.length+' puzzle references matched.';return;}
      if(kind==='missions'||kind==='progression'){const d=await load('unbound-missions.json');const rows=d.entries.filter(x=>!n||norm(x.id+' '+x.name+' '+x.location+' '+x.requirements+' '+x.objective).includes(n));for(const x of rows.slice(0,80)){const c=card('#'+x.id+' '+x.name+' ['+x.phase+'-game]',x.location+' · '+x.objective+' · Requirements: '+x.requirements+' · Reward: '+x.reward+' · Depends on: '+(x.prerequisiteMissionIds.length?x.prerequisiteMissionIds.map(y=>'#'+y).join(', '):'none explicitly listed'));const a=document.createElement('a');a.href=x.wikiUrl;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Open mission guide';c.append(a);c.append(markFound('mission:'+x.id,'mission '+x.name));}status.textContent=rows.length+' mission records matched; completion is tracked locally only.';return;}
      if(kind==='raids'){const shards=await Promise.all([1,2,3,4].map(i=>load('unbound-raids-'+String(i).padStart(2,'0')+'.json')));const all=shards.flatMap(x=>x.raids),rows=all.filter(x=>!n||norm(x.pokemon+' '+x.location+' '+x.starTier+' '+x.requirement).includes(n));for(const x of rows.slice(0,80)){const c=card(x.pokemon+' — '+x.location,x.starTier+' · Lv. '+x.level+' · '+(x.requirement||'Requirement not specified')+' · Drops: '+(x.drops||[]).slice(0,8).map(y=>y.item+' '+y.chance+'%').join(', '));c.append(markFound('raid:'+x.location+':'+x.pokemon,x.pokemon+' raid'));}status.textContent=rows.length+' raid records matched across 32 dens.';return;}
      if(kind==='swarms'||kind==='events'||kind==='legendary'){const d=await load('unbound-field-guide.json');if(kind==='legendary'){const rows=d.legendaries.filter(x=>!n||norm(x.name+' '+x.location+' '+x.method).includes(n));for(const x of rows.slice(0,80)){const c=card(x.name+' — '+x.location,x.method||'Encounter details in source.');c.append(markFound('legendary:'+x.name,x.name));}status.textContent=rows.length+' legendary records matched.';return;}if(kind==='swarms'){const rows=(d.swarms.species||[]).filter(x=>!n||norm(x.pokemon+' '+x.location).includes(n));for(const x of rows.slice(0,80))card(x.pokemon+' — '+x.location,(x.hours||[]).join(', ')||'Check the in-game time window.');status.textContent=rows.length+' swarm species matched.';return;}const swarms=d.swarms.species||[],cafe=[...(d.magnoliaCafe.mainGame||[]),...(d.magnoliaCafe.postGame||[])];for(const x of swarms.slice(0,30))card('Swarm: '+x.pokemon,x.location+' · '+((x.hours||[]).join(', ')||'time varies'));for(const x of cafe.slice(0,20))card('Magnolia Cafe',JSON.stringify(x).slice(0,350));status.textContent='Daily events reference loaded. In-game time is not automatically read.';return;}
      if(kind==='poi'||kind==='nearby'||kind==='explore'){const d=await load('unbound-poi.json'),live=idOf(loc());let rows=d.entries.filter(x=>{const area=kind==='nearby'||kind==='explore'?live?x.mapSectionIds?.includes(live):false:!n||norm(x.name+' '+x.location+' '+x.type).includes(n);const textMatch=!n||norm(x.name+' '+x.location+' '+x.type).includes(n);return area&&textMatch;});if(kind==='explore'){const done=found();rows=rows.filter(x=>!done.has(x.id));}for(const x of rows.slice(0,100)){const c=card('['+x.type+'] '+x.name,x.location||'Location not supplied'+(x.mapSectionIds?.length?' · '+x.mapSectionIds.join(', '):''));c.append(markFound(x.id,x.name));}if(kind==='nearby'||kind==='explore'){const enc=await load('unbound-encounters.json');for(const m of enc.maps.filter(x=>x.sectionId===live)){const species=[...new Set(Object.values(m.encounters).flatMap(t=>t.slots.map(z=>z.species)))];card('Wild Pokémon: '+m.sectionName,species.join(', '));}}status.textContent=rows.length+' point-of-interest records'+(live?' for '+live:'')+'. Area-level records; exact tile coordinates are generally unavailable.';return;}
      status.textContent='Choose a supported atlas mode.';
    }catch(e){status.textContent='Atlas error: '+e.message;}
  }
  form.addEventListener('submit',e=>{e.preventDefault();run();});
  $('unbound-atlas-refresh').addEventListener('click',()=>{cache.clear();run();});
  mode.addEventListener('change',()=>{if(['nearby','explore','visited'].includes(mode.value))run();});
  trackLocation().catch(()=>{});setInterval(()=>trackLocation().catch(()=>{}),2500);
  renderStats();status.textContent='Atlas ready. Load Pokémon Unbound to enable live location, nearby and route tools.';
})();