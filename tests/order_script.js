// orders/apps-script.gs run in Node against fake Google services (Sheets, Drive, Mail, …)
const fs=require('fs'), vm=require('vm');
const SRC=fs.readFileSync(__dirname+'/../orders/apps-script.gs','utf8'), PAGE=fs.readFileSync(__dirname+'/../index.html','utf8');
const res=[]; const t=(n,f)=>{ let r; try{ r=f(); }catch(e){ r=e.stack.split('\n').slice(0,2).join(' '); } const ok=r===true; res.push(ok); console.log((ok?'PASS ':'FAIL ')+n+(ok?'':' — '+r)); };

function google(){
  const g={ rows:[], files:[], mails:[], props:{}, cache:{}, today:'2026-11-26', sheet:null, folders:0, triggers:[], toasts:[] };
  const range={ setFontWeight(){return range;}, setDataValidation(v){ g.validation=v; return range; }, setValues(v){ g.headerAdd=v[0]; return range; } };
  const cells=(row,col,n,m)=>({ getValues:()=>[Array.from({length:m},(_,i)=>g.rows[row-1][col-1+i]??'')], setValue(v){ g.rows[row-1][col-1]=v; } });
  const sheetObj={ getName:()=>'Orders', appendRow(r){ g.rows.push(r); }, getLastColumn:()=>g.lastCol??(g.rows[0]||[]).length, setFrozenRows(){},
    getRange(a,b,c,d){ return typeof a==='number' && !(a===1 && c===1 && d>1) ? cells(a,b,c||1,d||1) : range; }, setConditionalFormatRules(r){ g.rules=r; } };
  const chain=o=>new Proxy(o,{ get:(x,k)=>k in x?x[k]:()=>chain(x) });
  g.ctx={
    SpreadsheetApp:{ sheetObj, getActiveSpreadsheet:()=>({ getSheetByName:()=>g.sheet, insertSheet:()=>(g.sheet=sheetObj), getUrl:()=>'https://docs.google.com/spreadsheets/d/SHEET', toast:m=>g.toasts.push(m) }),
      newDataValidation:()=>chain({ requireValueInList(l){ g.statuses=l; return this; }, build(){ return 'dv'; } }),
      newConditionalFormatRule:()=>chain({ build(){ return 'rule'; } }) },
    DriveApp:{ createFolder:()=>{ g.folders++; return { getId:()=>'F1', createFile:b=>{ g.files.push(b); return { getUrl:()=>'https://drive.google.com/file/d/'+g.files.length }; } }; },
      getFolderById:()=>({ createFile:b=>{ g.files.push(b); return { getUrl:()=>'https://drive.google.com/file/d/'+g.files.length }; } }) },
    PropertiesService:{ getScriptProperties:()=>({ getProperty:k=>g.props[k]??null, setProperty:(k,v)=>{ g.props[k]=v; } }) },
    LockService:{ getScriptLock:()=>({ waitLock(){}, releaseLock(){} }) },
    ScriptApp:{ getProjectTriggers:()=>g.triggers.map(h=>({ getHandlerFunction:()=>h })), newTrigger:h=>chain({ create(){ g.triggers.push(h); } }) },
    CacheService:{ getScriptCache:()=>({ get:k=>g.cache[k]??null, put:(k,v,ttl)=>{ g.cache[k]=v; g.ttl=ttl; } }) },
    Utilities:{ formatDate:(d,tz,f)=>f==='yyyy-MM-dd'?g.today:'3 Dec', base64Decode:s=>[...Buffer.from(s,'base64')], newBlob:(bytes,type,name)=>({bytes,type,name}) },
    MailApp:{ sendEmail:m=>g.mails.push(m), getRemainingDailyQuota:()=>100 },
    Session:{ getEffectiveUser:()=>({ getEmail:()=>'owner@example.test' }), getScriptTimeZone:()=>'America/Los_Angeles' },
    ContentService:{ MimeType:{JSON:'json'}, createTextOutput:s=>({ setMimeType(){ return { body:JSON.parse(s) }; } }) },
    console:{ error(){} }, JSON, Date, Number, String, Array, Object, Buffer };
  vm.createContext(g.ctx); vm.runInContext(SRC,g.ctx);
  g.post=d=>g.ctx.doPost({postData:{contents:JSON.stringify(d)}}).body;
  // you changing a Status cell in the sheet (row is 1-based, like Sheets)
  g.edit=(row,value,o={})=>{ if (g.rows[row-1]) g.rows[row-1][2]=value; g.ctx.onStatusChange({ value, range:{ getRow:()=>row, getColumn:()=>o.col||3, getNumRows:()=>o.rows||1, getNumColumns:()=>1,
    getSheet:()=>o.sheet?{...sheetObj, getName:()=>o.sheet}:sheetObj } }); };
  return g;
}
const order=x=>Object.assign({ name:'Sam Rivera', email:'sam@example.test', notes:'', website:'', variant:'loops', colour:'Black', spring:true, divider:true,
  plates:['Lid_Top','Base_Back_Plate'], labels:{Lid_Top:'Lid top', Base_Back_Plate:'Back'}, total:40.5, agreed:true, zip:{ name:'3Bay_Case_Skins_600ppi.zip', data:Buffer.from('PK\x03\x04 fake zip').toString('base64') } },x);

