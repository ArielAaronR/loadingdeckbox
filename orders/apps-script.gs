/* Loading Deck orders — paste this into your Google Sheet (Extensions → Apps Script) and deploy it as a web app.
   See orders/SETUP.md for the steps.

   Each order from the site:
     1. saves the customer's artwork ZIP to the "Loading Deck orders" folder in your Google Drive,
     2. adds a row to the "Orders" tab (Status starts at "New"; change it from the dropdown),
     3. emails you "[Loading Deck] Order #1001 · …" — to the Google account that owns this script,
     4. emails the customer a copy of their order with what happens next.
   Nothing here holds your email address; Google fills it in when the script runs. */

const SHEET = 'Orders';
const FOLDER = 'Loading Deck orders';
const FIRST_ORDER = 1001;
const MAX_ZIP_MB = 35;              // Google takes about 50 MB per request; the ZIP grows by a third when sent

const HEAD = ['Date', 'Order #', 'Status', 'Name', 'Email', 'Box', 'Colour', 'Spring', 'Divider', 'Plates', 'Total', 'Artwork', 'Notes', 'Pickup / ship to', 'Terms agreed'];   // new columns go at the end so older sheets stay lined up
const STATUSES = ['New', 'Paid', 'Printing', 'Ready', 'Done', 'Cancelled'];
const STATUS_COLOURS = { New: '#fff2cc', Paid: '#d9ead3', Printing: '#cfe2f3', Ready: '#d0e0e3', Done: '#d9d9d9', Cancelled: '#f4cccc' };

// Keep in step with PRICING in index.html (a test checks they match). The total is worked out here,
// so a changed price in the customer's browser can't change what lands in the sheet.
const PRICING = { box: 30, spring: 5, plates: {
  loops: { Lid_Top: 3.5, Lid_Liner: 2.5, Base_Back_Plate: 2, Insert_Plate: 2, Base_Front_Plate: 1, Lid_Front_Plate: 1,
           End_Skin_01: 0.5, End_Skin_03: 0.5, Inner_End_01: 0.5, Inner_End_03: 0.5, Lid_Inner_01: 0.5, Lid_Inner_03: 0.5 },
  plain: { Lid_Top: 3.5, Lid_Liner: 2.5, Base_Back_Plate: 1.5, Insert_Plate: 1.5, Base_Front_Plate: 1, Lid_Front_Plate: 1,
           End_Skin_01: 1, End_Skin_03: 1, Lid_End_01: 0.5, Lid_End_03: 0.5, Lid_Inner_01: 0.5, Lid_Inner_03: 0.5 } } };
const VERSIONS = { loops: 'Strap loops', plain: 'Rectangle' };
const COLOURS = ['White', 'Black'];

/* Run this once from the editor (select "setup", press Run) to create the tab and folder and grant permissions. */
function setup() {
  format_(sheet_()); folder_();
  MailApp.getRemainingDailyQuota();
  return 'Ready: the Orders tab and the "' + FOLDER + '" Drive folder are set up.';
}

function doGet() { return out_({ ok: true, service: 'Loading Deck orders' }); }

