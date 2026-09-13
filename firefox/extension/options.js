'use strict';
(async () => {
await SeatKeeperI18n.init(browser);
const I = SeatKeeperI18n, $ = id => document.getElementById(id), t = (key, params) => I.t(key, params);
let snapshot = {}, draft = null, busy = false, lastNotice = null;
const names = { knh:'Kino Nowe Horyzonty', cinemaone:'Cinema One', ikm:'Instytut Kultury Miejskiej', museum1939:'Muzeum II Wojny Światowej', gcf:'Gdyńskie Centrum Filmowe', spektrum:'Kino Spektrum' };
function showNotice() {
    $('notice').textContent = lastNotice ? (lastNotice.raw ? I.message(lastNotice.key) : t(lastNotice.key,lastNotice.params)) : '';
    $('notice').classList.toggle('error', !!lastNotice?.error);
}
function notice(key, error=false, params={}, raw=false) { lastNotice={key,error,params,raw}; showNotice(); }
function toolkit(values) {
    const copy = structuredClone(values);
    return createSettingsBackup({list:()=>Object.keys(copy),get:key=>copy[key],set:(key,value)=>{copy[key]=value;},remove:key=>{delete copy[key];}});
}
function describe(key,value) {
    if(key==='cinemaFavouriteSeats_multikinoGdansk')return ['Multikino Gdańsk · '+t('legacy'),JSON.stringify(value)];
    const universal=key.match(/^cinemaSeats\.calibration\.v1\.(.+)\.room\.(.+)$/);
    if(universal) {
        const site=universal[1],name=names[site]||site.replace(/^helios-/,'Helios · ').replace(/^cinemacity-/,'Cinema City · ');
        const seats=typeof value==='string'?JSON.parse(value):value;
        const room=universal[2]==='default'?t('allRooms'):t('room')+' '+universal[2];
        return [name+' · '+room,seats.map((seat,index)=>(index?t('alternate'):t('primary'))+': '+t('seatLabel',{row:seat.row,seat:seat.seat})).join(' / ')];
    }
    const multi=key.match(/^cinemaSeats\.multikino\.(.+)\.room\.(\d+)\.(vip|regular)$/);
    return multi?['Multikino '+(multi[1]==='gdansk'?'Gdańsk':'Wrocław Pasaż Grunwaldzki')+' · '+t('room')+' '+multi[2],(multi[3]==='vip'?'VIP':t('regular'))+': '+value]:[key,JSON.stringify(value)];
}
function render() {
    I.apply(); showNotice();
    const records=JSON.parse(toolkit(snapshot).exportText()).settings;
    $('count').textContent=t('count',{count:records.length});
    if(draft)$('summary').textContent=t('importSummary',draft.summary);
    const query=$('search').value.toLocaleLowerCase(I.language),fragment=document.createDocumentFragment();let shown=0;
    for(const {key,value} of records) {
        const [title,details]=describe(key,value);if(!(title+' '+details).toLocaleLowerCase(I.language).includes(query))continue;
        const row=document.createElement('div');row.className='saved-row';
        const heading=document.createElement('strong');heading.textContent=title;
        const detail=document.createElement('span');detail.textContent=details;
        row.append(heading,detail);fragment.append(row);shown++;
    }
    if(!shown){const empty=document.createElement('p');empty.textContent=t(records.length?'noResults':'empty');fragment.append(empty);}
    $('list').replaceChildren(fragment);
}
async function refresh(){snapshot=await browser.storage.local.get(null);render();}
function cancelDraft(){draft=null;$('preview').hidden=true;$('file').value='';}
async function run(action){
    if(busy)return;busy=true;document.querySelectorAll('button').forEach(button=>{button.disabled=true;});
    try{await action();}catch(error){notice(error instanceof SyntaxError?t('invalidFile'):error.message,true,{},true);}
    finally{busy=false;document.querySelectorAll('button').forEach(button=>{button.disabled=false;});}
}
$('export').addEventListener('click',()=>run(async()=>{
    await refresh();const text=toolkit(snapshot).exportText();
    if(!JSON.parse(text).settings.length){notice('noExport');return;}
    const url=URL.createObjectURL(new Blob([text],{type:'application/json'})),link=document.createElement('a');
    link.href=url;link.download='seatkeeper-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';
    document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);notice('downloadReady');
}));
$('import').addEventListener('click',()=>{$('file').value='';$('file').click();});
$('file').addEventListener('change',()=>run(async()=>{
    const file=$('file').files[0];if(!file)return;cancelDraft();
    if(file.size>5*1024*1024){notice('tooLarge',true);return;}
    const text=await file.text();await refresh();let summary;
    toolkit(snapshot).importText(text,value=>{summary=value;return false;});
    if(!summary){notice('emptyImport');return;}
    draft={text,baseline:JSON.stringify(snapshot),summary};$('summary').textContent=t('importSummary',summary);$('preview').hidden=false;notice('validImport');
}));
$('apply').addEventListener('click',()=>run(async()=>{
    if(!draft)return;const current=await browser.storage.local.get(null);
    if(JSON.stringify(current)!==draft.baseline){cancelDraft();await refresh();notice('changedImport',true);return;}
    toolkit(current).importText(draft.text,()=>true);
    const entries=JSON.parse(draft.text.replace(/^\uFEFF/,'')).settings;
    await browser.storage.local.set(Object.fromEntries(entries.map(({key,value})=>[key,value])));
    cancelDraft();await refresh();notice('importSuccess');
}));
$('cancel').addEventListener('click',()=>{cancelDraft();notice('cancelledImport');});
$('search').addEventListener('input',()=>{try{render();}catch(error){notice(error.message,true,{},true);}});
document.querySelector('[data-language-picker]').addEventListener('change',async event=>{
    try{await I.setLanguage(event.target.value,browser);}
    catch(_){notice('languageError',true);I.apply();}
});
I.subscribe(()=>{try{render();}catch(error){notice(error.message,true,{},true);}});
browser.storage.onChanged.addListener((_changes,area)=>{if(area==='local'&&!busy)refresh().catch(()=>notice('loadError',true));});
await refresh();
})().catch(error=>{document.getElementById('notice').textContent=SeatKeeperI18n.t('loadError');console.error(error);});