t('Prices match the site (index.html PRICING)', ()=>{
  const a=eval('('+SRC.match(/const PRICING = (\{[\s\S]*?\} \} \});/)[1]+')'), b=eval('('+PAGE.match(/const PRICING=(\{[\s\S]*?\} \} \});/)[1]+')');
  return JSON.stringify(a)===JSON.stringify(b) || 'PRICING differs between orders/apps-script.gs and index.html'; });
t('No email address in the script', ()=> !/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/.test(SRC) || 'found an address');
t('Terms page, order form and customer email tell the same story', ()=>{ const T=fs.readFileSync(__dirname+'/../terms.html','utf8');
  const need=['picked up in person','We ship to US addresses only','Venmo or Cash App','5–10 business days','shipping costs extra','cancel for free until printing starts','permission to use it'];
  const miss=need.filter(x=>!T.includes(x)); return (!miss.length && /5–10 business days/.test(PAGE) && /Venmo or Cash App/.test(PAGE) && /5–10 business days/.test(SRC) && /picked up in person/.test(PAGE) && /arrange pickup/.test(SRC)) || 'terms.html missing: '+miss; });
const g=google();
t('setup makes the Orders tab with headers and a status dropdown', ()=>{ g.ctx.setup(); return (g.rows[0]?.[2]==='Status' && g.statuses.join()==='New,Paid,Printing,Ready,Done,Cancelled' && g.folders===1) || JSON.stringify(g.rows[0]); });
let r=g.post(order());
t('An order becomes a row: #1001, New, box, colour, spring, divider, plates, total, ZIP link', ()=>{ const row=g.rows[1];
  return (r.ok && r.order===1001 && row[1]===1001 && row[2]==='New' && row[3]==='Sam Rivera' && row[5]==='Strap loops' && row[6]==='Black' && row[7]==='Yes' && row[8]==='Yes'
    && row[9]==='Lid top $3.50, Back $2' && row[10]==='$40.50' && /^https:\/\/drive/.test(row[11])) || JSON.stringify([r,row]); });
t('The ZIP is saved to Drive under the order number', ()=> (g.files[0].name==='Order_1001_3Bay_Case_Skins_600ppi.zip' && Buffer.from(g.files[0].bytes).toString().startsWith('PK')) || g.files[0]?.name);
t('"Pickup / ship to" is left blank for the owner; terms agreement recorded', ()=>{ const row=g.rows[1]; return (row[13]==='' && row[14]==='Yes' && g.rows[0][13]==='Pickup / ship to') || JSON.stringify(row.slice(12)); });
t('Email to the owner with [Loading Deck] subject, reply-to the customer', ()=>{ const m=g.mails[0];
  return (m.to==='owner@example.test' && m.replyTo==='sam@example.test' && m.subject==='[Loading Deck] Order #1001 · Strap loops · $40.50' && /Divider: Yes \(free\)/.test(m.body) && !/Ship to/.test(m.body) && /Artwork: https:\/\/drive/.test(m.body)) || JSON.stringify(m); });
