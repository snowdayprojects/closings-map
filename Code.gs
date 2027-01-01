/**
 * Minnesota School Closings Map
 * Lives inside a Google Sheet (Extensions > Apps Script).
 * Run setup() once, then deploy as a web app. See the "Closings Map" menu in the Sheet.
 */
const CONFIG = {
  TITLE: 'Minnesota School Closings Map',
  TZ: 'America/Chicago',
  FEED_NAME: 'FOX 9', // notices with no source of their own belong to this one
  // Each station is read on its own, so one being down never blocks the other.
  SOURCES: [
    { name: 'FOX 9', kind: 'fox', url: 'https://media.foxtv.com/kmsp/closings/closings.html' },
    { name: 'WCCO', kind: 'wcco', url: 'https://assets1.cbsnewsstatic.com/Integrations/SchoolClosings/PRODUCTION/CBS/wcco/WCCOclosings-CBS.xml' }
  ],
  SHARED_CALENDAR: 'https://closings.snowdayprojects.com/calendars.csv',
  CALENDAR_LINKS: 'https://closings.snowdayprojects.com/calendar-links.csv',
  BOUNDARY_URL: 'https://arcgis.metc.state.mn.us/arcgis/rest/services/LPH/Administrative_GDRS/FeatureServer/1/query',
  REFRESH_MINUTES: 5, // must be 1, 5, 10, 15 or 30
  SEASON: ['11-01', '04-30'], // first and last day closings are checked, unless the Season tab says otherwise
  NO_SCHOOLS: ['Franconia', 'Prinsburg'], // districts that send their students elsewhere
  MERGED: [['Carlton', 'Wrenshall'], ['Tracy Area', 'Milroy']] // now one district, but the state's map still draws both areas
};

const TABS = {
  OVERRIDES: 'Overrides', DAYS_OFF: 'Days off', CALENDARS: 'Calendars', AUTO: 'Auto days off', SHARED: 'Shared calendar', FINDER: 'Feed finder', ALIASES: 'Aliases', UNMATCHED: 'Unmatched',
  HISTORY: 'History', DISTRICTS: 'Districts', RECORD: 'Daily record', PASTE: 'Paste list', REPORTS: 'Other reports', CONFLICTS: 'Calendar check', CHECKS: 'Check record', SEASON: 'Season', GEO: '_Boundaries', STATE: '_State'
};

const RECORD_HEADERS = ['Date', 'District ID', 'District', 'Status', 'Details', 'Source', 'How it changed', 'Also listed'];

const PASTE_START = 7; // the list is pasted from this row down

const STATUS_LABELS = ['Closed', 'E-learning', 'Late start', 'Early dismissal', 'Activities', 'Other', 'Open'];

// Names stations may use that differ from the state's official name. Add more in the Aliases tab.
const DEFAULT_ALIASES = [
  ['Burnsville', 'Burnsville-Eagan-Savage'], ['Rosemount', 'Rosemount-Apple Valley-Eagan'],
  ['West St. Paul', 'West St. Paul-Mendota Hts.-Eagan'],
  ['North St. Paul-Maplewood', 'North St. Paul-Maplewood Oakdale'],
  ['BOLD', 'Bird Island-Olivia-Lake Lillian'], ['BBE', 'Belgrade-Brooten-Elrosa'],
  ['Atwater-Cosmos-Grove City', 'A.C.G.C.'], ['ACGC', 'A.C.G.C.'],
  ['Gibbon-Fairfax-Winthrop', 'GFW'], ['BHM', 'Buffalo-Hanover-Montrose'],
  ['Buffalo', 'Buffalo-Hanover-Montrose'], ['Chaska', 'Eastern Carver County'],
  ['New Richland-Hartland-Ellendale-Geneva', 'NRHEG'], ['Russell-Tyler-Ruthton', 'RTR'],
  ['Janesville-Waldorf-Pemberton', 'Janesville-Waldorf-Pemberton'], ['JWP', 'Janesville-Waldorf-Pemberton'],
  ['Two Harbors', 'Lake Superior'], ['Norwood Young America', 'Central'],
  ['ROCORI Cold Spring', 'Rocori'], ['HLWW', 'Howard Lake-Waverly-Winsted'],
  ['DGF', 'Dilworth-Glyndon-Felton'], ['WHA', 'Walker-Hackensack-Akeley'], ['TCU', 'Tri-City United'],
  ['GHEC', 'Granada Huntley East Chain'], ['GHEC Granada', 'Granada Huntley East Chain'],
  ['Sartell', 'Sartell-St. Stephen'], ['Sauk Rapids', 'Sauk Rapids-Rice'], ['Prior Lake', 'Prior Lake-Savage'],
  ['STMA', 'St. Michael-Albertville'], ['STMA Schools', 'St. Michael-Albertville'],
  ['Howard Lake', 'Howard Lake-Waverly-Winsted'], ['Long Prairie', 'Long Prairie-Grey Eagle'],
  ['Waterville-Elysian-Morris', 'Waterville-Elysian-Morristown'], // as FOX 9 lists it
  ['Carlton-Wrenshall', 'Carlton'], ['Tracy-Milroy', 'Tracy Area'] // see MERGED above
];

// Winter break 2026-27, first and last day off, used to fill the Days off tab the first time.
// Compiled list: minnesotaschoolcalendar.com (reviewed Nov 19, 2026). Edit the tab, not this list.
const WINTER_BREAK = {
  '2026-12-19|2027-01-03': 'Albert Lea,Austin,Big Lake,Bloomington,Columbia Heights,Delano,West St. Paul-Mendota Hts.-Eagan,Edina,Grand Rapids,Hopkins,Houston,Minneapolis,Mounds View,Orono,Proctor,Robbinsdale,Rochester,St. Cloud,St. Louis Park',
  '2026-12-22|2027-01-03': 'Richfield',
  '2026-12-23|2027-01-03': 'Alexandria,Becker,Bemidji,Brooklyn Center,Chisago Lakes,Detroit Lakes,Duluth,East Grand Forks,Eastern Carver County,Elk River,Fairmont Area,Faribault,Farmington,Fergus Falls,Foley,Fridley,Hastings,Hutchinson,Jordan,Lakeville,Little Falls,Mahtomedi,Mankato,Marshall,Monticello,Moorhead,New Ulm,North Branch,Northfield,Osseo,Princeton,Prior Lake-Savage,Red Wing,Rosemount-Apple Valley-Eagan,Saint Paul,Sauk Rapids-Rice,Shakopee,South St. Paul,St. Anthony-New Brighton,Stillwater Area,Westonka,Willmar,Winona Area',
  '2026-12-23|2027-01-04': 'Brainerd,Inver Grove Heights,Minnetonka,North St. Paul-Maplewood Oakdale,South Washington County,Stewartville,Waconia',
  '2026-12-24|2027-01-03': 'Annandale,Anoka-Hennepin,Buffalo-Hanover-Montrose,Burnsville-Eagan-Savage,Byron,Centennial,Dassel-Cokato,Eden Prairie,Forest Lake,Hermantown,Kasson-Mantorville,New Prague Area,Owatonna,Rock Ridge,Rocori,Roseville,St. Peter,Sartell-St. Stephen,Spring Lake Park,St. Francis,Thief River Falls,Tri-City United,White Bear Lake'
};

// District calendar pages on minnesotaschoolcalendar.com.
const CAL_SITE = 'https://www.minnesotaschoolcalendar.com/';
const CAL_PAGES = (
  'acgc-public-school-district,adrian-independent-school-district-511,albany-area-schools,albert-lea-public-schoo' +
  'l-district,alexandria-public-school-district,annandale-isd-876,anoka-hennepin-schools,ashby-public-school-dist' +
  'rict,austin-public-schools,barnesville-public-school-district,battle-lake-public-school-district,becker-public' +
  '-school-district,belgrade-brooten-elrosa-school-district,belle-plaine-public-schools,bemidji-area-schools,bens' +
  'on-public-schools-isd-777,bertha-hewitt-public-school-district,big-lake-public-school-district,blooming-prairi' +
  'e-public-schools,bloomington-public-schools,blue-earth-area-school-district,braham-public-school-district,brai' +
  'nerd-public-schools,brandon-evansville-public-schools,breckenridge-public-school-district,brooklyn-center-comm' +
  'unity-schools,browerville-public-school-district,buffalo-hanover-montrose-school-district,buffalo-lake-hector-' +
  'stewart-school-district,burnsville-eagan-savage-school-district,byron-public-schools,caledonia-public-school-d' +
  'istrict,canby-public-school-district,cannon-falls-area-schools,cedar-mountain-school-district,centennial-schoo' +
  'l-district,central-public-schools,chatfield-public-schools,chisago-lakes-school-district,cleveland-public-scho' +
  'ol-district,clinton-graceville-beardsley-school-district,cloquet-public-school-district,columbia-heights-publi' +
  'c-schools,dassel-cokato-public-schools,dawson-boyd-public-school-district,delano-public-school-district,detroi' +
  't-lakes-public-school-district,dilworth-glyndon-felton-school-district,district-197,dover-eyota-public-school-' +
  'district,duluth-public-schools,east-grand-forks-public-schools,eastern-carver-county-schools,eden-prairie-scho' +
  'ols,eden-valley-watkins-school-district,edgerton-public-school-district,edina-public-schools,elk-river-area-is' +
  'd-728,fairmont-area-schools,faribault-public-school-district,farmington-area-public-schools,fergus-falls-publi' +
  'c-school-district,fillmore-central-schools,foley-public-schools,forest-lake-area-schools,frazee-vergas-public-' +
  'school-district,fridley-public-school-district,fulda-public-school-district,gibbon-fairfax-winthrop-public-sch' +
  'ools,glencoe-silver-lake-public-schools,goodhue-public-school-district,granada-huntley-east-chain-school-distr' +
  'ict,grand-meadow-public-school-district,grand-rapids-public-school-district,hancock-public-school-district,has' +
  'tings-public-schools,hawley-public-school-district,hayfield-public-school-district,henning-public-school-distr' +
  'ict,hermantown-isd-700,heron-lake-okabena-school-district,hills-beaver-creek-school-district,hinckley-finlayso' +
  'n-schools,holdingford-public-schools,hopkins-public-schools,houston-public-schools-isd-294,howard-lake-waverly' +
  '-winsted-school-district,hutchinson-public-school-district,inver-grove-heights-schools,isle-public-school-dist' +
  'rict,jackson-county-central-schools,janesville-waldorf-pemberton-public-school-district,jordan-public-schools,' +
  'kasson-mantorville-school-district,kenyon-wanamingo-schools,kimball-public-school-district,kingsland-public-sc' +
  'hool-district,la-crescent-hokah-school-district,lac-qui-parle-valley-schools,lake-city-public-school-district,' +
  'lake-crystal-wellcome-memorial,lake-park-audubon-school-district,lakeview-school-district,lakeville-area-schoo' +
  'ls,lanesboro-public-school-district,le-sueur-henderson-public-schools,lester-prairie-public-school-district,le' +
  'wiston-altura-public-school-district,litchfield-public-schools,little-falls-community-schools,long-prairie-gre' +
  'y-eagle-school-district,luverne-public-school-district,lyle-public-school-district,madelia-public-school-distr' +
  'ict,mahtomedi-public-school-district,mankato-area-public-schools,maple-lake-public-school-district,maple-river' +
  '-school-district,marshall-public-school-district,maynard-clara-city-raymond-school-district,medford-public-sch' +
  'ool-district,melrose-area-public-schools,milaca-public-schools,minneapolis-public-schools,minneota-public-scho' +
  'ols,minnetonka-public-schools,minnewaska-school-district,montevideo-public-school-district,monticello-public-s' +
  'chool-district,moorhead-area-public-schools,mora-public-schools,morris-area-public-schools,mounds-view-public-' +
  'schools,murray-county-central-schools,new-london-spicer-school-district,new-prague-area-schools,new-ulm-public' +
  '-school-district,new-york-mills-public-school,nicollet-public-school-district,north-branch-area-public-schools' +
  ',north-st-paul-maplewood-oakdale-school-district,northfield-public-school-district,ogilvie-public-school-distr' +
  'ict,onamia-public-school-district,orono-public-school-district,ortonville-public-schools,osakis-public-schools' +
  ',osseo-area-schools,owatonna-public-schools,parkers-prairie-public-schools,paynesville-area-schools,pelican-ra' +
  'pids-public-schools,perham-dent-public-school-district,pine-city-public-school-district,pine-island-public-sch' +
  'ool-district,pipestone-area-school-district,plainview-elgin-millville-school-district,princeton-public-school-' +
  'district,prior-lake-savage-area-schools,proctor-public-schools,red-wing-public-school-district,richfield-publi' +
  'c-schools,robbinsdale-area-schools,rochester-public-schools,rock-ridge-public-schools,rocori-public-schools,ro' +
  'semount-apple-valley-eagan-public-schools,roseville-area-schools,rothsay-public-school-district,saint-paul-pub' +
  'lic-schools,saint-peter-public-schools,sartell-st-stephen-school-district,sauk-rapids-rice-public-schools,sebe' +
  'ka-public-school-district,shakopee-public-schools,south-st-paul-public-school-district,south-washington-county' +
  '-schools,spring-lake-park-schools,st-anthony-new-brighton-schools,st-cloud-area-school-district,st-francis-are' +
  'a-schools,st-louis-park-public-schools,stewartville-public-schools,stillwater-area-public-schools,thief-river-' +
  'falls-public-schools-district-564,tri-city-united-public-schools,underwood-school-district,waconia-public-scho' +
  'ols,wayzata-public-schools,west-central-area-school-district,westonka-public-school-district,wheaton-area-publ' +
  'ic-school-district,white-bear-lake-area-schools,willmar-public-schools,winona-area-public-school-district').split(',');
