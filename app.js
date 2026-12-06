/* Bag price calculator – shared code used by index.html (order), item.html (calculator) and settings.html.
   Settings, calculation, GitHub sharing and order storage live here, written once. */
var App = (function(){
  'use strict';

  var DEFAULTS = {
    flap: 1, kPP: 1705, kLDPE: 1685, microns: [29, 37, 51], palMicron: 25,
    labourPer1000: 25, print2: 40, print4: 60, print6: 80, tapeRate: 3, tapeUnit: 'per1000', wastagePct: 0,
    sizes: [[4,5],[4,8],[5,6],[5,8]], rate: '', palRate: ''
  };
  var ODEF = { size:'4x5', w:4, d:5, material:'pp', micron:29, pal:false, palMicron:'', tape:true, rate:'', qty:1000, cflap:1, clab:25, palRate:'', print:0 };
  var KS = 'bagcalc.settings.v1', KG = 'bagcalc.github.v1', KL = 'bagcalc.orderlist.v1';

  function lsGet(k){ try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch(e){ return null; } }
  function lsSet(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch(e){} }
  function posNum(v, f){ var n = Number(v); return (isFinite(n) && n > 0) ? n : f; }
  function nonNeg(v, f){ var n = Number(v); return (isFinite(n) && n >= 0) ? n : f; }

  function cleanSettings(x){
    x = x || {};
    var d = DEFAULTS, o = {};
    o.flap = nonNeg(x.flap, d.flap);
    o.kPP = posNum(x.kPP, d.kPP);
    o.kLDPE = posNum(x.kLDPE, d.kLDPE);
    o.microns = Array.isArray(x.microns) ? x.microns.map(Number).filter(function(n){ return isFinite(n) && n > 0; }) : [];
    if (!o.microns.length) o.microns = d.microns.slice();
    o.palMicron = posNum(x.palMicron, d.palMicron);
    o.labourPer1000 = nonNeg(x.labourPer1000, d.labourPer1000);
    o.print2 = nonNeg(x.print2, d.print2);
    o.print4 = nonNeg(x.print4, d.print4);
    o.print6 = nonNeg(x.print6, d.print6);
    o.tapeRate = nonNeg(x.tapeRate, d.tapeRate);
    o.tapeUnit = ['per1000','meter','inch'].indexOf(x.tapeUnit) >= 0 ? x.tapeUnit : d.tapeUnit;
    o.wastagePct = nonNeg(x.wastagePct, d.wastagePct);
    o.rate = cleanRate(x.rate);
    o.palRate = cleanRate(x.palRate);
    o.sizes = Array.isArray(x.sizes) ? x.sizes.map(function(p){
      if (Array.isArray(p)) return { w:Number(p[0]), d:Number(p[1]), labour: p.length > 2 ? Number(p[2]) : NaN, flap: p.length > 3 ? Number(p[3]) : NaN };
      if (p && typeof p === 'object') return { w:Number(p.w), d:Number(p.d), labour:Number(p.labour), flap:Number(p.flap) };
      return null;
    }).filter(function(p){ return p && p.w > 0 && p.d > 0; }) : [];
    if (!o.sizes.length) o.sizes = d.sizes.map(function(p){ return { w:p[0], d:p[1], labour:NaN, flap:NaN }; });
    o.sizes.forEach(function(p){
      if (!(isFinite(p.labour) && p.labour >= 0)) p.labour = o.labourPer1000;
      if (!(isFinite(p.flap) && p.flap >= 0)) p.flap = o.flap;
    });
    o.updatedAt = Number(x.updatedAt) > 0 ? Number(x.updatedAt) : 0;
    return o;
  }

  var S = cleanSettings(Object.assign({}, DEFAULTS, lsGet(KS) || {}));
  function reloadSettings(){ S = cleanSettings(Object.assign({}, DEFAULTS, lsGet(KS) || {})); return S; }
  function setS(x){ S = x; }
  function cleanRate(v){
    if (v === '' || v == null) return '';
    var n = Number(v);
    return isFinite(n) && n > 0 ? String(n) : '';
  }
  function setRates(rate, palRate){
    S.rate = cleanRate(rate);
    S.palRate = cleanRate(palRate);
    lsSet(KS, S);
  }

  // GitHub sharing: repository and token are kept on this device only
  var G = Object.assign({ repo:'', token:'' }, lsGet(KG) || {});
  var onPages = /\.github\.io$/i.test(location.hostname);
  function detectRepo(){
    var m = location.hostname.match(/^([^.]+)\.github\.io$/i);
    if (!m) return '';
    var seg = location.pathname.split('/').filter(Boolean)[0];
    if (!seg || /\.html?$/i.test(seg)) return m[1] + '/' + m[1] + '.github.io';
    return m[1] + '/' + seg;
  }
  if (!G.repo) G.repo = detectRepo();

  // ---------- formatting ----------
  // clean tiny computer rounding errors (e.g. 44.449999… → 44.45) before showing a number
  function clean(n){ return Number(Number(n).toPrecision(12)); }
  function r2(n){ return Math.round(clean(n) * 100) / 100; }
  function fN(n, dp){ return clean(n).toLocaleString('en-IN', { maximumFractionDigits: dp == null ? 3 : dp }); }
  function fKg(n){ return clean(n).toLocaleString('en-IN', { minimumFractionDigits:4, maximumFractionDigits:4 }) + ' kg'; }
  function fRs(n){ return '₹' + clean(n).toLocaleString('en-IN', { minimumFractionDigits:2, maximumFractionDigits:2 }); }
  function fRs3(n){ return '₹' + clean(n).toLocaleString('en-IN', { minimumFractionDigits:3, maximumFractionDigits:3 }); }
  function key(w, d){ return w + 'x' + d; }

  // ---------- labour & profit for the chosen size ----------
  function labourFor(S, o){
    if (o.size !== 'custom'){
      for (var i = 0; i < S.sizes.length; i++){
        var p = S.sizes[i];
        if (key(p.w, p.d) === o.size) return { v:p.labour, flap:p.flap, custom:false };
      }
    }
    var cf = Number(o.cflap), cl = Number(o.clab);
    return { v: (o.clab !== '' && o.clab != null && isFinite(cl) && cl >= 0) ? cl : 25, flap: (o.cflap !== '' && o.cflap != null && isFinite(cf) && cf >= 0) ? cf : 1, custom:true };
  }

  // ---------- calculation ----------
  function calc(S, o){
    var W = o.w, D = o.d;
    var K = o.material === 'ldpe' ? S.kLDPE : S.kPP;
    var lab = labourFor(S, o);
    var flap = lab.flap;
    var roll = 2 * D + flap;
    var bagKg = W * roll * o.micron / K;
    var pm = Number(o.palMicron) > 0 ? Number(o.palMicron) : S.palMicron;
    var palKg = o.pal ? W * D * pm / K : 0;
    var netKg = bagKg + palKg;
    var wf = 1 + S.wastagePct / 100;
    var usedKg = netKg * wf, bagUsed = bagKg * wf, palUsed = palKg * wf;
    var rate = Number(o.rate);
    var hasRate = o.rate !== '' && o.rate != null && isFinite(rate) && rate > 0;
    var palRate = Number(o.palRate);
    var hasPalRate = !o.pal || (o.palRate !== '' && o.palRate != null && isFinite(palRate) && palRate > 0);
    var bagCost = hasRate ? bagUsed * rate : 0;               // bag film × plastic rate
    var palCost = (o.pal && hasPalRate) ? palUsed * palRate : 0;  // pal × pal rate
    var plastic = bagCost + palCost;
    var labour = lab.v;   // per 1000 bags
    var tapeIn = o.tape ? 1000 * W : 0;
    var tapeM = tapeIn * 0.0254;
    var tape = 0;
    if (o.tape){
      if (S.tapeUnit === 'inch') tape = tapeIn * S.tapeRate;
      else if (S.tapeUnit === 'meter') tape = tapeM * S.tapeRate;
      else tape = W * S.tapeRate;
    }
    var colors = Number(o.print);
    var printRate = colors === 2 ? S.print2 : colors === 4 ? S.print4 : colors === 6 ? S.print6 : 0;
    var printing = bagKg * printRate;   // printing on the bag film, per 1000 bags
    var total = plastic + printing + labour + tape;
    return {
      W:W, D:D, K:K, pm:pm, flap:flap, roll:roll, bagKg:bagKg, palKg:palKg, netKg:netKg, usedKg:usedKg,
      rate:rate, hasRate:hasRate, palRate:palRate, hasPalRate:hasPalRate, ready: hasRate && hasPalRate,
      bagUsed:bagUsed, palUsed:palUsed, bagCost:bagCost, palCost:palCost, plastic:plastic, labour:labour, labourCustom:lab.custom, labRate: lab.v,
      tapeIn:tapeIn, tapeM:tapeM, tape:tape, colors: printRate > 0 || [2, 4, 6].indexOf(colors) >= 0 ? colors : 0, printRate:printRate, printing:printing, total:total,
      perPiece: total / 1000, perKg: netKg > 0 ? total / netKg : 0
    };
  }

  function $(id){ return document.getElementById(id); }

  // ---------- status line (each page shows it in its own place) ----------
  function setSync(text, bad){
    ['syncText', 'syncTextHome', 'setupStatus'].forEach(function(id){
      var el = $(id); if (!el) return;
      el.textContent = text || '';
      el.hidden = !text;
      el.classList.toggle('bad', !!bad);
    });
  }
  function when(t){
    try { return new Date(t).toLocaleString('en-IN', { day:'numeric', month:'short', hour:'2-digit', minute:'2-digit' }); } catch(e){ return ''; }
  }
  function b64(str){
    var bytes = new TextEncoder().encode(str), bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  function pushShared(){
    var api = 'https://api.github.com/repos/' + G.repo + '/contents/settings.json';
    var headers = { 'Authorization':'Bearer ' + G.token, 'Accept':'application/vnd.github+json', 'X-GitHub-Api-Version':'2022-11-28' };
    return fetch(api, { headers: headers, cache:'no-store' })
      .then(function(r){ if (r.status === 404) return null; if (!r.ok) throw r; return r.json(); })
      .then(function(cur){
        var body = { message:'Update calculator settings', content: b64(JSON.stringify(S, null, 2)) };
        if (cur && cur.sha) body.sha = cur.sha;
        return fetch(api, { method:'PUT', headers: headers, body: JSON.stringify(body) });
      })
      .then(function(r){ if (!r.ok) throw r; return true; });
  }
  function pushError(e){
    var st = e && e.status;
    if (st === 401) return 'GitHub token is wrong or expired. Saved on this device only.';
    if (st === 403 || st === 404) return 'This token can’t save to ' + G.repo + '. Check the repository name and the token’s Contents permission. Saved on this device only.';
    if (st === 409 || st === 422) return 'GitHub didn’t accept the save. Please try saving again. Saved on this device only for now.';
    return 'Couldn’t reach GitHub. Saved on this device only.';
  }
  function loadShared(onApply){
    if (!onPages) return Promise.resolve();
    setSync('Loading shared settings…', false);
    return fetch('settings.json?t=' + Date.now(), { cache:'no-store' })
      .then(function(r){ if (r.status === 404) return null; if (!r.ok) throw r; return r.json(); })
      .then(function(remote){
        if (!remote){ setSync('No shared settings on GitHub yet. This device’s settings are used.', false); return; }
        var rT = Number(remote.updatedAt) || 0, lT = Number(S.updatedAt) || 0;
        if (rT >= lT){
          S = cleanSettings(Object.assign({}, remote, {
            rate: S.rate || remote.rate,
            palRate: S.palRate || remote.palRate
          }));
          lsSet(KS, S);
          if (onApply) onApply();
        }
        var t = Math.max(rT, lT);
        setSync('Using shared settings from GitHub' + (t ? ' (updated ' + when(t) + ')' : ''), false);
      })
      .catch(function(){ setSync('Couldn’t load shared settings from GitHub. This device’s settings are used.', true); });
  }

  // ---------- the order (kept in this browser until a database is added) ----------
  function loadOrder(){
    var raw = lsGet(KL) || {};
    var OL = Object.assign({ customer:'', rate:'', palRate:'', items:[] }, raw);
    if (!Array.isArray(OL.items)) OL.items = [];
    // orders saved before rates moved to the order screen: take today's rates from the items
    if (!('rate' in raw) && OL.items.length){
      OL.rate = OL.items[OL.items.length - 1].inputs.rate || '';
      for (var i = OL.items.length - 1; i >= 0; i--){ if (OL.items[i].inputs.pal && OL.items[i].inputs.palRate){ OL.palRate = OL.items[i].inputs.palRate; break; } }
    }
    var ratesChanged = false;
    if (Number(S.rate) > 0 && String(OL.rate) !== S.rate){ OL.rate = S.rate; ratesChanged = true; }
    if (Number(S.palRate) > 0 && String(OL.palRate) !== S.palRate){ OL.palRate = S.palRate; ratesChanged = true; }
    if (ratesChanged){ repriceAll(OL); saveOrder(OL); }
    return OL;
  }
  // put the order's rates into every item and work out its price again
  function repriceAll(OL){
    var stamp = settingsStamp();
    OL.items.forEach(function(it){
      it.inputs.rate = OL.rate; it.inputs.palRate = OL.palRate;
      it.res = priceItem(it.inputs); it.stamp = stamp;
    });
  }
  function saveOrder(OL){ lsSet(KL, OL); }
  var INPUT_KEYS = ['size','w','d','material','micron','pal','tape','print','qty','rate','palRate','cflap','clab'];
  function pickInputs(o){ var x = {}; INPUT_KEYS.forEach(function(k){ x[k] = o[k]; }); return x; }
  function settingsStamp(){ return JSON.stringify([S.sizes, S.tapeRate, S.tapeUnit, S.wastagePct, S.palMicron, S.kPP, S.kLDPE, S.print2, S.print4, S.print6]); }
  function findIndex(OL, id){ for (var i = 0; i < OL.items.length; i++) if (OL.items[i].id === id) return i; return -1; }
  function newId(){ return 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  // price one item with the current settings (same rounding as the calculator screen)
  function priceItem(o){
    var x = Object.assign({}, ODEF, o, { palMicron: S.palMicron });
    var c = calc(S, x);
    var q = Math.floor(Number(x.qty)); if (!(q > 0)) q = 1000;
    var fq = q / 1000;
    var a = { bag: r2(c.bagCost * fq), pal: r2(c.palCost * fq), print: r2(c.printing * fq), lab: r2(c.labour * fq), tape: r2(c.tape * fq) };
    a.total = r2(a.bag + a.pal + a.print + a.lab + a.tape);
    return {
      ok: x.w > 0 && x.d > 0 && c.ready, qty: q,
      label: fN(c.W) + ' × ' + fN(c.D) + ' + ' + fN(c.flap) + (x.size === 'custom' ? ' (custom)' : ''),
      desc: [fN(x.micron) + ' micron', x.material === 'ldpe' ? 'LDPE' : 'PP/BOPP', x.pal ? 'Pal' : 'No pal', x.tape ? 'Tape' : 'No tape', c.colors ? c.colors + ' color printing' : 'No printing'].join(' · '),
      rates: 'Plastic ₹' + fN(c.rate, 2) + (x.pal ? ' · Pal ₹' + fN(c.palRate, 2) : ''),
      kg: c.netKg * fq, usedKg: c.usedKg * fq, tapeM: c.tapeM * fq, a: a
    };
  }

  // ---------- confirm box (works everywhere, no browser pop-up) ----------
  function askConfirm(msg, okText, danger, noText){
    var d = $('confirmDlg');
    if (typeof d.showModal !== 'function') return Promise.resolve(window.confirm(msg));
    $('cfMsg').textContent = msg;
    $('cfYes').textContent = okText || 'OK';
    $('cfNo').textContent = noText || 'Cancel';
    $('cfYes').classList.toggle('danger', !!danger);
    return new Promise(function(resolve){
      function done(v){ $('cfYes').onclick = null; $('cfNo').onclick = null; d.onclose = null; if (d.open) d.close(); resolve(v); }
      $('cfYes').onclick = function(){ done(true); };
      $('cfNo').onclick = function(){ done(false); };
      d.onclose = function(){ done(false); };
      d.showModal();
      $('cfNo').focus();
    });
  }

  // scrolling with the mouse wheel over a number box must not change the number
  document.addEventListener('wheel', function(e){ var t = e.target; if (t && t.type === 'number' && t === document.activeElement) t.blur(); }, { passive:true });

  return {
    DEFAULTS:DEFAULTS, ODEF:ODEF, KS:KS, KG:KG, KL:KL,
    lsGet:lsGet, lsSet:lsSet, cleanSettings:cleanSettings, reloadSettings:reloadSettings, setS:setS, setRates:setRates,
    get S(){ return S; },
    G:G, onPages:onPages,
    clean:clean, r2:r2, fN:fN, fKg:fKg, fRs:fRs, fRs3:fRs3, key:key,
    labourFor:labourFor, calc:calc, $:$,
    setSync:setSync, when:when, pushShared:pushShared, pushError:pushError, loadShared:loadShared,
    loadOrder:loadOrder, saveOrder:saveOrder, repriceAll:repriceAll, pickInputs:pickInputs, settingsStamp:settingsStamp,
    findIndex:findIndex, newId:newId, priceItem:priceItem, askConfirm:askConfirm
  };
})();