t('Customer gets a copy with next steps (pickup, shipping on request, Venmo/Cash App, 5–10 days, free cancel)', ()=>{ const m=g.mails[1];
  return (r.confirmed===true && m.to==='sam@example.test' && m.name==='Loading Deck' && m.subject==='Your Loading Deck order #1001' && /^Hi Sam,/.test(m.body) && /Price:   \$40\.50/.test(m.body) && /arrange pickup/.test(m.body) && /Need it shipped instead\?/.test(m.body)
    && /Venmo or Cash App/.test(m.body) && /5–10 business days/.test(m.body) && /Cancelling is free until printing starts/.test(m.body) && !/drive\.google/.test(m.body)) || JSON.stringify(m); });
r=g.post(order({ variant:'plain', spring:false, divider:false, plates:['Lid_Top','Base_Back_Plate','Nope','Lid_Top'], total:1, zip:null, notes:'=HYPERLINK("x")' }));
t('Total is worked out by the script (divider is free), not taken from the browser; numbers count up', ()=>{ const row=g.rows[2];
  return (r.order===1002 && row[10]==='$35' && row[5]==='Rectangle' && row[7]==='No' && row[8]==='No' && row[9]==='Lid top $3.50, Back $1.50' && row[11]==='No art') || JSON.stringify(row); });
t('Text that looks like a formula is stored as text', ()=> g.rows[2][12]==="'=HYPERLINK(\"x\")" || g.rows[2][12]);
const before=g.rows.length;
t('Spam trap: filled hidden field is accepted quietly but not saved', ()=>{ const x=g.post(order({website:'spam.example'})); return (x.ok && g.rows.length===before && g.mails.length===4) || JSON.stringify(x); });
t('Missing name or bad email is refused', ()=>{ const a=g.post(order({name:' '})), b=g.post(order({email:'nope'})); return (!a.ok && !b.ok && /name/.test(a.error) && /email/.test(b.error) && g.rows.length===before) || JSON.stringify([a,b]); });
t('Orders without agreeing to the terms are refused', ()=>{ const x=g.post(order({agreed:false})), y=g.post(order({agreed:'yes'})); return (!x.ok && !y.ok && /agree/.test(x.error) && g.rows.length===before) || JSON.stringify([x,y]); });
t('A failed customer email still saves the order (confirmed: false)', ()=>{ const send=g.ctx.MailApp.sendEmail; g.ctx.MailApp.sendEmail=m=>{ if (m.to!=='owner@example.test') throw new Error('quota'); send(m); };
  const x=g.post(order()); g.ctx.MailApp.sendEmail=send; return (x.ok && x.confirmed===false && g.rows.length===before+1) || JSON.stringify(x); });
t('A sheet made by the older script gets its headers and status list refreshed (columns unchanged)', ()=>{ const h=google(); h.ctx.setup(); h.headerAdd=null; h.statuses=null; h.lastCol=13; h.post(order());
  return (JSON.stringify(h.headerAdd.slice(12))==='["Notes","Pickup / ship to","Terms agreed","Emailed"]' && h.statuses.includes('Ready')) || JSON.stringify(h.headerAdd); });
t('Over-size art is refused', ()=>{ const x=g.post(order({zip:{name:'a.zip', data:Buffer.alloc(36*1024*1024).toString('base64')}})); return (!x.ok && /35 MB/.test(x.error) && g.rows.length===before+1) || JSON.stringify(x); });
t('Broken request gets a friendly error', ()=>{ const x=g.ctx.doPost({postData:{contents:'{nope'}}).body; return (!x.ok && /try again/.test(x.error)) || JSON.stringify(x); });

// limits
const L=google(); L.ctx.setup(); const lim=[1,2,3,4].map(()=>L.post(order({ email:'Rep@Example.test' })));
t('A 4th order from the same email within an hour is refused (case doesn\'t matter), and nothing is saved or sent', ()=>
  (lim.slice(0,3).every(x=>x.ok) && !lim[3].ok && /last hour/.test(lim[3].error) && L.rows.length===4 && L.mails.length===6 && L.ttl===3600) || JSON.stringify([lim[3],L.rows.length,L.mails.length]));
t('Other people can still order; the same person can order again after the hour', ()=>{ const a=L.post(order({ email:'other@example.test' })); L.cache={}; const b=L.post(order({ email:'rep@example.test' }));
  return (a.ok && b.ok && b.order===1005) || JSON.stringify([a,b]); });