const CAL_NAMES = { 'district-197': 'West St. Paul-Mendota Hts.-Eagan', 'maynard-clara-city-raymond-school-district': 'MACCRAY' };
const CAL_RECHECK_DAYS = 14;

/* ---------- Web app ---------- */

function doGet(e) {
  // The GitHub page asks for data only: ...exec?data=status or ...exec?data=boundaries
  const want = e && e.parameter && e.parameter.data;
  if (want === 'day') {
    return ContentService.createTextOutput(getPastDay(e.parameter.day)).setMimeType(ContentService.MimeType.JSON);
  }
  if (want === 'status' || want === 'boundaries') {
    return ContentService.createTextOutput(want === 'status' ? getStatus() : getBoundaries())
      .setMimeType(ContentService.MimeType.JSON);
  }
  return HtmlService.createHtmlOutput('<p style="font:18px sans-serif">The map is at <a target="_top" href="https://closings.snowdayprojects.com">closings.snowdayprojects.com</a></p>')
    .setTitle(CONFIG.TITLE);
}

/** Called by the page once: district shapes as a GeoJSON string. */
function getBoundaries() {
  return readBlob_(TABS.GEO);
}

/** Called by the page every few minutes: current statuses as a JSON string. */
function getStatus() {
  const hit = cacheGet_('status');
  if (hit) return hit;
  const state = JSON.parse(readBlob_(TABS.STATE) || '{}');
  const index = buildIndex_(), today = today_();
  // Hand-entered days off come last so they win over the automatic ones.
  const off = daysOffRows_(), over = readRows_(TABS.OVERRIDES);
  const alerts = (state.alerts || []).concat(readReports(readRows_(TABS.REPORTS), index));
  const out = JSON.stringify({
    source: state.source, sourceUpdated: state.sourceUpdated, checkedAt: state.checkedAt, error: state.error,
    sources: state.sources || [], noCalendar: withoutCalendar(off, index), noSchools: noSchools(index), off: state.off || undefined,
    days: [today, nextSchoolDay(today)].map(d => Object.assign({ date: d },
      applyOverrides(applyDaysOff(noteHeld_(dayView(alerts, d)), off, index, d), over, index, d)))
  });
  cachePut_('status', out, 120);
  return out;
}

/** A finished day, rebuilt from the Daily record tab in the same shape the live page uses. */
function getPastDay(day) {
  day = String(day || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return JSON.stringify({ missing: true });
  const today = today_();
  if (day >= today) return JSON.stringify(day === today ? { live: true } : { missing: true });
  const hit = cacheGet_('day ' + day);
  if (hit) return hit;

  const keys = { 'planned day off': 'planned' }, districts = {};
  let first = '', last = '', index = null;
  readRows_(TABS.RECORD).forEach(r => {
    const d = dayKey_(r[0]);
    if (!d) return;
    if (!first || d < first) first = d;
    if (d > last) last = d;
    if (d !== day) return;
    const status = keys[String(r[3]).toLowerCase()] || statusKey(r[3]);
    if (!status) return;
    if (status === 'planned' && !r[1]) {
      index = index || buildIndex_();
      readPlannedRow(r[4]).forEach(x => {
        const id = findDistrict(x.name, index);
        if (id && !districts[id]) districts[id] = { name: x.name, status: status, text: x.text };
      });
      return;
    }
    const o = districts[String(r[1])] = { name: r[2], status: status, text: String(r[4]) };
    if (r[5] === 'Override') o.manual = true; else if (status !== 'planned') o.source = String(r[5]);
    if (r[6]) o.path = String(r[6]);
    if (r[7]) {
      o.alert = String(r[7]);
      if (status === 'planned') o.source = String(r[5]).split(' + ')[1] || 'A station'; // older rows don't say which
    }
  });
  const recorded = JSON.parse(readBlob_(TABS.STATE) || '{}').recorded || last;
  const checks = readRows_(TABS.CHECKS).filter(r => dayKey_(r[0]) === day)[0], full = checks ? String(checks[checks.length - 1]) : '';
  if (full === 'Off season') {
    const rest = JSON.stringify({ missing: true, off: true });
    cachePut_('day ' + day, rest, 600);
    return rest;
  }
  // A quiet day inside the recorded range really had nothing. Outside it, nobody was keeping track.
  const out = JSON.stringify(first && day >= first && day <= recorded
    ? { past: true, gaps: /^(NO|Partly)/.test(full) || undefined, source: CONFIG.FEED_NAME, days: [{ date: day, districts: districts, unmatched: [] }] }
    : { missing: true, first: first });
  cachePut_('day ' + day, out, 600);
  return out;
}

// The cache holds 100 KB per entry. Zipped, even every district closed two days running fits easily.
function cachePut_(key, text, seconds) {
  try {
    CacheService.getScriptCache().put(key, Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(text)).getBytes()), seconds);
  } catch (e) { console.log('Not cached: ' + e.message); }
}
function cacheGet_(key) {
  const hit = CacheService.getScriptCache().get(key);
  if (!hit) return '';
  try {
    return Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(hit), 'application/x-gzip')).getDataAsString();
  } catch (e) { return ''; }
}

/** Every planned day off, least trusted first, so hand-entered rows win. */
function daysOffRows_() {
  return readRows_(TABS.AUTO).concat(readRows_(TABS.SHARED), readRows_(TABS.DAYS_OFF));
}

/** Districts we have no calendar for, so the page can say so instead of leaving people to guess. */
function noSchools(index) { return CONFIG.NO_SCHOOLS.map(n => findDistrict(n, index)).filter(Boolean); }

function withoutCalendar(rows, index) {
  const have = {};
  rows.forEach(r => String(r[0] || '').split(/[,;\n]/).forEach(n => { const id = n.trim() && findDistrict(n, index); if (id) have[id] = true; }));
  noSchools(index).forEach(id => { have[id] = true; });
  return Object.keys(index.info).filter(id => !have[id]);
}

function noteHeld_(view) {
  Object.keys(view.districts).forEach(id => {
    const d = view.districts[id];
    if (d.held) d.text += '. Posted earlier today and no longer on the list.';
    delete d.held;
  });
  return view;
}

/* ---------- Setup and refresh ---------- */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Closings Map')
    .addItem('1. Set up (run once)', 'setup')
    .addItem('Refresh closings now', 'refreshClosings')
    .addItem('Add the pasted list', 'addPastedList')
    .addItem('Test the closings feed', 'testFeed')
    .addItem('Update school calendars now', 'updateCalendarsNow')
    .addItem('Find calendar feeds', 'findFeedsNow')
    .addItem('Download calendar files', 'downloadCalendarFiles')
    .addItem('Download listed calendars', 'downloadListedCalendars')
    .addItem('Reload district boundaries', 'loadBoundaries')
    .addToUi();
}

function setup() {
  tab_(TABS.DISTRICTS, ['District ID', 'Short name', 'Official name', 'Website']);
  loadBoundaries();
  tab_(TABS.OVERRIDES, ['District', 'Status', 'Note', 'Date (applies this day only)']);
  const al = tab_(TABS.ALIASES, ['Name the station uses', 'District it means']);
  if (al.getLastRow() < 2) al.getRange(2, 1, DEFAULT_ALIASES.length, 2).setValues(DEFAULT_ALIASES);
  const off = tab_(TABS.DAYS_OFF, ['District', 'First day off', 'Last day off', 'Reason', 'Source', 'Check']);
  if (off.getLastRow() < 2) {
    const seed = [['All districts', '2026-12-25', '2026-12-25', 'Christmas Day', 'Holiday', ''],
      ['All districts', '2027-01-01', '2027-01-01', "New Year's Day", 'Holiday', '']];
    Object.keys(WINTER_BREAK).forEach(k => WINTER_BREAK[k].split(',').forEach(n =>
      seed.push([n].concat(k.split('|'), ['Winter break', 'minnesotaschoolcalendar.com', '']))));
    off.getRange(2, 1, seed.length, 6).setValues(seed);
  }
  tab_(TABS.REPORTS, ['District', 'Status', 'Details', 'Date', 'Source', 'Added']);
  const paste = tab_(TABS.PASTE);
  if (!paste.getLastRow()) {
    paste.getRange(1, 1, PASTE_START - 1, 2).setValues([
      ['Fill in B2, paste a closings list into A' + PASTE_START + ', then choose Closings Map > Add the pasted list.', ''],
      ['Where is it from?', ''],
      ['Date (blank = work it out)', ''],
      ['If only names are listed, they are:', 'Closed'],
      ['', ''],
      ['PASTE BELOW THIS LINE', '']]);
  }
  tab_(TABS.RECORD, RECORD_HEADERS).getRange('B:B').setNumberFormat('@');
  tab_(TABS.AUTO, ['District', 'First day off', 'Last day off', 'Reason', 'Source']);
  tab_(TABS.SHARED, ['District', 'First day off', 'Last day off', 'Reason', 'Source', 'Check']);
  tab_(TABS.FINDER, ['District', 'Website', 'Checked', 'Result', 'Best link found']);
  const cal = tab_(TABS.CALENDARS, ['District', 'Calendar page or .ics link', 'Last checked', 'Result']);
  if (cal.getLastRow() < 2) {
    const index = buildIndex_();
    cal.getRange(2, 1, CAL_PAGES.length, 4).setValues(CAL_PAGES.map(p => {
      const name = CAL_NAMES[p] || p.replace(/-/g, ' ');
      return [index.info[findDistrict(name, index)] || name, CAL_SITE + p + '/', '', ''];
    }));
  }
  tab_(TABS.CONFLICTS, ['Date', 'District', 'Calendar says', 'Station says', 'Station', 'First seen']);
  tab_(TABS.UNMATCHED, ['Listed name', 'Status text', 'Last seen']);
  tab_(TABS.HISTORY, ['Logged at', 'District ID', 'District', 'Status', 'Status text', 'For date', 'Source']);
  repairIds_();

  const ov = tab_(TABS.OVERRIDES);
  const rule = SpreadsheetApp.newDataValidation();
  ov.getRange('B2:B500').setDataValidation(rule.requireValueInList(STATUS_LABELS, true).build());
  ov.getRange('A2:A500').setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInRange(tab_(TABS.DISTRICTS).getRange('B2:B500'), true).build());

  ScriptApp.getProjectTriggers()
    .filter(t => ['refreshClosings', 'updateCalendars'].indexOf(t.getHandlerFunction()) >= 0)
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('refreshClosings').timeBased().everyMinutes(CONFIG.REFRESH_MINUTES).create();
  ScriptApp.newTrigger('updateCalendars').timeBased().everyHours(1).create();

  refreshClosings();
  loadSharedCalendar_();
  updateCalendars();
}

/** Downloads district shapes from the public boundary service. Rerun once a year. */
function loadBoundaries() {
  const q = {
    where: '1=1', outFields: 'SDTYPE,SDNUMBER,PREFNAME,SHORTNAME,WEB_URL', returnGeometry: 'true',
    outSR: '4326', maxAllowableOffset: '0.0008', geometryPrecision: '4', f: 'geojson'
  };
  const url = CONFIG.BOUNDARY_URL + '?' + Object.keys(q).map(k => k + '=' + encodeURIComponent(q[k])).join('&');
  const geo = slimGeo(JSON.parse(UrlFetchApp.fetch(url).getContentText()));
  if (geo.features.length < 300) throw new Error('Expected about 329 districts, got ' + geo.features.length);
  writeBlob_(TABS.GEO, JSON.stringify(geo));

  const rows = geo.features.map(f => [f.id, f.properties.short, f.properties.name, f.properties.web])
    .sort((a, b) => a[1].localeCompare(b[1]));
  const sh = tab_(TABS.DISTRICTS);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 4).clearContent();
  sh.getRange(2, 1, rows.length, 4).setNumberFormat('@').setValues(rows);
}

/* ---------- Season switch ---------- */

/** Automatic follows the dates. On and Off in the Season tab beat them. */
function seasonOn(setting, today) {
  const s = String(setting || '').trim().toLowerCase(), day = today.slice(5);
  if (s === 'on' || s === 'off') return s === 'on';
  return day >= CONFIG.SEASON[0] || day <= CONFIG.SEASON[1];
}

