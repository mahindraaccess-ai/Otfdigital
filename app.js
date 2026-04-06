var DRAFT_KEY   = 'otf_draft_v2';
var CFG_KEY     = 'otf_supabase_cfg';
var RECORDS_KEY = 'otf_records_v2';
var INITIAL_ROWS = 5;
var FIELD_IDS   = ['f-otf','f-outlet','f-date','f-cname','f-ccode','f-eng','f-reg','f-chassis','f-model','f-fitment','f-delivery'];

var items = [];
var toastTimer = null;
var sbCfg = null;
var TABLE = 'otf_records';

function $(id){ return document.getElementById(id); }
function todayISO(){ return new Date().toISOString().slice(0,10); }
function esc(s){ return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function blankItems(n){ return Array.from({length:n},function(_,i){return{slNo:i+1,desc:'',part:'',qty:'',crp:''}}); }

// ─── SYNC STATUS ──────────────────────────────────────────────────────────────
function setSyncStatus(status, label){
  var dot   = $('sync-dot');
  var lbl   = $('sync-label');
  dot.className = 'sync-dot ' + status;
  lbl.textContent = label;
}

// ─── TOAST ───────────────────────────────────────────────────────────────────
function toast(msg, type){
  type = type || 'info';
  clearTimeout(toastTimer);
  var el = $('toast'), ic = $('toast-icon'), tx = $('toast-msg');
  el.className = 'show ' + type;
  tx.textContent = msg;
  var icons = {
    info:'<circle cx="12" cy="12" r="10"/>',
    ok:  '<polyline points="20 6 9 17 4 12"/>',
    warn:'<path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    err: '<circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>'
  };
  ic.innerHTML = icons[type] || icons.info;
  toastTimer = setTimeout(function(){ el.className=''; }, type==='ok' ? 3000 : 5000);
}

// ─── MODAL ────────────────────────────────────────────────────────────────────
var _modalCb = null;
function showModal(title, body, confirmLabel, style, onConfirm){
  $('modal-title').textContent = title;
  $('modal-body').textContent  = body;
  $('modal-confirm').textContent = confirmLabel;
  $('modal-confirm').className   = 'modal-btn ' + style;
  _modalCb = onConfirm;
  $('modal-overlay').classList.add('show');
}
function closeModal(){ $('modal-overlay').classList.remove('show'); $('modal-confirm2').style.display='none'; _modalCb = null; _modalCb2 = null; }
$('modal-cancel').addEventListener('click', closeModal);
$('modal-confirm').addEventListener('click', function(){
  var cb = _modalCb; closeModal();
  if (typeof cb === 'function') cb();
});
$('modal-confirm2').addEventListener('click', function(){
  var cb = _modalCb2; closeModal();
  if (typeof cb === 'function') cb();
});
$('modal-overlay').addEventListener('click', function(e){ if (e.target===$('modal-overlay')) closeModal(); });

// ─── TABLE ────────────────────────────────────────────────────────────────────
function buildTable(){
  var tb = $('tbl-body');
  tb.innerHTML = '';
  items.forEach(function(it, i){
    var tr = document.createElement('tr');
    tr.innerHTML =
      '<td class="sl">' + it.slNo + '</td>' +
      '<td><input data-i="'+i+'" data-k="desc" value="'+esc(it.desc)+'" placeholder="Item description" aria-label="Description row '+(i+1)+'"/></td>' +
      '<td><input data-i="'+i+'" data-k="part" value="'+esc(it.part)+'" placeholder="—" aria-label="Part number row '+(i+1)+'"/></td>' +
      '<td><input class="tc" data-i="'+i+'" data-k="qty" value="'+esc(it.qty)+'" placeholder="1" aria-label="Quantity row '+(i+1)+'"/></td>' +
      '<td><input class="tr" data-i="'+i+'" data-k="crp" value="'+esc(it.crp)+'" placeholder="0.00" aria-label="CRP row '+(i+1)+'"/></td>' +
      '<td class="del-cell"><button class="del-row-btn" data-del="'+i+'" aria-label="Delete row '+(i+1)+'">✕</button></td>';
    tb.appendChild(tr);
  });
  tb.querySelectorAll('input').forEach(function(inp){
    inp.addEventListener('input', onCellInput);
  });
  tb.querySelectorAll('.del-row-btn').forEach(function(btn){
    btn.addEventListener('click', function(){
      var idx = parseInt(btn.dataset.del, 10);
      if (items.length <= 1){ toast('At least one row is required.', 'warn'); return; }
      items.splice(idx, 1);
      items.forEach(function(it, i){ it.slNo = i + 1; });
      buildTable();
      saveDraft();
    });
  });
  updateTotal();
}

function onCellInput(e){
  var inp = e.target;
  var i = parseInt(inp.dataset.i, 10);
  var k = inp.dataset.k;
  if (isNaN(i) || !k) return;
  if (k === 'crp'){
    var clean = inp.value.replace(/[^0-9.]/g,'');
    items[i].crp = clean;
    inp.classList.toggle('invalid-cell', inp.value !== '' && isNaN(parseFloat(clean)));
  } else {
    items[i][k] = inp.value;
  }
  updateTotal();
  saveDraft();
}

function addRow(){
  items.push({slNo: items.length+1, desc:'', part:'', qty:'', crp:''});
  buildTable();
  var rows = $('tbl-body').querySelectorAll('tr');
  if (rows.length){
    var newRow = rows[rows.length-1];
    newRow.classList.add('row-new');
    newRow.scrollIntoView({behavior:'smooth', block:'center'});
    newRow.addEventListener('animationend', function(){ newRow.classList.remove('row-new'); }, {once:true});
  }
  saveDraft();
}

function updateTotal(){
  var sum = items.reduce(function(s, it){
    var n = parseFloat((it.crp||'').replace(/[^0-9.]/g,''));
    return s + (isNaN(n) ? 0 : n);
  }, 0);
  $('total-cell').textContent = '₹' + sum.toLocaleString('en-IN', {maximumFractionDigits:2});
}

function getTotal(){
  return items.reduce(function(s, it){
    var n = parseFloat((it.crp||'').replace(/[^0-9.]/g,''));
    return s + (isNaN(n) ? 0 : n);
  }, 0);
}

// ─── FORM ─────────────────────────────────────────────────────────────────────
function getFormObj(){
  return {
    otfNumber: $('f-otf').value, outlet: $('f-outlet').value,
    date: $('f-date').value, customerName: $('f-cname').value,
    customerCode: $('f-ccode').value, regNo: $('f-reg').value,
    engineNo: $('f-eng').value, chassisNo: $('f-chassis').value, vehicleModel: $('f-model').value,
    receivedForFitment: $('f-fitment').value, vehicleDelivery: $('f-delivery').value,
    notes: $('f-notes').value
  };
}
function setFormObj(o){
  var map = {
    otfNumber:'f-otf', outlet:'f-outlet', date:'f-date', customerName:'f-cname',
    customerCode:'f-ccode', regNo:'f-reg', engineNo:'f-eng', chassisNo:'f-chassis', vehicleModel:'f-model',
    receivedForFitment:'f-fitment', vehicleDelivery:'f-delivery'
  };
  Object.keys(map).forEach(function(k){ if (o[k] !== undefined) $(map[k]).value = o[k]; });
  if (o.notes !== undefined) $('f-notes').value = o.notes;
}
FIELD_IDS.forEach(function(id){
  var el = $(id);
  if (!el) return;
  el.addEventListener('input', function(){ el.classList.remove('invalid'); saveDraft(); });
});
$('f-notes').addEventListener('input', saveDraft);

// ─── DRAFT ────────────────────────────────────────────────────────────────────
function saveDraft(){
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify({fields:getFormObj(), items:items})); } catch(e){}
}
function loadDraft(){
  try {
    var raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return;
    var d = JSON.parse(raw);
    if (d.fields) setFormObj(d.fields);
    if (Array.isArray(d.items) && d.items.length){
      items = d.items.map(function(it,i){ return Object.assign({slNo:i+1}, it); });
      buildTable();
    }
  } catch(e){}
}