t('After 20 orders in a day the form says try tomorrow; the count starts again the next day', ()=>{ for (let i=0;i<20;i++){ L.cache={}; L.post(order({ email:'d'+i+'@example.test' })); }
  const over=L.post(order({ email:'late@example.test' })), saved=L.rows.length-1; L.today='2026-11-27'; const next=L.post(order({ email:'late@example.test' }));
  return (saved===20 && !over.ok && /tomorrow/.test(over.error) && next.ok) || JSON.stringify([saved,over,next]); });

// status emails
const s=google(); s.ctx.setup(); s.ctx.setup(); s.post(order()); s.post(order({ name:'Lee', email:'lee@example.test' }));
const sent=()=>s.mails.filter(m=>m.to!=='owner@example.test').slice(2);   // after the two order confirmations
t('setup installs the status-email trigger once (running setup again adds no copy)', ()=> JSON.stringify(s.triggers)==='["onStatusChange"]' || JSON.stringify(s.triggers));
s.edit(2,'Paid');
t('Paid → the customer is emailed (printing starts, 5–10 business days) and the Emailed column logs it', ()=>{ const m=sent()[0], row=s.rows[1];
  return (sent().length===1 && m.to==='sam@example.test' && m.name==='Loading Deck' && m.subject==='Loading Deck order #1001: payment received' && /^Hi Sam,/.test(m.body)
    && /Printing starts now/.test(m.body) && /5–10 business days/.test(m.body) && row[15]==='Paid 3 Dec' && s.rows[0][15]==='Emailed' && /Emailed sam@example\.test/.test(s.toasts.at(-1))) || JSON.stringify([m,row[15],s.toasts]); });
s.edit(2,'Printing'); s.edit(2,'Paid');
t('Printing sends nothing; choosing Paid again does not email twice', ()=> (sent().length===1 && /Already emailed/.test(s.toasts.at(-1))) || JSON.stringify(sent()));
s.edit(2,'Ready');
t('Ready → "ready, reply to set a pickup time"; the log keeps both', ()=>{ const m=sent()[1];
  return (sent().length===2 && m.subject==='Your Loading Deck order #1001 is ready' && /set a pickup time/.test(m.body) && s.rows[1][15]==='Paid 3 Dec; Ready 3 Dec') || JSON.stringify([m,s.rows[1][15]]); });
s.edit(2,'Done'); s.edit(2,'New');
s.edit(3,'Cancelled',{rows:2}); s.edit(3,'Cancelled',{col:13}); s.edit(3,'Cancelled',{sheet:'Sheet2'}); s.edit(1,'Cancelled');
t('Done/New, a pasted range, another column, another tab and the header row send nothing', ()=> sent().length===2 || JSON.stringify(sent().slice(2)));
s.edit(3,'Cancelled');
t('Cancelled → the customer is told, with the refund handled by email', ()=>{ const m=sent()[2];
  return (sent().length===3 && m.to==='lee@example.test' && m.subject==='Loading Deck order #1002 cancelled' && /^Hi Lee,/.test(m.body) && /refund/.test(m.body)) || JSON.stringify(m); });
t('A row without a valid email sends nothing and says why', ()=>{ s.rows[2][4]='nope'; s.rows[2][15]=''; s.edit(3,'Paid'); return (sent().length===3 && /no valid email/.test(s.toasts.at(-1))) || JSON.stringify(s.toasts); });
t('If the email fails it is not logged, so picking the status again retries', ()=>{ s.rows[2][4]='lee@example.test'; const send=s.ctx.MailApp.sendEmail; s.ctx.MailApp.sendEmail=()=>{ throw new Error('quota'); };
  s.edit(3,'Ready'); s.ctx.MailApp.sendEmail=send; const failed=s.rows[2][15]==='' && /could not be sent/.test(s.toasts.at(-1)); s.edit(3,'Ready');
  return (failed && sent().length===4 && s.rows[2][15]==='Ready 3 Dec') || JSON.stringify([s.rows[2][15],s.toasts.slice(-2)]); });

const pass=res.filter(Boolean).length; console.log(pass+'/'+res.length+' passed'); process.exit(pass===res.length?0:1);
