// orders/apps-script.gs run in Node against fake Google services (Sheets, Drive, Mail, …)
const fs=require('fs'), vm=require('vm');
const SRC=fs.readFileSync(__dirname+'/../orders/apps-script.gs','utf8'), PAGE=fs.readFileSync(__dirname+'/../index.html','utf8');
const res=[]; const t=(n,f)=>{ let r; try{ r=f(); }catch(e){ r=e.stack.split('\n').slice(0,2).join(' '); } const ok=r===true; res.push(ok); console.log((ok?'PASS ':'FAIL ')+n+(ok?'':' — '+r)); };

function google(){
  const g={ rows:[], files:[], mails:[], props:{}, sheet:null, folders:0 };
  const range={ setFontWeight(){return range;}, setDataValidation(v){ g.validation=v; return range; }, setValues(v){ g.headerAdd=v[0]; return range; } };
  const sheetObj={ appendRow(r){ g.rows.push(r); }, getLastColumn:()=>g.lastCol??(g.rows[0]||[]).length, setFrozenRows(){}, getRange(){ return range; }, setConditionalFormatRules(r){ g.rules=r; } };
  const chain=o=>new Proxy(o,{ get:(x,k)=>k in x?x[k]:()=>chain(x) });
  g.ctx={
    SpreadsheetApp:{ sheetObj, getActiveSpreadsheet:()=>({ getSheetByName:()=>g.sheet, insertSheet:()=>(g.sheet=sheetObj), getUrl:()=>'https://docs.google.com/spreadsheets/d/SHEET' }),
      newDataValidation:()=>chain({ requireValueInList(l){ g.statuses=l; return this; }, build(){ return 'dv'; } }),
      newConditionalFormatRule:()=>chain({ build(){ return 'rule'; } }) },
    DriveApp:{ createFolder:()=>{ g.folders++; return { getId:()=>'F1', createFile:b=>{ g.files.push(b); return { getUrl:()=>'https://drive.google.com/file/d/'+g.files.length }; } }; },
      getFolderById:()=>({ createFile:b=>{ g.files.push(b); return { getUrl:()=>'https://drive.google.com/file/d/'+g.files.length }; } }) },
    PropertiesService:{ getScriptProperties:()=>({ getProperty:k=>g.props[k]??null, setProperty:(k,v)=>{ g.props[k]=v; } }) },
    LockService:{ getScriptLock:()=>({ waitLock(){}, releaseLock(){} }) },
    Utilities:{ base64Decode:s=>[...Buffer.from(s,'base64')], newBlob:(bytes,type,name)=>({bytes,type,name}) },
    MailApp:{ sendEmail:m=>g.mails.push(m), getRemainingDailyQuota:()=>100 },
    Session:{ getEffectiveUser:()=>({ getEmail:()=>'owner@example.test' }) },
    ContentService:{ MimeType:{JSON:'json'}, createTextOutput:s=>({ setMimeType(){ return { body:JSON.parse(s) }; } }) },
    console:{ error(){} }, JSON, Date, Number, String, Array, Object, Buffer };
  vm.createContext(g.ctx); vm.runInContext(SRC,g.ctx);
  g.post=d=>g.ctx.doPost({postData:{contents:JSON.stringify(d)}}).body;
  return g;
}
const order=x=>Object.assign({ name:'Sam Rivera', email:'sam@example.test', notes:'', website:'', variant:'loops', colour:'Black', spring:true, divider:true,
  plates:['Lid_Top','Base_Back_Plate'], labels:{Lid_Top:'Lid top', Base_Back_Plate:'Back'}, total:40.5, agreed:true, address:{ line1:'12 Main St', line2:'Apt 4', city:'Portland', state:'or', zip:'97201' }, zip:{ name:'3Bay_Case_Skins_600ppi.zip', data:Buffer.from('PK\x03\x04 fake zip').toString('base64') } },x);

t('Prices match the site (index.html PRICING)', ()=>{
  const a=eval('('+SRC.match(/const PRICING = (\{[\s\S]*?\} \} \});/)[1]+')'), b=eval('('+PAGE.match(/const PRICING=(\{[\s\S]*?\} \} \});/)[1]+')');
  return JSON.stringify(a)===JSON.stringify(b) || 'PRICING differs between orders/apps-script.gs and index.html'; });
t('No email address in the script', ()=> !/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/.test(SRC) || 'found an address');
t('Terms page, order form and customer email tell the same story', ()=>{ const T=fs.readFileSync(__dirname+'/../terms.html','utf8');
  const need=['US addresses only','Venmo or Cash App','5–10 business days','Shipping is not included','cancel for free until printing starts','permission to use it'];
  const miss=need.filter(x=>!T.includes(x)); return (!miss.length && /5–10 business days/.test(PAGE) && /Venmo or Cash App/.test(PAGE) && /5–10 business days/.test(SRC)) || 'terms.html missing: '+miss; });
const g=google();
t('setup makes the Orders tab with headers and a status dropdown', ()=>{ g.ctx.setup(); return (g.rows[0]?.[2]==='Status' && g.statuses.join()==='New,Paid,Printing,Shipped,Cancelled' && g.folders===1) || JSON.stringify(g.rows[0]); });
let r=g.post(order());
t('An order becomes a row: #1001, New, box, colour, spring, divider, plates, total, ZIP link', ()=>{ const row=g.rows[1];
  return (r.ok && r.order===1001 && row[1]===1001 && row[2]==='New' && row[3]==='Sam Rivera' && row[5]==='Strap loops' && row[6]==='Black' && row[7]==='Yes' && row[8]==='Yes'
    && row[9]==='Lid top $3.50, Back $2' && row[10]==='$40.50' && /^https:\/\/drive/.test(row[11])) || JSON.stringify([r,row]); });
