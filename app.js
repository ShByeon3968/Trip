/* 후쿠오카 도보 여행 · 앱 동작
   데이터는 trip-data.js(일정·장소)와 photos.js(사진 출처)에서 읽어요. */
'use strict';
(function () {
const {AREA, SCAT, FCAT, PLACES, DAYS} = window.TRIP;
const IMG = window.PHOTOS || {};
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const by = Object.fromEntries(PLACES.map(p => [p.id, p]));
const BASE = new Set(['hotel', 'port']);
const gm = q => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
const dir = (p, mode) => 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(p.q) + '&travelmode=' + (mode || (p.id === 'port' ? 'driving' : 'walking'));
const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l8 19-8-4-8 4z"/></svg>';
const dirBtns = p => `<a class="btn go" href="${esc(dir(p))}">${ARROW}${p.id === 'port' ? '택시 길찾기' : '여기로 길찾기'}</a>${p.id === 'port' ? '' : `<a class="btn ghost" href="${esc(dir(p, 'transit'))}">대중교통 ↗</a>`}`;
const josa = (w, a, b) => { const c = String(w).charCodeAt(String(w).length - 1); return w + (c >= 0xAC00 && c <= 0xD7A3 ? ((c - 0xAC00) % 28 ? a : b) : a + '(' + b + ')') };
const catOf = p => p.k === 'food' ? FCAT[p.c] : SCAT[p.c];
let toastT = 0;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true }, 2600) }
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v) } catch (_) { return d } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch (_) {} },
  del(k) { try { localStorage.removeItem(k) } catch (_) {} }
};

/* ---------- 일정 상태: 기본값(trip-data.js) + 이 기기에서 고친 것 ---------- */
const KEY_PLAN = 'fk27-plan-v2', KEY_PICKS = 'fk27-picks';
const DEF = Object.fromEntries(DAYS.map(d => [d.id, d.items]));
function clean(days) {
  const out = {};
  for (const d of DAYS) {
    const arr = Array.isArray(days && days[d.id]) ? days[d.id] : DEF[d.id];
    out[d.id] = arr.filter(it => it && by[it.id]).map(it => {
      const o = {t: String(it.t || ''), id: it.id, m: it.m === 't' ? 't' : 'w'};
      if (it.ti) o.ti = String(it.ti); if (it.no) o.no = String(it.no); return o;
    });
  }
  return out;
}
const DEFC = clean(DEF), DEFS = JSON.stringify(DEFC);
let plan = (() => { const s = store.get(KEY_PLAN, null); return s && s.v === 2 ? clean(s.days) : clean(DEF) })();
const edited = () => JSON.stringify(plan) !== DEFS;
function commit() { if (edited()) store.set(KEY_PLAN, {v: 2, days: plan}); else store.del(KEY_PLAN); renderAll() }

