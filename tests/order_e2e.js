// Order form → Google Apps Script web app (faked here)
const {chromium}=require('playwright'),fs=require('fs'); const W=process.env.APP||'../';
const res=[]; const t=async(n,f)=>{ let r; try{ r=await f(); }catch(e){ r=e.message.split('\n')[0]; } const ok=r===true; res.push(ok); console.log((ok?'PASS ':'FAIL ')+n+(ok?'':' — '+r)); };
const URL_='https://script.google.com/macros/s/TEST/exec';
(async()=>{ const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const p=await (await b.newContext({viewport:{width:1440,height:900}})).newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(()=>{ try{ localStorage.setItem('loadingdeck:tour:v1','dismissed'); localStorage.removeItem('loadingdeck:spring:v1'); localStorage.removeItem('loadingdeck:divider:v1'); }catch(e){} });
  let withUrl=false, posts=[], reply={ok:true,order:1001,total:'$38.50'}, fail=false;
  await p.route('**/*',r=>{ const q=r.request(), u=q.url();
    if(u.includes('three@0.160.0/'))return r.fulfill({path:'node_modules/three/'+u.split('three@0.160.0/')[1],contentType:'application/javascript',headers:{'Access-Control-Allow-Origin':'*'}});
    if(u.startsWith('http://app/')){ let h=fs.readFileSync(W+'index.html','utf8'); h=h.replace(/const ORDER_URL='[^']*';/,`const ORDER_URL='${withUrl?URL_:''}';`); return r.fulfill({body:h,contentType:'text/html'}); }
    if(u===URL_){ if (fail) return r.abort(); posts.push({body:q.postData(), type:q.headers()['content-type']}); return r.fulfill({body:JSON.stringify(reply),contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'}}); }
    return r.abort(); });
  const load=async()=>{ await p.goto('http://app/'); await p.waitForFunction(()=>document.getElementById('loading').hidden); await p.waitForTimeout(300); };

  await load();
  await t('No Order button until ORDER_URL is set', async()=> (await p.isHidden('#orderBtn')) || 'button shows');
  withUrl=true; await load();
  await p.click('[data-slot="Lid_Top"]'); await p.waitForTimeout(150); await p.click('#addText'); await p.waitForTimeout(250);
  await p.click('[data-fil="#2a2c30"]'); await p.waitForTimeout(150);
  // a tiny photo on the Back plate: far too few pixels for print
  await p.click('[data-slot="Base_Back_Plate"]'); await p.waitForTimeout(150);
  const tiny=Buffer.from((await p.evaluate(()=>{ const c=document.createElement('canvas'); c.width=60; c.height=30; const x=c.getContext('2d'); x.fillStyle='#c33'; x.fillRect(0,0,60,30); return c.toDataURL('image/png'); })).split(',')[1],'base64');
  await p.setInputFiles('#file',{name:'tiny.png',mimeType:'image/png',buffer:tiny}); await p.waitForFunction(()=>/added to/.test(document.getElementById('status').textContent));
  await t('A low-resolution photo shows a warning in the editor', async()=>{ await p.waitForTimeout(200); const w=await p.$eval('#resWarn',e=>({hidden:e.hidden, bad:e.classList.contains('bad'), t:e.textContent}));
    if (w.hidden || !w.bad || !/Low resolution: about \d+ ppi/.test(w.t)) return JSON.stringify(w);
    await p.fill('#zoom','-3'); await p.dispatchEvent('#zoom','input'); await p.waitForTimeout(100); const t2=await p.textContent('#resWarn');
    return (t2!==w.t) || 'warning did not follow the size slider'; });
  await t('Price panel links to the terms & privacy page', async()=> (await p.getAttribute('#pricePanel a[href="terms.html"]','target'))==='_blank' || 'no link');
  await t('Lid divider in the price panel is free and follows the toolbar toggle', async()=>{ const before=await p.textContent('#priceTotal'); await p.check('#divPrice'); await p.waitForTimeout(200);
    const on=await p.getAttribute('#divBtn','aria-pressed'), after=await p.textContent('#priceTotal'); await p.click('#divBtn'); await p.waitForTimeout(200); const off=!(await p.isChecked('#divPrice'));
    await p.click('#divBtn'); await p.waitForTimeout(200);
    return (on==='true' && before===after && off && await p.isChecked('#divPrice')) || `${on} ${before} ${after} ${off}`; });
  await t('Order button opens the form with the price summary', async()=>{ await p.click('#orderBtn'); await p.waitForTimeout(150);
    const open=await p.evaluate(()=>document.getElementById('orderDlg').open), tot=await p.textContent('#orderTotal'), lines=await p.textContent('#orderLines');
    return (open && tot==='$35.50' && /Strap loops · Black/.test(lines) && /Lid top/.test(lines) && /No spring/.test(lines) && /Lid divider\s*Free/.test(lines) && /Shipping not included/.test(await p.textContent('#orderShip'))) || `${open} ${tot} ${lines}`; });
  await t('The form warns about the low-resolution photo and shows the order terms', async()=>{ const r=await p.textContent('#orderRes'), terms=await p.textContent('#orderTerms');
    return (/Back \(\d+ ppi\)/.test(r) && /US addresses only/.test(terms) && /Venmo or Cash App/.test(terms) && /5–10 business days/.test(terms) && /Cancel free until printing starts/.test(terms) && /permission to use the art/.test(terms)) || r+' | '+terms; });
  await t('Name, email, address and agreeing to the terms are all required', async()=>{
    const need=await p.$$eval('#orderForm [required]',els=>els.map(e=>e.name).sort().join()); return need==='agree,city,email,line1,name,state,zip' || need; });
  await t('Nothing is sent while required fields are empty', async()=>{ await p.click('#orderSend'); await p.waitForTimeout(300); return (posts.length===0 && await p.evaluate(()=>document.getElementById('orderDlg').open)) || 'sent '+posts.length; });
  await t('Spam-trap field is off screen and out of the tab order', async()=> await p.$eval('[name=website]',e=>{ const r=e.getBoundingClientRect(); return r.right<0 && e.tabIndex===-1 && e.closest('[aria-hidden=true]')!==null; }) || 'visible');
  await p.fill('[name=name]','Sam Rivera'); await p.fill('[name=email]','sam@example.test'); await p.fill('[name=notes]','Blue strap please');
  await p.fill('[name=line1]','12 Main St'); await p.fill('[name=line2]','Apt 4'); await p.fill('[name=city]','Portland'); await p.selectOption('[name=state]','OR'); await p.fill('[name=zip]','97201');
  await t('Without ticking "I agree" the order is not sent', async()=>{ await p.click('#orderSend'); await p.waitForTimeout(300); return (posts.length===0 && await p.evaluate(()=>!document.querySelector('[name=agree]').validity.valid)) || 'sent '+posts.length; });
  await t('A bad ZIP code is caught before sending', async()=>{ await p.check('[name=agree]'); await p.fill('[name=zip]','9720'); await p.click('#orderSend'); await p.waitForTimeout(300); const ok=posts.length===0; await p.fill('[name=zip]','97201'); return ok || 'sent'; });
  reply={ok:true,order:1001,total:'$35.50',confirmed:true};
  await t('Sends the order to the sheet, then shows the order number', async()=>{ await p.click('#orderSend'); await p.waitForSelector('#orderDone:not([hidden]),#orderStatus.err',{timeout:30000}); if (await p.$('#orderStatus.err')) return 'error: '+await p.textContent('#orderStatus');
    const msg=await p.textContent('#orderDoneMsg'); return (posts.length===1 && /Order #1001/.test(msg) && /emailed a copy to sam@example\.test/.test(msg)) || msg; });
  const d=JSON.parse(posts[0]?.body||'{}');
  await t('Sent as text/plain (no CORS preflight) with box, colour, spring, divider, plates, total, address and agreement', async()=>
    (/^text\/plain/.test(posts[0].type) && d.name==='Sam Rivera' && d.notes==='Blue strap please' && d.variant==='loops' && d.colour==='Black' && d.spring===false && d.divider===true && d.agreed===true
      && JSON.stringify(d.address)==='{"line1":"12 Main St","line2":"Apt 4","city":"Portland","state":"OR","zip":"97201"}'
      && JSON.stringify(d.plates)==='["Lid_Top","Base_Back_Plate"]' && d.labels.Lid_Top==='Lid top' && d.total===35.5 && d.website==='') || JSON.stringify({...d,zip:!!d.zip}));
  await t('The art ZIP is attached and holds only the plates with art, at print size', async()=>{ const z=Buffer.from(d.zip.data,'base64'), s=z.toString('latin1');
    const readme=s.slice(s.indexOf('3-Bay Case skins')), mine=readme.match(/your art/g)||[];
    return (z.slice(0,2).toString()==='PK' && d.zip.name==='3Bay_Case_Skins_600ppi.zip' && mine.length===2 && !/sample art/.test(readme) && /^Lid_Top/m.test(readme)) || `${d.zip.name} ${readme.slice(0,300)}`; });
  await t('Notes and "I agree" are cleared after sending (address kept); Done closes the form', async()=>{ await p.click('#orderClose'); await p.waitForTimeout(100);
    return (!(await p.evaluate(()=>document.getElementById('orderDlg').open)) && (await p.inputValue('[name=notes]'))==='' && !(await p.isChecked('[name=agree]')) && (await p.inputValue('[name=city]'))==='Portland') || 'not reset'; });
  await t('An error from the sheet is shown in the form', async()=>{ reply={ok:false,error:'Please check your email address.'}; await p.click('#orderBtn'); await p.check('[name=agree]'); await p.click('#orderSend');
    await p.waitForSelector('#orderStatus.err',{timeout:30000}); return /check your email/.test(await p.textContent('#orderStatus')) || await p.textContent('#orderStatus'); });
  await t('No connection is explained, and the form can be sent again', async()=>{ fail=true; await p.click('#orderSend'); await p.waitForFunction(()=>/reach the order service/.test(document.getElementById('orderStatus').textContent),null,{timeout:30000});
    return (await p.isEnabled('#orderSend')) || 'send stays disabled'; });
  await t('No script errors', ()=>errs.length===0 || errs.join(' | '));
  const pass=res.filter(Boolean).length; console.log(pass+'/'+res.length+' passed'); await b.close(); process.exit(pass===res.length?0:1); })();
