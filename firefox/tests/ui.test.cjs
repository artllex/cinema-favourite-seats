const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {parseHTML}=require('linkedom');
const ext=path.join(__dirname,'..','extension');
const tick=()=>new Promise(resolve=>setTimeout(resolve,5));
function page(lang='en',pageName='options',initial={}){
 const {document,window}=parseHTML(fs.readFileSync(path.join(ext,pageName+'.html'),'utf8'));
 // Linkedom exposes a read-only select.value, unlike the native browser.
 for(const select of document.querySelectorAll('select'))Object.defineProperty(select,'value',{writable:true,value:lang});
 const data={'seatkeeper.language':lang,...structuredClone(initial)},listeners=[];
 const api={storage:{local:{
 async get(key){return structuredClone(key===null?data:Object.hasOwn(data,key)?{[key]:data[key]}:{});},
 async set(values){Object.assign(data,structuredClone(values));for(const fn of listeners)fn(Object.fromEntries(Object.entries(values).map(([key,value])=>[key,{newValue:value}])),'local');}
 },onChanged:{addListener:fn=>listeners.push(fn)}},runtime:{async openOptionsPage(){}}};
 const context={document,window,browser:api,navigator:{language:lang},console,Blob,URL,structuredClone,setTimeout,clearTimeout};
 vm.createContext(context);
 vm.runInContext(fs.readFileSync(path.join(ext,'i18n.js'),'utf8'),context);
 vm.runInContext('globalThis.I = SeatKeeperI18n;',context);
 if(pageName==='options')vm.runInContext(fs.readFileSync(path.join(ext,'backup.js'),'utf8'),context);
 vm.runInContext(fs.readFileSync(path.join(ext,pageName+'.js'),'utf8'),context);
 return {document,window,data,context,api};
}
test('all visible interface strings have matching Polish and English translations',async()=>{
 const en=page('en'),pl=page('pl');await tick();
 assert.match(en.document.body.textContent,/About the extension/);
 assert.match(pl.document.body.textContent,/O rozszerzeniu/);
 assert.match(en.document.body.textContent,/No saved seats yet/);
 assert.match(pl.document.body.textContent,/Jeszcze nie masz zapisanych/);
 assert.equal(en.document.documentElement.lang,'en');
 assert.equal(pl.document.documentElement.lang,'pl');
 for(const p of [en,pl])for(const node of p.document.querySelectorAll('[data-i18n]'))assert.ok(node.textContent.trim(),node.dataset.i18n);
 const parity=vm.runInContext('JSON.stringify(Object.keys(SEATKEEPER_MESSAGES.pl).sort()) === JSON.stringify(Object.keys(SEATKEEPER_MESSAGES.en).sort())',en.context);
 assert.equal(parity,true);
});
test('language choice updates page, persists and is used by popup',async()=>{
 const p=page('pl');await tick();
 await p.context.I.setLanguage('en',p.api);await tick();
 assert.equal(p.data['seatkeeper.language'],'en');
 assert.match(p.document.body.textContent,/Settings backup/);
 assert.doesNotMatch(p.document.body.textContent,/Kopia ustawień/);
 const popup=page('en','popup',p.data);await tick();
 assert.match(popup.document.body.textContent,/Seats and settings backups/);
});
test('seat summaries switch language without changing stored seats',async()=>{
 const key='cinemaSeats.calibration.v1.knh.room.2',value=JSON.stringify([{row:6,seat:1},{row:6,seat:2}]);
 const p=page('en','options',{[key]:value});await tick();
 assert.match(p.document.getElementById('list').textContent,/row 6, seat 1/);
 await p.context.I.setLanguage('pl',p.api);await tick();
 assert.match(p.document.getElementById('list').textContent,/rząd 6, miejsce 1/);
 assert.equal(p.data[key],value);
});
test('calibration and errors are localized, including Multikino prompts',async()=>{
 const p=page('en');await tick();
 assert.equal(p.context.I.message('Kalibracja anulowana.'),'Calibration cancelled.');
 assert.equal(p.context.I.message('Sala 2: kliknij ulubiony fotel VIP'),'Auditorium 2: click your favourite VIP seat');
 assert.match(p.context.I.message('✓ Sala 2: VIP zapisany. Kliknij REGULAR.'),/VIP saved/);
 assert.match(p.context.I.message('✓ Sala 2: przywrócono ustawienia wbudowane.'),/removed/);
 assert.match(p.context.I.message('Nieprawidłowa lista miejsc: example'),/Invalid seat list/);
});
test('about card identifies author and dark styles are the default',async()=>{
 const p=page();await tick();const about=p.document.getElementById('about');
 assert.match(about.textContent,/Arkadiusz Pajda/);assert.match(about.textContent,/Artllex/);assert.match(about.textContent,/2026/);
 assert.equal(about.querySelector('a').getAttribute('href'),'https://github.com/artllex'); assert.ok(about.querySelector('a[href="https://www.linkedin.com/in/arkadiusz-pajda"]'));
 const css=fs.readFileSync(path.join(ext,'ui.css'),'utf8');assert.match(css,/color-scheme:dark/);assert.match(css,/#111318/);
});
test('shipped content contains no hardcoded favourite seats or seat-dependent room heuristics',()=>{
 const source=fs.readFileSync(path.join(ext,'content.js'),'utf8');
 assert.doesNotMatch(source,/seat-\d+-\d+-\d+/);
 assert.doesNotMatch(source,/row:\s*(?:\d+|'[IVX]+')\s*,\s*seat:\s*\d+/);
 assert.doesNotMatch(source,/\.seat\[rzad="\d+"\]/);
 assert.match(source,/readSeatPreferenceOverride\(siteKey, "default"\)/);
 assert.match(source,/SeatKeeperI18n\.message\(text\)/);
 assert.match(source,/message = SeatKeeperI18n\.message\(message\)/);
});
test('JSON import preview, cancellation and apply work in English',async()=>{
 const p=page('en');await tick();
 const doc={format:'CinemaFavouriteSeatsSettings',version:1,settings:[{key:'cinemaSeats.calibration.v1.knh.room.2',value:JSON.stringify([{row:6,seat:1}])}]};
 const input=p.document.getElementById('file');
 Object.defineProperty(input,'files',{configurable:true,value:[new Blob([JSON.stringify(doc)])]});
 input.dispatchEvent(new p.window.Event('change'));await tick();await tick();
 assert.equal(p.document.getElementById('preview').hidden,false);
 assert.match(p.document.getElementById('summary').textContent,/Entries in file: 1/);
 assert.equal(p.data[doc.settings[0].key],undefined);
 p.document.getElementById('cancel').click();await tick();
 assert.equal(p.document.getElementById('preview').hidden,true);
 input.dispatchEvent(new p.window.Event('change'));await tick();await tick();
 p.document.getElementById('apply').click();await tick();await tick();
 assert.equal(p.data[doc.settings[0].key],doc.settings[0].value);
 assert.match(p.document.getElementById('notice').textContent,/Settings saved/);
});

test('empty defaults and imported per-cinema fallback resolve correctly',()=>{
 const source=fs.readFileSync(path.join(ext,'content.js'),'utf8');
 const start=source.indexOf('function calibrationKeyPart('),end=source.indexOf('function saveSeatPreferenceOverride(');
 const data={},scope={console};vm.createContext(scope);scope.getSetting=key=>data[key];
 vm.runInContext("const UNIVERSAL_CALIBRATION_PREFIX='cinemaSeats.calibration.v1';const settings={get:(key)=>getSetting(key)};"+source.slice(start,end),scope);
 assert.equal(scope.resolveSeatPreferences('knh','1',null),null);
 data['cinemaSeats.calibration.v1.knh.room.default']=JSON.stringify([{row:6,seat:1}]);
 assert.equal(scope.resolveSeatPreferences('knh','1',null)[0].seat,1);
 data['cinemaSeats.calibration.v1.knh.room.1']=JSON.stringify([{row:6,seat:2}]);
 assert.equal(scope.resolveSeatPreferences('knh','1',null)[0].seat,2);
 assert.equal(scope.resolveSeatPreferences('knh','2',null)[0].seat,1);
});