/* 공유 링크: ?p=<일정 요약> */
const b64e = s => { const b = new TextEncoder().encode(s); let t = ''; b.forEach(x => t += String.fromCharCode(x)); return btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') };
const b64d = s => { const t = atob(s.replace(/-/g, '+').replace(/_/g, '/')); return new TextDecoder().decode(Uint8Array.from(t, c => c.charCodeAt(0))) };
const encodePlan = () => b64e(JSON.stringify({v: 2, d: DAYS.map(d => plan[d.id].map(it => [it.id, it.t, it.m === 't' ? 1 : 0]))}));
function decodePlan(code) {
  const o = JSON.parse(b64d(code)); if (!o || o.v !== 2 || !Array.isArray(o.d)) throw new Error('bad');
  const days = {};
  DAYS.forEach((d, i) => {
    days[d.id] = (o.d[i] || []).filter(a => Array.isArray(a) && by[a[0]]).map(a => {
      const ref = DEF[d.id].find(x => x.id === a[0] && x.t === a[1]) || DEF[d.id].find(x => x.id === a[0]);
      return {t: String(a[1] || ''), id: a[0], m: a[2] ? 't' : 'w', ti: ref && ref.ti, no: ref && ref.no};
    });
  });
  return clean(days);
}
let pending = null;
try { const q = new URLSearchParams(location.search).get('p'); if (q) pending = decodePlan(q) } catch (_) { pending = null }
const dropQuery = () => { try { history.replaceState(null, '', location.pathname + location.hash) } catch (_) {} };
if (!pending && location.search) dropQuery();
async function sharePlan() {
  const url = location.origin + location.pathname + '?p=' + encodePlan() + '#plan';
  const data = {title: '후쿠오카 여행 일정(고친 버전)', text: '고친 여행 일정이에요. 열고 "적용"을 눌러 주세요.', url};
  if (navigator.share) { try { await navigator.share(data); return } catch (e) { if (e && e.name === 'AbortError') return } }
  try { await navigator.clipboard.writeText(url); toast('링크를 복사했어요. 카톡에 붙여 넣으세요'); return } catch (_) {}
  const bar = $('#planBar'); bar.insertAdjacentHTML('beforeend', `<div class="card"><p class="small">아래 링크를 길게 눌러 복사하세요.</p><input type="text" readonly value="${esc(url)}" style="width:100%;min-height:44px;font-size:14px" onfocus="this.select()"></div>`);
}

/* ---------- 동선 계산 ---------- */
const dist = (a, b) => Math.hypot((a.lng - b.lng) * 92700, (a.lat - b.lat) * 111000);
const dayOf = id => DAYS.find(d => d.id === id);
function dayKm(id) { const it = plan[id]; let m = 0; for (let i = 1; i < it.length; i++) if (it[i].m === 'w' && it[i].id !== it[i - 1].id) m += dist(by[it[i - 1].id], by[it[i].id]); return Math.round(m * 1.25 / 500) / 2 }
const stopsOf = id => [...new Set(plan[id].map(x => x.id).filter(x => !BASE.has(x) && by[x].k !== 'stn'))];
function planOf(pid) { const r = []; for (const d of DAYS) plan[d.id].forEach(it => { if (it.id === pid) r.push(d.lab + (it.t ? ' ' + it.t : '')) }); return r }

/* ---------- 사진 ---------- */
const fig = (key, cap) => { const m = IMG[key]; if (!m) return ''; return `<figure class="ph">${m.ex ? '<span class="exb">메뉴 예시</span>' : ''}<img src="${esc(m.src)}" alt="${esc(cap || '')}${m.ex ? ' 메뉴 예시' : ''}" loading="lazy" decoding="async"><figcaption>${m.ex ? '메뉴 예시 사진(이 가게 사진 아님) · ' : ''}<a href="${esc(m.page)}">${esc(m.by)}</a>, ${esc(m.lic)}</figcaption></figure>` };
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17.2l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>';
let picks = new Set(store.get(KEY_PICKS, []));
const star = id => `<button type="button" class="star" data-pick="${id}" aria-pressed="${picks.has(id)}" aria-label="찜하기">${STAR}</button>`;
function togglePick(id) { picks.has(id) ? picks.delete(id) : picks.add(id); store.set(KEY_PICKS, [...picks]); $$(`[data-pick="${id}"]`).forEach(b => b.setAttribute('aria-pressed', picks.has(id))); for (const k in F) if (F[k].pick) renderList(k) }

/* ---------- 일정 탭 ---------- */
const editing = new Set();
function renderBar() {
  const b = $('#planBar');
  if (pending) { b.innerHTML = `<div class="card bar"><p>공유받은 일정이 있어요. 이 휴대폰에 적용할까요?</p><div class="acts"><button type="button" class="btn go" data-act="apply">적용</button><button type="button" class="btn ghost" data-act="ignore">무시</button></div></div>`; return }
  b.innerHTML = edited() ? `<div class="card bar"><p>이 휴대폰에서 고친 일정이에요.</p><div class="acts"><button type="button" class="btn go" data-act="share">고친 일정 보내기</button><button type="button" class="btn ghost warn" data-act="reset">원래대로</button></div></div>` : '';
}
function addOptions() {
  const g = (label, list) => `<optgroup label="${label}">${list.map(p => `<option value="${p.id}">${esc(p.n)}</option>`).join('')}</optgroup>`;
  const s = (a, b) => a.n.localeCompare(b.n, 'ko');
  return `<option value="">+ 장소 추가…</option>${g('명소', PLACES.filter(p => p.k === 'sight').sort(s))}${g('맛집', PLACES.filter(p => p.k === 'food').sort(s))}${g('숙소·항구·역', PLACES.filter(p => p.k === 'base' || p.k === 'stn'))}`;
}
function renderDays() {
  $('#days').innerHTML = DAYS.map(d => {
    const items = plan[d.id], km = dayKm(d.id), ed = editing.has(d.id);
    const head = `<div class="dayhead"><span class="date" style="background:${d.col}">${d.date}</span><div><h2>${esc(d.title)}</h2><p>${esc(d.sub)}${km ? ` · 도보 약 ${km}km` : ''}</p></div><button type="button" class="btn ${ed ? 'go' : 'ghost'}" data-edit="${d.id}">${ed ? '완료' : '편집'}</button></div>`;
    const strip = stopsOf(d.id).map(id => { const p = by[id], m = p.ph && IMG[p.ph]; return `<div class="si">${m ? `<img src="${esc(m.src)}" alt="${esc(p.n)}${m.ex ? ' 메뉴 예시' : ''}" loading="lazy" decoding="async">` : `<span class="tile" style="background:${d.col}">${esc(p.s || p.n)}</span>`}<b>${esc(p.n)}${m && m.ex ? ' <small>메뉴 예시</small>' : ''}</b><a href="${esc(dir(p))}">여기로 길찾기 ↗</a></div>` }).join('');
    let body;
    if (ed) {
      body = `<ol class="ed">${items.map((it, i) => { const p = by[it.id]; return `<li><div class="mv"><button type="button" data-mv="${d.id}:${i}:-1" aria-label="위로" ${i ? '' : 'disabled'}>↑</button><button type="button" data-mv="${d.id}:${i}:1" aria-label="아래로" ${i < items.length - 1 ? '' : 'disabled'}>↓</button></div><div class="bd"><b>${esc(it.ti || p.n)}</b><div class="row"><input type="text" value="${esc(it.t)}" data-time="${d.id}:${i}" aria-label="시간" placeholder="시간"> ${i ? `<span class="seg" role="group" aria-label="오는 방법"><button type="button" data-mode="${d.id}:${i}:w" aria-pressed="${it.m === 'w'}">도보</button><button type="button" data-mode="${d.id}:${i}:t" aria-pressed="${it.m === 't'}">교통</button></span>` : ''}</div></div><button type="button" class="rm" data-rm="${d.id}:${i}" aria-label="${esc(p.n)} 빼기">✕</button></li>` }).join('')}</ol><div class="addrow"><select data-addsel="${d.id}" aria-label="장소 추가">${addOptions()}</select></div><p class="muted small">순서를 바꾸면 지도 동선이 바로 바뀌어요. 도보는 실선, 교통은 점선으로 그려져요.</p>`;
    } else {
      body = `<ol class="tl">${items.map((it, i) => { const p = by[it.id], note = it.no || (it.ti ? '' : p.note) || ''; const mo = i && it.id !== items[i - 1].id ? `<span class="mo">${it.m === 't' ? '교통' : '도보'}</span>` : ''; return `<li><span class="tm">${esc(it.t)}</span><div>${it.ti ? `<strong>${esc(it.ti)}</strong>${mo}<p><button type="button" class="pl" data-pin="${p.id}">${esc(p.n)}</button>${note ? ' · ' + esc(note) : ''}</p>` : `<strong><button type="button" class="pl" data-pin="${p.id}">${esc(p.n)}</button></strong>${mo}${note ? `<p>${esc(note)}</p>` : ''}`}</div></li>` }).join('')}</ol>`;
    }
    return `<article class="card" id="p-${d.id}">${head}${strip && !ed ? `<div class="strip" aria-label="이날 들르는 곳">${strip}</div>` : ''}${body}<div class="acts"><button type="button" class="btn" data-goday="${d.id}">지도에서 동선 보기</button></div>${d.aside ? `<p class="aside">${esc(d.aside)}</p>` : ''}</article>`;
  }).join('');
}
function addToDay(dayId, pid) {
  const arr = plan[dayId], last = arr[arr.length - 1];
  const at = arr.length > 1 && last && BASE.has(last.id) ? arr.length - 1 : arr.length, prev = arr[at - 1];
  const it = {t: '', id: pid, m: prev && dist(by[prev.id], by[pid]) > 1800 ? 't' : 'w'};
  arr.splice(at, 0, it);
  commit();
}
$('#days').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.edit) { const id = b.dataset.edit; editing.has(id) ? editing.delete(id) : editing.add(id); renderDays(); document.getElementById('p-' + id).scrollIntoView({block: 'nearest'}); return }
  if (b.dataset.mv) { const [d, i, s] = b.dataset.mv.split(':'), a = plan[d], j = +i + +s; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; commit(); const f = $(`[data-mv="${d}:${j}:${s}"]`) || $(`[data-mv="${d}:${j}:${-s}"]`); f && f.focus(); return }
  if (b.dataset.rm) { const [d, i] = b.dataset.rm.split(':'); plan[d].splice(+i, 1); commit(); return }
  if (b.dataset.mode) { const [d, i, m] = b.dataset.mode.split(':'); plan[d][+i].m = m; commit(); return }
});
$('#days').addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.time) { const [d, i] = t.dataset.time.split(':'); plan[d][+i].t = t.value.trim(); commit(); return }
  if (t.dataset.addsel && t.value) { const d = t.dataset.addsel, id = t.value; addToDay(d, id); toast(`${josa(by[id].n, '을', '를')} 넣었어요. ↑↓로 순서를 맞춰 주세요`) }
});
$('#planBar').addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act;
  if (a === 'apply') { plan = pending; pending = null; dropQuery(); commit(); toast('공유받은 일정을 적용했어요') }
  else if (a === 'ignore') { pending = null; dropQuery(); renderBar() }
  else if (a === 'share') sharePlan();
  else if (a === 'reset') { if (window.confirm('이 휴대폰에서 고친 내용을 지우고 원래 일정으로 돌릴까요?')) { plan = clean(DEF); editing.clear(); commit(); toast('원래 일정으로 돌렸어요') } }
});

