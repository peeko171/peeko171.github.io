import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve('gba-ai/data');
const SOURCES = {
  fieldGuide: 'https://raw.githubusercontent.com/jimineybillybob1/pokemon-unbound-field-guide/master/data/field-guide-data.json',
  guide: 'https://raw.githubusercontent.com/jimineybillybob1/pokemon-unbound-field-guide/master/data/guide-data.json',
  acquisition: 'https://raw.githubusercontent.com/jimineybillybob1/pokemon-unbound-field-guide/master/data/acquisition-data.json',
  battles: 'https://raw.githubusercontent.com/jimineybillybob1/pokemon-unbound-field-guide/master/data/battle-data.json',
  items: 'https://raw.githubusercontent.com/jimineybillybob1/pokemon-unbound-field-guide/master/data/items-data.json',
  legendaries: 'https://raw.githubusercontent.com/jimineybillybob1/pokemon-unbound-field-guide/master/data/legendary-data.json',
  encounters: 'https://raw.githubusercontent.com/ydarissep/Unbound-Pokedex/main/src/locations/encounters.json'
};
const today = new Date().toISOString();
const norm = value => String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const readJson = async file => JSON.parse(await readFile(path.join(ROOT, file), 'utf8'));
const writeJson = async (file, value) => writeFile(path.join(ROOT, file), JSON.stringify(value, null, 2) + '\n');
async function fetchJson(url) {
  const response = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'gbaemu-unbound-data-updater' } });
  if (!response.ok) throw new Error('Fetch failed ' + response.status + ': ' + url);
  return response.json();
}
await mkdir(ROOT, { recursive: true });
const map = await readJson('unbound-map.json');
const fetched = Object.fromEntries(await Promise.all(Object.entries(SOURCES).map(async ([key,url]) => [key, await fetchJson(url)])));
const field = fetched.fieldGuide;
const guide = fetched.guide;
const acquisition = fetched.acquisition;
const battles = fetched.battles;
const items = fetched.items;
const legendaries = fetched.legendaries;
const rawEncounters = fetched.encounters;
const version = field.meta?.gameVersion || guide.meta?.version || 'unknown';
if (map.gameVersion && map.gameVersion !== version) throw new Error('Map data version ' + map.gameVersion + ' does not match guide version ' + version);
const sections = map.sections || {};
const sectionNames = {};
for (const [id, section] of Object.entries(sections)) {
  const key = norm(section.name);
  (sectionNames[key] ||= []).push(id);
}
function sectionIds(name) {
  const key = norm(name);
  if (!key) return [];
  const indexed = map.locationIndex?.[key]?.ids;
  if (Array.isArray(indexed)) return indexed.filter(id => sections[id]);
  return sectionNames[key] || [];
}
function mapLocations(rows) {
  return (rows || []).map(row => ({ ...row, mapSectionIds: sectionIds(row.location || row.name) }));
}
function speciesLabel(raw) {
  return String(raw || '').replace(/^SPECIES_/, '').toLowerCase().replace(/_/g, ' ')
    .replace(/\b[a-z]/g, char => char.toUpperCase());
}
const maps = rawEncounters.map(record => {
  const id = record.mapGroup + '.' + record.mapNum;
  return {
    mapGroup: record.mapGroup, mapNumber: record.mapNum, mapName: record.mapName,
    sectionId: sections[id] ? id : null,
    sectionName: sections[id]?.name || record.mapName,
    encounters: Object.fromEntries(Object.entries(record.encounters || {}).map(([method, table]) => [method, {
      encounterRate: table.encounterRate ?? null,
      slots: (table.slots || []).map(slot => ({
        species: speciesLabel(slot.species), speciesId: slot.species,
        minLevel: slot.minLevel ?? null, maxLevel: slot.maxLevel ?? null
      }))
    }]))
  };
});
const bySpecies = {};
for (const record of maps) for (const [method, table] of Object.entries(record.encounters)) for (const slot of table.slots) {
  const key = norm(slot.species);
  (bySpecies[key] ||= { species: slot.species, occurrences: [] }).occurrences.push({
    sectionId: record.sectionId, mapGroup: record.mapGroup, mapNumber: record.mapNumber,
    mapName: record.sectionName, method, minLevel: slot.minLevel, maxLevel: slot.maxLevel
  });
}
const encounterData = {
  schemaVersion: 1, game: 'Pokemon Unbound', gameVersion: version, generatedAt: today,
  sources: [
    { name: 'Unbound-Pokedex', url: SOURCES.encounters, note: 'Map-group/map-number encounter tables; species constants retained.' },
    { name: 'Pokemon Unbound Field Guide', url: 'https://github.com/jimineybillybob1/pokemon-unbound-field-guide', version }
  ],
  stats: {
    mapRecords: maps.length, linkedToCurrentMap: maps.filter(x => x.sectionId).length,
    unlinkedRecords: maps.filter(x => !x.sectionId).length, speciesKeys: Object.keys(bySpecies).length
  },
  maps, bySpecies
};
const wildLocations = (guide.locations || []).map(row => ({
  name: row.name, day: row.day || [], night: row.night || [],
  source: row.source || 'Pokémon Unbound Location Guide ' + version,
  mapSectionIds: sectionIds(row.name)
}));
const fieldData = {
  schemaVersion: 1, gameVersion: version, generatedAt: today,
  sources: [{ name: 'Pokemon Unbound Field Guide', url: 'https://github.com/jimineybillybob1/pokemon-unbound-field-guide', version }],
  wildLocations,
  hiddenItems: mapLocations(field.hiddenItems?.entries || []),
  shops: mapLocations(field.shops?.entries || []),
  mining: field.mining || { sites: [] },
  swarms: field.swarms || { days: [], species: [], hours: [] },
  magnoliaCafe: field.magnoliaCafe || {},
  specialEncounters: mapLocations(acquisition.special || []),
  gifts: mapLocations(acquisition.gifts || []),
  trades: mapLocations(acquisition.trades || []),
  legendaries: mapLocations(legendaries.map(row => ({ ...row, location: row.location }))),
  coverage: {
    tileCoordinates: 'not supplied',
    missionDependencyGraph: 'stored in unbound-missions.json',
    puzzleLayouts: 'wiki-backed only',
    doorAndScriptedWarps: 'not supplied by imported sources'
  }
};
const itemRows = items.filter(row => (row.locations || []).length ||
  (row.costs || []).some(cost => cost.location !== 'Mainline baseline')).map(row => ({
    id: row.id, key: row.key, name: row.name, category: row.category,
    locations: (row.locations || []).map(location => typeof location === 'string'
      ? { label: location, mapSectionIds: sectionIds(location.replace(/^Hidden item - /i, '')) }
      : { ...location, mapSectionIds: sectionIds(location.location || location.name) }),
    costs: (row.costs || []).filter(cost => cost.location !== 'Mainline baseline'),
    move: row.move || null, provenance: row._provenance || null
  }));