// ─── VALIDATION ───────────────────────────────────────────────────────────────
function validateForm(){
  var ok = true;
  ['f-otf','f-cname'].forEach(function(id){
    var el = $(id);
    var empty = !el.value.trim();
    el.classList.toggle('invalid', empty);
    if (empty) ok = false;
  });
  var ch = $('f-chassis');
  if (ch.value && !/^[A-Z0-9]{4,20}$/i.test(ch.value.trim())){
    ch.classList.add('invalid');
    toast('Chassis No should be 4–20 alphanumeric characters.', 'warn');
    ok = false;
  } else { ch.classList.remove('invalid'); }
  return ok;
}

// ─── LOCAL RECORDS ────────────────────────────────────────────────────────────
function getAllRecords(){
  try { return JSON.parse(localStorage.getItem(RECORDS_KEY)||'[]'); } catch(e){ return []; }
}
function saveAllRecords(arr){
  try { localStorage.setItem(RECORDS_KEY, JSON.stringify(arr)); }
  catch(e){ toast('Storage full — export and clear old records.', 'warn'); }
}

// ─── SUPABASE CONFIG ──────────────────────────────────────────────────────────
function getCfg(){
  try { return JSON.parse(localStorage.getItem(CFG_KEY)||'null'); } catch(e){ return null; }
}
function saveCfg(cfg){
  localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
}

// Build Supabase REST headers
function sbHeaders(){
  return {
    'Content-Type': 'application/json',
    'apikey': sbCfg.anonKey,
    'Authorization': 'Bearer ' + sbCfg.anonKey,
    'Prefer': 'return=minimal'
  };
}

// Base REST URL for the table
function sbUrl(suffix){
  return sbCfg.url + '/rest/v1/' + TABLE + (suffix||'');
}

// Convert DB row → app record format
function dbRowToRecord(row){
  return {
    id: row.id,
    savedAt: row.saved_at,
    totalPrice: row.total_price,
    fields: row.fields || {},
    items: row.items || []
  };
}

async function sbFetch(url, opts){
  var res = await fetch(url, opts);
  var text = await res.text();
  var data = text ? JSON.parse(text) : null;
  if (!res.ok){
    var msg = (data && (data.message || data.error)) || ('HTTP ' + res.status);
    throw new Error(msg);
  }
  return data;
}

async function initSupabase(cfg){
  sbCfg = cfg;
  setSyncStatus('syncing', 'Connecting…');
  try {
    // Test connection + load all records
    var rows = await sbFetch(sbUrl('?order=saved_at.desc'), {
      headers: sbHeaders()
    });
    var records = (rows||[]).map(dbRowToRecord);
    saveAllRecords(records);
    setSyncStatus('synced', 'Cloud Synced');
    if (isDrawerOpen()) renderRecordsList();
    if (!isFormView()) renderDash();
    toast('Supabase connected! ' + records.length + ' record(s) loaded.', 'ok');
  } catch(e){
    setSyncStatus('error', 'Sync Error');
    toast('Supabase error: ' + e.message, 'err');
  }
}

async function cloudSave(record){
  if (!sbCfg) return false;
  try {
    setSyncStatus('syncing', 'Saving…');
    var row = {
      id: String(record.id),
      saved_at: record.savedAt,
      total_price: record.totalPrice,
      fields: record.fields,
      items: record.items
    };
    await sbFetch(sbUrl(), {
      method: 'POST',
      headers: Object.assign({}, sbHeaders(), {'Prefer': 'resolution=merge-duplicates,return=minimal'}),
      body: JSON.stringify(row)
    });
    setSyncStatus('synced', 'Cloud Synced');
    return true;
  } catch(e){
    setSyncStatus('error', 'Save Error');
    toast('Cloud save failed: ' + e.message, 'err');
    return false;
  }
}

async function cloudDelete(id){
  if (!sbCfg) return false;
  try {
    await sbFetch(sbUrl('?id=eq.' + encodeURIComponent(String(id))), {
      method: 'DELETE',
      headers: sbHeaders()
    });
    return true;
  } catch(e){
    toast('Cloud delete failed: ' + e.message, 'err');
    return false;
  }
}

