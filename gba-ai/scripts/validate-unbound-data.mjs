import { readFile } from 'node:fs/promises';
import path from 'node:path';
const root=path.resolve('gba-ai/data');
const read=async file=>JSON.parse(await readFile(path.join(root,file),'utf8'));
const assert=(condition,message)=>{if(!condition)throw new Error(message);};
const [map,enc,field,items,trainers,missions,poi,npcs,puzzles,progression,geometry,warps,raidIndex,worldIndex]=await Promise.all([
  'unbound-map.json','unbound-encounters.json','unbound-field-guide.json','unbound-items.json',
  'unbound-trainers.json','unbound-missions.json','unbound-poi.json','unbound-npcs.json','unbound-puzzles.json','unbound-progression.json',
  'unbound-map-geometry.json','unbound-warps.json','unbound-raids-index.json','unbound-world-index.json'
].map(read));
const ids=new Set(Object.keys(map.sections||{}));
assert(ids.size>0,'Map database is empty.');
let edges=0,brokenEdges=[];
for(const [id,section] of Object.entries(map.sections||{}))for(const edge of section.connections||[]){
  edges++;if(!ids.has(edge.target))brokenEdges.push({from:id,to:edge.target});
}
assert(!brokenEdges.length,'Broken map links: '+JSON.stringify(brokenEdges.slice(0,10)));
assert(enc.maps?.length>0,'Encounter map data is empty.');
const invalidEncounterIds=enc.maps.filter(row=>row.sectionId&&!ids.has(row.sectionId));
assert(!invalidEncounterIds.length,'Encounter map references missing sections.');
assert(Object.keys(enc.bySpecies||{}).length>0,'Species encounter index is empty.');
for(const row of field.hiddenItems||[])for(const id of row.mapSectionIds||[])assert(ids.has(id),'Hidden item references missing map section '+id);
for(const row of field.shops||[])for(const id of row.mapSectionIds||[])assert(ids.has(id),'Shop references missing map section '+id);
for(const row of poi.entries||[])for(const id of row.mapSectionIds||[])assert(ids.has(id),'POI references missing map section '+id);
assert(items.items?.length>0,'Item database is empty.');
assert(trainers.battles?.length>0,'Trainer database is empty.');
const missionIds=new Set((missions.entries||[]).map(row=>row.id));
assert(missionIds.size===84,'Expected 84 unique missions, found '+missionIds.size);
for(const mission of missions.entries)for(const dependency of mission.prerequisiteMissionIds||[])assert(missionIds.has(dependency),'Mission #'+mission.id+' depends on missing mission #'+dependency);
assert(progression.missionGraph?.length===missionIds.size,'Mission graph count mismatch.');
assert(geometry.coverage.recordedCardinalLinks===edges,'Geometry link count does not match map database.');
assert(warps.recordedMapHeaderLinks?.length===edges,'Warp/header-link index count mismatch.');
let raidCount=0,dropCount=0,raidDens=new Set();
for(let i=1;i<=4;i++){
  const shard=await read('unbound-raids-'+String(i).padStart(2,'0')+'.json');
  raidCount+=shard.raids.length;for(const row of shard.raids){raidDens.add(row.location);dropCount+=(row.drops||[]).length;}
}
assert(raidCount===raidIndex.stats.raidRecords,'Raid record count mismatch.');
assert(dropCount===raidIndex.stats.dropRecords,'Raid drop count mismatch.');
assert(raidDens.size===raidIndex.stats.dens,'Raid den count mismatch.');
assert(worldIndex.counts.mapSections===ids.size,'World index map section count mismatch.');
assert(worldIndex.counts.poiRecords===poi.entries.length,'World index POI count mismatch.');
assert(npcs.entries.length>0,'NPC/service index is empty.');
assert(puzzles.entries.length>0,'Puzzle reference index is empty.');
for(const puzzle of puzzles.entries)for(const id of puzzle.relatedMissionIds||[])assert(missionIds.has(id),'Puzzle references missing mission #'+id);
assert(worldIndex.counts.missionRecords===missions.entries.length,'World index mission count mismatch.');
console.log(JSON.stringify({
  valid:true,mapSections:ids.size,mapGroups:Object.keys(map.worldIndex?.byMapGroup||{}).length,
  mapEdges:edges,encounterMaps:enc.maps.length,linkedEncounterMaps:enc.stats.linkedToCurrentMap,
  speciesKeys:Object.keys(enc.bySpecies).length,items:items.items.length,hiddenItems:field.hiddenItems.length,
  shops:field.shops.length,trainers:trainers.battles.length,missions:missions.entries.length,
  missionsWithDependencies:progression.missionGraph.filter(row=>row.dependsOn.length).length,
  poi:poi.entries.length,npcs:npcs.entries.length,puzzleReferences:puzzles.entries.length,raidDens:raidDens.size,raidRecords:raidCount,raidDrops:dropCount,
  tileCollisionGrids:geometry.coverage.tileCollisionGrids,scriptedWarps:warps.coverage.scriptedWarpRecords
},null,2));