function doPost(e) {
  try {
    const d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (d.website) return out_({ ok: true, order: 0 });             // spam trap: people never fill this hidden field

    const name = text_(d.name, 120), email = text_(d.email, 200), notes = text_(d.notes, 2000);
    if (!name) return out_({ ok: false, error: 'Please add your name.' });
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return out_({ ok: false, error: 'Please check your email address.' });
    if (d.agreed !== true) return out_({ ok: false, error: 'Please tick the box to agree to the order terms.' });
    const variant = PRICING.plates[d.variant] ? d.variant : null;
    if (!variant) return out_({ ok: false, error: 'Unknown case version.' });
    const colour = COLOURS.indexOf(d.colour) >= 0 ? d.colour : 'White';
    const spring = d.spring === true;
    const divider = d.divider === true;      // the lid divider frame is free
    const table = PRICING.plates[variant];
    const ids = (Array.isArray(d.plates) ? d.plates : []).filter(function (id, i, a) { return table.hasOwnProperty(id) && a.indexOf(id) === i; });
    const labels = d.labels || {};
    const total = PRICING.box + (spring ? PRICING.spring : 0) + ids.reduce(function (t, id) { return t + table[id]; }, 0);

    let bytes = null;
    if (d.zip && d.zip.data) {
      bytes = Utilities.base64Decode(String(d.zip.data));
      if (bytes.length > MAX_ZIP_MB * 1024 * 1024) return out_({ ok: false, error: 'The artwork is over ' + MAX_ZIP_MB + ' MB. Use smaller photos and try again.' });
    }

    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    let num;
    try {
      const props = PropertiesService.getScriptProperties();
      num = Number(props.getProperty('nextOrder') || FIRST_ORDER);
      props.setProperty('nextOrder', String(num + 1));
    } finally { lock.releaseLock(); }

    let link = '';
    if (bytes) {
      const zipName = ('Order_' + num + '_' + (text_(d.zip.name, 100) || 'skins.zip')).replace(/[^A-Za-z0-9_.-]+/g, '_');
      link = folder_().createFile(Utilities.newBlob(bytes, 'application/zip', zipName)).getUrl();
    }

    const plates = ids.length ? ids.map(function (id) { return text_(labels[id], 40) + ' ' + money_(table[id]); }).join(', ') : 'None (plain box)';
    const row = [new Date(), num, 'New', name, email, VERSIONS[variant], colour, spring ? 'Yes' : 'No', divider ? 'Yes' : 'No', plates, money_(total), link || 'No art', notes, '', 'Yes'];   // Pickup / ship to: yours to fill in
    sheet_().appendRow(row.map(cell_));

    MailApp.sendEmail({
      to: Session.getEffectiveUser().getEmail(),
      replyTo: email,
      subject: '[Loading Deck] Order #' + num + ' · ' + VERSIONS[variant] + ' · ' + money_(total),
      body: [
        'New order #' + num, '',
        'Name:    ' + name,
        'Email:   ' + email + '  (reply to this email to reach them)',
        'Box:     ' + VERSIONS[variant] + ', ' + colour,
        'Spring:  ' + (spring ? 'Yes (+' + money_(PRICING.spring) + ')' : 'No'),
        'Divider: ' + (divider ? 'Yes (free)' : 'No'),
        'Plates:  ' + plates,
        'Total:   ' + money_(total), '',
        'Artwork: ' + (link || 'No art (plain box)'),
        notes ? '\nNotes:\n' + notes : '', '',
        'All orders: ' + SpreadsheetApp.getActiveSpreadsheet().getUrl()
      ].join('\n')
    });

    // the customer's copy (replies come to you)
    let confirmed = false;
    try {
      MailApp.sendEmail({
        to: email,
        name: 'Loading Deck',
        subject: 'Your Loading Deck order #' + num,
        body: [
          'Hi ' + name.split(' ')[0] + ',', '',
          'Thanks for your order! Here is what you sent:', '',
          'Order #' + num,
          'Box:     ' + VERSIONS[variant] + ', ' + colour,
          'Spring:  ' + (spring ? 'Yes (+' + money_(PRICING.spring) + ')' : 'No'),
          'Divider: ' + (divider ? 'Yes (free)' : 'No'),
          'Plates:  ' + plates,
          'Price:   ' + money_(total), '',
          'What happens next:',
          '1. We check your art and email you to confirm the total and arrange pickup.',
          '   Need it shipped instead? Reply and say so. Shipping (US only) costs extra.',
          '2. You pay by Venmo or Cash App. Printing starts once you have paid.',
          '3. Your case is ready 5–10 business days after payment.', '',
          'Need a change, or want to cancel? Just reply to this email. Cancelling is free until printing starts.',
          '',
          '— Loading Deck'
        ].join('\n')
      });
      confirmed = true;
    } catch (err) { console.error(err); }

    return out_({ ok: true, order: num, total: money_(total), confirmed: confirmed });
  } catch (err) {
    console.error(err);
    return out_({ ok: false, error: 'The order could not be saved. Please try again in a minute.' });
  }
}

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET);
  if (sh) {                                      // a sheet made by an older version: add the newer headers
    const have = sh.getLastColumn();
    if (have < HEAD.length) format_(sh);
    return sh;
  }
  sh = ss.insertSheet(SHEET, 0);
  sh.appendRow(HEAD);
  format_(sh);
  return sh;
}

/* headers, status dropdown and colours; safe to run again on an existing sheet (columns never move) */
function format_(sh) {
  sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold');
  sh.setFrozenRows(1);
  const status = sh.getRange('C2:C');
  status.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).build());
  sh.setConditionalFormatRules(STATUSES.map(function (s) {
    return SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(s).setBackground(STATUS_COLOURS[s]).setRanges([status]).build();
  }));
  return sh;
}

function folder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('folderId');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* deleted: make a new one */ } }
  const f = DriveApp.createFolder(FOLDER);
  props.setProperty('folderId', f.getId());
  return f;
}

const text_ = function (v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max); };
const money_ = function (n) { return '$' + (Number.isInteger(n) ? n : n.toFixed(2)); };
// A cell that starts with = + - @ would run as a formula in Sheets; a leading ' keeps it as text.
const cell_ = function (v) { return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v; };
const out_ = function (o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); };