/* ---------- 일정에 넣기(시트) ---------- */
let addPid = null;
function openAdd(pid) {
  addPid = pid; const p = by[pid];
  $('#addSub').textContent = p.n + ' · 그날 마지막 숙소 복귀 앞에 들어가요';
  $('#addDays').innerHTML = DAYS.map(d => `<button type="button" data-addday="${d.id}"><span class="sw" style="background:${d.col}"></span>${d.lab}</button>`).join('');
  $('#addSheet').hidden = false; $('#addDays button').focus();
}
const closeAdd = () => { $('#addSheet').hidden = true; addPid = null };
$('#addSheet').addEventListener('click', e => {
  if (e.target === e.currentTarget || e.target.closest('[data-close-sheet]')) return closeAdd();
  const b = e.target.closest('[data-addday]'); if (!b || !addPid) return;
  const d = dayOf(b.dataset.addday), n = by[addPid].n; addToDay(d.id, addPid); closeAdd(); toast(`${d.lab} 일정에 ${josa(n, '을', '를')} 넣었어요`);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#addSheet').hidden) closeAdd() });

/* ---------- 지도 ---------- */
const svg = $('#svg'), st = {day: 'all', food: true, sight: true, sel: null, vb: null};
const L0 = 130.345, A1 = 33.608, KX = 8330, KY = 10000;
const X = p => (p.lng - L0) * KX, Y = p => (A1 - p.lat) * KY, pt = ([la, ln]) => [(ln - L0) * KX, (A1 - la) * KY];
const SEA = [[33.65,130.28],[33.5975,130.28],[33.5975,130.3480],[33.5968,130.3560],[33.5990,130.3600],[33.5990,130.3655],[33.5968,130.3700],[33.5962,130.372],[33.5972,130.380],[33.5978,130.388],[33.5992,130.395],[33.6008,130.4005],[33.6035,130.4005],[33.6075,130.4020],[33.6075,130.4068],[33.6030,130.4078],[33.6025,130.4120],[33.6045,130.4180],[33.6045,130.50],[33.65,130.50]];
const PARK = [[33.5915,130.3735],[33.5915,130.3800],[33.5882,130.3815],[33.5872,130.3880],[33.5815,130.3880],[33.5810,130.3790],[33.5822,130.3735]];
const TPARK = [[33.5926,130.4024],[33.5926,130.4040],[33.5906,130.4040],[33.5906,130.4024]];
const NAKA = [[33.570,130.4065],[33.578,130.4060],[33.5830,130.4045],[33.5870,130.4040],[33.5900,130.4043],[33.5930,130.4042],[33.5955,130.4033],[33.5985,130.4022],[33.6012,130.4008]];
const HKG = [[33.5872,130.4042],[33.5885,130.4068],[33.5905,130.4080],[33.5930,130.4072],[33.5950,130.4062],[33.5968,130.4050],[33.5985,130.4030]];
const SUB = [[33.5920,130.3683],[33.5918,130.3779],[33.5893,130.3878,'아카사카역'],[33.5911,130.3990,'텐진역'],[33.5942,130.4057,'나카스카와바타역'],[33.5946,130.4144],[33.5897,130.4207]];
const AREAS = [[33.6040,130.386,'하카타만'],[33.5900,130.3570,'모모치'],[33.5932,130.3968,'텐진'],[33.5862,130.3915,'다이묘'],[33.5838,130.3985,'이마이즈미'],[33.5808,130.4000,'야쿠인'],[33.5925,130.4058,'나카스'],[33.5872,130.4005,'하루요시']];
const path = (a, close) => 'M' + a.map(p => pt(p).map(n => n.toFixed(1)).join(' ')).join('L') + (close ? 'Z' : '');
const ids = () => st.day === 'all' ? [...new Set(DAYS.flatMap(d => plan[d.id].map(x => x.id)))] : plan[st.day].map(x => x.id);
function fit(list, minW) {
  const r = svg.getBoundingClientRect(); if (!r.width || !r.height || !list.length) return false;
  const ps = list.map(i => by[i]), xs = ps.map(X), ys = ps.map(Y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  let w = Math.max((x1 - x0) * 1.35, minW || 70), h = Math.max((y1 - y0) * 1.35, (minW || 70) * .6); const a = r.width / r.height;
  if (w / h < a) w = h * a; else h = w / a; st.vb = {x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - h / 2, w, h}; return true;
}
let raf = 0; const sched = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw() }) };
function draw() {
  const r = svg.getBoundingClientRect(); if (!r.width || !r.height) return;
  if (!st.vb && !fit(ids())) return;
  const v = st.vb; v.h = v.w * r.height / r.width; const s = r.width / v.w, u = 1 / s;
  svg.setAttribute('viewBox', `${v.x.toFixed(2)} ${v.y.toFixed(2)} ${v.w.toFixed(2)} ${v.h.toFixed(2)}`);
  let o = `<rect class="land" x="-800" y="-600" width="2200" height="1500"/><path class="park" d="${path(PARK, 1)}"/><path class="park" d="${path(TPARK, 1)}"/><ellipse class="pond" cx="${(130.3768 - L0) * KX}" cy="${(A1 - 33.5868) * KY}" rx="18" ry="40"/><path class="river" stroke-width="6" d="${path(NAKA)}"/><path class="river" stroke-width="5" d="${path(HKG)}"/><path class="sea" d="${path(SEA, 1)}"/><path class="sub" vector-effect="non-scaling-stroke" stroke-width="3" stroke-dasharray="${8 * u} ${4 * u}" d="${path(SUB)}"/>`;
  const labs = [], boxes = [];
  SUB.forEach(q => { const [x, y] = pt(q); o += `<circle cx="${x}" cy="${y}" r="${3 * u}" class="stn" stroke-width="${1.5 * u}"/>`; if (q[2]) labs.push({x, y, t: q[2], p: 6, r: 4 * u}) });
  const days = st.day === 'all' ? DAYS : DAYS.filter(d => d.id === st.day), act = new Set(days.flatMap(d => plan[d.id].map(x => x.id)));
  for (const d of days) {
    const it = plan[d.id];
    for (let i = 1; i < it.length; i++) {
      if (it[i].id === it[i - 1].id) continue;
      const a = by[it[i - 1].id], b = by[it[i].id], ln = `x1="${X(a)}" y1="${Y(a)}" x2="${X(b)}" y2="${Y(b)}"`;
      o += `<line ${ln} stroke="var(--card)" stroke-width="7" vector-effect="non-scaling-stroke" stroke-linecap="round"/><line ${ln} stroke="${d.col}" stroke-width="4" vector-effect="non-scaling-stroke" stroke-linecap="round" ${it[i].m === 't' ? `stroke-dasharray="${7 * u} ${6 * u}"` : ''} opacity="${st.day === 'all' ? .85 : 1}"/>`;
    }
  }
  for (const p of PLACES) {
    if (act.has(p.id)) continue;
    const isF = p.k === 'food', isS = p.k === 'sight';
    if (!((isF && st.food) || (isS && st.sight))) continue;
    const x = X(p), y = Y(p);
    o += `<g data-id="${p.id}"><circle class="hit" cx="${x}" cy="${y}" r="${15 * u}"/><circle class="${isF ? 'fp' : 'sp'}" cx="${x}" cy="${y}" r="${(isF ? 5.5 : 6) * u}" stroke-width="${1.3 * u}"/></g>`;
    boxes.push([x - 6 * u, y - 6 * u, x + 6 * u, y + 6 * u]); labs.push({x, y, t: p.s || p.n, p: st.sel === p.id ? 0 : (isS ? 7 : 8), r: 6 * u});
  }
  const bseen = new Set();
  for (const d of days) {
    let n = 0; const seen = new Set();
    for (const {id} of plan[d.id]) {
      if (seen.has(id)) continue; seen.add(id); const p = by[id], x = X(p), y = Y(p);
      if (BASE.has(id)) {
        if (bseen.has(id)) continue; bseen.add(id);
        o += `<g data-id="${id}"><circle class="hit" cx="${x}" cy="${y}" r="${16 * u}"/><rect class="base" x="${x - 7 * u}" y="${y - 7 * u}" width="${14 * u}" height="${14 * u}" rx="${3 * u}" stroke-width="${1.5 * u}"/></g>`;
        boxes.push([x - 8 * u, y - 8 * u, x + 8 * u, y + 8 * u]); labs.push({x, y, t: p.s || p.n, p: st.sel === id ? 0 : 2, r: 8 * u, b: 1});
      } else {
        n++;
        o += `<g data-id="${id}"><circle class="hit" cx="${x}" cy="${y}" r="${16 * u}"/><circle cx="${x}" cy="${y}" r="${9 * u}" fill="${d.col}" stroke="#fff" stroke-width="${1.6 * u}"/><text x="${x}" y="${y + 3.6 * u}" text-anchor="middle" font-size="${10.5 * u}" font-weight="800" fill="#fff">${n}</text></g>`;
        boxes.push([x - 9 * u, y - 9 * u, x + 9 * u, y + 9 * u]); labs.push({x, y, t: p.s || p.n, p: st.sel === id ? 0 : (st.day === 'all' ? 5 : 3), r: 10 * u, b: 1});
      }
    }
  }
  if (st.sel) { const p = by[st.sel]; o += `<circle class="ring" cx="${X(p)}" cy="${Y(p)}" r="${15 * u}" stroke-width="${3 * u}"/>` }
  AREAS.forEach(a => { const [x, y] = pt(a); labs.push({x, y, t: a[2], p: 9, r: 0, area: 1}) });
  const fs = 12.5 * u, placed = boxes.slice(); labs.sort((a, b) => a.p - b.p);
  const hit = bx => placed.some(q => bx[0] < q[2] && bx[2] > q[0] && bx[1] < q[3] && bx[3] > q[1]);
  for (const l of labs) {
    const f = l.area ? fs * 1.05 : fs, w = [...l.t].reduce((s, c) => s + (c.charCodeAt(0) > 255 ? f * .98 : f * .6), 0), h = f * 1.25, g = 3 * u;
    const opts = l.area ? [[l.x - w / 2, l.y - h / 2]] : [[l.x + l.r + g, l.y - h / 2], [l.x - l.r - g - w, l.y - h / 2], [l.x - w / 2, l.y - l.r - g - h], [l.x - w / 2, l.y + l.r + g]];
    opts.some(([bx, by2], k) => {
      const b = [bx, by2, bx + w, by2 + h], out = b[0] < v.x || b[2] > v.x + v.w || b[1] < v.y || b[3] > v.y + v.h;
      if ((out || hit(b)) && !(l.p === 0 && k === opts.length - 1)) return false;
      placed.push(b); o += `<text class="lab${l.area ? ' area' : ''}${l.b ? ' b' : ''}" x="${bx}" y="${by2 + h * .8}" font-size="${f}" stroke-width="${3 * u}">${esc(l.t)}</text>`; return true;
    });
  }
  svg.innerHTML = o;
}
function zoomAt(f, px, py) { const r = svg.getBoundingClientRect(), v = st.vb; if (!v) return; const ux = v.x + px / r.width * v.w, uy = v.y + py / r.height * v.h, nw = Math.min(Math.max(v.w / f, 22), 900); v.x = ux - px / r.width * nw; v.y = uy - py / r.height * nw * r.height / r.width; v.w = nw; sched() }
const ptrs = new Map(); let moved = 0, downId = null;
svg.addEventListener('pointerdown', e => { try { svg.setPointerCapture(e.pointerId) } catch (_) {} ptrs.set(e.pointerId, {x: e.clientX, y: e.clientY}); if (ptrs.size === 1) { moved = 0; const g = e.target.closest('[data-id]'); downId = g ? g.dataset.id : null } else moved = 99 });
svg.addEventListener('pointermove', e => {
  const p = ptrs.get(e.pointerId); if (!p || !st.vb) return; const r = svg.getBoundingClientRect();
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()], d0 = Math.hypot(a.x - b.x, a.y - b.y); p.x = e.clientX; p.y = e.clientY; const [c, d] = [...ptrs.values()], d1 = Math.hypot(c.x - d.x, c.y - d.y); if (d0 > 0) zoomAt(d1 / d0, (c.x + d.x) / 2 - r.left, (c.y + d.y) / 2 - r.top); return }
  const dx = e.clientX - p.x, dy = e.clientY - p.y; moved += Math.abs(dx) + Math.abs(dy); const k = st.vb.w / r.width; st.vb.x -= dx * k; st.vb.y -= dy * k; p.x = e.clientX; p.y = e.clientY; sched();
});
const up = e => { const one = ptrs.size === 1; ptrs.delete(e.pointerId); if (one && moved < 8 && e.type === 'pointerup') select(downId) };
svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
svg.addEventListener('wheel', e => { e.preventDefault(); const r = svg.getBoundingClientRect(); zoomAt(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - r.left, e.clientY - r.top) }, {passive: false});
const zc = f => { const r = svg.getBoundingClientRect(); zoomAt(f, r.width / 2, r.height / 2) };
$('#zin').addEventListener('click', () => zc(1.5)); $('#zout').addEventListener('click', () => zc(1 / 1.5)); $('#zfit').addEventListener('click', () => { fit(ids()); sched() });
const ro = new ResizeObserver(sched); ro.observe(svg);

