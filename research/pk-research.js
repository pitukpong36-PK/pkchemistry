/* PK Research — ส่วนกลางของสื่อประกอบงานวิจัย (กระดานไอเดีย · ภารกิจถุงลมนิรภัย)
   เก็บข้อมูลได้ 2 แบบ
   1) cloud : เปิดผ่านเว็บ PKchemistry และล็อกอินแล้ว → เก็บที่ Firestore users/{uid}.research (ใช้กฎเดิมของเว็บ)
   2) local : เปิดไฟล์ในเครื่องหรือไม่ได้ล็อกอิน → เก็บใน localStorage ของเครื่อง แล้วส่งครูด้วย "รหัสส่งงาน"
*/
(function (root) {
  'use strict';

  /* ค่าเดียวกับ index.html ของเว็บ PKchemistry */
  var CFG = {
    apiKey: "AIzaSyA2hFq0j_zQq6zaXYTU_TTY7QLLIaLhcRY",
    authDomain: "pkchemistry-web.firebaseapp.com",
    projectId: "pkchemistry-web",
    storageBucket: "pkchemistry-web.firebasestorage.app",
    messagingSenderId: "426649598412",
    appId: "1:426649598412:web:4ca89091cc7e337eb18569"
  };
  /* อีเมลครู: ต้องตรงกับ TEACHER_EMAILS ใน index.html และ firestore.rules */
  var TEACHERS = ['pitukpong36@gmail.com'];
  var SDK = 'https://www.gstatic.com/firebasejs/10.12.0/';
  var LS = 'pk_research', LSC = 'pk_research_class';

  function lsGet(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }

  var R = { mode: 'local', user: null, isTeacher: false, data: {}, _cbs: [] };

  R.onChange = function (cb) { R._cbs.push(cb); };
  R.cloud = function () { return R.mode === 'cloud' && !!R.user; };

  R.init = async function () {
    var qs = new URLSearchParams(location.search);
    R.forceTeacher = qs.get('teacher') === '1';
    R.demo = qs.get('demo') === '1';
    if (/^https?:$/.test(location.protocol) && !R.demo) {
      try {
        var mods = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-firestore.js')]);
        var app = mods[0].initializeApp(CFG);
        R.A = mods[1]; R.F = mods[2];
        R.auth = R.A.getAuth(app); R.db = R.F.getFirestore(app);
        R.mode = 'cloud';
        await new Promise(function (res) {
          var first = true;
          R.A.onAuthStateChanged(R.auth, function (u) {
            R.user = u;
            R.isTeacher = !!u && TEACHERS.indexOf((u.email || '').toLowerCase()) >= 0;
            if (first) { first = false; res(); } else { R._cbs.forEach(function (cb) { cb(); }); }
          });
        });
      } catch (e) { R.mode = 'local'; }
    }
    await R.load();
    return R;
  };

  R.login = function (email, pass) {
    return R.A.signInWithEmailAndPassword(R.auth, email, pass).then(function (cred) {
      R.user = cred.user;
      R.isTeacher = TEACHERS.indexOf((cred.user.email || '').toLowerCase()) >= 0;
    });
  };
  R.logout = function () { return R.A.signOut(R.auth); };

  R.load = async function () {
    R.data = lsGet(LS, {});
    if (R.cloud()) {
      try {
        var snap = await R.F.getDoc(R.F.doc(R.db, 'users', R.user.uid));
        var d = snap.exists() ? (snap.data().research || null) : null;
        if (d) R.data = d;
      } catch (e) { R.lastError = e; }
    }
    return R.data;
  };

  /* บันทึก research ทั้งก้อน (merge เข้าเอกสารผู้ใช้ ไม่แตะ progress ของเว็บหลัก) */
  R.save = async function () {
    R.data.updatedAt = Date.now();
    lsSet(LS, R.data);
    if (R.cloud()) {
      try { await R.F.setDoc(R.F.doc(R.db, 'users', R.user.uid), { research: R.data }, { merge: true }); R.lastError = null; return true; }
      catch (e) { R.lastError = e; return false; }
    }
    return true;
  };

  /* ครู: รายชื่อนักเรียนทุกคนที่มีข้อมูล research */
  R.listAll = async function () {
    if (R.demo) return R.demoClass ? R.demoClass() : [];
    if (R.cloud() && R.isTeacher) {
      var out = [];
      var snap = await R.F.getDocs(R.F.collection(R.db, 'users'));
      snap.forEach(function (doc) {
        var d = doc.data();
        if (d.research && doc.id !== R.user.uid) out.push({ id: doc.id, name: d.name || '', research: d.research });
      });
      return out;
    }
    return lsGet(LSC, []);
  };

  /* โหมด local: รหัสส่งงาน */
  function b64e(s) { return btoa(unescape(encodeURIComponent(s))); }
  function b64d(s) { return decodeURIComponent(escape(atob(s))); }
  R.exportCode = function () {
    var p = R.data.profile || {};
    var id = 'L-' + (p.room || '?') + '-' + (p.no || '?');
    return 'PKR1.' + b64e(JSON.stringify({ id: id, name: '', research: R.data }));
  };
  R.importCodes = function (text) {
    var cls = lsGet(LSC, []), added = 0, bad = 0;
    (text || '').split(/\s+/).forEach(function (tok) {
      if (!tok) return;
      if (tok.indexOf('PKR1.') !== 0) { bad++; return; }
      try {
        var o = JSON.parse(b64d(tok.slice(5)));
        if (!o || !o.id || !o.research) { bad++; return; }
        cls = cls.filter(function (x) { return x.id !== o.id; });
        cls.push(o); added++;
      } catch (e) { bad++; }
    });
    lsSet(LSC, cls);
    return { added: added, bad: bad, total: cls.length };
  };
  R.clearImported = function () { lsSet(LSC, []); };

  /* ───────── ฟังก์ชันคำนวณ (ไม่ขึ้นกับเบราว์เซอร์ ใช้ทดสอบด้วย node ได้) ───────── */

  /* คะแนนความคิดสร้างสรรค์จากกระดานไอเดีย
     students: [{id, ideas:[{k,t}]}]   coding: {k: 'ชื่อกลุ่มแนวคิด'}
     คล่องแคล่ว  = จำนวนแนวคิดที่ไม่ซ้ำกันของคนนั้น
     ยืดหยุ่น    = จำนวนกลุ่มแนวคิดที่ต่างกัน (เฉพาะที่ครูจัดกลุ่มแล้ว)
     ริเริ่ม     = รวมคะแนนของแต่ละกลุ่มแนวคิด: มีผู้เสนอ < 5% ของผู้ตอบ ได้ 2 · 5–10% ได้ 1 · มากกว่านั้นได้ 0
                   (หลักการให้คะแนนความหายากแบบเดียวกับ Hu & Adey, 2002) */
  /* เทียบความซ้ำโดยไม่สนช่องว่างและตัวพิมพ์ (ภาษาไทยไม่เว้นวรรคระหว่างคำ) */
  function norm(t) { return String(t || '').replace(/\s+/g, '').toLowerCase(); }
  function scoreIdeas(students, coding) {
    coding = coding || {};
    var active = students.filter(function (s) { return (s.ideas || []).some(function (i) { return norm(i.t); }); });
    var N = active.length, catStudents = {};
    var per = active.map(function (s) {
      var seen = {}, cats = {}, uncoded = 0, flu = 0;
      (s.ideas || []).forEach(function (i) {
        var n = norm(i.t); if (!n || seen[n]) return; seen[n] = 1; flu++;
        var c = norm(coding[i.k]);
        if (!c) { uncoded++; return; }
        if (c === 'ไม่เกี่ยวข้อง' || c === 'x') { flu--; return; }
        cats[c] = 1;
      });
      Object.keys(cats).forEach(function (c) { catStudents[c] = (catStudents[c] || 0) + 1; });
      return { id: s.id, flu: flu, cats: Object.keys(cats), uncoded: uncoded };
    });
    var catPct = {};
    Object.keys(catStudents).forEach(function (c) { catPct[c] = N ? 100 * catStudents[c] / N : 0; });
    function pts(p) { return p < 5 ? 2 : (p <= 10 ? 1 : 0); }
    per.forEach(function (p) {
      p.fle = p.cats.length;
      p.ori = p.cats.reduce(function (a, c) { return a + pts(catPct[c]); }, 0);
    });
    return { N: N, per: per, catStudents: catStudents, catPct: catPct };
  }

  /* แบบจำลองถุงลมนิรภัยอย่างง่าย: แก๊สอุดมคติ ความดันในถุงขณะพองเต็ม 1.10 atm อุณหภูมิแก๊ส = อุณหภูมิแวดล้อม */
  var GAS_R = 0.08206, BAG_P = 1.10;
  var SOURCES = {
    nan3:  { name: 'โซเดียมเอไซด์ NaN₃', eq: '2NaN₃(s) → 2Na(s) + 3N₂(g)', M: 65.01, ratio: 1.5, gas: 'N₂', cost: 4,
             speed: 'เร็วมาก (ระดับมิลลิวินาที)', note: 'NaN₃ เป็นพิษ และได้โลหะโซเดียมที่ทำปฏิกิริยารุนแรงกับน้ำ ต้องมีสารอื่นกำจัด' },
    nahco3:{ name: 'โซเดียมไฮโดรเจนคาร์บอเนต NaHCO₃ (ให้ความร้อน)', eq: '2NaHCO₃(s) → Na₂CO₃(s) + H₂O(l) + CO₂(g)', M: 84.01, ratio: 0.5, gas: 'CO₂', cost: 1,
             speed: 'ช้า ต้องให้ความร้อนต่อเนื่อง', note: 'ปลอดภัย หาง่าย แต่ต้องใช้มวลมากและต้องมีแหล่งความร้อน' },
    caco3: { name: 'แคลเซียมคาร์บอเนต CaCO₃ + กรด HCl (มากเกินพอ)', eq: 'CaCO₃(s) + 2HCl(aq) → CaCl₂(aq) + H₂O(l) + CO₂(g)', M: 100.09, ratio: 1, gas: 'CO₂', cost: 1.5,
             speed: 'ปานกลาง', note: 'ต้องเก็บกรดเป็นของเหลวไว้ในรถ กัดกร่อนและรั่วได้' },
    ar:    { name: 'แก๊สอาร์กอนอัดในถัง Ar', eq: 'Ar(g, ความดันสูง) → Ar(g, ในถุงลม)', M: 39.95, ratio: 1, gas: 'Ar', cost: 6,
             speed: 'เร็วมาก', note: 'ไม่มีปฏิกิริยาเคมี แก๊สเฉื่อย แต่ถังต้องทนความดันสูงและมีน้ำหนักมาก' }
  };
  function bagVolume(src, mass, tC) {
    var s = SOURCES[src]; if (!s || !(mass > 0)) return 0;
    return (mass / s.M) * s.ratio * GAS_R * (tC + 273.15) / BAG_P;
  }
  function massFor(src, V, tC) { var s = SOURCES[src]; return V * BAG_P / (GAS_R * (tC + 273.15)) / s.ratio * s.M; }
  var LEVELS = [
    { id: 1, title: 'ถุงลมคนขับ', V: 60, temps: [25], lo: 0.95, hi: 1.05, budget: null,
      brief: 'ทำให้ถุงลมขนาด 60 L พองพอดีที่อุณหภูมิ 25 °C (ยอมให้คลาดเคลื่อนได้ไม่เกินร้อยละ 5)' },
    { id: 2, title: 'ถุงลมผู้โดยสาร งบจำกัด', V: 120, temps: [25], lo: 0.95, hi: 1.05, budget: 950,
      brief: 'ถุงลมขนาด 120 L ที่ 25 °C ต้นทุนสารไม่เกิน 950 เหรียญ' },
    { id: 3, title: 'หน้าหนาวและหน้าร้อน', V: 60, temps: [5, 40], lo: 0.90, hi: 1.10, budget: null,
      brief: 'ถุงลม 60 L ต้องใช้ได้ทั้งวันที่อากาศ 5 °C และ 40 °C ด้วยสารปริมาณเดียวกัน (ยอมให้คลาดเคลื่อนได้ไม่เกินร้อยละ 10)' },
    { id: 4, title: 'ภารกิจออกแบบ', V: 60, temps: [5, 40], lo: 0.90, hi: 1.10, budget: null, design: true,
      brief: 'เสนอแบบถุงลม 2 แบบที่ใช้แหล่งแก๊สต่างกัน แล้วโต้แย้งว่าแบบใดเหมาะกับรถยนต์จริงมากกว่า' }
  ];
  function testBag(levelId, src, mass) {
    var L = LEVELS.filter(function (l) { return l.id === levelId; })[0], s = SOURCES[src];
    var runs = L.temps.map(function (t) {
      var V = bagVolume(src, mass, t), r = V / L.V;
      return { t: t, V: V, ratio: r, state: r < L.lo ? 'low' : (r > L.hi ? 'high' : 'ok') };
    });
    var cost = mass * s.cost;
    var overBudget = L.budget != null && cost > L.budget;
    var ok = runs.every(function (x) { return x.state === 'ok'; }) && !overBudget;
    return { ok: ok, runs: runs, cost: cost, overBudget: overBudget };
  }

  function csv(rows) {
    return '﻿' + rows.map(function (r) {
      return r.map(function (c) { c = c == null ? '' : String(c); return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(',');
    }).join('\n');
  }
  function download(name, text) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
  }

  R.scoreIdeas = scoreIdeas; R.norm = norm;
  R.SOURCES = SOURCES; R.LEVELS = LEVELS; R.bagVolume = bagVolume; R.massFor = massFor; R.testBag = testBag;
  R.csv = csv; R.download = download;

  if (typeof module !== 'undefined' && module.exports) module.exports = R; else root.PKR = R;
})(typeof window !== 'undefined' ? window : globalThis);