/** Reads the switch in B1 of the Season tab, making the tab the first time. */
function seasonOn_() {
  const sh = tab_(TABS.SEASON);
  if (!sh.getLastRow()) {
    sh.getRange(1, 1, 7, 2).setValues([
      ['Check for closings?', 'Automatic'],
      ['Right now', ''],
      ['', ''],
      ['Automatic', 'On from November 1 to April 30, off the rest of the year'],
      ['On', 'Checks every 5 minutes until you change it back'],
      ['Off', 'No checks. The map says so and still shows planned days off'],
      ['', 'A change takes effect within about 5 minutes. This works in the Sheets phone app too.']]);
    sh.getRange(1, 2, 1, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Automatic', 'On', 'Off'], true).build());
  }
  const rows = sh.getRange(1, 2, 2, 1).getValues(), on = seasonOn(rows[0][0], today_());
  const says = on ? 'ON: checking every ' + CONFIG.REFRESH_MINUTES + ' minutes' : 'OFF: not checking';
  if (rows[1][0] !== says) sh.getRange(2, 2, 1, 1).setValues([[says]]);
  return on;
}

/** The timer's job while checking is off: no stations are read, and the map is told why. */
function restOffSeason_(old, now) {
  const today = today_(), yesterday = addDays(today, -1);
  let recorded = old.recorded || '';
  // Finish the record up to the last day closings were checked. Days after that are left out of it.
  if (old.lastOn && recorded < old.lastOn && today > old.lastOn) recorded = recordPastDays_(recorded, buildIndex_(), old.lastOn);
  if (!old.lastOn || recorded >= old.lastOn) recorded = recorded > yesterday ? recorded : yesterday;
  writeBlob_(TABS.STATE, JSON.stringify({ off: true, source: CONFIG.FEED_NAME, sources: [], alerts: [], sourceUpdated: '',
    checkedAt: now.toISOString(), error: '', recorded: recorded, lastOn: old.lastOn || '', checks: saveChecks_(old.checks, [], false, now) }));
  CacheService.getScriptCache().remove('status');
}

/* ---------- Check record ---------- */

/**
 * Counts today's checks, so a day when a station or the script was down never passes for a quiet day.
 * Returns the running count and a row for each day that has ended since the last run.
 * minute is the time of day in minutes. sources are this run's results, or [] while checking is off.
 */
function countChecks(old, day, minute, sources, on) {
  const names = CONFIG.SOURCES.map(x => x.name), rows = [];
  const fresh = (d, from) => ({ day: d, good: 0, from: from, on: false, off: false, bad: names.map(() => 0), last: names.map(() => from), gap: names.map(() => 0) });
  const row = c => {
    const gaps = names.map((n, i) => c.on ? Math.max(c.gap[i], c.resting ? 0 : 1440 - c.last[i]) : 0), worst = Math.max(...gaps), best = Math.min(...gaps);
    const note = !c.on && c.off ? 'Off season' : c.off ? 'Off for part of the day' : best > 60 ? 'NO: closings may be missing'
      : worst > 60 ? 'Partly: one station was down' : c.from ? 'Yes, from ' + Math.floor(c.from / 60) + ':' + String(c.from % 60).padStart(2, '0') : 'Yes';
    return [c.day, c.good].concat(...names.map((n, i) => [c.bad[i], gaps[i]]), [note]);
  };
  let c = old && old.day ? JSON.parse(JSON.stringify(old)) : fresh(day, minute);
  if (c.day < day) {
    rows.push(row(c));
    const wasOff = c.off && !c.on;
    for (let d = addDays(c.day, 1), n = 0; d < day && n < 60; d = addDays(d, 1), n++) rows.push(row(Object.assign(fresh(d, 0), wasOff ? { off: true } : { on: true })));
    c = fresh(day, 0);
  }
  if (!on) return { checks: Object.assign(c, { off: true, resting: true }), rows: rows };
  if (c.resting) { c.last = names.map(() => minute); c.resting = false; }
  c.on = true;
  if (sources.some(x => x.ok)) c.good++;
  names.forEach((n, i) => {
    if (!sources.some(x => x.name === n && x.ok)) { c.bad[i]++; return; }
    c.gap[i] = Math.max(c.gap[i], minute - c.last[i]);
    c.last[i] = minute;
  });
  return { checks: c, rows: rows };
}

function saveChecks_(old, sources, on, now) {
  const at = stamp_(now), got = countChecks(old, at.slice(0, 10), Number(at.slice(11, 13)) * 60 + Number(at.slice(14, 16)), sources, on);
  if (!old || got.rows.length) {
    const heads = ['Date', 'Checks that worked'].concat(...CONFIG.SOURCES.map(x => [x.name + ' failed', x.name + ' longest gap (minutes)']), ['Complete?']);
    tab_(TABS.CHECKS, heads);
    const done = {};
    readRows_(TABS.CHECKS).forEach(r => { done[dayKey_(r[0])] = true; });
    append_(TABS.CHECKS, got.rows.filter(r => !done[r[0]]));
  }
  return got.checks;
}

/** Runs on the timer. If the feed fails, the last good data stays and the page shows a warning. */
function refreshClosings() {
  const lock = LockService.getScriptLock();
  const t0 = Date.now(), marks = [];
  const mark = what => marks.push(what + ' ' + ((Date.now() - t0) / 1000).toFixed(1) + 's');
  if (!lock.tryLock(5000)) { console.log('Skipped: another run was still going.'); return; }
  try {
    mark('start');
    const old = JSON.parse(readBlob_(TABS.STATE) || '{}');
    const now = new Date();
    if (!seasonOn_()) { restOffSeason_(old, now); mark('off season'); return; }
    const index = buildIndex_();
    mark('read sheet');
    const today = today_(), hour = Number(Utilities.formatDate(now, CONFIG.TZ, 'H')), before = old.alerts || [];
    const lastTime = {};
    (old.sources || []).forEach(x => { lastTime[x.name] = x; });
    let fresh = [];
    const sources = CONFIG.SOURCES.map(src => {
      const mine = before.filter(b => (b.source || CONFIG.FEED_NAME) === src.name);
      const was = lastTime[src.name] || {};
      try {
        const feed = readSource_(src, now);
        mark('download ' + src.name);
        const tag = src.name === CONFIG.FEED_NAME ? {} : { source: src.name };
        fresh = fresh.concat(spreadMerged(datedAlerts(feed.entries, index, mine, today, hour), index).map(a => Object.assign(a, tag)));
        return { name: src.name, ok: true, lastOk: now.toISOString(), updated: feed.updated };
      } catch (e) {
        // Keep this station's last good notices. Dropping them would look like the closings were withdrawn.
        console.log(src.name + ' could not be read: ' + e.message);
        fresh = fresh.concat(mine.filter(b => !b.held && b.days.some(d => d >= today)));
        return { name: src.name, ok: false, lastOk: was.lastOk || '', updated: was.updated || '', error: String(e.message || e).slice(0, 200) };
      }
    });
    const up = sources.filter(x => x.ok);
    const alerts = holdForToday(fresh, before, today, hour, now.getTime());
    const state = {
      source: CONFIG.FEED_NAME, sources: sources, alerts: alerts,
      sourceUpdated: sources[0].updated,
      checkedAt: up.length ? now.toISOString() : old.checkedAt || '',
      error: up.length ? '' : 'No station could be read'
    };
    logHistory_(before, alerts, now);
    const extra = list => JSON.stringify((list || []).filter(a => !a.id).map(a => [a.listed, a.text]));
    if (extra(alerts) !== extra(before)) logUnmatched_(alerts.filter(a => !a.id), now);
    mark('log changes');
    state.lastOn = today;
    state.checks = old.checks;
    try { state.checks = saveChecks_(old.checks, sources, true, now); } catch (e) { console.log('Check record will retry: ' + e.message); }
    state.recorded = old.recorded || '';
    try {
      state.recorded = recordPastDays_(state.recorded, index);
    } catch (e) { console.log('Daily record will retry: ' + e.message); }
    mark('daily record');
    writeBlob_(TABS.STATE, JSON.stringify(state));
    mark('save');
    checkDaysOff_(index);
    try { checkCalendars_(alerts, index, today, now); } catch (e) { console.log('Calendar check: ' + e.message); }
    mark('check days off');
    CacheService.getScriptCache().remove('status');
    getStatus(); // have the answer ready for the next visitor
    mark('prepare page');
  } finally {
    lock.releaseLock();
    console.log(marks.join(' | ')); // shown when you expand the run under Executions
  }
}

/** One station -> { updated, entries: [{ name, text }] } */
function readSource_(src, now) {
  const body = UrlFetchApp.fetch(src.url).getContentText();
  return src.kind === 'wcco' ? { updated: '', entries: parseWcco(body, stamp_(now)) } : parseFeed(body);
}

function testFeed() {
  const now = new Date();
  const lines = CONFIG.SOURCES.map(src => {
    try {
      const feed = readSource_(src, now);
      return src.name + ': working, ' + feed.entries.length + ' listed' + (feed.updated ? ' (' + feed.updated.toLowerCase() + ')' : '');
    } catch (e) { return src.name + ': NOT WORKING. ' + e.message; }
  });
  refreshClosings();
  const alerts = JSON.parse(readBlob_(TABS.STATE) || '{}').alerts || [];
  SpreadsheetApp.getUi().alert(lines.join('\n') + '\n\n' + alerts.filter(a => a.id).length + ' notices matched to a district.\n' +
    alerts.slice(0, 10).map(a => a.listed + ': ' + a.text + ' [for ' + a.days.join(', ') + ']').join('\n'));
}

/* ---------- Pure logic (no Google services) ---------- */

function slimGeo(geo) {
  return {
    type: 'FeatureCollection',
    features: geo.features.filter(f => f.geometry).map(f => {
      const p = f.properties;
      // Type + number: Aitkin and Minneapolis are both number 1, with different types.
      const id = p.SDTYPE + '-' + p.SDNUMBER;
      return {
        type: 'Feature', id: id, geometry: f.geometry,
        properties: { name: p.PREFNAME, short: p.SHORTNAME || p.PREFNAME, web: p.WEB_URL || '' }
      };
    })
  };
}

function cleanText(html) {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '; ').replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ').replace(/&#0?39;|&rsquo;|&apos;|&#8217;/gi, "'")
    .replace(/&quot;/gi, '"').replace(/&ndash;|&#8211;/gi, '-').replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ').replace(/(\s*;\s*)+/g, '; ').replace(/^[;\s]+|[;\s]+$/g, '');
}

const STATUS_START = /^(closed|closing (early|at|\d)|delayed|delay\b|\d+(\.\d+)?[\s-]*(hours?|hrs?|minutes?|mins?)[\s-]*(late|delay)|(two|one)[\s-]hours? (late|delay)|late start|opening (late|at)|early (dismiss|releas|clos)|dismiss|e-?\s?learning|distance learning|virtual|remote learning|no (school|classes)|cancel|(evening|after.?school|all) .*cancel|activities)/i;

/** Reads the station's list by its own labels. The other two readers are backups in case the page changes. */
function parseFeed(html) {
  html = html.replace(/<!--[\s\S]*?-->/g, ' ');
  const plain = cleanText(html);
  const stamp = plain.match(/updated\s+[a-z]+,?\s+[a-z]+\.?\s+\d{1,2}(?:,?\s+\d{4})?\s+at\s+\d{1,2}:\d{2}\s*[ap]\.?m\.?/i);
  let entries = readLabels(html);
  if (!entries.length) entries = readTable(html);
  if (!entries.length) entries = readByOrder(html);
  // Never report a page we could not read as "all clear".
  if (!entries.length && (!stamp || /\b(delayed|closed|hours? late)\b/i.test(plain))) {
    throw new Error('The closings page loaded, but its list could not be read. Its layout may have changed.');
  }
  return { updated: stamp ? stamp[0] : '', entries: entries };
}

// FOX 9 marks each school with CLASS="orgname" and its notice with CLASS="status".
function readLabels(html) {
  const out = [];
  html.split(/<[^>]*\bclass\s*=\s*["']?orgname\b[^>]*>/i).slice(1).forEach(part => {
    const halves = part.split(/<[^>]*\bclass\s*=\s*["']?status\b[^>]*>/i);
    const first = t => cleanText(t.split(/<\/font>|<\/td>/i)[0]);
    const name = first(halves[0]);
    if (name) out.push({ name: name, text: halves.length > 1 ? first(halves[1]) : '' });
  });
  return out;
}

/** WCCO's XML: one RECORD per place, with its own state, category and expiration time. now is 'yyyy-MM-dd HH:mm'. */
function parseWcco(xml, now) {
  if (!/<DATA>[\s\S]*<\/DATA>/.test(xml)) throw new Error('not the expected file');
  const out = [];
  xml.split('<RECORD>').slice(1).forEach(rec => {
    const field = n => { const m = rec.match(new RegExp('<' + n + '>([\\s\\S]*?)</' + n + '>')); return m ? cleanText(m[1]) : ''; };
    const state = field('STATE'), ends = field('EXPIRATION');
    if (!/^school/i.test(field('FORCED_CATEGORY_NAME')) || (state && state !== 'MN') || /wisconsin/i.test(field('FORCED_COUNTY_NAME'))) return;
    if (ends && ends.slice(0, 16) < now) return;
    const name = field('FORCED_ORGANIZATION_NAME') || field('ORGANIZATION_NAME1');
    if (name) out.push({ name: name, text: field('COMPLETE_STATUS') || field('STATUS_NAME1') });
  });
  return out;
}

// Closing </td> and </tr> tags are optional in HTML, so only the opening tags are relied on.
function readTable(html) {
  const out = [];
  html.split(/<tr\b[^>]*>/i).slice(1).forEach(chunk => {
    const row = chunk.split(/<\/tr>|<\/table>/i)[0];
    const cells = row.split(/<t[dh]\b[^>]*>/i).slice(1).map(cleanText).filter(String);
    const text = cells.slice(1).join('; ');
    if (text && STATUS_START.test(text)) out.push({ name: cells[0], text: text });
  });
  return out;
}

// Works for any markup: a name is whatever text comes just before a status such as "Delayed 2 hours".
function readByOrder(html) {
  const bits = html.replace(/<(script|style|select|head)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/?(b|i|em|strong|span|font|a)\b[^>]*>/gi, m => /^<\/?(b|i|em)\b/i.test(m) ? '' : '\u0001')
    .split(/<[^>]*>|\u0001/).map(cleanText).filter(t => t && !/^return to top$/i.test(t));
  const starts = [];
  bits.forEach((t, i) => {
    if (i > 0 && STATUS_START.test(t) && !STATUS_START.test(bits[i - 1])) starts.push(i);
  });
  return starts.map((at, n) => ({
    name: bits[at - 1].replace(/[:\s-]+$/, ''),
    text: bits.slice(at, n + 1 < starts.length ? starts[n + 1] - 1 : bits.length).join('; ')
  }));
}

/** Is the school day itself online? "Board meeting will be virtual" and "register online" are not. */
function isRemote(part) {
  if (/meeting|conference|regist|website|office|staff|faculty|service|board|activit/.test(part) && !/e-?\s?learning|(remote|distance|virtual|flex\w*) learning/.test(part)) return false;
  return /e-?\s?learning|\b(remote|distance|virtual|online|flex(ible)?) (learning|day|instruction|school|classes)\b|\b(classes|school|instruction|learning)( \w+){0,3} (online|virtual(ly)?|remote(ly)?)\b|^\s*(virtual|online|remote)\s*(today|tomorrow)?\s*$/.test(part);
}

/** Leaves out the parts about preschool, child care and the like. "School is open; preschool canceled" is not a closing. */
function schoolOnly(t) {
  const program = '(?:pre-?\\s?school|pre-?k(?:indergarten)?|ecfe|ecse|early childhood|(?:school.?age )?child ?care|day ?care|kids? (?:club|care|zone|company)|community ed(?:ucation)?)(?: (?:classes|programs?|screening))?';
  const about = new RegExp('^\\s*(?:(?:no|all|the|and|but|a\\.?m\\.?|p\\.?m\\.?|morning|afternoon|half.day) )*' + program + '\\b');
  return t.replace(/\b(open|on time)\s*,/g, '$1;').split(/;|\.\s/).filter(part => {
    if (!about.test(part)) return true;
    return /\b(schools?|district|k-12|all classes|buildings?|activit\w*|athletics?)\b/.test(part.replace(new RegExp(program, 'g'), ' '));
  }).join(';');
}

function classify(text) {
  // "This is not a flex learning day" is not a flex learning day.
  const t = schoolOnly(text.toLowerCase()).replace(/\b(not|isn't|no) (an? )?(e-?\s?learning|flex(ible)?( learning)?|distance learning|virtual|online|remote( learning)?)( day)?/g, ' ');
  const first = t.split(';')[0];
  const one = s => {
    // "All classes, activities, programs cancelled" and "Closed; all activities canceled" are closings.
    if (/\ball (schools|classes)\b.*(clos|cancel)|\b(schools|classes) (are |is )?(closed|cancel)/.test(s)) return 'closed';
    if (/^\s*closed\b(?! (at|for) )/.test(s) && !/\bat \d/.test(s)) return 'closed';
    if (/activit|after.?school|athletic|practice|evening/.test(s) && /cancel|clos|postpone|\bno\b/.test(s)) return 'activities';
    if (/delay|late start|hours? late|starting (late|at)|opening (late|at)/.test(s)) return 'late';
    if (/early|dismiss|releas|clos\w* at \d/.test(s)) return 'early';
    if (/clos|cancel|no school|no classes|snow day/.test(s)) return 'closed';
    return '';
  };
  // "Two-hour delay changed to e-learning" means the last thing it says.
  const main = ['closed', 'elearning', 'late', 'early'];
  const turn = t.match(/^(.*?)\b(?:(?:chang|switch|convert)\w*|moved|moving|updated|upgraded)\b[^;]*?\bto\b\s+([^;]+)/) || t.match(/^(.+?)\bnow\b\s+([^;]+)/);
  const was = turn ? turn[1].split(';').pop().trim() : ''; // what changed; a moved game or meeting doesn't count
  if (turn && (!was || isRemote(was) || main.indexOf(one(was)) >= 0)) {
    const end = isRemote(turn[2]) ? 'elearning' : one(turn[2]);
    if (main.indexOf(end) >= 0) return end;
  }
  const lead = one(first);
  if (lead === 'late' || lead === 'early') return lead;
  if (t.split(';').some(isRemote)) return 'elearning';
  return lead || one(t) || 'other';
}

/** "Park Rapids Area Schools" and "Park Rapids Public School District" both become "park rapids". */
function normName(s) {
  return String(s).toLowerCase()
    .replace(/\s-\s*[a-z. ]+\bco(unty|\.)?\s*$/, ' ') // "St. Peter District - Nicollet Co."
    .replace(/\bpublic\s*(&|and)\s*parochial\b/g, ' ') // as WCCO lists some districts
    .replace(/#\s*\d{1,4}\b/g, ' ') // "Wabasha-Kellogg Public #811"
    .replace(/\([^)]*\)/g, ' ').replace(/\b([a-z])\.(?=[a-z]\b)/g, '$1').replace(/&/g, ' ')
    .replace(/['.]/g, '').replace(/[^a-z0-9]+/g, ' ')
    .replace(/\bsaint\b/g, 'st').replace(/\bhts\b/g, 'heights').replace(/\bmount\b/g, 'mt')
    .replace(/\b(isd|ssd|csd|no|dist|district|independent)\s+\d{1,4}\b/g, ' ')
    .replace(/\b(public|schools?|districts?|dist|isd|independent|area|community|and|the|mn|minnesota)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

/** districts: [[id, short, official], ...]; aliases: [[listed name, district name], ...] */
function makeIndex(districts, aliases) {
  const byName = {}, info = {}, clash = {};
  districts.forEach(d => {
    info[d[0]] = d[1];
    [d[1], d[2]].forEach(n => {
      const k = normName(n);
      if (byName[k] && byName[k] !== d[0]) clash[k] = true;
      byName[k] = d[0];
    });
  });
  Object.keys(clash).forEach(k => delete byName[k]);
  (aliases || []).forEach(a => {
    const id = byName[normName(a[1])];
    if (a[0] && id) byName[normName(a[0])] = id;
  });
  return { byName: byName, info: info };
}

/** Exact match after cleanup, or an explicit district number. It never guesses. */
function findDistrict(name, index) {
  const id = index.byName[normName(name)];
  if (id) return id;
  if (/charter|academy|catholic|lutheran|christian|montessori/i.test(name)) return null;
  // "Maple Lake #881 & St. Tim's Prchl": the number counts if the name also starts with that district's.
  const num = String(name).match(/#\s*(\d{1,4})\b/), numId = num && '01-' + ('000' + num[1]).slice(-4);
  if (numId && index.info[numId] && (normName(name) + ' ').indexOf(normName(index.info[numId]) + ' ') === 0) return numId;
  const m = String(name).match(/\b(?:isd|district|dist\.?)\s*(?:no\.?\s*)?#?\s*(\d{1,4})\b/i);
  const key = m && '01-' + ('000' + m[1]).slice(-4);
  return key && index.info[key] ? key : null;
}

/** A merged district is still drawn as two areas. This gives the ids of both, so they always match. */
function mergedIds(id, index) {
  const pair = CONFIG.MERGED.map(names => names.map(n => findDistrict(n, index)).filter(Boolean)).filter(ids => ids.indexOf(id) >= 0)[0];
  return pair || [id];
}

/** Copies a merged district's notices to its other area. */
function spreadMerged(alerts, index) {
  return alerts.reduce((all, a) => all.concat(!a.id ? a : mergedIds(a.id, index).map(id => id === a.id ? a : Object.assign({}, a, { id: id, name: index.info[id] }))), []);
}

/* Dates are 'yyyy-mm-dd' strings throughout; noon UTC avoids daylight-saving surprises. */
function addDays(day, n) {
  return new Date(Date.parse(day + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
}
function weekday(day) { return new Date(day + 'T12:00:00Z').getUTCDay(); }
function nextSchoolDay(day) {
  let d = addDays(day, 1);
  while (weekday(d) === 0 || weekday(d) === 6) d = addDays(d, 1);
  return d;
}

/** Finds the days a notice names: "Wednesday, December 23", "12/23", "Closed Wednesday", "tomorrow". */
function datesIn(text, today) {
  // "Reopening Thursday" names a day that is NOT closed.
  const t = text.toLowerCase().split(/;/).filter(p => !/re-?open|resum|back (in|to)\b/.test(p)).join('; ');
  const out = [], year = Number(today.slice(0, 4));
  const push = (m, d) => {
    let best = '';
    [year - 1, year, year + 1].forEach(y => {
      const k = y + '-' + ('0' + m).slice(-2) + '-' + ('0' + d).slice(-2);
      if (isNaN(Date.parse(k))) return;
      if (!best || Math.abs(Date.parse(k) - Date.parse(today)) < Math.abs(Date.parse(best) - Date.parse(today))) best = k;
    });
    if (best) out.push(best);
  };
  const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  let rest = t.replace(/(?:(?:sun|mon|tues|wednes|thurs|fri|satur)day,?\s+)?\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?!\d|:)(?:st|nd|rd|th)?(?:\s*-\s*(\d{1,2})(?!\d|:))?/g,
    (x, m, d, e) => { push(months.indexOf(m) + 1, Number(d)); if (e) push(months.indexOf(m) + 1, Number(e)); return ' '; });
  rest = rest.replace(/\b(1[0-2]|0?[1-9])\/(3[01]|[12]\d|0?[1-9])\b(?:\/\d{2,4})?/g, (x, m, d) => { push(Number(m), Number(d)); return ' '; });
  if (/\btoday\b/.test(rest)) out.push(today);
  if (/\btomorrow\b/.test(rest)) out.push(addDays(today, 1));
  ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].forEach((w, i) => {
    if (new RegExp('\\b' + w + '\\b').test(rest)) out.push(addDays(today, (i - weekday(today) + 7) % 7));
  });
  let days = out.filter((d, i) => out.indexOf(d) === i).sort();
  if (days.length === 2 && /\b(through|thru|until|to)\b|\d\s*-\s*(\d|[a-z]{3})/.test(t)) {
    const all = [];
    for (let d = days[0]; d <= days[1] && all.length < 31; d = addDays(d, 1)) all.push(d);
    days = all;
  }
  return days;
}

/**
 * Attaches a district and the day(s) each notice is for.
 * With no date given: in the morning it means today. If it first appears after noon, it's too late to
 * call off today, so a closing or late start means the next school day.
 */
function datedAlerts(entries, index, before, today, hour) {
  return entries.map(e => {
    const id = findDistrict(e.name, index), status = classify(e.text);
    let days = datesIn(e.text, today), assumed = false;
    if (!days.length) {
      // Already up for today, perhaps reworded since? Then it still means today.
      const wasToday = before.some(b => b.listed === e.name && b.status === status && !b.held && b.days.indexOf(today) >= 0);
      const sameDayOnly = status === 'early' || status === 'activities';
      const later = hour >= 12 && !wasToday && !sameDayOnly;
      days = [later ? nextSchoolDay(today) : today];
      assumed = later;
    }
    // Sometimes a school is listed with only a date. Say so rather than guess that it's closed.
    const bare = status === 'other' && !/[a-z]/i.test(e.text.replace(/\b(on|the|and|sun|mon|tues?|wed(nes)?|thur?s?|fri|sat(ur)?)(day)?\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\d+(st|nd|rd|th)\b/gi, ''));
    const shown = bare ? 'Listed with no closing or delay given' + (e.text ? ': ' + e.text : '') : e.text;
    return { id: id || '', name: id ? index.info[id] : '', listed: e.name, status: status, text: shown, days: days, assumed: assumed };
  });
}

/**
 * The station starts clearing its list while the closing is still in effect. From 5 AM on, a notice for
 * today stays on the map until midnight, marked as no longer listed. One that was up for under
 * 30 minutes was probably a mistake, so it goes.
 */
function holdForToday(alerts, before, today, hour, nowMs) {
  const since = {};
  before.forEach(b => { if (b.since) since[(b.source || '') + b.listed + '|' + b.days.join()] = b.since; });
  alerts.forEach(a => { a.since = since[(a.source || '') + a.listed + '|' + a.days.join()] || nowMs; });
  if (hour < 5) return alerts;
  // Each station is judged on its own list: WCCO's milder notice must not erase a closing FOX 9 posted.
  // "Evening activities canceled" adds to a morning closing. It doesn't replace it.
  const covered = {}, minor = x => x.status === 'activities' || x.status === 'other';
  const key = x => x.id + '|' + (x.source || '');
  alerts.forEach(a => {
    if (a.id && a.days.indexOf(today) >= 0) covered[key(a)] = covered[key(a)] === 'main' || !minor(a) ? 'main' : 'minor';
  });
  const kept = before.filter(b => b.id && covered[key(b)] !== 'main' && !(covered[key(b)] && minor(b)) && b.days.indexOf(today) >= 0 &&
    (b.held || !b.since || nowMs - b.since >= 30 * 60000));
  return alerts.concat(kept.map(b => Object.assign({}, b, { days: [today], held: true })));
}

/** The alerts that apply on one day, in the shape the page draws. */
function dayView(alerts, day) {
  const districts = {}, unmatched = [];
  const rank = ['closed', 'elearning', 'late', 'early', 'activities', 'other'];
  alerts.filter(a => a.days.indexOf(day) >= 0).forEach(a => {
    if (!a.id) { unmatched.push({ name: a.listed, text: a.text }); return; }
    const had = districts[a.id];
    if (!had || rank.indexOf(a.status) < rank.indexOf(had.status)) {
      districts[a.id] = { name: a.name, status: a.status, text: a.text, assumed: a.assumed, held: a.held, source: a.source };
    }
  });
  return { districts: districts, unmatched: unmatched };
}

/* ---------- School calendars ---------- */

function updateCalendarsNow() {
  const left = updateCalendars(), note = String(tab_(TABS.SHARED).getRange(1, 7, 1, 1).getValues()[0][0] || '');
  SpreadsheetApp.getUi().alert((left
    ? left + ' calendars still to read. The hourly timer will finish them, or run this again.'
    : 'All calendars are up to date.') + (note ? '\n\ncalendars.csv: ' + note + '. The dates already in the Sheet were kept.' : ''));
}

/**
 * Dates from calendars.csv on the website: district, first day, last day, reason, source.
 * A file that looks damaged is not used, and the dates already in the tab stay. G1 on the tab says why.
 * To accept a much smaller file on purpose (a new school year), clear the tab from row 2 down first.
 */
function loadSharedCalendar_() {
  const sh = tab_(TABS.SHARED), old = readRows_(TABS.SHARED);
  let out;
  try {
    const text = UrlFetchApp.fetch(CONFIG.SHARED_CALENDAR).getContentText();
    out = checkSharedFile(Utilities.parseCsv(text.replace(/^\uFEFF/, '')), old, buildIndex_());
  } catch (e) {
    console.log('Shared calendar not updated: ' + e.message);
    sh.getRange(1, 7, 1, 1).setValues([['File not used: ' + e.message]]);
    return e.message;
  }
  // Write over the old rows, then clear any left at the bottom, so the tab is never empty in between.
  const short = out.length + 1 - sh.getMaxRows();
  if (short > 0) sh.insertRowsAfter(sh.getMaxRows(), short + 500);
  sh.getRange(2, 1, out.length, 6).setValues(out);
  if (old.length > out.length) sh.getRange(out.length + 2, 1, old.length - out.length, 6).clearContent();
  sh.getRange(1, 7, 1, 1).setValues([['']]);
  CacheService.getScriptCache().remove('status');
  return '';
}

/** calendars.csv as rows for the Shared calendar tab. Throws if the file looks damaged. */
function checkSharedFile(table, old, index) {
  const want = 'district,first,last,reason,source';
  if (!table.length || table[0].map(x => String(x).trim().toLowerCase()).join() !== want) throw new Error('the first line should be ' + want);
  const out = table.slice(1).filter(r => r.some(x => String(x).trim()))
    .map(r => [0, 1, 2, 3, 4].map(i => safe_(String(r[i] || '').trim()))).map(r => r.concat(readDayOff(r, index).problem || 'OK'));
  const covered = rows => {
    const ids = {};
    rows.forEach(r => { const d = readDayOff(r, index); if (goodDates_(d)) d.ids.forEach(id => { ids[id] = true; }); });
    return Object.keys(ids).length;
  };
  const bad = out.filter(r => r[5] !== 'OK').length, had = covered(old), has = covered(out);
  if (!has) throw new Error('it has no usable rows');
  if (bad > Math.max(5, out.length * 0.05)) throw new Error(bad + ' of its ' + out.length + ' rows have a problem');
  if (has < had * 0.9) throw new Error('it covers ' + has + ' districts, down from ' + had);
  const kept = old.filter(r => r[0]).length;
  if (out.length < kept * 0.75) throw new Error('it has ' + out.length + ' rows, down from ' + kept);
  return out;
}

/* ---------- Feed finder ---------- */

function findFeedsNow() {
  const left = findFeeds_(270000);
  SpreadsheetApp.getUi().alert(left ? left + ' districts still to check. The hourly timer will keep going, or run this again to speed it up.'
    : 'Every district has been checked. See the Feed finder tab.');
}

/** Visits each missing district's website once, looking for a calendar feed that really lists days off. */
const FINDER_UPDATED = new Date('2026-12-30T12:00:00-06:00'); // rows checked before this get another look
function findFeeds_(budget) {
  const started = Date.now(), index = buildIndex_(), sh = tab_(TABS.FINDER);
  const site = {};
  readRows_(TABS.DISTRICTS).forEach(r => { site[r[0]] = String(r[3] || ''); });
  const known = {};
  readRows_(TABS.FINDER).forEach(r => { known[r[0]] = true; });
  append_(TABS.FINDER, withoutCalendar(daysOffRows_(), index).filter(id => !known[index.info[id]])
    .map(id => [index.info[id], site[id], '', '', '']));

  const rows = readRows_(TABS.FINDER), todo = rows.map((r, i) => i)
    .filter(i => rows[i][0] && (!rows[i][2] || /^(Invalid argument|DNS error|Address unavailable)/.test(rows[i][3]) ||
      (rows[i][2] instanceof Date && rows[i][2] < FINDER_UPDATED && !/^FOUND|PDF found$|No website/.test(rows[i][3])))); // search again after an update
  let done = 0;
  for (; done < todo.length && Date.now() - started < budget; done++) {
    const row = rows[todo[done]];
    let out;
    try { out = searchSite_(row[1], schoolYear(today_()), started + budget + 30000); }
    catch (e) { out = { result: 'Could not check: ' + String(e.message || e).slice(0, 150), link: '' }; }
    if (out.feed) {
      append_(TABS.CALENDARS, [[row[0], out.feed, '', '']]);
      out.result = 'FOUND: ' + out.count + ' days off. Added to Calendars.';
      out.link = out.feed;
    }
    sh.getRange(todo[done] + 2, 3, 1, 3).setValues([[new Date(), out.result, out.link]]);
  }
  return todo.length - done;
}

function searchSite_(website, year, stopAt) {
  if (!/\./.test(website || '')) return { result: 'No website on file', link: '' };
  const get = u => {
    const res = UrlFetchApp.fetch(u, { muteHttpExceptions: true });
    Utilities.sleep(500);
    return res.getResponseCode() === 200 ? res.getContentText() : '';
  };
  const home = /^https?:/i.test(website) ? website : 'https://' + website;
  const first = get(home);
  if (!first) return { result: 'Website did not open', link: home };
  const pages = [[home, first]], tried = {}, seen = {};
  let pdf = '', best = '';
  const open = list => list.filter(u => !seen[u]).slice(0, 3).forEach(u => {
    seen[u] = true;
    if (Date.now() > stopAt) return;
    let t = '';
    try { t = get(u); } catch (e) { return; }
    if (t) { pages.push([u, t]); best = best || u; }
  });
  open(calendarLinks(first, home));
  const root = home.match(/^https?:\/\/[^/?#]+/i)[0], hasFile = () => pages.some(p => calendarPdf(p[1], p[0]) || feedLinks(p[1], p[0]).length);
  if (!hasFile()) pages.slice(1).forEach(p => open(calendarLinks(p[1], p[0]))); // one level deeper
  if (!hasFile()) { // not linked from the front page: ask the site map
    let map = '';
    try { map = get(root + '/sitemap.xml'); } catch (e) { }
    open(unique((map.match(/<loc>[^<]*calendar[^<]*<\/loc>/gi) || []).map(x => x.replace(/<\/?loc>/gi, '').trim()))
      .filter(u => !NOT_SCHOOL_YEAR.test(u) && !/community|board|activit/i.test(u)));
  }
  if (pages.length === 1) open(['/page/calendar', '/page/school-calendar', '/page/calendar-school-year'].map(x => root + x)); // usual addresses
  for (let p = 0; p < pages.length; p++) {
    pdf = pdf || calendarPdf(pages[p][1], pages[p][0]);
    const feeds = feedLinks(pages[p][1], pages[p][0]).filter(u => !tried[u]).slice(0, 4);
    for (let f = 0; f < feeds.length && Date.now() < stopAt; f++) {
      tried[feeds[f]] = true;
      let text = '';
      try { text = get(feeds[f]); } catch (e) { continue; } // one bad link shouldn't end the search
      if (!/BEGIN:VCALENDAR/.test(text)) continue;
      const off = calendarDaysOff(text, year);
      // Winter break alone isn't enough: a usable calendar has several days, some still to come.
      if (off.length >= 4) return { feed: feeds[f], count: off.length };
    }
  }
  const n = Object.keys(tried).length;
  return { result: (n ? 'Has a feed, but it does not list days off' : 'No feed') + (pdf ? '. PDF found' : best ? '. Calendar page only' : ''), link: pdf || best || home };
}

function absolute(link, base) {
  const u = link.replace(/&amp;/g, '&').replace(/^webcal:/i, 'https:');
  if (/^https?:/i.test(u)) return u;
  if (/^\/\//.test(u)) return 'https:' + u;
  const root = base.match(/^https?:\/\/[^/?#]+/i)[0];
  return u.charAt(0) === '/' ? root + u : root + '/' + u.replace(/^\.?\//, '');
}
function linksIn(html) {
  return (html.match(/<a\b[^>]*href=["'][^"'#][^"']*["'][^>]*>[\s\S]{0,200}?<\/a>/gi) || []).map(a => ({
    href: a.match(/href=["']([^"']+)["']/i)[1], text: cleanText(a) }));
}
function unique(list) { return list.filter((x, i) => x && list.indexOf(x) === i); }

function calendarLinks(html, base) {
  const host = u => (u.match(/^https?:\/\/(?:www\.)?([^/?#]+)/i) || [])[1];
  const score = l => (/district calendar|school year calendar|academic calendar|20\d\d\s*-\s*(20)?\d\d/i.test(l.text) ? 2 : 0) + (/calendar/i.test(l.text) ? 1 : 0);
  const links = linksIn(html).concat((plainLinks(html).match(/["'](?:https?:\/)?\/[^"'<>\s]*calendar[^"'<>\s]*["']/gi) || []).map(u => ({ href: u.slice(1, -1), text: '' })))
    .filter(l => !/\.(js|css|png|jpe?g|svg|gif|webp|xml|json)(\?|$)|\/(_nuxt|assets|static|wp-json|api)\//i.test(l.href));
  return unique(links.filter(l => /calendar/i.test(l.href + ' ' + l.text) && !/\.(pdf|ics|docx?)(\?|$)|athletic|sport|lunch|menu/i.test(l.href + ' ' + l.text) && !/^(mailto|tel|javascript):/i.test(l.href))
    .sort((a, b) => score(b) - score(a)).map(l => absolute(l.href, base)).filter(u => host(u) === host(base) && u !== base));
}
const NOT_SCHOOL_YEAR = /test|athletic|sport|lunch|menu|preschool|discovery|event|summer/i;
function calendarPdf(html, base) {
  const file = /\.pdf|drive\.google\.com\/(file|open)|docs\.google\.com\/(document|spreadsheets)\/d|resource-manager\/view|\/\/5il\.co\/|\/\/core-docs\./i;
  const page = plainLinks(html);
  // Linked files first, then files shown inside the page.
  const found = linksIn(page).concat((page.match(/(?:https?:)?\/\/[^"'<>\s]+/gi) || []).map(u => ({ href: u, text: '' })))
    .filter(l => file.test(l.href) && /calendar|calender/i.test(l.href + ' ' + l.text) && !NOT_SCHOOL_YEAR.test(l.href + ' ' + l.text));
  // Some sites keep their links in page data instead: {"title":"2026-27 District Calendar","url":"https://..."}
  (page.match(/\{[^{}]{0,900}\}/g) || []).forEach(o => {
    const url = (o.match(/(?:https?:)?\/\/[^"'<>\s]+/gi) || []).filter(u => file.test(u))[0];
    if (url && /calendar/i.test(o) && !NOT_SCHOOL_YEAR.test(o)) found.push({ href: url, text: o.replace(url, '') });
  });
  const now = l => /26.{0,4}27/.test(l.href + l.text) ? 1 : 0;
  const hit = found.sort((a, b) => now(b) - now(a))[0];
  return hit ? absolute(hit.href, base) : '';
}

/** Menu: gathers the calendar files and pages listed in the Feed finder tab and downloads them as .zip files. */
function downloadCalendarFiles() { showDownloads_('all'); }
/** Menu: only the calendars in CALENDAR_LINKS, which were found by hand. */
function downloadListedCalendars() { showDownloads_('listed'); }

/** calendar-links.csv on the website: district, link, status, checked. Only rows marked "wanted" are fetched. */
function calendarLinks_() {
  const table = Utilities.parseCsv(UrlFetchApp.fetch(CONFIG.CALENDAR_LINKS).getContentText().replace(/^\uFEFF/, ''));
  return table.slice(1).filter(r => r[0] && /^https?:\/\//i.test(r[1]) && /^wanted/i.test(r[2])).map(r => [r[0], '', '', 'Listed', r[1]]);
}

/** The documents on a page that look most like this school year's calendar, best first. */
function calendarDocs(html, base, year) {
  html = plainLinks(html).replace(/&amp;/g, '&');
  const a = String(year).slice(2, 4), b = String(year).slice(-2), // year is like 2026-2027
     now = new RegExp('(20)?' + a + '\\D{0,4}(20)?' + b), score = {};
  const old = new RegExp('(20)?' + (a - 1) + '[-_ .–/]{1,3}(20)?' + a + '|(20)?' + b + '[-_ .–/]{1,3}(20)?' + (Number(b) + 1));
  const find = /(?:https?:)?\/\/[^"'<>\s]+|href=["'][^"']+/gi;
  let m;
  while ((m = find.exec(html))) {
    const raw = m[0].replace(/^href=["']/i, '');
    if (!/\.(pdf|png|jpe?g)([?#]|$)|drive\.google\.com\/(file|open)|docs\.google\.com\/(document|spreadsheets)|5il\.co\//i.test(raw)) continue;
    let name = raw;
    try { name = decodeURIComponent(raw); } catch (e) { /* keep it as it is */ }
    name = name.replace(/^(https?:)?\/\/[^/]+/i, '');
    const near = cleanText(html.slice(Math.max(0, m.index - 160), m.index + m[0].length + 160).replace(/(?:https?:)?\/\/[^"'<>\s]+/g, ' '));
    const points = (/calend/i.test(name) ? 3 : 0) + (now.test(name) ? 3 : 0) + (/calend/i.test(near) ? 2 : 0) + (now.test(near) ? 2 : 0) -
      (old.test(name) ? 9 : 0) - (/lunch|menu|athlet|sport|preschool|ecfe|testing|handbook|supply|logo|icon/i.test(name) ? 9 : 0);
    const url = absolute(raw, base);
    if (points >= 4 && !(score[url] >= points)) score[url] = points;
  }
  return Object.keys(score).sort((x, y) => score[y] - score[x]).slice(0, 3);
}

function showDownloads_(which) {
  const key = Utilities.getUuid();
  CacheService.getScriptCache().put('files-' + key, which, 3600);
  const html = '<div style="font:14px sans-serif"><p id="m">Collecting files. Keep this window open.</p><p id="h" hidden>The script could not save these. Open each one and take a screenshot:</p><ol id="l"></ol></div><script>' +
    'var n=0,m=document.getElementById("m");function next(from){google.script.run.withFailureHandler(function(e){m.textContent="Stopped: "+e.message}).withSuccessHandler(function(r){' +
    'r.byHand.forEach(function(x){document.getElementById("h").hidden=false;var i=document.createElement("li"),a=document.createElement("a");a.href=x[1];a.target="_blank";a.textContent=x[0];i.appendChild(a);document.getElementById("l").appendChild(i)});' +
    'if(r.zip){n+=r.count;var a=document.createElement("a");a.href="data:application/zip;base64,"+r.zip;a.download="calendars-"+(from+1)+".zip";document.body.appendChild(a);a.click()}' +
    'if(r.next){m.textContent=n+" files so far. Keep this window open.";next(r.next)}else m.textContent="Done: "+n+" files downloaded."' +
    '}).calendarFiles("' + key + '",from)}next(0)</script>';
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(460).setHeight(420), 'Download calendar files');
}

/** One batch for the window above: districts still without a calendar. The key keeps anyone else from calling it. */
function calendarFiles(key, from) {
  const which = CacheService.getScriptCache().get('files-' + key);
  if (!which) throw new Error('Please open this from the menu.');
  const index = buildIndex_(), missing = {};
  withoutCalendar(daysOffRows_(), index).forEach(id => { missing[index.info[id]] = true; });
  const rows = which === 'listed' ? calendarLinks_()
    : readRows_(TABS.FINDER).filter(r => missing[r[0]] && /^https?:/i.test(r[4]));
  const batch = rows.slice(from, from + 6), blobs = [], byHand = [], started = Date.now();
  const get = u => { Utilities.sleep(300); const res = UrlFetchApp.fetch(u, { muteHttpExceptions: true }); return res.getResponseCode() === 200 ? res : null; };
  // Saves one document. Returns false if it isn't a PDF or a picture.
  const save = (name, res) => {
    const bytes = res ? res.getBlob().getBytes() : [];
    // The first bytes say what it really is: PDF, JPEG or PNG. Bytes are signed, so 0xFF is -1 and 0x89 is -119.
    const type = bytes[0] === 37 && bytes[1] === 80 ? 'pdf' : bytes[0] === -1 && bytes[1] === -40 ? 'jpg' : bytes[0] === -119 && bytes[1] === 80 ? 'png' : '';
    if (type && bytes.length < 6e6) blobs.push(Utilities.newBlob(bytes, { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' }[type], name + '.' + type));
    return !!type && bytes.length < 6e6;
  };
  const closed = u => /^https?:\/\/5il\.co\//i.test(u); // that site asks scripts to stay out
  batch.forEach(r => {
    const name = r[0].replace(/[^\w .-]/g, ' ');
    try {
      if (/PDF found|Listed/.test(r[3])) {
        if (closed(r[4])) { byHand.push([r[0], r[4]]); return; }
        const res = get(fileLink(r[4]));
        if (save(name, res)) return;
        const html = res ? res.getContentText() : '';
        if (r[3] !== 'Listed' || !/<\w/.test(html)) { byHand.push([r[0], r[4]]); return; }
        // A web page: get the calendars posted on it. If there are none, save the page itself to look at.
        let saved = 0;
        calendarDocs(html, r[4], schoolYear(today_())).forEach(u => {
          if (closed(u)) { byHand.push([r[0], u]); saved++; return; }
          try { if (save(name + (saved ? ' ' + (saved + 1) : ''), get(fileLink(u)))) saved++; } catch (e) { console.log(u + ': ' + e.message); }
        });
        if (!saved) blobs.push(Utilities.newBlob(html, 'text/html', name + '.html'));
        return;
      }
      const res = get(r[4]), page = res ? res.getContentText() : '';
      if (page) blobs.push(Utilities.newBlob(page, 'text/html', name + '.html'));
      // Some calendars show one month at a time.
      if (/fsCalendar/.test(page)) ['2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06'].forEach(m => {
        if (Date.now() - started > 240000) return;
        const month = get(r[4].split(/[?#]/)[0] + '?cal_date=' + m + '-01');
        if (month) blobs.push(Utilities.newBlob(month.getContentText(), 'text/html', name + ' ' + m + '.html'));
      });
    } catch (e) { byHand.push([r[0], r[4]]); console.log(r[0] + ': ' + e.message); }
  });
  const next = from + batch.length;
  return { count: blobs.length, next: next < rows.length ? next : 0, byHand: byHand,
    zip: blobs.length ? Utilities.base64Encode(Utilities.zip(blobs, 'calendars.zip').getBytes()) : '' };
}
/** Google Docs, Sheets and Drive links, turned into direct PDF downloads. */
function fileLink(u) {
  let m = u.match(/docs\.google\.com\/(document|spreadsheets)\/d\/([\w-]+)/);
  if (m) return 'https://docs.google.com/' + m[1] + '/d/' + m[2] + '/export?format=pdf';
  m = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([\w-]+)/);
  return m ? 'https://drive.google.com/uc?export=download&id=' + m[1] : encodeURI(decodeURI(u));
}
// Links inside a page's scripts are often written with backslashes, like https:\/\/site\/cal.ics\"
function plainLinks(html) { return html.replace(/\\u002f/gi, '/').replace(/\\u0026/gi, '&').replace(/\\u003d/gi, '=').replace(/\\\//g, '/').replace(/\\/g, ' '); }
/** .ics links, webcal links, and Google Calendars shown on the page. */
function feedLinks(html, base) {
  html = plainLinks(html);
  const out = (html.match(/(?:https?:|webcal:)?\/\/[^"'<>\s]+\.ics[^"'<>\s]*|href=["'][^"']+\.ics[^"']*/gi) || [])
    .map(u => absolute(u.replace(/^href=["']/i, ''), base));
  (html.match(/calendar\.google\.com\/calendar\/(?:u\/\d\/)?(?:embed|r)\?[^"'<>\s]+/gi) || []).forEach(u => {
    (u.replace(/&amp;/g, '&').match(/[?&]c?(?:src|id)=([^&]+)/gi) || []).forEach(x => {
      const id = decodeURIComponent(x.split('=').slice(1).join('='));
      if (id.indexOf('@') > 0 && !/holiday@|#contacts/.test(id)) out.push('https://calendar.google.com/calendar/ical/' + encodeURIComponent(id) + '/public/basic.ics');
    });
  });
  // A "private" Google address is a secret link that was put online by mistake. Only ever use the public one.
  return unique(out.map(u => u.replace(/(calendar\.google\.com\/calendar\/ical\/[^/]+)\/private-[^/]+\//i, '$1/public/')));
}

/** Reads the calendars that are due, a few at a time, pausing between requests to go easy on the site. */
function updateCalendars(timer) {
  if (timer && !seasonOn_()) return; // the menu still works in the off season
  const lock = LockService.getScriptLock(), started = Date.now(), now = new Date();
  const rows = readRows_(TABS.CALENDARS), index = buildIndex_(), sh = tab_(TABS.CALENDARS);
  const due = rows.map((r, i) => i).filter(i => {
    if (!rows[i][0] || !rows[i][1]) return false;
    if (!(rows[i][2] instanceof Date)) return true;
    const age = (now - rows[i][2]) / 864e5;
    return age > (/^OK/.test(rows[i][3]) ? CAL_RECHECK_DAYS : 1);
  });
  const got = {};
  let done = 0;
  for (; done < due.length && Date.now() - started < 200000; done++) {
    const i = due[done], row = rows[i], id = findDistrict(row[0], index);
    let result;
    try {
      if (!id) throw new Error('District not found');
      const found = fetchCalendar_(row[1], schoolYear(today_()));
      const off = calendarDaysOff(found.text, schoolYear(today_()));
      if (!off.length) throw new Error('No days off found in this calendar');
      got[id] = off.map(o => [index.info[id], o.from, o.to, safe_(o.reason), found.url]);
      result = 'OK: ' + off.length + ' entries';
    } catch (e) { result = String(e.message || e).slice(0, 200); }
    sh.getRange(i + 2, 3, 1, 2).setValues([[now, result]]);
    Utilities.sleep(1000);
  }
  const names = Object.keys(got).map(id => index.info[id]);
  if (names.length) {
    lock.waitLock(20000);
    try {
      const auto = tab_(TABS.AUTO), old = readRows_(TABS.AUTO);
      const keep = old.map(r => r.slice(0, 5)).filter(r => r[0] && names.indexOf(r[0]) < 0);
      const all = keep.concat(...Object.keys(got).map(id => got[id]));
      auto.getRange(2, 1, all.length, 5).setValues(all);
      if (old.length > all.length) auto.getRange(all.length + 2, 1, old.length - all.length, 5).clearContent();
      CacheService.getScriptCache().remove('status');
    } finally { lock.releaseLock(); }
  }
  // With time to spare, refresh the shared file and carry on looking for feeds.
  if (done === due.length && Date.now() - started < 60000) {
    loadSharedCalendar_();
    findFeeds_(150000);
  }
  return due.length - done;
}

function schoolYear(day) {
  const y = Number(day.slice(0, 4)), start = Number(day.slice(5, 7)) >= 7 ? y : y - 1;
  return start + '-' + (start + 1);
}

/** Accepts a direct .ics link or a page that links to one. */
function fetchCalendar_(link, year) {
  const get = u => {
    const r = UrlFetchApp.fetch(u, { muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) throw new Error('Page not available (' + r.getResponseCode() + ')');
    return r.getContentText();
  };
  let url = String(link).trim().replace(/^webcal:/i, 'https:');
  if (url.indexOf(CAL_SITE) === 0 && !/\d{4}-\d{4}|\.ics/.test(url)) url = url.replace(/\/?$/, '/') + year + '/';
  let text = get(url);
  if (!/BEGIN:VCALENDAR/.test(text)) {
    const ics = findIcs(text, url);
    if (!ics) throw new Error('No calendar file on this page');
    url = ics;
    text = get(url);
    if (!/BEGIN:VCALENDAR/.test(text)) throw new Error('The calendar file could not be read');
  }
  return { url: url, text: text };
}

function findIcs(html, base) {
  const links = (html.match(/(?:https?|webcal):\/\/[^"'<>\s?=]+\.ics|href=["'][^"'?]+\.ics/gi) || [])
    .map(u => u.replace(/^href=["']/i, '').replace(/^webcal:/i, 'https:'));
  if (!links.length) return '';
  const u = links[0];
  if (/^https?:/i.test(u)) return u;
  if (/^\/\//.test(u)) return 'https:' + u;
  return u.charAt(0) === '/' ? base.match(/^https?:\/\/[^/]+/i)[0] + u : base.replace(/[^/]*$/, '') + u;
}

/** Whole-district days off in an .ics file -> [{ from, to, reason }] */
function calendarDaysOff(ics, year) {
  const clean = v => v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
  const named = /\b(winter|christmas|holiday|spring|fall|thanksgiving|mea)\b.*\b(break|vacation|recess|holiday)\b|\b(labor|memorial|presidents'?|new year'?s|christmas|thanksgiving) day\b|martin luther king|good friday/i;
  const partial = /\bonly\b|elementary|secondary|middle|high school|kindergarten|preschool|\bgr(ades?)?\b\.?|\bk-?\d|early (release|out|dismissal)|late start/i;
  const out = [], seen = {};
  ics.replace(/\r?\n[ \t]/g, '').split('BEGIN:VEVENT').slice(1).forEach(ev => {
    const field = n => { const m = ev.match(new RegExp('^' + n + '(?:;[^:\\r\\n]*)?:(.*)$', 'm')); return m ? clean(m[1]) : ''; };
    const name = field('SUMMARY'), about = field('DESCRIPTION'), iso = v => v.replace(/^(\d{4})(\d{2})(\d{2}).*$/, '$1-$2-$3');
    if (/does not establish a whole-district/i.test(about) || partial.test(name)) return;
    // School feeds also hold concerts, trips and "last day before break". Those are not days off.
    const chatter = /concert|practice|game|trip|camp|meeting|regist|gym|tournament|begins?\b|ends?\b|last day|before|return|resume|program|party|sale|dance/i;
    if (!/no school|no classes|school closed/i.test(name + ' ' + about) && (!named.test(name) || chatter.test(name))) return;
    const a = field('DTSTART'), b = field('DTEND');
    if (!/^\d{8}/.test(a)) return;
    const from = iso(a);
    let to = /^\d{8}/.test(b) ? iso(b) : from;
    if (/^\d{8}$/.test(b) && to > from) to = addDays(to, -1); // an all-day end date is the day after
    repeats(from, to, field('RRULE'), (ev.match(/^EXDATE.*$/gm) || []).join(' ')).forEach(span => {
      if (year && (span[1] < year.slice(0, 4) + '-07-01' || span[0] > year.slice(5) + '-06-30')) return;
      if (span[1] < span[0] || Date.parse(span[1]) - Date.parse(span[0]) > 20 * 864e5) return; // a whole summer, or a typo
      const key = span[0] + span[1];
      if (seen[key]) return;
      seen[key] = true;
      out.push({ from: span[0], to: span[1], reason: name.replace(/^Student Holiday$/i, 'No school') });
    });
  });
  return out.sort((x, y) => x.from < y.from ? -1 : 1);
}

/** A break is often entered as one day that repeats daily. Returns every [first, last] it covers. */
function repeats(from, to, rule, skipped) {
  const part = n => (rule.match(new RegExp('(?:^|;)' + n + '=([^;]+)', 'i')) || [])[1] || '';
  const freq = part('FREQ').toUpperCase();
  if (from !== to || (freq !== 'DAILY' && freq !== 'WEEKLY')) return [[from, to]];
  const names = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'], dow = d => new Date(d + 'T12:00:00Z').getUTCDay();
  const by = part('BYDAY').toUpperCase().split(',').filter(Boolean), every = Number(part('INTERVAL')) || 1;
  const count = Number(part('COUNT')) || 0, until = part('UNTIL').replace(/^(\d{4})(\d{2})(\d{2}).*$/, '$1-$2-$3');
  const out = [], start = dow(from);
  for (let i = 0, n = 0, d = from; i < 400 && (!count || n < count) && (!until || d <= until); i++, d = addDays(d, 1)) {
    const hit = freq === 'DAILY' ? i % every === 0 && (!by.length || by.indexOf(names[dow(d)]) >= 0)
      : Math.floor((i + start) / 7) % every === 0 && (by.length ? by.indexOf(names[dow(d)]) >= 0 : dow(d) === start);
    if (!hit) continue;
    n++;
    if (skipped.indexOf(d.replace(/-/g, '')) >= 0) continue;
    const last = out[out.length - 1];
    if (last && addDays(last[1], 1) === d) last[1] = d; else out.push([d, d]);
  }
  return out.length ? out : [[from, to]];
}

function statusKey(label) {
  return { 'closed': 'closed', 'e-learning': 'elearning', 'late start': 'late', 'early dismissal': 'early',
    'activities': 'activities', 'other': 'other', 'open': 'open' }[String(label).toLowerCase()];
}

/* ---------- Lists pasted in from other sources ---------- */

/** Other reports rows -> alerts. They add to FOX 9's list; if both have a district, the more serious one shows. */
function readReports(rows, index) {
  return spreadMerged(rows.map(r => {
    const id = r[0] && findDistrict(r[0], index), status = statusKey(r[1]);
    return id && status && status !== 'open' &&
      { id: id, name: index.info[id], listed: r[0], status: status, text: String(r[2] || r[1]), days: [dayKey_(r[3])], source: String(r[4] || 'Other report') };
  }).filter(Boolean), index);
}

/**
 * Reads a list copied from a web page. Each school keeps only its own lines, so a notice can't slide onto its neighbor.
 * Returns { entries: [{ name, text }], skipped: [lines or out-of-state schools] }.
 */
function parsePasted(lines, index, fallback) {
  let raw = lines.map(l => cleanText(String(l)).replace(/^[\u2022*\u00b7-]\s*/, ''));
  // A whole page pasted at once: keep what's between the search box and the footer links.
  const top = raw.findIndex(l => /^search by name$/i.test(l));
  if (top >= 0) raw = raw.slice(top + 1);
  const end = raw.findIndex(l => /^(click here to |follow us on$|featured$|\u00a9)/i.test(l));
  if (end > 0) raw = raw.slice(0, end);
  const all = raw.filter(String), entries = [], skipped = [];
  // WCCO: name, region, blank, type ("School"), blank, notice. The type is the one line every entry has.
  const region = /^(metro|twin cities|greater minnesota|minnesota|wisconsin|iowa|north dakota|south dakota|mn|wi|ia|nd|sd)$/i;
  const type = /^(schools?|colleges?|preschool\/daycare|preschool|daycare|child ?care|business(es)?|civic\/community|church(es)?|government|organizations?|other)$/i;
  const at = [];
  raw.forEach((l, t) => {
    if (t < 1 || !l) return;
    const boxed = t > 1 && !raw[t - 1] && raw[t + 1] === '' && region.test(raw[t - 2]); // a type not seen before
    if (!type.test(l) && !boxed) return;
    let p = t - 1;
    const gap = !raw[p];
    while (p >= 0 && !raw[p]) p--;
    // The region is sometimes missing; then the name sits directly above the type.
    // A gap means the line above is a region, unless the line above that is clearly a notice or this is a known district.
    const has = p > 0 && (region.test(raw[p]) || (gap && !!raw[p - 1] && !/\bclosed\b|cancel|delay/i.test(raw[p - 1]) && !findDistrict(raw[p], index))), name = has ? p - 1 : p;
    if (name >= 0 && raw[name]) at.push({ type: l, line: t, name: name, region: has ? raw[p] : '' });
  });
  if (at.length > 1 || (at.length && at[0].region)) {
    at.forEach((e, n) => {
      const text = raw.slice(e.line + 1, n + 1 < at.length ? at[n + 1].name : raw.length).filter(String).join('; ');
      if (/^school/i.test(e.type) && !/wisconsin|iowa|dakota|^(wi|ia|nd|sd)$/i.test(e.region)) entries.push({ name: raw[e.name], text: text });
      else skipped.push(raw[e.name]);
    });
    return { entries: entries, skipped: skipped };
  }
  const word = '(?:closed|closing|delayed|late start|early (?:release|dismissal|out)|e-?learning|remote learning|virtual|no school|cancel|buses|\\d+(?:\\.\\d+)?[ -]*(?:hours?|hrs?|minutes?) (?:late|delay)|(?:one|two)[ -]hours? (?:late|delay))';
  const inline = new RegExp('^(.*?[a-z)].*?)\\s*(?:[:|.,\\u2013\\u2014-]\\s*|\\s)(' + word + '\\b.*)$', 'i');
  for (let i = 0; i < all.length; i++) {
    const m = all[i].match(inline), next = all[i + 1] || '';
    if (m && findDistrict(m[1], index)) entries.push({ name: m[1], text: m[2] });
    else if (findDistrict(all[i], index)) {
      // A line under the name that reads like a notice belongs to it, even an unusual one ("Buses are running late").
      const notice = STATUS_START.test(next) || (/\b(bus(es)?|late|delay|open|clos|cancel|remote|learning|activit)/i.test(next) &&
        !/school|college|district|academy|universit|cent(er|re)/i.test(next) && !findDistrict(next, index));
      if (notice) { entries.push({ name: all[i], text: next }); i++; }
      else entries.push({ name: all[i], text: fallback + ' (listed by name only)' });
    } else if (!STATUS_START.test(all[i])) skipped.push(all[i]);
  }
  return { entries: entries, skipped: skipped };
}

/** Menu: reads the Paste list tab into Other reports. */
function addPastedList() {
  const ui = SpreadsheetApp.getUi(), sh = tab_(TABS.PASTE), last = sh.getLastRow();
  const top = sh.getRange(1, 1, PASTE_START - 1, 2).getValues();
  const source = String(top[1][1]).trim(), date = dayKey_(top[2][1]), fallback = String(top[3][1]).trim() || 'Closed';
  if (last < PASTE_START) { ui.alert('Nothing is pasted yet. Paste the list into cell A' + PASTE_START + '.'); return; }
  if (!source) { ui.alert('Type where the list is from in cell B2, such as WCCO or MPR News.'); return; }
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) { ui.alert('The date in B3 could not be read. Try 1/13/2027, or leave it blank.'); return; }

  const cells = sh.getRange(PASTE_START, 1, last - PASTE_START + 1, sh.getLastColumn());
  const lines = [];
  // One line per row, so an empty column B isn't mistaken for a blank line.
  cells.getValues().forEach(r => r.map(c => c instanceof Date ? dayKey_(c) : String(c)).filter(c => c.trim()).join(' ')
    .split('\n').forEach(l => lines.push(l)));
  const index = buildIndex_(), now = new Date(), today = today_();
  const got = parsePasted(lines, index, fallback);
  const found = datedAlerts(got.entries, index, [], today, Number(Utilities.formatDate(now, CONFIG.TZ, 'H')));
  const label = { closed: 'Closed', elearning: 'E-learning', late: 'Late start', early: 'Early dismissal', activities: 'Activities', other: 'Other' };
  const fresh = {};
  found.filter(a => a.id).forEach(a => (date ? [date] : a.days).filter(d => d >= today || date).forEach(d => {
    fresh[a.name + '|' + d + '|' + source] = [a.name, label[a.status], safe_(a.text), d, source, now];
  }));
  const rows = Object.keys(fresh).map(k => fresh[k]);
  // If a notice still contains another district's name, two entries probably ran together.
  const odd = rows.filter(r => String(r[2]).split('; ').slice(1).some(t => findDistrict(t, index)));
  // Colleges, private schools, businesses and other states are left out on purpose. List only what might be a miss.
  const notOurs = /college|universit|academy|charter|montessori|lutheran|catholic|christian|head start|technical|school of|center|learning/i;
  const unknown = found.filter(a => !a.id).map(a => a.listed);
  const missed = unknown.filter(n => !notOurs.test(n)), left = unknown.length - missed.length + got.skipped.length;
  if (rows.length) {
    // Pasting the same source again replaces its earlier rows for the same district and day.
    const old = readRows_(TABS.REPORTS), key = r => r[0] + '|' + dayKey_(r[3]) + '|' + r[4];
    const all = old.filter(r => r[0] && !fresh[key(r)]).map(r => r.slice(0, 6)).concat(rows), rep = tab_(TABS.REPORTS);
    rep.getRange(2, 1, all.length, 6).setValues(all);
    if (old.length > all.length) rep.getRange(all.length + 2, 1, old.length - all.length, 6).clearContent();
    cells.clearContent();
    CacheService.getScriptCache().remove('status');
  }
  ui.alert(rows.length + ' added from ' + source + ':\n' + rows.map(r => r[0] + ': ' + r[1] + ' (' + r[3] + ')').join('\n') +
    (odd.length ? '\n\nCHECK THESE in Other reports, the details mention another district:\n' + odd.map(r => r[0]).join('\n') : '') +
    (missed.length ? '\n\nNOT MATCHED. If one is a public district, add it to Aliases:\n' + missed.slice(0, 40).join('\n') : '') +
    (left ? '\n\nLeft out ' + left + ' others (colleges, private schools, businesses, other states).' : ''));
}

/** One Days off row -> { ids, all, from, to, problem }. A cell may hold several districts, separated by commas. */
function readDayOff(row, index) {
  const out = { ids: [], all: false, from: dayKey_(row[1]), to: dayKey_(row[2]) || dayKey_(row[1]), problem: '' };
  const bad = [];
  String(row[0] || '').split(/[,;\n]/).map(n => n.trim()).filter(String).forEach(n => {
    if (/^all( districts)?$/i.test(n)) { out.all = true; return; }
    const id = findDistrict(n, index);
    if (id) out.ids.push(id); else bad.push(n);
  });
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (bad.length) out.problem = 'District not found: ' + bad.join(', ');
  else if (!iso.test(out.from) || !iso.test(out.to)) out.problem = 'Check the dates';
  else if (out.to < out.from) out.problem = 'Last day is before first day';
  return out;
}

/** A planned day off outranks a station alert, because students were not coming anyway. */
/** False for a row with a mistyped or backwards date, which the map ignores. The Check column says what's wrong. */
function goodDates_(d) {
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  return iso.test(d.from) && iso.test(d.to) && d.from <= d.to;
}

function applyDaysOff(state, rows, index, today) {
  const out = Object.assign({}, state, { districts: Object.assign({}, state.districts) });
  const add = (id, r, d) => {
    const alert = (state.districts || {})[id], reason = String(r[3] || 'No school');
    const p = d.to.split('-').map(Number);
    out.districts[id] = { name: index.info[id], status: 'planned',
      text: reason + (d.to > d.from ? ', through ' + p[1] + '/' + p[2] : '') };
    if (alert) { out.districts[id].alert = alert.text; out.districts[id].source = alert.source; }
  };
  const live = rows.map(r => [r, readDayOff(r, index)])
    .filter(x => goodDates_(x[1]) && x[1].from <= today && today <= x[1].to);
  live.filter(x => x[1].all).forEach(x => Object.keys(index.info).forEach(id => add(id, x[0], x[1])));
  live.forEach(x => x[1].ids.forEach(id => add(id, x[0], x[1]))); // a district's own row wins over "All districts"
  return out;
}

/**
 * A closing on a day the calendar calls a day off usually means the calendar is wrong. That's how White Bear Lake's
 * December 23 closing was hidden. The map keeps showing the day off, and the district goes on the Calendar check tab.
 */
function findConflicts(alerts, off, over, index, day) {
  const view = dayView(alerts, day), planned = applyDaysOff(view, off, index, day), done = {};
  over.forEach(r => { if (dayKey_(r[3]) === day) mergedIds(findDistrict(r[0], index), index).forEach(id => { done[id] = true; }); });
  return Object.keys(view.districts).filter(id => !done[id] && planned.districts[id].status === 'planned' &&
    ['closed', 'elearning', 'late', 'early'].indexOf(view.districts[id].status) >= 0)
    .map(id => ({ name: index.info[id], calendar: planned.districts[id].text, notice: view.districts[id].text, source: view.districts[id].source }));
}
function checkCalendars_(alerts, index, today, now) {
  tab_(TABS.CONFLICTS, ['Date', 'District', 'Calendar says', 'Station says', 'Station', 'First seen']);
  alerts = alerts.concat(readReports(readRows_(TABS.REPORTS), index));
  if (!alerts.some(a => a.id)) return;
  const off = daysOffRows_(), over = readRows_(TABS.OVERRIDES), rows = [], seen = {};
  readRows_(TABS.CONFLICTS).forEach(r => { seen[dayKey_(r[0]) + r[1]] = true; });
  alerts.reduce((d, a) => d.concat(a.days), []).filter((d, i, all) => d >= today && all.indexOf(d) === i).forEach(d =>
    findConflicts(alerts, off, over, index, d).forEach(c => {
      if (!seen[d + c.name]) rows.push([d, c.name, safe_(String(c.calendar)), safe_(String(c.notice)), c.source || CONFIG.FEED_NAME, now]);
    }));
  append_(TABS.CONFLICTS, rows);
}

function applyOverrides(state, rows, index, today) {
  const out = Object.assign({}, state, { districts: Object.assign({}, state.districts) });
  rows.forEach(r => {
    const id = r[0] && findDistrict(r[0], index);
    const st = statusKey(r[1]);
    if (!id || !st || dayKey_(r[3]) !== today) return;
    mergedIds(id, index).forEach(each => {
      if (st === 'open') { delete out.districts[each]; return; }
      out.districts[each] = { name: index.info[each], listed: r[0], status: st, text: String(r[2] || r[1]), manual: true };
    });
  });
  return out;
}

/* ---------- Sheet helpers ---------- */

// Each call to a Google service costs about a millisecond, so ask once per distinct date, not once per cell.
const DAY_KEYS = {};
let sheetZone = '';
function dayKey_(v) {
  // Date cells are midnight in the Sheet's own time zone, so read them back in that zone.
  if (v instanceof Date) {
    sheetZone = sheetZone || SpreadsheetApp.getActive().getSpreadsheetTimeZone();
    const ms = v.getTime();
    return DAY_KEYS[ms] || (DAY_KEYS[ms] = Utilities.formatDate(v, sheetZone, 'yyyy-MM-dd'));
  }
  const t = String(v || '').trim(), m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? m[3] + '-' + ('0' + m[1]).slice(-2) + '-' + ('0' + m[2]).slice(-2) : t;
}
function today_() { return Utilities.formatDate(new Date(), CONFIG.TZ, 'yyyy-MM-dd'); }

function tab_(name, headers) {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    if (name.charAt(0) === '_') sh.hideSheet();
  }
  if (headers) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function readRows_(name) {
  const sh = tab_(name), n = sh.getLastRow();
  return n < 2 ? [] : sh.getRange(2, 1, n - 1, sh.getLastColumn()).getValues();
}

// The Aliases tab comes last, so it wins over the built-in list.
function buildIndex_() { return makeIndex(readRows_(TABS.DISTRICTS), DEFAULT_ALIASES.concat(readRows_(TABS.ALIASES))); }

// Long text is split over cells (limit 50,000 characters each); "~" keeps Sheets from reading it as a formula.
function writeBlob_(name, text) {
  const rows = [];
  for (let i = 0; i < text.length; i += 45000) rows.push(['~' + text.substr(i, 45000)]);
  const sh = tab_(name), had = sh.getLastRow();
  sh.getRange(1, 1, rows.length, 1).setValues(rows);
  if (had > rows.length) sh.getRange(rows.length + 1, 1, had - rows.length, 1).clearContent();
}
function readBlob_(name) {
  const sh = tab_(name), n = sh.getLastRow();
  return n ? sh.getRange(1, 1, n, 1).getValues().map(r => String(r[0]).slice(1)).join('') : '';
}

// Plain text from the web must not run as a formula in the Sheet.
function safe_(s) { return /^[=+\-@]/.test(s) ? "'" + s : s; }

function append_(name, rows) {
  if (!rows.length) return;
  const sh = tab_(name), last = sh.getLastRow();
  // A new tab has 1,000 rows. Add more before writing past the bottom.
  const short = last + rows.length - sh.getMaxRows();
  if (short > 0) sh.insertRowsAfter(sh.getMaxRows(), short + 500);
  sh.getRange(last + 1, 1, rows.length, rows[0].length).setValues(rows);
}

/** Logs every change in a district's status for today or later, including notices that are taken down. */
function logHistory_(before, after, now) {
  const today = today_(), days = {}, rows = [];
  before.concat(after).forEach(a => a.days.forEach(d => { if (d >= today) days[d] = true; }));
  Object.keys(days).sort().forEach(d => {
    const was = dayView(before, d).districts, is = dayView(after, d).districts;
    Object.keys(is).forEach(id => {
      if (!was[id] || was[id].status !== is[id].status || was[id].text !== is[id].text) {
        rows.push([now, id, is[id].name, is[id].status, safe_(is[id].text), d, is[id].source || CONFIG.FEED_NAME]);
      }
    });
    Object.keys(was).forEach(id => {
      if (!is[id]) rows.push([now, id, was[id].name, 'removed', 'No longer listed', d, '']);
    });
  });
  append_(TABS.HISTORY, rows);
}

/** Sheets reads an ID like 01-0011 as a date. Keep the column as text and put back any it changed. */
function repairIds_() {
  const sh = tab_(TABS.HISTORY), rows = readRows_(TABS.HISTORY), index = buildIndex_();
  sh.getRange('B:B').setNumberFormat('@');
  if (rows.length) sh.getRange(2, 2, rows.length, 1).setValues(rows.map(r => [findDistrict(r[2], index) || String(r[1])]));
}

/* ---------- Daily record ---------- */

/**
 * Just after midnight, saves one row per affected district for each finished day.
 * It works from History, not the live list, because the station clears its list during the day.
 * Returns the last day recorded. Missed days are caught up, two weeks at most.
 */
function recordPastDays_(last, index, until) {
  const yesterday = until || addDays(today_(), -1);
  if (last >= yesterday) return last;
  const log = readRows_(TABS.HISTORY).filter(r => r[0] instanceof Date).map(r => ({
    at: stamp_(r[0]), ms: r[0].getTime(), id: findDistrict(r[2], index), status: String(r[3]), text: String(r[4]), source: String(r[6] || ''),
    day: dayKey_(r[5]) || dayKey_(r[0]) // the earliest rows had no "For date"
  })).filter(h => h.id);
  const oldest = addDays(yesterday, -13);
  let day = last ? addDays(last, 1) : log.reduce((m, h) => h.day < m ? h.day : m, yesterday);
  if (day < oldest) day = oldest;
  const done = {};
  readRows_(TABS.RECORD).forEach(r => { done[dayKey_(r[0])] = true; });
  const off = daysOffRows_(), over = readRows_(TABS.OVERRIDES);
  const reports = readReports(readRows_(TABS.REPORTS), index);
  let rows = [];
  for (; day <= yesterday; day = addDays(day, 1)) {
    if (!done[day]) rows = rows.concat(dayRecord(day, log, off, over, index, reports));
  }
  append_(TABS.RECORD, rows);
  return yesterday;
}

/**
 * One finished day -> rows for the Daily record tab. Each closing gets its own row. Planned days off share
 * a single row, one line per reason: "Winter break, through 1/3 = Albert Lea, Austin, ..."
 */
function dayRecord(day, log, off, over, index, reports) {
  const label = { closed: 'Closed', elearning: 'E-learning', late: 'Late start', early: 'Early dismissal',
    activities: 'Activities', other: 'Other', planned: 'Planned day off' };
  const main = ['closed', 'elearning', 'late', 'early'];
  const seen = {}, districts = {};
  log.filter(h => h.day === day).forEach(h => { (seen[h.id] = seen[h.id] || []).push(h); });
  Object.keys(seen).forEach(id => {
    let steps = seen[id];
    // Taken down before 5 AM, or within 30 minutes, means it was withdrawn. Otherwise the station is just tidying up.
    let up = 0;
    steps.forEach((h, i) => {
      if (h.status !== 'removed') { up = up || h.ms; return; }
      if (h.at < day + ' 05:00' || h.ms - up < 30 * 60000) steps = seen[id].slice(i + 1);
      up = 0;
    });
    steps = steps.filter(h => h.status !== 'removed');
    if (!steps.length) return;
    // An evening "activities canceled" must not replace that morning's closing or late start.
    const big = steps.filter(h => main.indexOf(h.status) >= 0), end = (big.length ? big : steps).slice(-1)[0];
    const path = steps.map(h => label[h.status] || h.status).filter((x, i, a) => x !== a[i - 1]);
    districts[id] = { name: index.info[id], status: end.status, text: end.text, source: end.source, path: path.length > 1 ? path.join(' > ') : '' };
  });
  const extra = dayView(reports || [], day).districts, rank = main.concat('activities', 'other');
  Object.keys(extra).forEach(id => {
    const had = districts[id];
    if (!had || rank.indexOf(extra[id].status) < rank.indexOf(had.status)) districts[id] = Object.assign({ path: '' }, extra[id]);
  });
  const paths = {};
  Object.keys(districts).forEach(id => { paths[id] = districts[id].path; });
  const view = applyOverrides(applyDaysOff({ districts: districts }, off, index, day), over, index, day).districts;
  const weekend = weekday(day) === 0 || weekday(day) === 6;
  const ids = Object.keys(view).sort((a, b) => view[a].name.localeCompare(view[b].name));
  const plain = id => view[id].status === 'planned' && !view[id].alert;
  const rows = ids.filter(id => !plain(id)).map(id => {
    const d = view[id];
    return [day, id, d.name, label[d.status], safe_(d.text),
      d.manual ? 'Override' : d.status === 'planned' ? 'School calendar + ' + (d.source || CONFIG.FEED_NAME) : d.source || CONFIG.FEED_NAME, paths[id] || '', safe_(d.alert || '')];
  });
  const off_ = weekend ? [] : ids.filter(plain), groups = {};
  off_.forEach(id => { (groups[view[id].text] = groups[view[id].text] || []).push(view[id].name); });
  if (off_.length) {
    rows.push([day, '', off_.length + ' districts', label.planned,
      safe_(Object.keys(groups).map(t => t + ' = ' + groups[t].join(', ')).join('\n')), 'School calendar', '', '']);
  }
  return rows;
}

/** The shared planned-day row -> [{ name, text }] */
function readPlannedRow(details) {
  const out = [];
  String(details).split('\n').forEach(line => {
    const at = line.lastIndexOf(' = ');
    if (at > 0) line.slice(at + 3).split(', ').forEach(n => out.push({ name: n, text: line.slice(0, at) }));
  });
  return out;
}

function stamp_(date) { return Utilities.formatDate(date, CONFIG.TZ, 'yyyy-MM-dd HH:mm'); }

function checkDaysOff_(index) {
  const rows = readRows_(TABS.DAYS_OFF);
  if (!rows.length) return;
  const want = rows.map(r => [r.slice(0, 3).some(String) ? readDayOff(r, index).problem || 'OK' : '']);
  if (want.every((w, i) => w[0] === rows[i][5])) return;
  tab_(TABS.DAYS_OFF).getRange(2, 6, rows.length, 1).setValues(want);
}

function logUnmatched_(list, now) {
  const sh = tab_(TABS.UNMATCHED), n = sh.getLastRow();
  if (n > 1) sh.getRange(2, 1, n - 1, 3).clearContent();
  append_(TABS.UNMATCHED, list.map(u => [safe_(u.listed), safe_(u.text), now]));
}