const trainerData = {
  schemaVersion: 1, gameVersion: version, generatedAt: today, meta: battles.meta,
  battles: (battles.battles || []).map(row => ({ ...row, mapSectionIds: sectionIds(row.location) })),
  coverage: {
    total: (battles.battles || []).length,
    vanillaBossCoverage: 'incomplete; source dataset documents eight Vanilla Gym Leader rosters only',
    difficultyModes: ['Vanilla','Difficult','Expert','Insane'],
    sourceStatus: 'Some source workbooks are marked WIP; preserve source.status.'
  }
};
const denNames = [...new Set((acquisition.raids || []).map(row => row.location))].sort();
const denGroups = Array.from({ length: 4 }, (_, index) => denNames.slice(index * 8, (index + 1) * 8));
const raidShards = [];
for (let index = 0; index < 4; index++) {
  const selected = new Set(denGroups[index]);
  const rows = (acquisition.raids || []).filter(row => selected.has(row.location))
    .map(row => ({ ...row, mapSectionIds: sectionIds(row.location) }));
  const file = 'unbound-raids-' + String(index + 1).padStart(2,'0') + '.json';
  await writeJson(file, { schemaVersion: 1, gameVersion: version, shard: index + 1, shardCount: 4, denNames: denGroups[index], raids: rows });
  raidShards.push({ path: file, denNames: denGroups[index], raidRecords: rows.length });
}
const raidDropCount = (acquisition.raids || []).reduce((sum,row)=>sum+(row.drops||[]).length,0);
const raidIndex = {
  schemaVersion: 1, gameVersion: version, source: acquisition.meta?.raids?.source || 'Pokémon Unbound Raid Drops Table',
  sourceUrl: 'https://github.com/jimineybillybob1/pokemon-unbound-field-guide',
  sourceMeta: acquisition.meta?.raids || {}, shards: raidShards,
  stats: { dens: denNames.length, raidRecords: (acquisition.raids || []).length, dropRecords: raidDropCount }
};
const missions = await readJson('unbound-missions.json');
const links = [];
for (const [id, section] of Object.entries(sections)) for (const edge of section.connections || []) {
  links.push({
    from: id, fromName: section.name, direction: edge.direction, to: edge.target,
    toName: edge.targetName || sections[edge.target]?.name || edge.target,
    fromTile: { x: edge.x, y: edge.y }, toTile: { x: edge.targetX, y: edge.targetY },
    pairedWalkable: Boolean(edge.traversableEdgePair)
  });
}
const geometry = {
  schemaVersion: 1, gameVersion: version, source: map.source, coordinateModel: map.coordinateModel,
  coverage: {
    mapSections: Object.keys(sections).length, recordedCardinalLinks: links.length,
    sectionsWithCoordinates: Object.values(map.sectionMetadata || {}).filter(meta => (meta.coordinateReferences || []).length).length,
    tileCollisionGrids: 0, fullTileGeometryAvailable: false
  },
  sections: Object.fromEntries(Object.entries(sections).map(([id, section]) => [id, {
    name: section.name, mapGroup: Number(id.split('.')[0]), mapNumber: Number(id.split('.')[1]),
    floorLabel: map.sectionMetadata?.[id]?.floorLabel || null,
    coordinateReferences: map.sectionMetadata?.[id]?.coordinateReferences || [],
    connections: section.connections || [], tileGrid: null, collision: null
  }])),
  notes: ['Map-header geometry and exit-coordinate metadata only; not a complete tile map.','Collision, impassable tiles, ledges and door coordinates are not fabricated.']
};
const warps = {
  schemaVersion: 1, gameVersion: version, source: map.source, recordedMapHeaderLinks: links,
  doors: [], stairs: [], elevators: [], scriptedWarps: [],
  coverage: { cardinalMapHeaderLinks: links.length, scriptedWarpRecords: 0, doorCoordinates: 0 },
  notes: ['Cardinal map-header links are recorded; this is not a complete warp list.','Scripted transitions require a verified ROM map-event source.']
};
const poi = [];
for (const row of fieldData.hiddenItems) poi.push({ id:'hidden:'+row.location+':'+row.item,type:'hidden_item',name:row.item,location:row.location,mapSectionIds:row.mapSectionIds,coordinateStatus:'area_only',source:'Unbound Field Guide' });
for (const row of fieldData.shops) poi.push({ id:'shop:'+String(row.name||row.location),type:'shop',name:row.name||row.location||'Shop',location:row.location||null,mapSectionIds:row.mapSectionIds||[],coordinateStatus:'area_only',details:row,source:'Unbound Field Guide' });
for (const row of fieldData.mining.sites||[]) poi.push({ id:'mining:'+String(row.location||row.name),type:'mining_site',name:row.name||'Mining site',location:row.location||null,coordinateStatus:'area_only',details:row,source:'Unbound Field Guide' });
for (const row of fieldData.legendaries) poi.push({ id:'legendary:'+row.name,type:'legendary',name:row.name,location:row.location,mapSectionIds:row.mapSectionIds,coordinateStatus:'area_only',details:row,source:'Unbound Field Guide' });
for (const row of fieldData.specialEncounters) poi.push({ id:'special:'+row.pokemon+':'+row.location,type:'special_encounter',name:row.pokemon,location:row.location,mapSectionIds:row.mapSectionIds,coordinateStatus:'area_only',details:row,source:'Unbound Field Guide' });
for (const row of fieldData.gifts) poi.push({ id:'gift:'+row.pokemon+':'+row.location,type:'gift',name:row.pokemon,location:row.location,mapSectionIds:row.mapSectionIds,coordinateStatus:'area_only',details:row,source:'Unbound Field Guide' });
for (const row of fieldData.trades) poi.push({ id:'trade:'+row.pokemon+':'+row.location,type:'trade',name:row.pokemon,location:row.location,mapSectionIds:row.mapSectionIds,coordinateStatus:'area_only',details:row,source:'Unbound Field Guide' });
for (const item of itemRows) for (const location of item.locations) poi.push({ id:'item:'+item.key+':'+location.label,type:'item',name:item.name,location:location.label,mapSectionIds:location.mapSectionIds,coordinateStatus:'area_only',source:'Unbound Field Guide' });
for (const battle of trainerData.battles) poi.push({ id:'trainer:'+battle.id,type:'trainer',name:battle.trainer,location:battle.location,mapSectionIds:battle.mapSectionIds,coordinateStatus:'area_only',details:{difficulty:battle.mode||'Vanilla',category:battle.category,boss:Boolean(battle.boss)},source:'Unbound trainer documentation' });
const progression = {
  schemaVersion: 1, gameVersion: version, missionCount: missions.entries.length,
  missions: missions.entries.map(row => ({
    id:row.id,name:row.name,phase:row.phase,prerequisiteMissionIds:row.prerequisiteMissionIds,
    requirements:row.requirements,location:row.location,mapSectionIds:row.mapSectionIds,wikiUrl:row.wikiUrl
  })),
  missionGraph: missions.entries.map(row => ({
    id:row.id,dependsOn:row.prerequisiteMissionIds,
    unlocks:missions.entries.filter(other=>other.prerequisiteMissionIds.includes(row.id)).map(other=>other.id)
  })),
  raidUnlocks: acquisition.meta?.raids?.unlocks || [],
  coverage: {
    missionPrerequisites: 'Structured mission index; explicit prerequisite IDs only',
    badgeUnlocks: 'Raid star-tier unlock thresholds included',
    storyFlags: 'Not directly readable from current emulator RAM integration',
    doorGates: 'Not source-backed',
    saveCompletionState: 'Not yet integrated'
  }
};
const byType = Object.fromEntries([...new Set(poi.map(row=>row.type))].map(type=>[type,poi.filter(row=>row.type===type).length]));
const npcs = poi.filter(row=>['shop','trainer','gift','trade','special_encounter'].includes(row.type)).map(row=>({
  id:row.id,name:row.name,role:row.type,location:row.location,mapSectionIds:row.mapSectionIds||[],
  coordinateStatus:'area_only',details:row.details||null,source:row.source
}));
const puzzles = {
  schemaVersion:1,gameVersion:version,source:'Pokémon Unbound Wiki mission index',
  entries:[
    {id:'ancient-tablet-puzzles',name:'Ancient Tablet Puzzles',area:'Borrius',relatedMissionIds:['007'],
      wikiUrl:missions.entries.find(row=>row.id==='007')?.wikiUrl||'https://unboundwiki.com/missions/mission-007/',
      layoutAvailable:false,coordinateStatus:'not_imported'},
    {id:'tomb-of-borrius',name:'Tomb of Borrius',area:'Gurun Town region',relatedMissionIds:['076','079'],
      wikiUrl:missions.entries.find(row=>row.id==='076')?.wikiUrl||'https://unboundwiki.com/missions/mission-076/',
      layoutAvailable:false,coordinateStatus:'not_imported'}
  ],
  coverage:{verifiedTileLayouts:0,verifiedTileSolutions:0,sourceBackedReferences:2},
  notes:['Puzzle references only; no tile positions, switch states or move sequences are invented.']
};
const worldIndex = {
  schemaVersion:1,game:'Pokemon Unbound',gameVersion:version,generatedAt:today,
  sources:Object.values(SOURCES),
  datasets:[
    'unbound-map.json','unbound-map-geometry.json','unbound-warps.json','unbound-encounters.json',
    'unbound-field-guide.json','unbound-items.json','unbound-trainers.json','unbound-missions.json',
    'unbound-progression.json','unbound-poi.json','unbound-npcs.json','unbound-puzzles.json','unbound-raids-index.json',
    ...raidShards.map(row=>row.path)
  ],
  counts:{
    mapSections:Object.keys(sections).length,mapGroups:Object.keys(map.worldIndex?.byMapGroup||{}).length,
    locationCatalog:Object.keys(map.locationCatalog||{}).length,cardinalLinks:links.length,
    encounterMapRecords:maps.length,encounterSpeciesKeys:Object.keys(bySpecies).length,
    hiddenItems:fieldData.hiddenItems.length,shops:fieldData.shops.length,poiRecords:poi.length,
    poiByType:byType,npcRecords:npcs.length,puzzleReferences:puzzles.entries.length,trainerBattles:trainerData.battles.length,missionRecords:missions.entries.length,
    raidDens:raidIndex.stats.dens,raidRecords:raidIndex.stats.raidRecords,raidDrops:raidIndex.stats.dropRecords
  },
  coverage:{
    tileGeometry:'Map-header connections only; collision grids missing',
    warps:'Cardinal header links only; scripted transitions missing',
    poiCoordinates:'Area-level, not exact tiles',
    missions:'Structured 84-mission index with explicit dependencies',
    npcs:'Area-level NPC, trainer and service records; generic dialogue not imported',
    puzzles:'Wiki references only; no verified tile layouts',
    puzzles:'Wiki references only; no verified tile layouts',
    progression:'Mission prerequisites and raid unlock thresholds; story flags not yet read from save',
    visitedTracking:'Local browser history in atlas',
    discoveryTracking:'Local browser checkmarks in atlas'
  }
};
await writeJson('unbound-encounters.json', encounterData);
await writeJson('unbound-field-guide.json', fieldData);
await writeJson('unbound-items.json', { schemaVersion:1,gameVersion:version,source:'Pokemon Unbound Field Guide',sourceUrl:'https://github.com/jimineybillybob1/pokemon-unbound-field-guide',items:itemRows });
await writeJson('unbound-trainers.json', trainerData);
await writeJson('unbound-raids-index.json', raidIndex);
await writeJson('unbound-map-geometry.json', geometry);
await writeJson('unbound-warps.json', warps);
await writeJson('unbound-poi.json', { schemaVersion:1,gameVersion:version,source:'Version-matched Unbound Field Guide and trainer records',coordinatePolicy:'Area-level only unless exact tile coordinates are present in source.',entries:poi,stats:{total:poi.length,byType} });
await writeJson('unbound-npcs.json', { schemaVersion:1,gameVersion:version,source:'Unbound field guide and trainer records',entries:npcs,coverage:{structuredNpcAndServiceRecords:npcs.length,genericNpcDialogue:'not imported',exactCoordinates:'area-level only'} });
await writeJson('unbound-puzzles.json', puzzles);
await writeJson('unbound-progression.json', progression);
await writeJson('unbound-world-index.json', worldIndex);
console.log(JSON.stringify(worldIndex.counts,null,2));