// ─── SAVE RECORD ──────────────────────────────────────────────────────────────
async function saveRecord(){
  if (!validateForm()){ toast('Fill in OTF Number and Customer Name first.', 'warn'); return; }
  var fields  = getFormObj();
  var filled  = items.filter(function(it){ return it.desc||it.part||it.qty||it.crp; });
  var records = getAllRecords();
  var id      = fields.otfNumber.trim() || ('draft-'+Date.now());
  var record  = {id:id, savedAt:new Date().toISOString(), totalPrice:getTotal(), fields:fields, items:filled};
  var idx     = records.findIndex(function(r){ return r.id === id; });

  var doSave = async function(){
    if (sbCfg){
      var ok = await cloudSave(record);
      if (!ok) return;
    } else {
      if (idx >= 0) records[idx] = record; else records.unshift(record);
      saveAllRecords(records);
    }
    toast('Saved OTF #' + id + ' — form cleared.', 'ok');
    clearForm(true);
    if (!isFormView()) renderDash();
  };

  if (idx >= 0){
    // Duplicate detected — show two-option modal
    showDuplicateModal(id, record, records, idx);
  } else {
    await doSave();
  }
}

var _modalCb2 = null;
function showDuplicateModal(id, record, records, idx){
  $('modal-title').textContent = 'Duplicate OTF #' + id;
  $('modal-body').textContent  = 'OTF #'+id+' already exists. Overwrite the existing record, or save this as a new copy?';
  $('modal-confirm').textContent = 'Overwrite';
  $('modal-confirm').className   = 'modal-btn danger';
  $('modal-confirm2').textContent = 'Save as Copy';
  $('modal-confirm2').className   = 'modal-btn primary';
  $('modal-confirm2').style.display = '';
  _modalCb = async function(){
    if (sbCfg){
      var ok = await cloudSave(record);
      if (!ok) return;
    } else { records[idx] = record; saveAllRecords(records); }
    toast('Updated OTF #' + id + ' — form cleared.', 'ok');
    clearForm(true);
    if (!isFormView()) renderDash();
  };
  _modalCb2 = async function(){
    var suffix = '-' + Date.now().toString(36).slice(-4).toUpperCase();
    var newId  = id + suffix;
    var newRec = Object.assign({}, record, {id:newId, fields:Object.assign({}, record.fields, {otfNumber:newId})});
    if (sbCfg){
      var ok2 = await cloudSave(newRec);
      if (!ok2) return;
    } else { records.unshift(newRec); saveAllRecords(records); }
    toast('Saved as new OTF #' + newId + ' — form cleared.', 'ok');
    clearForm(true);
    if (!isFormView()) renderDash();
  };
  $('modal-overlay').classList.add('show');
}

function loadRecord(id){
  var records = getAllRecords();
  var rec = records.find(function(r){ return r.id === id; });
  if (!rec) return;
  closeDrawer();
  FIELD_IDS.forEach(function(fid){ var el=$(fid); if(el) el.value=''; });
  setFormObj(rec.fields);
  var maxRows = Math.max(INITIAL_ROWS, rec.items.length);
  items = blankItems(maxRows);
  rec.items.forEach(function(it){
    var idx = (it.slNo||1) - 1;
    if (idx >= 0 && idx < items.length) items[idx] = Object.assign({}, items[idx], it);
  });
  buildTable();
  saveDraft();
  showFormView();
  toast('Loaded OTF #' + id, 'ok');
}

async function deleteRecord(id){
  showModal('Delete Record?', 'Delete OTF #'+id+'? This cannot be undone.', 'Delete', 'danger', async function(){
    if (sbCfg){
      await cloudDelete(id);
    } else {
      saveAllRecords(getAllRecords().filter(function(r){ return r.id !== id; }));
      renderRecordsList();
    }
    toast('Deleted.', 'ok');
    if (!isFormView()) renderDash();
  });
}

function clearForm(silent){
  FIELD_IDS.forEach(function(id){ var el=$(id); if(el) el.value=''; });
  $('f-date').value = todayISO();
  $('f-notes').value = '';
  items = blankItems(INITIAL_ROWS);
  buildTable();
  try { localStorage.removeItem(DRAFT_KEY); } catch(e){}
  if (!silent) toast('Form cleared.', 'ok');
}

// ─── DRAWER ───────────────────────────────────────────────────────────────────
function isDrawerOpen(){ return $('records-drawer').classList.contains('open'); }

function openDrawer(){
  renderRecordsList();
  $('drawer-overlay').classList.add('show');
  requestAnimationFrame(function(){ $('records-drawer').classList.add('open'); });
}
function closeDrawer(){
  $('records-drawer').classList.remove('open');
  $('drawer-overlay').classList.remove('show');
}

var _searchTerm = '';
$('drawer-search-input').addEventListener('input', function(e){
  _searchTerm = e.target.value.toLowerCase();
  renderRecordsList();
});

function renderRecordsList(){
  var list    = $('records-list');
  var records = getAllRecords();
  if (_searchTerm){
    records = records.filter(function(r){
      return (r.id||'').toLowerCase().includes(_searchTerm) ||
             (r.fields.customerName||'').toLowerCase().includes(_searchTerm) ||
             (r.fields.outlet||'').toLowerCase().includes(_searchTerm);
    });
  }
  if (!records.length){
    list.innerHTML = '<div class="empty-state"><div class="empty-icon">📋</div>'+
      (_searchTerm ? 'No records match your search.' : 'No saved records yet.<br>Fill the form and tap <strong>Save</strong>.') +
      '</div>';
    return;
  }
  list.innerHTML = records.map(function(r){
    var d    = new Date(r.savedAt);
    var date = d.toLocaleDateString('en-IN', {day:'2-digit', month:'short', year:'numeric'});
    var time = d.toLocaleTimeString('en-IN', {hour:'2-digit', minute:'2-digit'});
    var name = r.fields.customerName || '—';
    var outlet = r.fields.outlet ? ' · ' + r.fields.outlet : '';
    var n    = r.items.length;
    var tot  = r.totalPrice ? '₹' + Number(r.totalPrice).toLocaleString('en-IN') : '';
    return '<div class="record-card">' +
      '<div class="record-card-top">' +
        '<div><h3>OTF #'+esc(r.id)+'</h3>' +
        '<div class="record-meta">'+esc(name)+esc(outlet)+'<br>'+n+' item'+(n!==1?'s':'')+' · '+date+' '+time+'</div></div>' +
        (tot ? '<div class="record-total">'+esc(tot)+'</div>' : '') +
      '</div>' +
      '<div class="record-actions">' +
        '<button class="ra-btn load" data-action="load"   data-id="'+esc(r.id)+'">Load</button>' +
        '<button class="ra-btn"      data-action="export" data-id="'+esc(r.id)+'">CSV</button>' +
        '<button class="ra-btn del"  data-action="delete" data-id="'+esc(r.id)+'">Delete</button>' +
      '</div></div>';
  }).join('');
  list.querySelectorAll('.ra-btn').forEach(function(btn){
    btn.addEventListener('click', function(){
      var action = btn.dataset.action, id = btn.dataset.id;
      if (action === 'load')   loadRecord(id);
      if (action === 'export') exportSingleCSV(id);
      if (action === 'delete') deleteRecord(id);
    });
  });
}