t('The ZIP is saved to Drive under the order number', ()=> (g.files[0].name==='Order_1001_3Bay_Case_Skins_600ppi.zip' && Buffer.from(g.files[0].bytes).toString().startsWith('PK')) || g.files[0]?.name);
t('Ship-to address and terms agreement land in the last two columns', ()=>{ const row=g.rows[1]; return (row[13]==='12 Main St, Apt 4, Portland, OR 97201' && row[14]==='Yes' && g.rows[0][13]==='Ship to') || JSON.stringify(row.slice(12)); });
t('Email to the owner with [Loading Deck] subject, reply-to the customer', ()=>{ const m=g.mails[0];
  return (m.to==='owner@example.test' && m.replyTo==='sam@example.test' && m.subject==='[Loading Deck] Order #1001 · Strap loops · $40.50' && /Divider: Yes \(free\)/.test(m.body) && /Ship to: 12 Main St/.test(m.body) && /Artwork: https:\/\/drive/.test(m.body)) || JSON.stringify(m); });
t('Customer gets a copy with next steps (shipping extra, Venmo/Cash App, 5–10 days, free cancel)', ()=>{ const m=g.mails[1];
  return (r.confirmed===true && m.to==='sam@example.test' && m.name==='Loading Deck' && m.subject==='Your Loading Deck order #1001' && /^Hi Sam,/.test(m.body) && /\$40\.50 \(shipping not included\)/.test(m.body)
    && /Venmo or Cash App/.test(m.body) && /5–10 business days/.test(m.body) && /Cancelling is free until printing starts/.test(m.body) && !/drive\.google/.test(m.body)) || JSON.stringify(m); });
r=g.post(order({ variant:'plain', spring:false, divider:false, plates:['Lid_Top','Base_Back_Plate','Nope','Lid_Top'], total:1, zip:null, notes:'=HYPERLINK("x")' }));
t('Total is worked out by the script (divider is free), not taken from the browser; numbers count up', ()=>{ const row=g.rows[2];
  return (r.order===1002 && row[10]==='$35' && row[5]==='Rectangle' && row[7]==='No' && row[8]==='No' && row[9]==='Lid top $3.50, Back $1.50' && row[11]==='No art') || JSON.stringify(row); });
t('Text that looks like a formula is stored as text', ()=> g.rows[2][12]==="'=HYPERLINK(\"x\")" || g.rows[2][12]);
const before=g.rows.length;
t('Spam trap: filled hidden field is accepted quietly but not saved', ()=>{ const x=g.post(order({website:'spam.example'})); return (x.ok && g.rows.length===before && g.mails.length===4) || JSON.stringify(x); });
t('Missing name or bad email is refused', ()=>{ const a=g.post(order({name:' '})), b=g.post(order({email:'nope'})); return (!a.ok && !b.ok && /name/.test(a.error) && /email/.test(b.error) && g.rows.length===before) || JSON.stringify([a,b]); });
t('Address is checked: street, city, US state, ZIP', ()=>{ const bad=[{line1:''},{city:''},{state:'ON'},{zip:'1234'},{zip:'97201-12'}].map(x=>g.post(order({address:{...order().address,...x}})));
  return (bad.every(x=>!x.ok) && /street address/.test(bad[0].error) && /US addresses only/.test(bad[2].error) && /ZIP/.test(bad[3].error) && g.rows.length===before) || JSON.stringify(bad); });
t('Orders without agreeing to the terms are refused', ()=>{ const x=g.post(order({agreed:false})), y=g.post(order({agreed:'yes'})); return (!x.ok && !y.ok && /agree/.test(x.error) && g.rows.length===before) || JSON.stringify([x,y]); });
t('A failed customer email still saves the order (confirmed: false)', ()=>{ const send=g.ctx.MailApp.sendEmail; g.ctx.MailApp.sendEmail=m=>{ if (m.to!=='owner@example.test') throw new Error('quota'); send(m); };
  const x=g.post(order()); g.ctx.MailApp.sendEmail=send; return (x.ok && x.confirmed===false && g.rows.length===before+1) || JSON.stringify(x); });
t('A sheet made by the older script gets the new headers added at the end', ()=>{ const h=google(); h.ctx.setup(); h.lastCol=13; h.ctx.setup();
  return JSON.stringify(h.headerAdd)==='["Ship to","Terms agreed"]' || JSON.stringify(h.headerAdd); });
t('Over-size art is refused', ()=>{ const x=g.post(order({zip:{name:'a.zip', data:Buffer.alloc(36*1024*1024).toString('base64')}})); return (!x.ok && /35 MB/.test(x.error) && g.rows.length===before+1) || JSON.stringify(x); });
t('Broken request gets a friendly error', ()=>{ const x=g.ctx.doPost({postData:{contents:'{nope'}}).body; return (!x.ok && /try again/.test(x.error)) || JSON.stringify(x); });
const pass=res.filter(Boolean).length; console.log(pass+'/'+res.length+' passed'); process.exit(pass===res.length?0:1);