function select(id) { st.sel = id || null; showSel(); if (id && st.vb) { const p = by[id], v = st.vb, ry = (Y(p) - v.y) / v.h, rx = (X(p) - v.x) / v.w; if (ry > .36 || ry < .06) v.y = Y(p) - v.h * .22; if (rx < .08 || rx > .82) v.x = X(p) - v.w * .45 } sched() }
function showSel() {
  const el = $('#sel'), p = by[st.sel]; if (!p) { el.hidden = true; return } el.hidden = false;
  const m = p.ph && IMG[p.ph], c = catOf(p), pl = planOf(p.id), listable = p.k === 'food' || p.k === 'sight';
  el.innerHTML = `<button type="button" class="x" data-close aria-label="닫기">×</button>
  <div class="sh">${m ? `<img class="thumb" src="${esc(m.src)}" alt="${esc(p.n)}${m.ex ? ' 메뉴 예시' : ''}">` : ''}<div><h3>${esc(p.n)}</h3><p class="jp" lang="ja">${esc(p.jp)}</p>
  <p style="margin:6px 0 0">${p.must ? '<span class="tag must">꼭 가기</span>' : ''}${p.a ? `<span class="tag">${esc(AREA[p.a])}</span>` : ''}${c ? `<span class="tag">${esc(c[0])}</span>` : ''}${pl.map(x => `<span class="tag plan">${esc(x)}</span>`).join('')}</p></div></div>
  ${p.m ? `<p class="menu">${esc(p.m)}</p>` : ''}${p.note ? `<p class="muted small">${esc(p.note)}</p>` : ''}
  <div class="acts">${dirBtns(p)}<a class="btn ghost" href="${esc(gm(p.q))}">구글 지도 ↗</a>${listable ? `<button type="button" class="btn ghost" data-add="${p.id}">일정에 넣기</button>${star(p.id)}` : ''}</div>
  ${m ? `<p class="cr">${m.ex ? '메뉴 예시 사진(이 가게 사진 아님) · ' : ''}사진 <a href="${esc(m.page)}">${esc(m.by)}</a>, ${esc(m.lic)}</p>` : ''}`;
  el.scrollTop = 0;
}
$('#sel').addEventListener('click', e => { if (e.target.closest('[data-close]')) select(null) });
function dayUI() {
  $('#dayChips').innerHTML = [['all', '전체', '']].concat(DAYS.map(d => [d.id, d.lab, d.col])).map(([id, l, c]) => `<button type="button" class="chip" data-day="${id}" aria-pressed="${st.day === id}">${c ? `<span class="sw" style="background:${c}"></span>` : ''}${l}</button>`).join('')
    + `<button type="button" class="chip" data-pins="sight" aria-pressed="${st.sight}"><span class="sw" style="background:var(--sight)"></span>명소 핀</button><button type="button" class="chip" data-pins="food" aria-pressed="${st.food}"><span class="sw" style="background:var(--gold)"></span>맛집 핀</button>`;
  $('#legend').innerHTML = DAYS.map(d => { const km = dayKm(d.id), names = plan[d.id].filter((x, i) => i && x.id !== 'hotel' && x.id !== plan[d.id][i - 1].id).map(x => by[x.id].s || by[x.id].n); return `<button type="button" class="lg" data-day="${d.id}" aria-pressed="${st.day === d.id}"><span class="sw" style="background:${d.col};width:14px;height:14px"></span><span><b>${d.lab} · ${esc(d.title)}</b><small>${esc(names.join(' → ') || '숙소 출발')}</small></span><span class="km">${km ? `도보 약 ${km}km` : '택시'}</span></button>` }).join('');
}
function setDay(id) { st.day = id; st.sel = null; showSel(); dayUI(); fit(ids()); sched() }
function showOnMap(id) { location.hash = 'map'; setTimeout(() => { const p = by[id], r = svg.getBoundingClientRect(), w = 110; st.vb = {x: X(p) - w / 2, y: Y(p) - w * r.height / r.width / 2, w, h: w * r.height / r.width}; select(id) }, 40) }