// ─── CSV ──────────────────────────────────────────────────────────────────────
function csvCell(v){ var s=String(v==null?'':v); return (s.includes(',')||s.includes('"')||s.includes('\n'))?'"'+s.replace(/"/g,'""')+'"':s; }
function recordToCSV(rec){
  var f = rec.fields;
  var meta = [
    ['OTF Number',f.otfNumber],['Outlet',f.outlet],['Date',f.date],
    ['Customer Name',f.customerName],['Customer Code',f.customerCode],
    ['Engine No',f.engineNo],['Reg No',f.regNo],['Chassis No',f.chassisNo],['Vehicle Model',f.vehicleModel],
    ['Fitment Date/Time',f.receivedForFitment],['Delivery Date/Time',f.vehicleDelivery],
    ['Total Price',rec.totalPrice],['Saved At',rec.savedAt]
  ].map(function(r){ return r.map(csvCell).join(','); }).join('\n');
  var rows = rec.items.map(function(it){ return [it.slNo,it.desc,it.part,it.qty,it.crp].map(csvCell).join(','); }).join('\n');
  return meta + '\n\nSl.No,Description,Part Number,Qty,CRP\n' + rows;
}
function downloadCSV(content, filename){
  var blob = new Blob(['\uFEFF'+content], {type:'text/csv;charset=utf-8'});
  var url  = URL.createObjectURL(blob);
  var a    = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  document.body.removeChild(a);
  setTimeout(function(){ URL.revokeObjectURL(url); }, 1000);
}
function exportSingleCSV(id){
  var rec = getAllRecords().find(function(r){ return r.id === id; });
  if (!rec) return;
  downloadCSV(recordToCSV(rec), 'OTF-'+id+'.csv');
  toast('Exported OTF #' + id, 'ok');
}
function exportAllCSV(){
  var records = getAllRecords();
  if (!records.length){ toast('No records to export.', 'warn'); return; }
  downloadCSV(records.map(recordToCSV).join('\n\n---\n\n'), 'OTF-All-'+todayISO()+'.csv');
  toast('Exported ' + records.length + ' record'+(records.length>1?'s':'')+'.', 'ok');
}

// ─── FIREBASE CONFIG MODAL ────────────────────────────────────────────────────
window.openCfgModal = function(){
  var existing = getCfg() || {};
  var urlEl = $('cfg-url');
  var keyEl = $('cfg-anonkey');
  if (urlEl) urlEl.value = existing.url || '';
  if (keyEl) keyEl.value = existing.anonKey || '';
  $('cfg-modal').classList.add('show');
};

$('cfg-save-btn').addEventListener('click', function(){
  var url     = ($('cfg-url').value||'').trim();
  var anonKey = ($('cfg-anonkey').value||'').trim();
  if (!url || !anonKey){ toast('Project URL and Anon Key are required.', 'warn'); return; }
  var cfg = {url:url, anonKey:anonKey};
  saveCfg(cfg);
  $('cfg-modal').classList.remove('show');
  initSupabase(cfg);
});

$('cfg-skip-btn').addEventListener('click', function(){
  $('cfg-modal').classList.remove('show');
  $('config-banner').style.display = 'none';
  setSyncStatus('', 'Local Only');
});

// ─── DASHBOARD (landing view in #shell) ───────────────────────────────────────
var _dashYear = null;

function isFormView(){
  return $('shell').classList.contains('shell-mode-form');
}
function showFormView(){
  $('shell').classList.add('shell-mode-form');
  $('shell').scrollTop = 0;
  updateNavBtn();
}
function showDashView(){
  $('shell').classList.remove('shell-mode-form');
  $('shell').scrollTop = 0;
  renderDash();
  updateNavBtn();
}
var DASH_BTN_SVG = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>';
var FORM_BTN_SVG = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><line x1="10" y1="9" x2="8" y2="9"/></svg>';
function updateNavBtn(){
  var btn = $('btn-dash');
  if (isFormView()){
    btn.className = 'bb dash';
    btn.setAttribute('aria-label','Open dashboard');
    btn.innerHTML = DASH_BTN_SVG + 'Dashboard';
  } else {
    btn.className = 'bb form-nav';
    btn.setAttribute('aria-label','Open form');
    btn.innerHTML = FORM_BTN_SVG + 'Form';
  }
}

var MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
var MONTHS_FULL = ['January','February','March','April','May','June','July','August','September','October','November','December'];

function buildDashStats(){
  var records = getAllRecords();
  // group by year → month
  var byYear = {};
  records.forEach(function(r){
    var d = new Date(r.savedAt);
    if (isNaN(d)) return;
    var y = d.getFullYear();
    var m = d.getMonth(); // 0-11
    if (!byYear[y]) byYear[y] = {};
    if (!byYear[y][m]) byYear[y][m] = {count:0, total:0};
    byYear[y][m].count++;
    byYear[y][m].total += Number(r.totalPrice)||0;
  });
  return byYear;
}

function renderDash(){
  var body   = $('dash-body');
  var byYear = buildDashStats();
  var years  = Object.keys(byYear).map(Number).sort(function(a,b){return b-a;});

  if (!years.length){
    body.innerHTML = '<div class="dash-empty"><div class="dash-empty-icon">📊</div>No saved records yet.<br>Save some OTFs and your dashboard will appear here.</div>';
    return;
  }

  if (!_dashYear || years.indexOf(_dashYear) === -1) _dashYear = years[0];

  // Year tabs
  var tabsHtml = '<div class="year-tabs">' +
    years.map(function(y){
      return '<button class="year-tab'+(y===_dashYear?' active':'')+'" data-year="'+y+'">'+y+'</button>';
    }).join('') + '</div>';

  // Yearly totals
  var yd = byYear[_dashYear];
  var yearTotal = 0, yearCount = 0;
  Object.values(yd).forEach(function(m){ yearTotal += m.total; yearCount += m.count; });
  var bestMonth = -1, bestAmt = -1;
  Object.keys(yd).forEach(function(m){
    if (yd[m].total > bestAmt){ bestAmt = yd[m].total; bestMonth = parseInt(m); }
  });

  var summaryHtml = '<div class="dash-summary">' +
    '<div class="dash-card"><div class="dash-card-lbl">Total Revenue</div><div class="dash-card-val green">₹'+yearTotal.toLocaleString('en-IN',{maximumFractionDigits:0})+'</div><div class="dash-card-sub">'+_dashYear+' · all months</div></div>' +
    '<div class="dash-card"><div class="dash-card-lbl">Total Records</div><div class="dash-card-val">'+yearCount+'</div><div class="dash-card-sub">OTFs saved in '+_dashYear+'</div></div>' +
    '<div class="dash-card"><div class="dash-card-lbl">Avg per OTF</div><div class="dash-card-val">₹'+(yearCount ? Math.round(yearTotal/yearCount).toLocaleString('en-IN') : '0')+'</div><div class="dash-card-sub">average order value</div></div>' +
    '<div class="dash-card"><div class="dash-card-lbl">Best Month</div><div class="dash-card-val">'+(bestMonth>=0 ? MONTHS[bestMonth] : '—')+'</div><div class="dash-card-sub">'+(bestMonth>=0 ? '₹'+bestAmt.toLocaleString('en-IN',{maximumFractionDigits:0}) : 'no data')+'</div></div>' +
  '</div>';

  // Bar chart
  var maxAmt = Math.max(1, Math.max.apply(null, Object.values(yd).map(function(m){return m.total;})));
  var curMonth = new Date().getMonth();
  var curYear  = new Date().getFullYear();

  var barHtml = '<div class="dash-section-title">Monthly Revenue — '+_dashYear+'</div><div class="bar-chart">';
  for (var mi = 0; mi < 12; mi++){
    var md = yd[mi] || {count:0, total:0};
    var pct = md.total ? Math.max(3, Math.round(md.total/maxAmt*100)) : 0;
    var isBest = (mi === bestMonth && md.total > 0);
    var isCur  = (mi === curMonth && _dashYear === curYear);
    barHtml +=
      '<div class="bar-row">' +
        '<span class="bar-lbl">'+(isCur ? '<b>'+MONTHS[mi]+'</b>' : MONTHS[mi])+'</span>' +
        '<div class="bar-track"><div class="bar-fill'+(isBest?' best':'')+'" style="width:'+pct+'%"></div></div>' +
        '<span class="bar-val">'+(md.total ? '₹'+md.total.toLocaleString('en-IN',{maximumFractionDigits:0}) : '—')+'</span>' +
      '</div>';
  }
  barHtml += '</div>';

  // Monthly breakdown table
  var tableHtml = '<div class="dash-section-title">Monthly Breakdown</div>' +
    '<table class="month-table"><thead><tr><th>Month</th><th>Records</th><th>Total (₹)</th></tr></thead><tbody>';
  var tCount = 0, tTotal = 0;
  for (var mi2 = 0; mi2 < 12; mi2++){
    var md2 = yd[mi2] || null;
    var isCurRow = (mi2 === curMonth && _dashYear === curYear);
    if (!md2 && _dashYear !== curYear) continue; // skip empty months in past years
    tableHtml += '<tr'+(isCurRow?' class="cur-month"':'')+'>' +
      '<td>'+MONTHS_FULL[mi2]+(isCurRow?' ◀':'')+'</td>' +
      '<td class="month-cnt">'+(md2 ? md2.count : '—')+'</td>' +
      '<td class="month-amt">'+(md2 ? '₹'+md2.total.toLocaleString('en-IN',{maximumFractionDigits:0}) : '—')+'</td>' +
    '</tr>';
    if (md2){ tCount += md2.count; tTotal += md2.total; }
  }
  tableHtml += '</tbody><tfoot><tr class="total-row"><td><strong>Total '+_dashYear+'</strong></td><td class="month-cnt"><strong>'+tCount+'</strong></td><td class="month-amt"><strong>₹'+tTotal.toLocaleString('en-IN',{maximumFractionDigits:0})+'</strong></td></tr></tfoot></table>';

  body.innerHTML = tabsHtml + summaryHtml + barHtml + tableHtml;

  // Wire year tabs
  body.querySelectorAll('.year-tab').forEach(function(tab){
    tab.addEventListener('click', function(){
      _dashYear = parseInt(tab.dataset.year);
      renderDash();
    });
  });
}


// ─── WIRE BUTTONS ─────────────────────────────────────────────────────────────
$('btn-save').addEventListener('click', saveRecord);
$('btn-dash').addEventListener('click', function(){
  if (isFormView()) showDashView();
  else showFormView();
});
$('btn-goto-form').addEventListener('click', showFormView);
$('btn-rec').addEventListener('click', openDrawer);
$('btn-clr').addEventListener('click', function(){ showModal('Clear Form?', 'Erase all fields and items? Unsaved changes will be lost.', 'Clear', 'danger', function(){ clearForm(false); }); });
$('btn-add-row').addEventListener('click', addRow);
$('btn-close-drawer').addEventListener('click', closeDrawer);
$('drawer-overlay').addEventListener('click', closeDrawer);
$('btn-export-all').addEventListener('click', exportAllCSV);
$('btn-new-form').addEventListener('click', function(){ showModal('New Form?', 'Start a blank form? Unsaved changes will be lost.', 'New Form', 'primary', function(){ clearForm(); closeDrawer(); showFormView(); }); });

// ─── TESSERACT OCR ───────────────────────────────────────────────────────────

var _visionImageDataUrl = null;
var _visionParsed       = null;

// ── Modal open / close ──────────────────────────────────────────────────────
function openVisionModal(){
  $('vision-overlay').classList.add('show');
  $('vision-modal').classList.add('open');
  $('vstep-capture').style.display = '';
  $('vstep-review').style.display  = 'none';
}
function closeVisionModal(){
  $('vision-overlay').classList.remove('show');
  $('vision-modal').classList.remove('open');
}

$('btn-scan').addEventListener('click', openVisionModal);
$('vision-close').addEventListener('click', closeVisionModal);
$('vision-overlay').addEventListener('click', closeVisionModal);

// ── Image input wiring ───────────────────────────────────────────────────────
$('btn-vision-camera').addEventListener('click', function(){
  $('vision-camera-input').value = '';
  $('vision-camera-input').click();
});
$('btn-vision-gallery').addEventListener('click', function(){
  $('vision-gallery-input').value = '';
  $('vision-gallery-input').click();
});

function handleImageFile(file){
  if (!file || !file.type.startsWith('image/')){ toast('Please select an image file.', 'warn'); return; }
  var reader = new FileReader();
  reader.onload = function(e){
    var dataUrl = e.target.result;
    // Show preview
    var img = $('vision-preview');
    img.src = dataUrl;
    img.style.display = 'block';
    $('vision-placeholder').style.display = 'none';
    // Store full data URL for Tesseract (it accepts data URLs directly)
    _visionImageDataUrl = dataUrl;
    $('btn-vision-extract').style.display = '';
  };
  reader.readAsDataURL(file);
}

$('vision-camera-input').addEventListener('change', function(){ handleImageFile(this.files[0]); });
$('vision-gallery-input').addEventListener('change', function(){ handleImageFile(this.files[0]); });

// ── Retake ───────────────────────────────────────────────────────────────────
$('btn-vision-retake').addEventListener('click', function(){
  _visionImageDataUrl = null;
  _visionParsed = null;
  $('vision-preview').style.display = 'none';
  $('vision-placeholder').style.display = '';
  $('btn-vision-extract').style.display = 'none';
  $('vstep-review').style.display = 'none';
  $('vstep-capture').style.display = '';
});

// ── Run Tesseract OCR (runs entirely in browser, no API key needed) ──────────
async function runTesseract(dataUrl){
  // Tesseract.js v5 exposes window.Tesseract via CDN
  if (typeof Tesseract === 'undefined') throw new Error('Tesseract.js not loaded. Check your internet connection.');
  var result = await Tesseract.recognize(
    dataUrl,
    'eng',
    {
      logger: function(m){
        // Update progress bar while recognising
        if (m.status === 'recognizing text'){
          var pct = Math.round((m.progress || 0) * 100);
          var pb = $('vision-progress-bar');
          var pl = $('vision-progress-label');
          if (pb) pb.style.width = pct + '%';
          if (pl) pl.textContent = pct + '%';
        }
      }
    }
  );
  return result.data.text || '';
}

// ── Extract button ────────────────────────────────────────────────────────────
$('btn-vision-extract').addEventListener('click', async function(){
  if (!_visionImageDataUrl){ toast('No image selected.', 'warn'); return; }
  var spinner  = $('vision-extract-spinner');
  var icon     = $('vision-extract-icon');
  var btn      = $('btn-vision-extract');
  btn.disabled = true;
  spinner.style.display = '';
  icon.style.display    = 'none';
  spinner.style.animation = 'spin 0.8s linear infinite';
  // Show progress bar
  var pb = $('vision-progress-wrap');
  if (pb) { pb.style.display = ''; $('vision-progress-bar').style.width = '0%'; $('vision-progress-label').textContent = '0%'; }
  try {
    var rawText = await runTesseract(_visionImageDataUrl);
    if (!rawText || rawText.trim() === ''){
      toast('No text found. Try a clearer, well-lit photo.', 'warn');
      btn.disabled = false; spinner.style.display = 'none'; icon.style.display = '';
      if (pb) pb.style.display = 'none';
      return;
    }
    _visionParsed = parseOTFText(rawText);
    renderVisionReview(_visionParsed);
    $('vstep-capture').style.display = 'none';
    $('vstep-review').style.display  = '';
  } catch(e){
    toast('OCR error: ' + e.message, 'err');
  } finally {
    btn.disabled = false;
    spinner.style.display = 'none';
    icon.style.display    = '';
    spinner.style.animation = '';
    if (pb) pb.style.display = 'none';
  }
});

// ── Smart OTF Text Parser ─────────────────────────────────────────────────────
// Extracts known field labels from the OCR text using keyword matching.
// Returns { fields: {...}, items: [...] }
function parseOTFText(raw){
  // Normalise: collapse multiple spaces, trim each line
  var lines = raw.split(/\r?\n/).map(function(l){ return l.trim(); }).filter(Boolean);
  var full  = lines.join('\n');

  function extract(patterns){
    for (var pi = 0; pi < patterns.length; pi++){
      var re = patterns[pi];
      var m  = full.match(re);
      if (m && m[1] && m[1].trim()) return m[1].trim();
    }
    return '';
  }

  // Heuristic: value usually follows label on the same line after colon/space,
  // OR on the very next line.
  function afterLabel(label){
    var re = new RegExp(label + '[:\\-\\s]+([^\\n]{1,60})', 'i');
    var m  = full.match(re);
    if (m && m[1] && m[1].trim()) return m[1].trim().replace(/^[:\-\s]+/, '');
    // Try next-line
    for (var li = 0; li < lines.length - 1; li++){
      if (new RegExp(label, 'i').test(lines[li])){
        var next = lines[li+1];
        if (next && next.length < 80 && !/outlet|date|customer|engine|reg|chassis|model|form|otf/i.test(next)){
          return next;
        }
      }
    }
    return '';
  }

  var fields = {
    otfNumber   : extract([/form\s*no[.:\s]+([A-Z0-9\-]+)/i, /otf[:\s#]+([A-Z0-9\-]+)/i]),
    outlet      : afterLabel('outlet'),
    date        : extractDate(full),
    customerName: afterLabel('customer\\s*name'),
    customerCode: afterLabel('customer\\s*code'),
    engineNo    : afterLabel('engine\\s*no'),
    regNo       : afterLabel('reg(?:istration)?[.\\s]*no'),
    chassisNo   : afterLabel('chassis\\s*(?:no|vin)?'),
    vehicleModel: afterLabel('(?:vehicle\\s*)?model'),
    notes       : afterLabel('notes?|remarks?|special\\s*instructions?')
  };

  // ── Item rows ────────────────────────────────────────────────────────────
  // Look for lines that look like: [optional number] description | part | qty | price
  // Strategy: find the items/accessories section and parse subsequent lines
  var itemLines = [];
  var inItems = false;
  for (var li2 = 0; li2 < lines.length; li2++){
    var ln = lines[li2];
    if (/items?|accessories|description/i.test(ln)){ inItems = true; continue; }
    if (inItems && /terms|notes?|delivery|fitment|sign|e\s*&\s*o/i.test(ln)){ inItems = false; continue; }
    if (inItems && ln.length > 3){
      // Skip header row
      if (/sl\.?\s*no|#|part\s*no|qty|crp|price/i.test(ln)) continue;
      itemLines.push(ln);
    }
  }

  var parsedItems = [];
  itemLines.forEach(function(ln, idx){
    // Try to split by multiple spaces or tab-like gaps
    var parts = ln.split(/\s{2,}|\t/).map(function(s){ return s.trim(); }).filter(Boolean);
    if (parts.length === 0) return;
    // Remove leading serial number
    var slMatch = parts[0].match(/^\d{1,3}\.?$/);
    if (slMatch) parts.shift();
    var desc = parts[0] || '';
    var part = parts[1] || '';
    var qty  = parts[2] || '';
    var crp  = parts[3] || '';
    // Sanitise numbers
    qty = qty.replace(/[^0-9.]/g, '');
    crp = crp.replace(/[^0-9.]/g, '');
    if (desc) parsedItems.push({ slNo: idx+1, desc: desc, part: part, qty: qty, crp: crp });
  });

  return { fields: fields, items: parsedItems };
}

function extractDate(text){
  // Try dd/mm/yyyy or dd-mm-yyyy or dd.mm.yyyy
  var m = text.match(/(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})/);
  if (!m) return '';
  var d = m[1].padStart(2,'0');
  var mo= m[2].padStart(2,'0');
  var y = m[3].length === 2 ? '20' + m[3] : m[3];
  return y + '-' + mo + '-' + d; // ISO for <input type=date>
}

// ── Review panel renderer ─────────────────────────────────────────────────────
var FIELD_LABELS = [
  { key:'otfNumber',    label:'Form No.',         id:'f-otf'     },
  { key:'outlet',       label:'Outlet',            id:'f-outlet'  },
  { key:'date',         label:'Date',              id:'f-date'    },
  { key:'customerName', label:'Customer Name',     id:'f-cname'   },
  { key:'customerCode', label:'Customer Code',     id:'f-ccode'   },
  { key:'engineNo',     label:'Engine No.',        id:'f-eng'     },
  { key:'regNo',        label:'Reg. No.',          id:'f-reg'     },
  { key:'chassisNo',    label:'Chassis No. (VIN)', id:'f-chassis' },
  { key:'vehicleModel', label:'Vehicle Model',     id:'f-model'   },
  { key:'notes',        label:'Notes',             id:'f-notes'   }
];

function renderVisionReview(parsed){
  var body = $('vision-review-body');
  var html = '<div class="vision-review-section"><h4>Form Fields</h4>';
  FIELD_LABELS.forEach(function(fl){
    var val = (parsed.fields[fl.key] || '');
    html +=
      '<div class="vision-review-row">' +
        '<label class="vrr-label">' + fl.label + '</label>' +
        '<input class="vrr-input" data-fkey="' + fl.key + '" value="' + esc(val) + '" placeholder="Not detected"/>' +
      '</div>';
  });
  html += '</div>';

  if (parsed.items && parsed.items.length){
    html += '<div class="vision-review-section"><h4>Items Detected (' + parsed.items.length + ')</h4>';
    html += '<div class="vision-items-table">';
    html += '<div class="vit-header"><span>#</span><span>Description</span><span>Part</span><span>Qty</span><span>CRP</span></div>';
    parsed.items.forEach(function(it, i){
      html +=
        '<div class="vit-row" data-irow="' + i + '">' +
          '<span class="vit-sl">' + (i+1) + '</span>' +
          '<input class="vit-inp" data-irow="'+i+'" data-ikey="desc"  value="' + esc(it.desc) + '" placeholder="Description"/>' +
          '<input class="vit-inp" data-irow="'+i+'" data-ikey="part"  value="' + esc(it.part) + '" placeholder="—"/>' +
          '<input class="vit-inp tc" data-irow="'+i+'" data-ikey="qty" value="' + esc(it.qty) + '"  placeholder="1"/>' +
          '<input class="vit-inp tr" data-irow="'+i+'" data-ikey="crp" value="' + esc(it.crp) + '"  placeholder="0.00"/>' +
        '</div>';
    });
    html += '</div></div>';
  } else {
    html += '<div class="vision-review-section"><p class="vrr-noitems">No item rows detected. You can add them manually in the form.</p></div>';
  }

  body.innerHTML = html;

  // Live-sync edits back to _visionParsed
  body.querySelectorAll('[data-fkey]').forEach(function(inp){
    inp.addEventListener('input', function(){
      _visionParsed.fields[inp.dataset.fkey] = inp.value;
    });
  });
  body.querySelectorAll('[data-irow][data-ikey]').forEach(function(inp){
    inp.addEventListener('input', function(){
      var row = parseInt(inp.dataset.irow, 10);
      _visionParsed.items[row][inp.dataset.ikey] = inp.value;
    });
  });
}

// ── Apply to form ─────────────────────────────────────────────────────────────
$('btn-vision-apply').addEventListener('click', function(){
  if (!_visionParsed) return;
  applyExtractedData(_visionParsed);
  closeVisionModal();
  showFormView();
  toast('Form populated from scan \u2014 review and save!', 'ok');
});

function applyExtractedData(parsed){
  var map = {
    otfNumber:'f-otf', outlet:'f-outlet', date:'f-date', customerName:'f-cname',
    customerCode:'f-ccode', regNo:'f-reg', engineNo:'f-eng', chassisNo:'f-chassis',
    vehicleModel:'f-model'
  };
  Object.keys(map).forEach(function(k){
    var val = parsed.fields[k];
    if (val && val.trim()){
      var el = $(map[k]);
      if (el){ el.value = val.trim(); highlightField(el); }
    }
  });
  if (parsed.fields.notes && parsed.fields.notes.trim()){
    var notesEl = $('f-notes');
    notesEl.value = parsed.fields.notes.trim();
    highlightField(notesEl);
  }

  // Merge items into the table
  if (parsed.items && parsed.items.length){
    var needed = Math.max(INITIAL_ROWS, parsed.items.length);
    if (items.length < needed) items = blankItems(needed);
    parsed.items.forEach(function(it, i){
      if (i < items.length){
        items[i] = Object.assign({}, items[i], {
          desc: it.desc || items[i].desc,
          part: it.part || items[i].part,
          qty : it.qty  || items[i].qty,
          crp : it.crp  || items[i].crp
        });
      }
    });
    buildTable();
  }

  saveDraft();
}

function highlightField(el){
  el.classList.remove('field-ocr-highlight');
  void el.offsetWidth; // force reflow to restart animation
  el.classList.add('field-ocr-highlight');
  setTimeout(function(){ el.classList.remove('field-ocr-highlight'); }, 2000);
}

// ─── INIT ─────────────────────────────────────────────────────────────────────
$('f-date').value = todayISO();
items = blankItems(INITIAL_ROWS);
buildTable();
loadDraft();

var savedCfg = getCfg();
if (savedCfg && savedCfg.url && savedCfg.anonKey){
  initSupabase(savedCfg);
} else {
  $('config-banner').style.display = 'block';
  setSyncStatus('', 'Local Only');
}

renderDash();
updateNavBtn();


(function(){
  // ── 1. Inject Web App Manifest as a Blob URL ──────────────────────────────
  var manifest = {
    "name": "OTF Digitizer — Vayalat Mahindra",
    "short_name": "OTF Digitizer",
    "description": "Digital Order Taking Form for Vayalat Mahindra",
    "start_url": "./",
    "display": "standalone",
    "background_color": "#0F0F0F",
    "theme_color": "#0F0F0F",
    "orientation": "portrait-primary",
    "icons": [
      {
        "src": "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 512 512'%3E%3Crect width='512' height='512' rx='80' fill='%230F0F0F'/%3E%3Crect x='40' y='40' width='432' height='432' rx='60' fill='%231A1A1A'/%3E%3Ctext x='256' y='320' font-family='serif' font-size='280' font-weight='700' text-anchor='middle' fill='white'%3EM%3C/text%3E%3Crect x='80' y='360' width='352' height='8' rx='4' fill='%235B8DEF'/%3E%3Crect x='80' y='390' width='250' height='8' rx='4' fill='%235B8DEF' opacity='.5'/%3E%3C/svg%3E",
        "sizes": "512x512",
        "type": "image/svg+xml",
        "purpose": "any maskable"
      },
      {
        "src": "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 192 192'%3E%3Crect width='192' height='192' rx='30' fill='%230F0F0F'/%3E%3Ctext x='96' y='130' font-family='serif' font-size='110' font-weight='700' text-anchor='middle' fill='white'%3EM%3C/text%3E%3C/svg%3E",
        "sizes": "192x192",
        "type": "image/svg+xml",
        "purpose": "any"
      }
    ]
  };
  var mBlob = new Blob([JSON.stringify(manifest)], {type:'application/json'});
  document.getElementById('pwa-manifest').setAttribute('href', URL.createObjectURL(mBlob));

  // ── 2. Register Service Worker via data: URL (works without a separate file) ──
  if ('serviceWorker' in navigator) {
    // data: URLs are supported for SW in Chrome/Android (unlike blob: URLs)
    var swB64 = 'dmFyIENBQ0hFID0gJ290Zi12MSc7CnZhciBTSEVMTCA9IFsnLi8nXTsKc2VsZi5hZGRFdmVudExpc3RlbmVyKCdpbnN0YWxsJywgZnVuY3Rpb24oZSl7CiAgZS53YWl0VW50aWwoY2FjaGVzLm9wZW4oQ0FDSEUpLnRoZW4oZnVuY3Rpb24oYyl7IHJldHVybiBjLmFkZEFsbChTSEVMTCk7IH0pKTsKICBzZWxmLnNraXBXYWl0aW5nKCk7Cn0pOwpzZWxmLmFkZEV2ZW50TGlzdGVuZXIoJ2FjdGl2YXRlJywgZnVuY3Rpb24oZSl7CiAgZS53YWl0VW50aWwoY2FjaGVzLmtleXMoKS50aGVuKGZ1bmN0aW9uKGtleXMpewogICAgcmV0dXJuIFByb21pc2UuYWxsKGtleXMuZmlsdGVyKGZ1bmN0aW9uKGspeyByZXR1cm4gayE9PUNBQ0hFOyB9KS5tYXAoZnVuY3Rpb24oayl7IHJldHVybiBjYWNoZXMuZGVsZXRlKGspOyB9KSk7CiAgfSkpOwogIHNlbGYuY2xpZW50cy5jbGFpbSgpOwp9KTsKc2VsZi5hZGRFdmVudExpc3RlbmVyKCdmZXRjaCcsIGZ1bmN0aW9uKGUpewogIGlmIChlLnJlcXVlc3QubWV0aG9kICE9PSAnR0VUJykgcmV0dXJuOwogIHZhciB1cmwgPSBlLnJlcXVlc3QudXJsOwogIGlmICh1cmwuaW5jbHVkZXMoJ3N1cGFiYXNlLmNvJykgfHwgdXJsLmluY2x1ZGVzKCdnb29nbGVhcGlzLmNvbScpKSB7CiAgICBlLnJlc3BvbmRXaXRoKGZldGNoKGUucmVxdWVzdCkuY2F0Y2goZnVuY3Rpb24oKXsgcmV0dXJuIGNhY2hlcy5tYXRjaChlLnJlcXVlc3QpOyB9KSk7CiAgICByZXR1cm47CiAgfQogIGUucmVzcG9uZFdpdGgoCiAgICBjYWNoZXMubWF0Y2goZS5yZXF1ZXN0KS50aGVuKGZ1bmN0aW9uKGNhY2hlZCl7CiAgICAgIHJldHVybiBjYWNoZWQgfHwgZmV0Y2goZS5yZXF1ZXN0KS50aGVuKGZ1bmN0aW9uKHJlc3ApewogICAgICAgIHZhciBjbG9uZSA9IHJlc3AuY2xvbmUoKTsKICAgICAgICBjYWNoZXMub3BlbihDQUNIRSkudGhlbihmdW5jdGlvbihjKXsgYy5wdXQoZS5yZXF1ZXN0LCBjbG9uZSk7IH0pOwogICAgICAgIHJldHVybiByZXNwOwogICAgICB9KTsKICAgIH0pCiAgKTsKfSk7';
    var swUrl = 'data:text/javascript;base64,' + swB64;
    navigator.serviceWorker.register(swUrl, {scope: './'})
      .then(function(reg){
        console.log('[PWA] Service worker registered, scope:', reg.scope);
      })
      .catch(function(err){
        // data: URL also blocked in some browsers — skip silently, app still works
        console.warn('[PWA] SW registration skipped:', err.message);
      });
  }
})();
