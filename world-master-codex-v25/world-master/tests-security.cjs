const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),{webcrypto,pbkdf2Sync}=require('node:crypto'),{JSDOM}=require('jsdom');
const root=__dirname+'/public/',html=fs.readFileSync(root+'play.html','utf8');
const legacy={version:1,records:{'JP:flag':{right:5,wrong:2,last:1,streak:1,dates:['2026-10-15']}},history:[],settings:{sound:true}};
function fixture(password){return{algorithm:'PBKDF2-SHA256',iterations:600000,salt:'0123456789abcdef0123456789abcdef',hash:pbkdf2Sync(password,Buffer.from('0123456789abcdef0123456789abcdef','hex'),600000,32,'sha256').toString('hex'),version:webcrypto.randomUUID()}}
const sk='world-master:security:v1',ik='world-master:players:v1',pk='world-master:player:v1:';
async function launch(store=new Map([['world-master:v1',JSON.stringify(legacy)]]),options={}){
 const dom=new JSDOM(html,{url:'https://test.local/play.html',runScripts:'outside-only'}),w=dom.window,intervals=[];let current=Date.now();class Clock extends Date{static now(){return current}}
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'))};w.Element.prototype.getBoundingClientRect=()=>({left:0,top:0,width:720,height:420});
 let queue=Promise.resolve();const storage={getItem:k=>store.get(k)||null,setItem:(k,v)=>{if(store.fail===k||store.fail==='all')throw Error('quota exceeded');store.set(k,String(v))},removeItem:k=>store.delete(k)};
 const sandbox={document:w.document,navigator:{onLine:false,locks:{request:(k,fn)=>{const p=queue.then(fn,fn);queue=p.catch(()=>{});return p}}},localStorage:storage,sessionStorage:w.sessionStorage,crypto:webcrypto,TextEncoder,console,Date:Clock,setTimeout,clearTimeout,setInterval:(fn,ms)=>{intervals.push({fn,ms});return intervals.length},clearInterval:()=>{},URL,Blob,performance,AbortController,addEventListener:w.addEventListener.bind(w),fetch:async path=>({ok:true,json:async()=>JSON.parse(fs.readFileSync(root+path,'utf8'))})};if(options.fetch)sandbox.fetch=options.fetch;sandbox.window=sandbox;
 const ctx=vm.createContext(sandbox),e=s=>vm.runInContext(s,ctx);for(const el of w.document.scripts)vm.runInContext(fs.readFileSync(root+new URL(el.src).pathname.slice(1),'utf8'),ctx,{filename:el.src});await e('playersReady');await new Promise(r=>setTimeout(r,100));
 const $=s=>w.document.querySelector(s),set=(id,v)=>{assert($('#'+id),'missing '+id+' / '+$('#modalBody').textContent+' / '+e('JSON.stringify({activePlayer,playerError,playerBusy})'));$('#'+id).value=v},submit=async id=>{assert($('#'+id),'missing form '+id+' / '+$('#modalBody').textContent);await $('#'+id).onsubmit({preventDefault(){}})};
 return{w,e,store,$,set,submit,close:()=>w.close(),advance:ms=>{current+=ms;for(const x of intervals.filter(x=>x.ms===1000))x.fn()}};
}
async function login(x,id='legacy',pin='1234'){await x.e(`selectPlayer('${id}')`);x.set('loginPin',pin);await x.submit('securityLogin')}
if(require.main===module)(async()=>{
 const x=await launch(),{e,$,set,submit,store}=x,raw=store.get('world-master:v1');
 assert.equal(e('view'),'players');assert(!$('#playerList [data-edit-player]'));await e("selectPlayer('legacy')");assert($('#modalBody').textContent.includes('先生の初期設定'));assert.equal(e('activePlayer'),null);
 // Teacher initialization via actual forms, recovery only emitted once and never in persisted state.
 $('#modal').close();$('#chooseSchoolMode').click();$('#teacherEntry').click();set('setupPin','654321');set('setupPinAgain','654321');await submit('teacherSetup');assert($('.recoveryCode'));const recovery=$('.recoveryCode').textContent;assert.equal(recovery.length,32);assert(!store.get(sk).includes(recovery));assert(!store.get(sk).includes('654321'));assert.equal(store.get('world-master:v1'),raw);
 $('#recoveryDone').click();$('[data-admin-action=pin]').click();set('changedPin','1234');set('changedPinAgain','1234');await submit('passwordChange');assert(JSON.parse(store.get(sk)).players.legacy);$('#modal').close();
 // Wrong PIN, cancellation, correct PIN. Locked player data is not loaded before success.
 await login(x,'legacy','9999');assert.equal(e('activePlayer'),null);assert($('#loginMessage').textContent.includes('違います'));$('#loginCancel').click();assert.equal(e('activePlayer'),null);await login(x);assert.equal(e("db.records['JP:flag'].right"),5);assert.equal(e('view'),'home');
 // Own edits reauthenticate; stable ID and records; full icon list integrates backup validators.
 assert(e('PLAYER_ICONS.length')>=60);await e('editPlayer()');set('secureName','新しい名前');set('confirmOwn','9999');await submit('secureProfile');assert.equal(e('activePlayer.name'),'これまでのプレイヤー');set('confirmOwn','1234');$('#chosenIcon').value='🧩';await submit('secureProfile');assert.equal(e('activePlayer.id'),'legacy');assert.equal(e('activePlayer.icon'),'🧩');assert.equal(e("db.records['JP:flag'].right"),5);
 // Create a second protected player, all content remains shared; cannot edit them from own entry.
 await e('editPlayer(null)');set('secureName','B');set('newPlayerPin','2345');set('newPlayerPinAgain','2345');await submit('secureProfile');const second=e("playerIndex.players.find(p=>p.id!=='legacy').id");await e(`editPlayer('${second}')`);assert($('#modalBody').textContent.includes('本人だけ'));assert(!$('#secureProfile'));
 // Session reload always requires PIN, no authentication in local/session storage.
 const y=await launch(store);assert.equal(y.e('activePlayer'),null);assert.equal(y.e('view'),'players');await login(y);assert.equal(y.e('activePlayer.name'),'新しい名前');await y.e('finishPlayerSwitch()');await login(y,second,'2345');assert.equal(y.e('Object.keys(db.records).length'),0);assert.equal(e("db.records['JP:flag'].right"),5);
 // Auto lock preserves question, text and revealed hints. Background scoring is gated.
 e("capitalStart({input:'text',count:1})");const session=e('session');$('#answer').value='とちゅう';e('hint()');const hints=$('#app').textContent;x.advance(301000);assert($('#modalBody').textContent.includes('ロックを解除'));assert.equal($('#app').inert,true);assert.equal(e('playerCanAnswer()'),false);const lockText=$('#modalBody').textContent;e("showModal('<p>background response</p>');settings()");assert.equal($('#modalBody').textContent,lockText);e('submitAnswer(true)');assert.strictEqual(e('session'),session);set('loginPin','1234');await submit('securityLogin');assert.strictEqual(e('session'),session);assert.equal($('#answer').value,'とちゅう');assert.equal($('#app').textContent,hints);assert.equal($('#app').inert,false);
 // Persistent rate limiting across reload and another tab (simulated shared storage).
 await y.e('finishPlayerSwitch()');for(let i=0;i<5;i++)await login(y,second,'0000');const rates=JSON.parse(store.get('world-master:security-attempts:v1'));assert(rates[second].until>Date.now());const z=await launch(store);await login(z,second,'2345');assert.equal(z.e('activePlayer'),null);assert(z.$('#loginMessage').textContent.includes('秒'));
 // Unauthorized management calls and imports cannot read all data or mutate index.
 $('#modal').close();const before=store.get(ik);await e('importData')({size:100,text:async()=>JSON.stringify(legacy)});assert.equal(store.get(ik),before);assert(!$('#confirmImport'));e("confirmDeletePlayer('legacy')");assert(!$('#teacherDestructive'));
 // Guest records stay temporary and have no retention route.
 e('confirmReloadPlayer()');await $('#reloadPlayerConfirm').onclick();await e('finishPlayerSwitch()');await e('startGuest()');assert.equal(e('typeof retainGuest'),'undefined');assert(!$('#app').textContent.includes('記録を残す'));assert(e('isGuest()'));
 // Teacher recovery code resets admin while keeping profiles/data.
 await e('finishPlayerSwitch()');$('#teacherEntry').click();$('#teacherRecovery').click();set('recoveryInput',recovery);set('recoverPin','765432');set('recoverPinAgain','765432');await submit('recoverTeacher');assert($('#teacherRows'));assert.equal(JSON.parse(store.get(ik)).players.length,2);
 // Teacher-only legacy import creates an unset profile, never replaces auth.
 const oldAuth=JSON.parse(store.get(sk)).players.legacy;await e('importData')({size:100,text:async()=>JSON.stringify(legacy)});await $('#confirmImport').onclick();assert.equal(JSON.parse(store.get(ik)).players.length,3);assert.deepEqual(JSON.parse(store.get(sk)).players.legacy,oldAuth);
 // Failed profile metadata save leaves previous name/icon/records intact.
 $('#teacherEntry').click();set('teacherPin','765432');await submit('teacherLogin');$('[data-admin-action=edit][data-id=legacy]').click();set('secureName','失敗する変更');store.fail=ik;await submit('secureProfile');store.fail=null;assert.equal(JSON.parse(store.get(ik)).players[0].name,'新しい名前');assert.equal(JSON.parse(store.get(pk+'legacy')).data.records['JP:flag'].right,5);

 // Password change keeps identity; prior PIN stops working. Exports exclude protection.
 $('#modal').close();await login(x);e('editPlayer()');$('#ownPassword').click();set('oldPlayerPin','1234');set('changedPin','4567');set('changedPinAgain','4567');await submit('passwordChange');assert.equal(e('activePlayer.id'),'legacy');assert.equal(e("db.records['JP:flag'].right"),5);
 e('window.exportProbe=null;downloadPlayerJSON=(value)=>{window.exportProbe=value}');e('exportData()');const backup=e('JSON.stringify(window.exportProbe)');assert(backup.includes('world-master-player'));assert(!/PBKDF2|recoveryCode|salt|security:v1/.test(backup));
 await e('finishPlayerSwitch()');await login(x,'legacy','1234');assert.equal(e('activePlayer'),null);await login(x,'legacy','4567');assert.equal(e('activePlayer.id'),'legacy');
 // Teacher changes for the active player invalidate current authentication immediately.
 e('playerBackupMenu()');set('teacherPin','765432');await submit('teacherLogin');$('[data-admin-action=pin][data-id=legacy]').click();set('changedPin','5678');set('changedPinAgain','5678');await submit('passwordChange');assert($('#modalBody').textContent.includes('ロックを解除'));assert.equal(e('playerCanAnswer()'),false);set('loginPin','5678');await submit('securityLogin');assert.equal(e('playerCanAnswer()'),true);
 // Reset and delete are confined to the named profile and preserve other profiles/auth.
 e('playerBackupMenu()');set('teacherPin','765432');await submit('teacherLogin');$('[data-admin-action=reset][data-id="'+second+'"]').click();await $('#teacherDestructive').onclick({currentTarget:$('#teacherDestructive'),target:$('#teacherDestructive')});assert.equal(JSON.parse(store.get(pk+'legacy')).data.records['JP:flag'].right,5);assert.deepEqual(JSON.parse(store.get(pk+second)).data.records,{});
 $('[data-admin-action=delete][data-id="'+second+'"]').click();await $('#teacherDestructive').onclick({currentTarget:$('#teacherDestructive'),target:$('#teacherDestructive')});assert(!JSON.parse(store.get(ik)).players.some(p=>p.id===second));assert(!JSON.parse(store.get(sk)).players[second]);assert(store.get(pk+'legacy'));assert.equal(store.get(pk+second),undefined);
 const badStore=new Map(store);badStore.set(sk,'{');const bad=await launch(badStore);assert.equal(bad.e('activePlayer'),null);assert(bad.$('#app').textContent.includes('記録を保護'));assert.equal(badStore.get(pk+'legacy'),store.get(pk+'legacy'));bad.close();
 // Home mode: first-run chooser, no teacher setup or PINs, direct selection, no idle lock.
 const h=await launch();assert(h.$('#chooseHomeMode'));assert(h.$('#chooseSchoolMode'));assert(!h.$('#teacherEntry'));h.$('#chooseHomeMode').click();assert.equal(h.store.get('world-master:usage-mode:v1'),'home');assert(h.$('#playerList'));assert(!h.$('#teacherEntry'));
 await h.e("selectPlayer('legacy')");assert.equal(h.e('activePlayer.id'),'legacy');assert.equal(h.e("db.records['JP:flag'].right"),5);assert.equal(h.e('view'),'home');assert.equal(h.store.get(sk),undefined);
 await h.e('finishPlayerSwitch()');await h.e('editPlayer(null)');assert(!h.$('#newPlayerPin'));assert(!h.$('#confirmOwn'));h.set('secureName','家族');await h.submit('secureProfile');const homeSecond=h.e("playerIndex.players.find(p=>p.id!=='legacy').id");assert(homeSecond);assert.equal(h.store.get(sk),undefined);
 await h.e(`selectPlayer('${homeSecond}')`);assert.equal(h.e('activePlayer.id'),homeSecond);h.advance(3600000);assert(!h.$('#securityLogin'));assert.equal(h.e('activePlayer.id'),homeSecond);assert.equal(h.e('playerCanAnswer()'),true);
 // Home settings offer the school switch; confirming re-locks the device behind teacher setup.
 h.e('settings()');assert(h.$('#modeToSchool'));h.$('#modeToSchool').click();assert(h.$('#confirmModeSwitch'));await h.$('#confirmModeSwitch').onclick();assert.equal(h.store.get('world-master:usage-mode:v1'),'school');assert.equal(h.e('activePlayer'),null);assert(h.$('#teacherEntry'));
 await h.e("selectPlayer('legacy')");assert(h.$('#modalBody').textContent.includes('先生の初期設定'));assert.equal(h.e('activePlayer'),null);
 // After teacher setup, the teacher panel can switch back to home mode and play resumes without PINs.
 h.$('#modal').close();h.$('#teacherEntry').click();h.set('setupPin','654321');h.set('setupPinAgain','654321');await h.submit('teacherSetup');assert(h.$('.recoveryCode'));h.$('#recoveryDone').click();assert(h.$('#modeToHome'));await h.$('#modeToHome').onclick();assert.equal(h.store.get('world-master:usage-mode:v1'),'home');assert(!h.$('#teacherEntry'));await h.e("selectPlayer('legacy')");assert.equal(h.e('activePlayer.id'),'legacy');assert.equal(h.e("db.records['JP:flag'].right"),5);h.close();
 // Bulk add by teacher + first-time PIN self-setup.
 const bstore=new Map([[ik,JSON.stringify({version:1,players:[{id:'p1',name:'既存',icon:'🌱'}],last:'p1'})],[sk,JSON.stringify({schema:1,players:{p1:fixture('1234')},admin:fixture('654321'),minutes:5})],['world-master:usage-mode:v1','school'],[pk+'p1',JSON.stringify({schema:1,revision:'r1',data:{records:{},history:[],settings:{}}})]]);
 const b=await launch(bstore);
 b.$('#teacherEntry').click();b.set('teacherPin','654321');await b.submit('teacherLogin');assert(b.$('#teacherBulkAdd'));
 b.$('#teacherBulkAdd').click();b.set('bulkNames','たろう\nはなこ\n😀えもじ\n');await b.submit('bulkAddForm');
 assert(b.$('#modalBody').textContent.includes('2人を追加しました'));
 const bindex=JSON.parse(bstore.get(ik));assert.equal(bindex.players.length,3);
 const taro=bindex.players.find(p=>p.name==='たろう');assert(taro.icon);
 assert(!JSON.parse(bstore.get(sk)).players[taro.id]);
 b.$('#bulkDone').click();b.$('#modal').close();
 await b.e(`selectPlayer('${taro.id}')`);assert(b.$('#firstPinForm'));
 b.set('firstPin','1111');b.set('firstPinAgain','1111');await b.submit('firstPinForm');
 assert.equal(b.e('activePlayer.id'),taro.id);assert(JSON.parse(bstore.get(sk)).players[taro.id]);
 await b.e('finishPlayerSwitch()');await login(b,taro.id,'1111');assert.equal(b.e('activePlayer.id'),taro.id);
 b.close();
 console.log('PASS security: actual HTML scripts; teacher initialization/recovery, existing IDs/data, bulk add + first-PIN self-setup, PIN failure/cancel/login, own reauthentication, 68 emoji, A/B isolation/reload, idle lock retains input/hints, persistent throttling, unauthorized management/import guards, guest is temporary without retention, legacy import leaves auth intact, metadata quota safety, own PIN rotation/export secrecy, active-profile reset lock, teacher reset/delete isolation, corrupt security fail-closed, first-run usage-mode chooser, home mode without PINs or idle lock, teacher-gated return to home mode; Node WebCrypto + simulated offline/storage, not device/browser proof');
 x.close();y.close();z.close();
})().catch(err=>{console.error(err);process.exit(1)});
module.exports={fixture,launch,login};