/* ---------- 명소·맛집 목록 ---------- */
const LIST = {
  sight: {kind: 'sight', cats: SCAT, noun: '명소', ph: '예: 타워, 야경, 신사, 쇼핑'},
  food: {kind: 'food', cats: FCAT, noun: '맛집', ph: '예: 장어, 초밥, 다이묘, 포장'}
};
const F = {sight: {q: '', a: 'all', c: 'all', near: '', pick: false}, food: {q: '', a: 'all', c: 'all', near: '', pick: false}};
for (const k in LIST) {
  const L = LIST[k], box = $(`[data-list="${k}"]`);
  box.innerHTML = `<div class="card search"><label class="lab" for="${k}-q">이름·${k === 'food' ? '메뉴' : '분류'}·동네로 ${L.noun} 찾기</label><input id="${k}-q" type="search" placeholder="${L.ph}" autocomplete="off" enterkeyhint="search">
  <button type="button" class="fbtn" aria-expanded="false" aria-controls="${k}-filters"><span>필터</span><span class="fsum muted">전체</span></button>
  <div class="filters" id="${k}-filters"><div class="frow"><span class="flab">동네</span><div class="chips" data-f="a" role="group" aria-label="동네"></div></div><div class="frow"><span class="flab">종류</span><div class="chips" data-f="c" role="group" aria-label="종류"></div></div><div class="frow"><span class="flab">가까운 순</span><div class="chips" data-f="near" role="group" aria-label="어느 날 동선에서 가까운 순"></div></div><label class="tog"><input type="checkbox" data-f="pick"> 찜한 곳만 보기</label></div></div>
  <p class="muted small" data-count aria-live="polite"></p><div class="flist" data-items></div>`;
  box.querySelector('input[type=search]').addEventListener('input', e => { F[k].q = e.target.value; renderList(k) });
  box.querySelector('[data-f=pick]').addEventListener('change', e => { F[k].pick = e.target.checked; renderList(k) });
  box.querySelector('.fbtn').addEventListener('click', e => { const b = e.currentTarget, o = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', o); box.querySelector('.filters').classList.toggle('open', o) });
  box.addEventListener('click', e => { const c = e.target.closest('.chip[data-v]'); if (!c) return; F[k][c.dataset.k] = c.dataset.v; renderList(k) });
}
const norm = s => String(s).toLowerCase().replace(/[\s·,()?']/g, '');
function renderList(k) {
  const L = LIST[k], f = F[k], box = $(`[data-list="${k}"]`), all = PLACES.filter(p => p.k === L.kind);
  const areas = Object.keys(AREA).filter(a => all.some(p => p.a === a));
  const chip = (key, v, l) => `<button type="button" class="chip" data-k="${key}" data-v="${v}" aria-pressed="${f[key] === v}">${l}</button>`;
  box.querySelector('[data-f=a]').innerHTML = chip('a', 'all', '전체') + areas.map(a => chip('a', a, AREA[a])).join('');
  box.querySelector('[data-f=c]').innerHTML = chip('c', 'all', '전체') + Object.entries(L.cats).map(([c, v]) => chip('c', c, v[0])).join('');
  box.querySelector('[data-f=near]').innerHTML = chip('near', '', '기본') + DAYS.filter(d => d.id !== 'd17').map(d => chip('near', d.id, d.lab + ' 동선')).join('');
  const qs = f.q.trim().split(/\s+/).filter(Boolean).map(norm);
  let list = all.filter(p => (f.a === 'all' || p.a === f.a) && (f.c === 'all' || p.c === f.c) && (!f.pick || picks.has(p.id)));
  if (qs.length) list = list.filter(p => { const h = norm([p.n, p.full, p.jp, p.m, p.note, p.tag, AREA[p.a], L.cats[p.c] && L.cats[p.c].join(' '), planOf(p.id).join(' ')].join(' ')); return qs.every(q => h.includes(q)) });
  const near = {};
  if (f.near) { const stops = [...new Set(plan[f.near].map(x => x.id))].filter(x => x !== 'port'); for (const p of list) { let best = null; for (const id of stops) { const m = dist(p, by[id]); if (!best || m < best.m) best = {m, id} } near[p.id] = best } list.sort((a, b) => near[a.id].m - near[b.id].m) }
  else { const ord = Object.keys(AREA); list.sort((a, b) => (b.must ? 1 : 0) - (a.must ? 1 : 0) || ord.indexOf(a.a) - ord.indexOf(b.a) || (planOf(b.id).length ? 1 : 0) - (planOf(a.id).length ? 1 : 0)) }
  const sm = [f.a !== 'all' && AREA[f.a], f.c !== 'all' && L.cats[f.c][0], f.near && dayOf(f.near).lab + ' 가까운 순', f.pick && '찜'].filter(Boolean);
  box.querySelector('.fsum').textContent = sm.join(' · ') || '전체';
  box.querySelector('[data-count]').textContent = `${list.length}곳${f.near ? ' · 지도상 거리로 잡은 대략적인 도보 시간' : ''}`;
  box.querySelector('[data-items]').innerHTML = list.length ? list.map(p => {
    const nb = near[p.id]; let nt = '';
    if (nb) { const w = nb.m * 1.25, nm = nb.id === 'hotel' ? '숙소' : (by[nb.id].s || by[nb.id].n); nt = nb.id === p.id || nb.m < 40 ? '이날 일정에 들어 있어요' : w > 2500 ? `${esc(nm)}에서 약 ${(w / 1000).toFixed(1)}km · 지하철·버스 권장` : `${esc(nm)}에서 도보 약 ${Math.max(1, Math.round(w / 75))}분` }
    const c = L.cats[p.c], hp = p.ph && IMG[p.ph];
    return `<article class="card fc${hp ? ' hp' : ''}" id="f-${p.id}">${hp ? fig(p.ph, p.n) : ''}<div class="fh"><div><h3>${esc(p.n)}</h3><p class="jp" lang="ja">${esc(p.jp)}</p></div>${star(p.id)}</div>
    <p style="margin-top:8px">${p.must ? '<span class="tag must">꼭 가기</span>' : ''}<span class="tag">${esc(AREA[p.a])}</span>${c ? `<span class="tag">${esc(c[0])}</span>` : ''}${p.tag ? `<span class="tag">${esc(p.tag)}</span>` : ''}${planOf(p.id).map(x => `<span class="tag plan">${esc(x)}</span>`).join('')}</p>
    ${p.m ? `<p class="menu">${esc(p.m)}</p>` : ''}${p.note ? `<p class="muted small">${esc(p.note)}</p>` : ''}${nt ? `<p class="near">${nt}</p>` : ''}
    <div class="acts">${dirBtns(p)}<button type="button" class="btn ghost" data-map="${p.id}">지도 핀</button><button type="button" class="btn ghost" data-add="${p.id}">일정에 넣기</button><a class="btn ghost" href="${esc(gm(p.q))}">구글 지도 ↗</a>${p.src ? `<a class="btn ghost" href="${esc(p.src)}">출처 ↗</a>` : ''}</div></article>`;
  }).join('') : `<p class="empty card">조건에 맞는 곳이 없어요. 검색어나 필터를 줄여 보세요.</p>`;
}

/* ---------- 공통 클릭 ---------- */
document.addEventListener('click', e => {
  const t = e.target;
  const d = t.closest('[data-day]'); if (d) { setDay(d.dataset.day); if (d.classList.contains('lg')) $('.mapbox').scrollIntoView({block: 'center'}); return }
  const pn = t.closest('[data-pins]'); if (pn) { st[pn.dataset.pins] = !st[pn.dataset.pins]; dayUI(); sched(); return }
  const g = t.closest('[data-goday]'); if (g) { location.hash = 'map'; setTimeout(() => setDay(g.dataset.goday), 30); return }
  const m = t.closest('[data-map]'); if (m) { showOnMap(m.dataset.map); return }
  const pin = t.closest('[data-pin]'); if (pin) { showOnMap(pin.dataset.pin); return }
  const a = t.closest('[data-add]'); if (a) { openAdd(a.dataset.add); return }
  const sp = t.closest('[data-pick]'); if (sp) { togglePick(sp.dataset.pick); return }
});

/* ---------- 준비 탭 ---------- */
$('#hotelActs').innerHTML = dirBtns(by.hotel) + `<a class="btn ghost" href="https://stay-f.jp/information/">숙소 공식 안내 ↗</a>`;
if (IMG.ferry) $('#ferryph').innerHTML = fig('ferry', '뉴 카멜리아');
$('#credits').innerHTML = Object.values(IMG).map(m => `<li><a href="${esc(m.page)}">${esc(m.title.replace(/^File:/, '').replace(/\.\w+$/, ''))}</a> · ${esc(m.by)} · ${esc(m.lic)}</li>`).join('');
function renderDump() {
  const q = s => JSON.stringify(s);
  $('#dump').value = DAYS.map(d => `// ${d.id} · ${d.lab}\nitems:[\n${plan[d.id].map(it => '  {' + ['t:' + q(it.t), 'id:' + q(it.id), it.m === 't' ? "m:'t'" : "m:'w'", it.ti ? 'ti:' + q(it.ti) : '', it.no ? 'no:' + q(it.no) : ''].filter(Boolean).join(', ') + '}').join(',\n')}\n]`).join('\n\n');
}
$('#dumpCopy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('#dump').value); toast('복사했어요') } catch (_) { $('#dump').select(); toast('길게 눌러 복사하세요') } });

/* ---------- 화면 전환·상태 ---------- */
function renderAll() { renderBar(); renderDays(); dayUI(); renderList('sight'); renderList('food'); renderDump(); if (st.sel) showSel(); sched() }
const V = ['map', 'plan', 'sights', 'food', 'info']; let first = true;
function route() {
  let h = location.hash.slice(1); if (!V.includes(h)) h = 'map';
  document.documentElement.className = document.documentElement.className.replace(/\bv-\w+/g, '') + ' v-' + h;
  $$('.view').forEach(s => s.hidden = s.id !== h);
  $$('.tabs a').forEach(a => { if (a.dataset.v === h) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current') });
  if (!first) window.scrollTo(0, 0); first = false; if (h === 'map') sched();
}
window.addEventListener('hashchange', route);
const net = () => { const on = navigator.onLine, el = $('#net'); el.dataset.on = on; el.textContent = on ? '온라인 · 한 번 열면 인터넷 없이도 동작해요' : '오프라인 · 일정·지도·검색은 그대로, 구글 지도 링크만 연결 후' };
window.addEventListener('online', net); window.addEventListener('offline', net);
renderAll(); net();
if (pending && !location.hash) location.hash = 'plan';
route();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
})();
