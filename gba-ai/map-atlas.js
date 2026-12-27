(() => {
  'use strict';
  const byId = (id) => document.getElementById(id);
  const form = byId('unbound-atlas-form');
  if (!form) return;
  const queryInput = byId('unbound-atlas-query');
  const modeInput = byId('unbound-atlas-mode');
  const fromInput = byId('unbound-atlas-from');
  const resultsEl = byId('unbound-atlas-results');
  const statusEl = byId('unbound-atlas-status');
  const currentEl = byId('unbound-atlas-current');
  const statsEl = byId('unbound-atlas-stats');
  const DATA = '/gba-ai/data/';
  const loaded = new Map();
  const HISTORY_KEY = 'gbaemu-unbound-map-history-v1';
  const FOUND_KEY = 'gbaemu-unbound-discoveries-v1';
  const getList = (key) => { try { const v=JSON.parse(localStorage.getItem(key)||'[]'); return Array.isArray(v)?v:[]; } catch { return []; } };
  const saveList = (key, value) => { try { localStorage.setItem(key,JSON.stringify(value)); } catch {} };
  const norm = (s) => String(s||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const load = async (file) => {
    if (loaded.has(file)) return loaded.get(file);
    const promise = fetch(DATA+file,{cache:'force-cache'}).then(r=>{if(!r.ok)throw new Error(file+' HTTP '+r.status);return r.json();});
    loaded.set(file,promise);
    try { const data=await promise;loaded.set(file,data);return data; } catch(e){loaded.delete(file);throw e;}
  };
  const escapeText = (s) => String(s??'');
  const create = (tag,cls,text) => {const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=escapeText(text);return el;};
  const mapId = (loc) => loc && Number.isInteger(loc.mapGroup)&&Number.isInteger(loc.mapNumber) ? loc.mapGroup+'.'+loc.mapNumber : null;
  const sectionName = (map,id) => map.sections?.[id]?.name || id;
  const history = () => getList(HISTORY_KEY);
  const found = () => getList(FOUND_KEY);
  const recordVisit = async () => {
    const loc=window.__gbaReadUnboundLocation?.();
    if(!loc)return;
    const id=mapId(loc);if(!id)return;
    const map=await load('unbound-map.json').catch(()=>null);
    const name=map?sectionName(map,id):id;
    let h=history();
    if(h[0]?.id!==id)h.unshift({id,name,at:Date.now(),x:loc.x,y:loc.y});
    else {h[0].name=name;h[0].at=Date.now();h[0].x=loc.x;h[0].y=loc.y;}
    saveList(HISTORY_KEY,h.slice(0,250));
    currentEl.textContent='Current game location: '+name+' ['+id+'] · tile '+loc.x+', '+loc.y;
    renderStats(map);
  };
  function renderStats(map) {
    const visited=new Set(history().map(x=>x.id));
    const discoveries=found().length;
    statsEl.replaceChildren();
    for(const label of [visited.size+' map sections visited'+(map?' / '+Object.keys(map.sections).length:''),discoveries+' discoveries marked'])statsEl.append(create('span','atlas-stat',label));
  }
  function addCard(title,description,actions=[]) {
    const card=create('article','atlas-card');
    card.append(create('h4','',title));
    if(description)card.append(create('p','',description));
    for(const action of actions)card.append(action);
    resultsEl.append(card);
    return card;
  }
  function action(label,fn) {const b=create('button','',label);b.type='button';b.addEventListener('click',fn);return b;}
  function discoveryControl(id,label) {
    const key=id+'|'+label, checked=found().includes(key);
    const wrap=create('label','atlas-discovery');
    const input=create('input');input.type='checkbox';input.checked=checked;
    input.addEventListener('change',()=>{let list=found();list=input.checked?[...new Set([...list,key])]:list.filter(x=>x!==key);saveList(FOUND_KEY,list);renderStats();});
    wrap.append(input,create('span','',checked?'Found: '+label:'Mark found: '+label));
    return wrap;
  }
  async function inspectSection(map,id) {
    const sec=map.sections[id];if(!sec)return;
    resultsEl.replaceChildren();
    const inbound=map.worldIndex?.reverseConnections?.[id]||[];
    const card=addCard(sec.name+' ['+id+']','Map group '+id.split('.')[0]+' · map number '+id.split('.')[1]+' · '+(sec.connections||[]).length+' recorded exits · '+inbound.length+' incoming links.');
    card.append(action('Back to search',()=>runSearch()));
    for(const edge of sec.connections||[]){
      const target=sectionName(map,edge.target);
      card.append(create('p','',edge.direction+' → '+target+' ['+edge.target+'] · exit tile '+edge.x+','+edge.y+' · '+(edge.traversableEdgePair?'paired edge recorded':'walkability unconfirmed')));
      card.append(action('Inspect '+target,()=>inspectSection(map,edge.target)));
    }
    card.append(discoveryControl('section:'+id,'visited '+sec.name));
    statusEl.textContent='Section detail. Header connections are not tile-by-tile pathfinding.';
  }
  function resolveSections(map,query) {
    const n=norm(query);
    return Object.entries(map.sections).filter(([id,s])=>!n||norm(s.name).includes(n)||id===query).slice(0,30);
  }
  async function runRoute(map,query) {
    const loc=window.__gbaReadUnboundLocation?.();
    const start=fromInput.value.trim()||mapId(loc);
    if(!start||!map.sections[start]){statusEl.textContent='Load the supported Pokémon Unbound ROM or enter a valid start map ID.';return;}
    const destinations=resolveSections(map,query);
    if(!destinations.length){statusEl.textContent='No destination section matched.';return;}
    const graph=map.routeGraph||{}, queue=[start], prev=new Map([[start,null]]), edgeUsed=new Map();
    while(queue.length){const at=queue.shift();if(destinations.some(([id])=>id===at))break;
      for(const edge of graph[at]||[]){if(!map.sections[edge.to]||prev.has(edge.to))continue;prev.set(edge.to,at);edgeUsed.set(edge.to,edge);queue.push(edge.to);}
    }
    const end=destinations.map(([id])=>id).find(id=>prev.has(id));
    if(!end){statusEl.textContent='No route found in the recorded map-header connection graph. This does not prove the game has no scripted route.';return;}
    const path=[];for(let id=end;id;id=prev.get(id))path.unshift(id);
    const route=addCard('Candidate route: '+sectionName(map,start)+' → '+sectionName(map,end),path.length+' map sections. Connections are source-recorded map-header links; some are not confirmed walkable.');
    const line=create('div','atlas-route');
    path.forEach((id,i)=>{if(i)line.append(create('span','atlas-route-arrow','→'));const step=create('button','atlas-route-step',(i+1)+'. '+sectionName(map,id)+' ['+id+']');step.type='button';step.addEventListener('click',()=>inspectSection(map,id));line.append(step);});
    route.append(line);
    path.slice(1).forEach(id=>{const e=edgeUsed.get(id);if(e)route.append(create('p','atlas-muted',e.direction+' transition · '+(e.walkableConfirmed?'walkability confirmed':'walkability not confirmed')));});
  }
  async function runSearch() {
    resultsEl.replaceChildren();
    const query=queryInput.value.trim(), n=norm(query), mode=modeInput.value;
    statusEl.textContent='Loading '+mode+' data…';
    try {
      const map=await load('unbound-map.json');
      renderStats(map);
      if(mode==='route'){await runRoute(map,query);return;}
      if(mode==='locations'){
        const matches=resolveSections(map,query);
        for(const [id,sec] of matches){const card=addCard(sec.name+' ['+id+']',(sec.connections||[]).length+' outgoing links · '+(map.worldIndex?.reverseConnections?.[id]||[]).length+' incoming links.');card.append(action('Inspect connections',()=>inspectSection(map,id)));}
        statusEl.textContent=matches.length+' map sections shown.';
        return;
      }
      if(mode==='visited'){
        for(const v of history()){const card=addCard(v.name+' ['+v.id+']','Last seen '+new Date(v.at).toLocaleString()+' · last tile '+v.x+','+v.y);card.append(action('Inspect',()=>inspectSection(map,v.id)));}
        statusEl.textContent=history().length+' locally tracked map visits.';
        return;
      }
      if(mode==='encounters'){
        const data=await load('unbound-encounters.json');
        let matches=[];
        if(n&&data.bySpecies?.[n])matches=data.bySpecies[n].occurrences;
        else if(n){matches=data.maps.filter(m=>norm(m.sectionName).includes(n)).flatMap(m=>Object.entries(m.encounters).flatMap(([method,t])=>t.slots.map(x=>({...x,sectionName:m.sectionName,sectionId:m.sectionId,method}))))}
        else {const id=mapId(window.__gbaReadUnboundLocation?.());matches=data.maps.filter(m=>m.sectionId===id).flatMap(m=>Object.entries(m.encounters).flatMap(([method,t])=>t.slots.map(x=>({...x,sectionName:m.sectionName,sectionId:m.sectionId,method}))))}
        for(const x of matches.slice(0,80)){const card=addCard(x.species+' — '+x.sectionName,(x.method||'')+' · levels '+x.minLevel+'–'+x.maxLevel+(x.sectionId?' · '+x.sectionId:''));card.append(discoveryControl('enc:'+x.species+'|'+x.sectionId,x.species+' encounter'));}
        statusEl.textContent=matches.length+' encounter slots matched.';
        return;
      }
      if(mode==='items'||mode==='hidden'||mode==='trainers'||mode==='nearby'||mode==='explore'){
        const [items,field,trainers]=await Promise.all([load('unbound-items.json'),load('unbound-field-guide.json'),load('unbound-trainers.json')]);
        const id=mapId(window.__gbaReadUnboundLocation?.());
        const rows=[];
        const push=(kind,title,detail,key)=>rows.push({kind,title,detail,key});
        if(mode==='items'||mode==='nearby'||mode==='explore'){
          for(const item of items.items)for(const loc of item.locations||[]){
            const ids=loc.mapSectionIds||[];
            if((mode==='items'&&(!n||norm(item.name+' '+(loc.label||'')).includes(n)))||((mode==='nearby'||mode==='explore')&&id&&ids.includes(id)))push('Item',item.name,loc.label||'Location recorded',item.key+'|'+(loc.label||''));
          }
        }
        if(mode==='hidden'||mode==='nearby'||mode==='explore'){
          for(const x of field.hiddenItems||[])if((mode==='hidden'&&(!n||norm(x.item+' '+x.location).includes(n)))||((mode==='nearby'||mode==='explore')&&id&&(x.mapSectionIds||[]).includes(id)))push('Hidden item',x.item,x.location,'hidden|'+x.location+'|'+x.item);
        }
        if(mode==='trainers'||mode==='nearby'||mode==='explore'){
          for(const x of trainers.battles||[])if((mode==='trainers'&&(!n||norm(x.trainer+' '+x.location+' '+x.category+' '+(x.mode||'')).includes(n)))||((mode==='nearby'||mode==='explore')&&id&&(x.mapSectionIds||[]).includes(id)))push('Trainer',x.trainer+' — '+x.location,(x.mode||'Vanilla')+' · '+(x.category||'Trainer')+' · '+(x.team||[]).map(p=>p.name+' Lv.'+p.level).join(', '),'trainer|'+x.id);
        }
        if(mode==='nearby'||mode==='explore'){
          for(const x of field.legendaries||[])if(id&&(x.mapSectionIds||[]).includes(id))push('Legendary',x.name,x.location+' · '+x.method,'legendary|'+x.name);
          for(const x of field.shops||[])if(id&&(x.mapSectionIds||[]).includes(id))push('Shop',x.name||x.location||'Shop',x.location||JSON.stringify(x),'shop|'+(x.name||x.location));
          for(const m of (await load('unbound-encounters.json')).maps.filter(x=>x.sectionId===id))push('Wild encounters',m.sectionName,Object.entries(m.encounters).map(([method,t])=>method+': '+[...new Set(t.slots.map(s=>s.species))].join(', ')).join(' · '),'enc|'+id);
        }
        for(const x of rows.slice(0,100)){const card=addCard('['+x.kind+'] '+x.title,x.detail);card.append(discoveryControl(x.key,x.title));}
        statusEl.textContent=rows.length+' records matched'+(id?' for current map '+id:'')+'. Area-level only: most entries do not have exact tile coordinates.';
        return;
      }
      statusEl.textContent='Choose a supported atlas search mode.';
    } catch(error) {
      statusEl.textContent='Atlas error: '+error.message;
    }
  }
  form.addEventListener('submit',e=>{e.preventDefault();runSearch();});
  byId('unbound-atlas-refresh').addEventListener('click',()=>{loaded.clear();runSearch();});
  byId('unbound-atlas-mode').addEventListener('change',()=>{if(modeInput.value==='nearby'||modeInput.value==='explore'||modeInput.value==='visited')runSearch();});
  const poll=()=>recordVisit().catch(()=>{});
  poll();setInterval(poll,2500);
  renderStats();
  statusEl.textContent='Atlas ready. Load Pokémon Unbound to enable live-location features.';
})();