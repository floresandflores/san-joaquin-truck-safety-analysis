// The dashboard. Every number comes from data.js and every place name from places.js.
// Both files are written by the Python steps in src/, so nothing here is typed in by hand.
const D = window.DATA, P = window.PLACES, YEARS = [2020, 2021, 2022, 2023, 2024];
const HWY = { 5: 'I-5', 99: 'Highway 99' };
const state = { route: 'all', year: 'all', sev: 'all', measure: 'rate' };
const AXIS = { 99: [[0, 'Ripon'], [5, 'Manteca'], [18, 'Stockton'], [29.5, 'Lodi'], [38.8, 'Sacramento County']], 5: [[1, 'Near Tracy'], [16.5, 'Lathrop'], [26, 'Stockton'], [39.5, 'Highway 12'], [49.8, 'Sacramento County']] };
const $ = id => document.getElementById(id), fmt = n => Math.round(n).toLocaleString('en-US');
const make = (tag, props, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const listeners = [], MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// Crash rows: 0 highway, 1 mile segment, 2 year, 3 severity (0 fatal, 1 severe, 2 other injury, 3 damage only), 4 hour, 5 type, 6 month, 7 weekday, 8 light, 9 weather, 10 exact mile.
// Column 11 is the side of the highway: 1 northbound, 2 southbound, 0 not given.
D.crashes.forEach((c, i) => { c[11] = +P.direction[i]; });
const TEST = { all: () => true, hurt: v => v < 3, severe: v => v < 2, damage: v => v === 3 };
const isBad = c => TEST.severe(c[3]);
const TYPES = { 'Side swipe': ['Sideswipe', 'Two vehicles scrape side to side'], 'Rear end': ['Rear-end', 'One vehicle hits the one in front'], 'Hit object': ['Hit an object', 'Such as a barrier or debris'], Broadside: ['T-bone', 'Front of one hits the side of another'], Overturned: ['Rolled over'], 'Head-on': ['Head-on'], Other: ['Other'], 'Vehicle/pedestrian': ['Hit a person'] };
const LIGHT = ['Daylight', 'Sunrise or sunset', 'Dark, with street lights', 'Dark, no lights'];

// ---------- Where is it? ----------
// Turns a one-mile segment into words: its best-known cross street, its town, and what is on either side.
const townOf = (route, mile) => P.towns[route].filter(t => t[0] <= mile).at(-1)[1];
const the = name => (/River|Canal|Channel|Aqueduct/.test(name) ? 'the ' : '') + name;
const isRoad = c => c[2] !== 'river';
function near(route, mile, crashes, reach = .25) { return crashes.filter(c => c[0] === route && Math.abs(c[10] - mile) <= reach).length; }
function describe(g) {
  const all = P.crossings[g.route], a = g.seg, b = g.seg + g.len, mine = D.crashes.filter(c => c[0] === g.route && c[1] === g.seg);
  const inside = all.filter(c => c[0] >= a && c[0] < b), roads = inside.filter(isRoad);
  const south = all.filter(c => isRoad(c) && c[0] < a).at(-1)?.[1] || 'the Stanislaus County line', north = all.find(c => isRoad(c) && c[0] >= b)?.[1] || 'the Sacramento County line';
  const main = [...roads].sort((x, y) => near(g.route, y[0], mine) - near(g.route, x[0], mine))[0], town = townOf(g.route, a + .5), city = town.match(/^in (?:north )?([\w ]+)/)?.[1];
  const title = main ? main[1] + (city ? ', ' + city : '') : `${south} to ${north}`, names = inside.map(c => the(c[1]));
  const list = names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1);
  const from = all.filter(c => isRoad(c) && c[0] < a).at(-1), gap = from ? a - from[0] : 0, far = gap < .75 ? 'under a mile' : `about ${(Math.round(gap * 2) / 2)} miles`.replace('about 1 miles', 'about a mile');
  const text = `${HWY[g.route]} ${town}. ` + (list ? `This mile passes ${list}. ` : `No streets cross this mile. It starts ${far} north of ${south}. `) + `Next to the south is ${south}, and to the north, ${north}.`;
  return { title, town, inside, main, text };
}
for (const g of D.segments) g.where = describe(g);

// ---------- The numbers ----------
const CLASSES = [['#c9c9cf', 'Below average, or too few'], ['#f7b98a', 'Around average'], ['#ee7430', 'High (1.5× to 2×)'], ['#b32800', 'Very high (2× or more)']];
function compute(s = state) {
  const pass = c => (s.year === 'all' || c[2] === +s.year) && TEST[s.sev](c[3]), everyone = D.crashes.filter(pass);
  const crashes = s.route === 'all' ? everyone : everyone.filter(c => c[0] === +s.route), count = {};
  for (const c of everyone) count[c[0] + '-' + c[1]] = (count[c[0] + '-' + c[1]] || 0) + 1;
  const all = D.segments.map(g => { const miles = s.year === 'all' ? g.miles.reduce((a, b) => a + b) : g.miles[YEARS.indexOf(+s.year)], n = count[g.route + '-' + g.seg] || 0; return { ...g, n, truckMiles: miles, now: n * 1e8 / miles }; });
  // "Average" is always both highways together, so picking one highway never changes a mile's score.
  const average = everyone.length * 1e8 / all.reduce((a, g) => a + g.truckMiles, 0), enough = 5;
  for (const g of all) { g.x = average ? g.now / average : 0; g.level = g.n < enough || g.x < .75 ? 0 : g.x < 1.5 ? 1 : g.x < 2 ? 2 : 3; }
  return { crashes, average, all, segs: all.filter(g => s.route === 'all' || g.route === +s.route) };
}
const isDefault = () => state.year === 'all' && state.sev === 'all';
// Killed or badly hurt: 69 crashes over 89 miles is too few to score a mile, so those views show plain counts in one color.
const onlyCount = () => state.sev === 'severe', byRate = () => state.measure === 'rate' && !onlyCount();
const paint = g => onlyCount() ? (g.n ? '#d63a00' : CLASSES[0][0]) : CLASSES[g.level][0];
const fair = g => g.n >= 5 && !onlyCount();
const times = v => v.toFixed(1) + '×';
const KIND = { all: 'crashes involving trucks', hurt: 'crashes with an injury', severe: 'crashes that killed or badly hurt someone', damage: 'crashes with damage only' };
function ranked(r, k = 9) {      // the ranking on the overview, and the numbered pins on its map
  if (isDefault()) return r.segs.filter(g => g.hot).sort((a, b) => b.now - a.now);
  if (onlyCount()) return r.segs.filter(g => g.n > 1).sort((a, b) => b.n - a.n || b.now - a.now).slice(0, k);
  return r.segs.filter(g => g.n >= 5).sort((a, b) => b.now - a.now).slice(0, k);
}

// ---------- Controls ----------
function group(host, key, options, label) {
  const div = make('div', { className: 'seg' }); div.dataset.for = key; div.setAttribute('role', 'group'); div.setAttribute('aria-label', label);
  for (const [v, text] of options) { const b = make('button', { textContent: text, onclick: () => set(key, v) }); b.dataset.v = v; b.dataset.k = key; div.append(b); }
  host.append(div); return div;
}
// Buttons on a wide screen and a dropdown on a narrow one, so no choice is ever cut off. style.css shows one of the two.
function choice(host, key, options, label) {
  group(host, key, options, label); const s = make('select', { className: 'pick', onchange: () => set(key, s.value) }, ...options.map(([v, text]) => make('option', { value: v, textContent: text === 'Both' ? 'Both highways' : text })));
  s.dataset.pick = s.dataset.for = key; s.setAttribute('aria-label', label); host.append(s);
}
function filters(host) {
  choice(host, 'route', [['all', 'Both'], ['99', 'Highway 99'], ['5', 'I-5']], 'Highway');
  choice(host, 'year', [['all', 'All years'], ...YEARS.map(y => [String(y), String(y)])], 'Year');
  choice(host, 'sev', [['all', 'All crashes'], ['hurt', 'Any injury'], ['severe', 'Killed or badly hurt'], ['damage', 'Damage only']], 'How serious');
}
function set(key, v) { state[key] = v; draw(); $('said').textContent = `${fmt(compute().crashes.length)} ${KIND[state.sev]}`; }
function tip(e, title, lines) {
  const t = $('tip'); t.replaceChildren(make('b', { textContent: title }), ...lines.map(l => make('div', { textContent: l }))); t.hidden = false;
  t.style.left = Math.min(e.clientX + 14, innerWidth - t.offsetWidth - 8) + 'px'; t.style.top = Math.max(8, e.clientY - t.offsetHeight - 14) + 'px';
}
const hideTip = () => { $('tip').hidden = true; };
addEventListener('scroll', hideTip, { passive: true });
const hover = (n, title, lines) => { n.onpointermove = e => tip(e, title, lines()); n.onpointerleave = hideTip; };
const segLines = g => [`${HWY[g.route]} ${g.where.town}`, `${fmt(g.n)} ${KIND[state.sev]}`, fair(g) ? `${times(g.x)} the average for its truck traffic` : 'Too few to compare fairly', ...(isDefault() && g.hot ? [`${SURE[g.sure][0]} hotspot`] : []), `About ${fmt(g.trucks)} trucks a day`];

const NS = 'http://www.w3.org/2000/svg';
function el(parent, tag, attrs, text) { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (text != null) n.textContent = text; parent.append(n); return n; }
// Highway shields: the Interstate shape for I-5, California's spade for state routes. Drawn on a 24 by 24 grid.
function shield(k, size, parent, x = 0, y = 0) {
  const s = el(parent || document.createDocumentFragment(), 'svg', { viewBox: '0 0 24 24', width: size, height: size, x, y, class: 'shield', role: 'img', 'aria-label': HWY[k] || 'Highway ' + k }), inter = [5, 205, 580].includes(+k), t = String(k);
  const d = inter ? 'M12 1.2c-2.2 1.3-4.8 1.5-7.2.6C2.9 4.600 1.300 8 1.600 11.600 2.100 17 7 20.600 12 23c5-2.400 9.900-6 10.400-11.400.3-3.600-1.300-7-3.200-9.800-2.400.9-5 .7-7.200-.6z' : 'M12 .8C10.700 3.300 7.200 4.400 4.700 5.800 2.300 7.200 1.400 9.400 1.400 12c0 5.200 4.700 9.700 10.600 11.200 5.900-1.500 10.600-6 10.600-11.200 0-2.600-.9-4.800-3.300-6.200C16.800 4.400 13.300 3.300 12 .8z';
  el(s, 'path', { d, fill: inter ? '#1f4e9e' : '#00693e', stroke: '#fff', 'stroke-width': 1 }); if (inter) { el(s, 'path', { d: 'M4.800 2.400c2.400.8 5 .6 7.200-.6 2.200 1.200 4.800 1.400 7.200.6.8 1.200 1.500 2.500 2 3.900H2.800c.5-1.400 1.200-2.700 2-3.900z', fill: '#b8232f' }); el(s, 'path', { d: 'M2.600 6.700h18.800', stroke: '#fff', 'stroke-width': .9 }); }
  el(s, 'text', { x: 12, y: inter ? 17.6 : 17, 'text-anchor': 'middle', style: `fill:#fff;font:800 ${t.length > 2 ? 8.500 : 12}px var(--head);letter-spacing:-.03em` }, t); return s;
}
// A strip of road with lane stripes. The mile charts stand on it.
function pavement(svg, w, y) { el(svg, 'rect', { x: 0, y, width: w, height: 14, fill: '#3a3b3e' }); el(svg, 'line', { x1: 6, x2: w, y1: y + 7, y2: y + 7, stroke: '#fff', 'stroke-width': 2, 'stroke-dasharray': '12 14' }); }
const topBar = (x, y, w, h) => { const r = Math.min(4, w / 2, h); return `M${x},${y + h}V${y + r}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}V${y + h}z`; };

// ---------- Overview ----------
function flat(r) {      // the small map: every mile colored, with the ranked miles numbered
  const host = $('flat'), W = host.clientWidth, H = host.clientHeight, K = Math.min((H - 14) / 52, (W - 30) / 31), cx = W / 2 - 1 * K, cy = H / 2; host.replaceChildren(); if (!W) return;
  const pt = (lat, lon) => [cx + (lon + 121.28) * 54.56 * K, cy - (lat - 37.947) * 69 * K], path = l => 'M' + l.map(p => pt(p[0], p[1]).map(v => v.toFixed(1)).join(',')).join('L');
  const svg = el(host, 'svg', { height: H, role: 'img', 'aria-label': 'Map of Highway 99 and I-5 with the highest miles numbered' }), clip = el(el(svg, 'defs', {}), 'clipPath', { id: 'box' }); el(clip, 'rect', { x: -10, y: 0, width: W + 20, height: H, rx: 18 });
  const g0 = el(svg, 'g', { 'clip-path': 'url(#box)' }); el(g0, 'path', { d: path(D.county) + 'z', fill: '#fff' });
  el(g0, 'path', { d: P.urban.map(u => path(u) + 'z').join(''), fill: '#ececf0' }); el(g0, 'path', { d: P.streets.filter(s => s[0] < 5).map(s => path(s[1])).join(''), fill: 'none', stroke: '#e0e0e5', 'stroke-width': .8 });
  el(g0, 'path', { d: D.other.map(o => path(o[1])).join(''), fill: 'none', stroke: '#c9c9cf', 'stroke-width': 1.6 });
  const mid = {};
  for (const g of r.all) { const pts = D.road[g.route].filter(p => p[0] >= g.seg - .06 && p[0] <= g.seg + g.len + .06).map(p => [p[1], p[2]]), on = r.segs.includes(g); mid[g.route + '-' + g.seg] = pt(...pts[pts.length >> 1]);
    const d = path(pts); el(svg, 'path', { d, fill: 'none', stroke: on ? paint(g) : '#e3e3e8', 'stroke-width': on && g.level > 1 ? 9 : 6 });
    if (on) { const hit = el(svg, 'path', { d, fill: 'none', stroke: 'transparent', 'stroke-width': 20, style: 'cursor:pointer' }); hover(hit, g.where.title, () => segLines(g)); hit.onclick = () => openOnMap(g); } }
  for (const [t, lat, lon] of [['Stockton', 37.985, -121.385], ['Lodi', 38.128, -121.325], ['Manteca', 37.8, -121.165], ['Tracy', 37.735, -121.43], ['Ripon', 37.705, -121.165], ['Lathrop', 37.84, -121.345]]) { const [x, y] = pt(lat, lon); el(svg, 'text', { x, y, 'text-anchor': 'middle', class: 'b halo2', style: 'pointer-events:none' }, t); }
  for (const k of [99, 5]) { const p = D.road[k].at(-9), [x, y] = pt(p[1], p[2]); shield(k, 34, svg, x - 17, y - 24); }
  const used = [];
  ranked(r).forEach((g, i) => { let [x, y] = mid[g.route + '-' + g.seg]; const [x0, y0] = [x, y], side = g.route === 99 ? 1 : -1; x += side * 25; while (used.some(u => Math.hypot(u[0] - x, u[1] - y) < 24)) { x += side * 12; if (x > W - 2 || x < 2) { x = x0 + side * 25; y += 24; } } used.push([x, y]);
    el(svg, 'line', { x1: x0, y1: y0, x2: x, y2: y, stroke: '#1b1c1e', 'stroke-width': 1.5, style: 'pointer-events:none' }); const c = el(svg, 'circle', { cx: x, cy: y, r: 11, fill: '#1b1c1e', stroke: '#fff', 'stroke-width': 2, style: 'cursor:pointer' }); el(svg, 'text', { x, y: y + 4.5, 'text-anchor': 'middle', style: 'fill:#fff;font-weight:600;font-size:13px;pointer-events:none' }, i + 1); hover(c, g.where.title, () => segLines(g)); c.onclick = () => openOnMap(g); });
}
function rank(r) {
  const list = ranked(r), hotSum = list.reduce((a, g) => a + g.n, 0);
  $('rankTitle').textContent = isDefault() ? `The ${list.length} hotspot miles` : onlyCount() ? 'Miles with the most of these crashes' : 'Highest miles in this selection';
  $('rankNote').replaceChildren(...(!list.length ? ['Too few crashes in this selection to rank miles fairly.'] : isDefault() ? ['“3×” means three times as many crashes as average for the same amount of truck driving. The bars show how sure each one is. ', make('a', { href: '#about', textContent: 'See how that was tested' })] : [onlyCount() ? 'With so few on any one mile, luck plays a big part here.' : 'Smaller selections jump around more, so treat the order as a rough guide.']));
  $('mapNote').textContent = !list.length ? 'Pick a wider selection to see ranked miles.' : isDefault() ? '' : `The numbered miles hold ${Math.round(hotSum / r.crashes.length * 100)}% of these crashes.`;
  $('rank').replaceChildren(...list.map((g, i) => make('li', {}, make('a', { href: mileLink(g) }, make('span', { className: 'no', textContent: i + 1 }), shield(g.route, 34), make('span', {}, make('b', { textContent: g.where.title }), make('small', {}, onlyCount() ? HWY[g.route] : `${g.n} crashes`, ...(isDefault() ? [sureness(g)] : []))), make('em', { textContent: onlyCount() ? g.n : times(g.x) })))));
}
// How well each hotspot held up in two stricter tests (sql/08_second_look.sql): strong passed both, likely passed one, borderline passed neither.
const SURE = { strong: ['Strong', 3], likely: ['Likely', 2], borderline: ['Borderline', 1] };
const sureness = g => make('span', { className: 'sure' }, ...[1, 2, 3].map(i => make('i', { className: i <= SURE[g.sure][1] ? 'on' : '' })), SURE[g.sure][0]);
function strip(r) {      // both highways, mile by mile, on one shared scale
  const host = $('strip'); host.replaceChildren(); const W = host.clientWidth, val = g => byRate() ? g.x : g.n, max = Math.max(1, ...r.segs.map(val)), FULL = W < 600 ? 130 : 160, x = m => m / 50 * W;
  for (const route of [99, 5]) {
    const segs = r.segs.filter(g => g.route === route); if (!segs.length) continue;
    const H = 24 + Math.max(1, ...segs.map(val)) / max * (FULL - 24);      // same scale for both, but no empty space above the shorter one
    const svg = el(host, 'svg', { height: H + 80, role: 'img', 'aria-label': `${HWY[route]}, each mile from south to north` }), base = H + 32, y = v => v / max * (FULL - 24), end = x(segs.length);
    shield(route, 28, svg, 0, -6); el(svg, 'text', { x: 36, y: 14, class: 'name' }, HWY[route]); pavement(svg, end, base + 2);
    const pick = [...segs].sort((a, b) => val(b) - val(a)).slice(0, W < 600 ? 1 : 3), used = [];
    for (const g of segs) {
      const h = Math.max(2, y(val(g))), w = Math.max(3, W / 50 - 3); el(svg, 'path', { d: topBar(x(g.seg), base - h, w, h), fill: paint(g) });
      const hit = el(svg, 'rect', { x: x(g.seg), y: 20, width: W / 50, height: H + 12, fill: 'transparent', style: 'cursor:pointer' }); hover(hit, g.where.title, () => segLines(g)); hit.onclick = () => openOnMap(g);
    }
    if (byRate()) { const ay = base - y(1); el(svg, 'line', { x1: 0, x2: end, y1: ay, y2: ay, stroke: '#63636a', 'stroke-width': 1.5, 'stroke-dasharray': '6 4', style: 'pointer-events:none' }); el(svg, 'text', { x: end + 8 > W - 60 ? W : end + 8, y: end + 8 > W - 60 ? ay - 7 : ay + 5, 'text-anchor': end + 8 > W - 60 ? 'end' : 'start', class: 'halo' }, 'Average'); }
    for (const g of pick) { if (!val(g)) continue; const px = x(g.seg), text = `${g.where.title}  ${byRate() ? times(g.x) : g.n}`, w = text.length * 7.3, flip = px + w > W, a = flip ? px + W / 50 - w : px, b = a + w; if (used.some(u => a < u[1] + 10 && b > u[0] - 10)) continue; used.push([a, b]); el(svg, 'text', { x: a, y: base - y(val(g)) - 8, class: 'b halo', style: 'pointer-events:none' }, text); }
    let last = -99; for (const [m, t] of AXIS[route]) { const tail = m > segs.length - 2, px = Math.min(x(m), end), w = t.length * 7.2, a = tail ? px - w : px; if (a < last + 10) continue; last = a + w; el(svg, 'text', { x: px, y: base + 35, 'text-anchor': tail ? 'end' : 'start' }, t); }
  }
  $('stripKey').hidden = byRate() || onlyCount();      // against average, height already says what the colors say
  $('stripNote').textContent = byRate() ? `Each bar is one mile. Taller means more crashes for the amount of truck traffic. The average is one crash for every ${(1e8 / r.average / 1e6).toFixed(1)} million miles trucks drive.` : 'Each bar is one mile. Taller means more crashes. ' + (onlyCount() ? 'There are too few of these to compare miles fairly.' : 'Busy miles look worse here simply because more trucks use them.');
}
function dark() {      // always all years and both highways, because the worst crashes are too few to split up
  const isDark = c => c[8] > 1, bad = D.crashes.filter(isBad), part = l => l.filter(isDark).length / l.length * 100, rate = l => l.filter(isBad).length / l.length;
  const night = D.crashes.filter(isDark), rest = D.crashes.filter(c => !isDark(c)), a = Math.round(part(D.crashes)), b = Math.round(part(bad)), more = rate(night) / rate(rest);
  $('darkTitle').textContent = `The dark has ${a}% of the crashes, but ${b}% of the worst ones`;
  $('darkNote').textContent = `A crash in the dark was about ${['', 'as', 'twice as', 'three times as', 'four times as'][Math.round(more)]} likely to kill or badly hurt someone. That doesn’t prove the dark is the reason. Speed, tired drivers and emptier roads could play a part. Sunrise and sunset count as light.`;
  $('darkBars').replaceChildren(...[['All crashes', a], ['Killed or badly hurt someone', b]].map(([t, v]) => { const i = make('i', { textContent: `${v}% in the dark` }); i.style.width = v + '%'; return make('div', { className: 'night' }, make('span', { textContent: t }), make('div', {}, i, make('em', { textContent: `${100 - v}%` + ' in the light' }))); }));
}
function next() {
  // The worst single mile on Highway 99 starts at 4.6, across two of the fixed miles. sql/08_second_look.sql finds it by sliding a one-mile window.
  const from = 46, inside = D.crashes.filter(c => { const t = Math.floor(c[10] * 10 + 1e-4); return c[0] === 99 && t >= from && t < from + 10; }).length, seg = (r, s) => D.segments.find(g => g.route === r && g.seg === s), sum = g => g.miles.reduce((a, b) => a + b);
  const x = inside * 1e8 / (sum(seg(99, 4)) * .4 + sum(seg(99, 5)) * .6) / compute({ route: 'all', year: 'all', sev: 'all' }).average, bad = D.crashes.filter(isBad), [, , lit, unlit] = tally({ crashes: D.crashes }, 8, LIGHT), south = bad.filter(c => c[0] === 5 && c[1] >= 15 && c[1] < 25).length;
  const item = (h, p, text, go) => make('li', {}, make('h3', { textContent: h }), make('p', { textContent: p }), make('a', { className: 'btn', textContent: text, href: go }));
  $('next').replaceChildren(
    item('One mile of Highway 99 in Manteca', `${inside} crashes fall within a single mile around Austin Road, just south of Highway 120. That is about ${Math.round(x)} times the average. What is different about that mile?`, 'See it on the map', mileLink(seg(99, 4))),
    item('What changes after dark', `Street lights alone do not explain it. With them on, ${lit.share.toFixed(0)} of every 100 crashes killed or badly hurt someone, against ${unlit.share.toFixed(0)} of every 100 with no lights. Those come from only ${lit.bad} and ${unlit.bad} crashes, so what else is different at night?`, 'See the severity page', '#severity'),
    item('I-5 from Lathrop into south Stockton', `${south} of the ${bad.length} worst crashes were in these ten miles, more than in any ten miles of Highway 99. Do they have anything in common?`, 'See it on the map', mileLink(seg(5, 20))));
}
function versus() {      // always all years and all crashes, so both cards count the same thing
  const X = Object.fromEntries(D.exposure.map(e => [e.route, e]));
  const card = (h, p, v99, v5) => { const m = Math.max(v99, v5) || 1; return make('div', {}, make('h3', { textContent: h }), make('p', { textContent: p }), ...[[99, v99], [5, v5]].map(([k, v]) => { const i = make('i'); i.style.width = v / m * 100 + '%'; return make('div', { className: 'vs' + (v === m ? ' top' : '') }, make('span', { textContent: HWY[k] }), make('div', {}, i), make('em', { textContent: v.toFixed(1) })); })); };
  const a = [X[99].per_100m_truck_miles, X[5].per_100m_truck_miles], b = [X[99].per_100m_vehicle_miles, X[5].per_100m_vehicle_miles], win = v => v[0] > v[1] ? 'Highway 99 is higher' : 'I-5 is higher';
  $('versus').replaceChildren(card(`Counting truck traffic, ${win(a)}`, 'Crashes per 100 million miles driven by trucks', ...a), card(`Counting all traffic, ${win(b)}`, 'Crashes per 100 million miles driven by every vehicle', ...b));
  $('versusNote').textContent = `It depends on how you count, so this project does not call either one more dangerous. I-5 carries more trucks, about ${fmt(X[5].trucks_per_day)} a day against ${fmt(X[99].trucks_per_day)} on Highway 99.`;
  fillTable('expoTable', [['2020 to 2024, all crashes'], ['Highway 99', 'n'], ['I-5', 'n']], [['Miles of highway', k => X[k].road_miles.toFixed(0)], ['Crashes involving trucks', k => fmt(X[k].crashes)], ['Crashes where someone was killed or badly hurt', k => X[k].fatal_or_severe],  ['Those crashes per 100 million miles driven by trucks', k => X[k].severe_per_100m_truck_miles.toFixed(1)],
    ['Miles driven by trucks', k => fmt(X[k].million_truck_miles) + ' million'], ['Trucks as a share of all traffic', k => Math.round(X[k].million_truck_miles / X[k].million_vehicle_miles * 100) + '%']].map(([t, f]) => [t, f(99), f(5)]));
}
function fillTable(id, heads, rows) {      // heads: [text, class]
  const line = (cells, tag) => make('tr', {}, ...cells.map((c, i) => make(tag, { className: heads[i][1] || '' }, c instanceof Node ? c : String(c))));
  $(id).replaceChildren(make('thead', {}, line(heads.map(h => h[0]), 'th')), make('tbody', {}, ...rows.map(r => line(r, 'td'))));
}
function table(r) {
  const min = isDefault() ? 10 : onlyCount() ? 2 : 5, list = r.segs.filter(g => g.n >= min).sort((a, b) => onlyCount() ? b.n - a.n || b.now - a.now : b.now - a.now).slice(0, 12);
  $('tableTitle').textContent = `See the numbers for the top ${list.length} miles`; $('tableTitle').parentNode.hidden = !list.length;
  $('tableNote').textContent = `The rate is crashes per 100 million miles driven by trucks. Only miles with at least ${min} crashes are listed.` + (isDefault() ? ' The likely range shows how much luck could move the rate.' : '');
  fillTable('table', [['Location'], ['Crashes', 'n'], ['Against average', 'n'], ['Rate', 'n x'], ['Likely range', 'n x']], list.map(g => [make('span', {}, make('a', { textContent: g.where.title, href: mileLink(g) }), make('small', { textContent: HWY[g.route] })), g.n, fair(g) ? times(g.x) : 'Too few', g.now.toFixed(state.sev === 'severe' ? 1 : 0), isDefault() ? `${g.low.toFixed(0)} to ${g.high.toFixed(0)}` : 'All crashes only']));
}

// ---------- Patterns ----------
const clock = h => h % 24 === 0 ? 'midnight' : h === 12 ? 'noon' : `${h % 12} ${h < 12 ? 'AM' : 'PM'}`;
function heat(r) {
  const host = $('heat'); host.replaceChildren(); const n = D.days.map(() => Array(12).fill(0)); r.crashes.forEach(c => n[c[7]][Math.floor(c[4] / 2)]++);
  const max = Math.max(1, ...n.flat()), W = host.clientWidth, left = W < 600 ? 40 : 100, cw = (W - left) / 12, ch = 40, stops = [[245, 245, 247], [247, 185, 138], [238, 116, 48], [179, 40, 0]];
  const mix = t => { const p = t * 3, i = Math.min(2, Math.floor(p)); return `rgb(${stops[i].map((f, j) => Math.round(f + (stops[i + 1][j] - f) * (p - i)))})`; }, svg = el(host, 'svg', { height: ch * 7 + 28, role: 'img', 'aria-label': 'Crashes by weekday and time of day' });
  let best = [0, 0, -1];
  n.forEach((row, d) => { el(svg, 'text', { x: 0, y: d * ch + 24 }, W < 600 ? D.days[d].slice(0, 3) : D.days[d]);
    row.forEach((v, b) => { if (v > best[2]) best = [d, b, v]; const c = el(svg, 'rect', { x: left + b * cw, y: d * ch, width: cw - 3, height: ch - 3, rx: 6, fill: mix(v / max) }); if (W >= 600) el(svg, 'text', { x: left + b * cw + cw / 2 - 1.5, y: d * ch + 24, 'text-anchor': 'middle', style: `fill:${v / max > .845 ? '#fff' : '#000'};pointer-events:none` }, v); hover(c, `${D.days[d]}, ${clock(b * 2)} to ${clock(b * 2 + 2)}`, () => [`${v} crashes`]); }); });
  for (let b = 0; b < 12; b += 3) el(svg, 'text', { x: left + b * cw, y: ch * 7 + 20 }, clock(b * 2)[0].toUpperCase() + clock(b * 2).slice(1));
  const N = r.crashes.length, week = r.crashes.filter(c => c[7] < 5).length;
  $('heatTitle').textContent = N ? `Busiest time: ${D.days[best[0]]}, ${clock(best[1] * 2)} to ${clock(best[1] * 2 + 2)}` : 'No crashes in this selection';
  $('heatNote').textContent = N ? `${Math.round(week / N * 100)}% happened Monday to Friday. Darker means more crashes.` : '';
}
function columns(host, list, H, label) {      // simple column chart: [short name, value, tooltip title, tooltip lines, shown value]
  host.replaceChildren(); const W = host.clientWidth, max = Math.max(.1, ...list.map(v => v[1])), slot = W / list.length, w = Math.min(40, slot - 5), svg = el(host, 'svg', { height: H + 26, role: 'img', 'aria-label': label });
  list.forEach(([name, v, title, lines, shown], i) => { const h = Math.max(2, v / max * (H - 26)), x = i * slot + (slot - w) / 2, best = v === max; el(svg, 'path', { d: topBar(x, H - h, w, h), fill: best ? '#1b1c1e' : '#b4b4ba' }); if (best || list.length < 6) el(svg, 'text', { x: x + w / 2, y: H - h - 7, 'text-anchor': 'middle', class: 'b' }, shown); el(svg, 'text', { x: x + w / 2, y: H + 20, 'text-anchor': 'middle' }, name); hover(el(svg, 'rect', { x: i * slot, y: 0, width: slot, height: H, fill: 'transparent' }), title, () => lines); });
}
function months(r) {
  const ys = state.year === 'all' ? YEARS : [+state.year], n = MONTHS.map((_, i) => r.crashes.filter(c => c[6] === i + 1).length), rate = n.map((v, i) => v * 30 / ys.reduce((a, y) => a + new Date(y, i + 1, 0).getDate(), 0));
  $('monthTitle').textContent = r.crashes.length ? `${MONTHS[rate.indexOf(Math.max(...rate))]} is the busiest month` : 'By month';
  columns($('months'), rate.map((v, i) => [$('months').clientWidth < 440 ? MONTHS[i][0] : MONTHS[i].slice(0, 3), v, MONTHS[i], [`${n[i]} crashes in total`, `${v.toFixed(1)} in a typical 30 days`], v.toFixed(0)]), 210, 'Crashes per 30 days by month');
}
function years(r) {
  const host = $('years'), routes = [99, 5].filter(k => state.route === 'all' || +state.route === k); host.replaceChildren();
  for (const k of routes) { host.append(make('h3', { textContent: HWY[k] })); const box = make('div'); host.append(box); columns(box, YEARS.map(y => { const v = D.crashes.filter(c => c[0] === k && c[2] === y && TEST[state.sev](c[3])).length; return [String(y), v, `${HWY[k]}, ${y}`, [`${v} ${KIND[state.sev]}`], v]; }), routes.length > 1 ? 88 : 200, `${HWY[k]} crashes by year`); }
}
function bars(id, list, unit) {      // [name, value, small print, tooltip lines]
  const max = Math.max(.01, ...list.map(v => v[1]));
  $(id).replaceChildren(...list.map(([t, v, sub, lines]) => { const b = make('div'); b.style.width = Math.max(.5, v / max * 100) + '%'; const row = make('div', { className: 'row' + (v === max ? ' top' : '') }, make('span', {}, t, ...(sub ? [make('small', { textContent: sub })] : [])), make('span', {}, b), make('em', { textContent: unit === '%' ? v.toFixed(1) : fmt(v) })); hover(row, t, () => lines); return row; }));
}
const tally = (r, col, names) => names.map((name, i) => { const a = r.crashes.filter(c => c[col] === i), bad = a.filter(c => c[3] < 2).length; return { name, n: a.length, bad, share: a.length ? bad / a.length * 100 : 0 }; });
const share = (r, t) => [`${t.n} crashes`, `${r.crashes.length ? Math.round(t.n / r.crashes.length * 100) : 0} out of every 100 crashes`];
function kinds(r) {
  const t = tally(r, 5, D.types).sort((a, b) => b.n - a.n).filter(x => x.n); $('typeTitle').textContent = t.length ? `${TYPES[t[0].name][0]} crashes are the most common` : 'By type of crash';
  bars('types', t.map(x => [TYPES[x.name][0], x.n, TYPES[x.name][1], share(r, x)])); bars('light', tally(r, 8, LIGHT).map(x => [x.name, x.n, '', share(r, x)])); bars('weather', tally(r, 9, D.weather).slice(0, 4).map(x => [x.name, x.n, '', share(r, x)]));
}

// ---------- Severity ----------
const FILL = ['#1b1c1e', '#d63a00', '#f7b98a', '#dcdce1'], WORDS = ['Someone died', 'Someone was badly hurt', 'Someone had a smaller injury', 'Only damage'];
function waffle() {      // 100 dots standing for all crashes, whatever the severity filter says
  const r = compute({ ...state, sev: 'all' }), N = r.crashes.length, n = [0, 1, 2, 3].map(s => r.crashes.filter(c => c[3] === s).length), exact = n.map(v => v / N * 100), dots = exact.map(Math.floor);
  while (dots.reduce((a, b) => a + b) < 100) { const i = exact.map((e, j) => e - dots[j]).reduce((b, v, j, a) => v > a[b] ? j : b, 0); dots[i]++; }
  $('sevHead').textContent = `In ${dots[3]} of every 100 crashes, no one was hurt`;
  $('dots').setAttribute('aria-label', dots.map((d, i) => `${d} ${WORDS[i]}`).join(', ')); $('dots').replaceChildren(...dots.flatMap((d, s) => Array.from({ length: d }, () => { const i = make('i'); i.style.background = FILL[s]; return i; })));
  $('dotKey').replaceChildren(...dots.map((d, s) => { const i = make('i'); i.style.background = FILL[s]; return make('div', {}, make('b', { textContent: d }), make('span', {}, i, WORDS[s], make('small', { textContent: `${fmt(n[s])} crashes in total` }))); }));
}
function severe() {      // one dot per crash, stacked where they share a mile
  const host = $('severe'); host.replaceChildren(); const r = compute({ ...state, sev: 'severe' }), W = host.clientWidth, R = W < 600 ? 3.4 : 7;
  $('severeNote').textContent = r.crashes.length ? 'Much more spread out than crashes overall. Most miles have one or none.' : 'This selection has none.';
  for (const k of [99, 5]) {
    if (state.route !== 'all' && +state.route !== k) continue; const mine = r.crashes.filter(c => c[0] === k), stack = {}, len = k === 99 ? 38.8 : 49.8, H = 5 * R * 2 + 32, svg = el(host, 'svg', { height: H + 50, role: 'img', 'aria-label': `${HWY[k]}: ${mine.length} crashes that killed or badly hurt someone` });
    shield(k, 28, svg, 0, 4); el(svg, 'text', { x: 36, y: 24, class: 'name' }, HWY[k]); pavement(svg, len / 50 * W, H - 1);
    for (const c of mine.sort((a, b) => a[3] - b[3])) { const i = stack[c[1]] = (stack[c[1]] || 0) + 1, g = D.segments.find(s => s.route === k && s.seg === c[1]);
      const m = el(svg, 'circle', { cx: (c[1] + .5) / 50 * W, cy: H - 5 - R - (i - 1) * (R * 2 + 2), r: c[3] ? R - 1.5 : R, fill: c[3] ? '#fff' : FILL[0], stroke: c[3] ? FILL[1] : 'none', 'stroke-width': c[3] ? 3 : 0 }); hover(m, g.where.title, () => [WORDS[c[3]], `${MONTHS[c[6] - 1]} ${c[2]}, around ${clock(c[4])}`, `${TYPES[D.types[c[5]]][0]}, ${LIGHT[c[8]].toLowerCase()}`]); m.style.cursor = 'pointer'; m.onclick = () => openOnMap(g); }
    let last = -99; for (const [m, t] of AXIS[k]) { const tail = m > len - 2, px = m / 50 * W, w = t.length * 7.2, a = tail ? px - w : px; if (a < last + 10) continue; last = a + w; el(svg, 'text', { x: px, y: H + 31, 'text-anchor': tail ? 'end' : 'start' }, t); }
  }
}
function risk() {
  const r = compute({ ...state, sev: 'all' }), go = (id, col, names, label) => { const l = tally(r, col, names).filter(x => x.n >= 30).sort((a, b) => b.share - a.share); bars(id, l.map(x => [label(x.name), x.share, '', [`${x.bad} of ${x.n} crashes killed or badly hurt someone`]]), '%'); };
  go('riskLight', 8, LIGHT, t => t); go('riskType', 5, D.types, t => TYPES[t][0]);
}

// ---------- Put it together ----------
const VIEWS = ['overview', 'patterns', 'severity', 'map', 'about'], shown = v => !$('view-' + v).hidden;
function draw() {
  if (!document.body.clientWidth) return;      // not on screen yet; the resize watcher below draws again
  const r = compute(), few = state.sev === 'severe', n = s => r.crashes.filter(c => c[3] === s).length; hideTip();
  document.querySelectorAll('[data-k]').forEach(b => b.setAttribute('aria-pressed', state[b.dataset.k] === b.dataset.v)); document.querySelectorAll('[data-pick]').forEach(s => { s.value = state[s.dataset.pick]; });
  if (shown('overview')) {
    const N = r.crashes.length, miles = [new Set(r.crashes.map(c => c[0] + '-' + c[1])).size, 'miles had at least one'], died = [n(0), 'killed someone'], hurt = [n(1), 'badly hurt someone'];
    const facts = { all: [died, hurt, [(N ? Math.round(n(3) / N * 100) : 0) + '%', 'were damage only']], hurt: [died, hurt, [n(2), 'left smaller injuries']], severe: [died, hurt, miles], damage: [miles] }[state.sev];
    $('figures').replaceChildren(...[[N, KIND[state.sev]], ...facts].map(([v, t]) => make('div', {}, make('b', { textContent: typeof v === 'number' ? fmt(v) : v }), t)));
    rank(r); flat(r); strip(r); table(r);
  }
  if (shown('patterns')) { heat(r); months(r); years(r); kinds(r); }
  if (shown('severity')) { waffle(); severe(); risk(); }
  document.querySelectorAll('[data-key]:not(#stripKey)').forEach(k => { k.hidden = few; }); $('measure').hidden = few; $('unfiltered').hidden = isDefault() && state.route === 'all';      // too few serious crashes to score miles fairly
  listeners.forEach(f => f(r)); save();
}
const mileLink = g => `#map?mile=${g.route}-${g.seg}`;
function openOnMap(g) { hideTip(); location.hash = mileLink(g); }

// The address keeps the page, the filters and the open mile, so refreshing or sharing a link brings back the same view.
const IN_LINK = { route: ['highway', ['99', '5']], year: ['year', YEARS.map(String)], sev: ['crashes', ['hurt', 'severe', 'damage']], measure: ['bars', ['count']] };
let page = null, clicked = false; const scrolled = {};
function save() {
  const q = new URLSearchParams(); for (const [k, [name, values]] of Object.entries(IN_LINK)) if (values.includes(state[k])) q.set(name, state[k]);
  const mile = page === 'map' && window.Map3D?.mile(); if (mile) q.set('mile', mile);
  const to = '#' + page + (q.size ? '?' + q : ''); if (page && location.hash !== to && (location.hash || to !== '#overview')) try { history.replaceState(null, '', to); } catch { /* some embedded pages do not allow it */ }
}
function route() {
  if (page && location.hash === '#view-' + page) { $('view-' + page).focus({ preventScroll: true }); return save(); }      // the "Skip to content" link
  const old = { dashboard: 'overview', method: 'about' }, [h, query] = location.hash.slice(1).split('?'), v = VIEWS.includes(h) ? h : old[h] || 'overview', q = new URLSearchParams(query);
  for (const [k, [name, values]] of Object.entries(IN_LINK)) if (values.includes(q.get(name))) state[k] = q.get(name);
  if (page) scrolled[page] = scrollY;
  page = v; document.body.dataset.view = v; $('skip').hash = 'view-' + v; for (const k of VIEWS) $('view-' + k).hidden = k !== v;
  const link = document.querySelector(`.links a[href="#${v}"]`); document.title = (v === 'overview' ? '' : link.textContent + ' | ') + 'San Joaquin Truck Safety Analysis';
  $('filterbar').hidden = v === 'map' || v === 'about';
  document.querySelectorAll('.links a').forEach(a => a === link ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  const mile = v === 'map' && q.get('mile')?.match(/^(5|99)-(\d+)$/); if (v === 'map') window.Map3D?.start();
  if (mile && D.segments.some(g => g.route === +mile[1] && g.seg === +mile[2])) window.Map3D?.select(+mile[1], +mile[2]); else draw();
  scrollTo(0, clicked || v === 'map' ? 0 : scrolled[v] || 0); clicked = false;      // a click starts at the top, and the Back button returns to where the reader was
}
addEventListener('click', e => { if (e.target.closest?.('a[href^="#"]') && !e.metaKey && !e.ctrlKey) clicked = true; });
$('headline').textContent = 'Nine miles hold one in four crashes involving trucks';
$('lede').textContent = `Out of ${D.segments.length} miles of Highway 99 and I-5 in San Joaquin County, from 2020 to 2024.`;
filters($('filters')); group($('measure'), 'measure', [['rate', 'Against average'], ['count', 'Number of crashes']], 'What the bars show');
document.querySelectorAll('[data-key]').forEach(k => k.append(...[...CLASSES].reverse().map(([c, t]) => { const i = make('i'); i.style.background = c; return make('span', {}, i, t); })));
const pct = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + '%';
versus(); dark(); next(); fillTable('accuracy', [['Year'], ['This project', 'n'], ['Official', 'n'], ['Difference', 'n']], D.accuracy.map(a => [a[1], fmt(a[2]), fmt(a[3]), pct(a[4])]));
[...$('accuracy').tBodies[0].rows].forEach((row, i) => { const what = D.accuracy[i][0]; if (what !== D.accuracy[i - 1]?.[0]) row.before(make('tr', { className: 'group' }, make('th', { colSpan: 4, scope: 'rowgroup', textContent: what }))); });      // name each comparison once, above its years
const compared = [...new Set(D.accuracy.map(a => a[0]))].map(t => [t, D.accuracy.filter(a => a[0] === t).map(a => a[4])]);
fillTable('accuracySum', [['Compared'], ['Difference from official', 'n']], compared.map(([t, v]) => [t, `${pct(Math.min(...v))} to ${pct(Math.max(...v))}`]));
const STEPS = ['Reports that name Highway 99 or I-5', 'Left out: on a ramp or connector', 'Left out: on a frontage road', 'Left out: no location in the report', 'Left out: more than a quarter mile from the road', 'On the map'];      // same order as D.funnel
fillTable('funnel', [['Crashes involving trucks'], ['Crashes', 'n']], D.funnel.map((f, i) => [STEPS[i], fmt(f[1])]));
addEventListener('hashchange', route);
let width = 0; new ResizeObserver(() => { if (innerWidth !== width) { width = innerWidth; draw(); } }).observe(document.body);
document.fonts?.ready.then(() => draw());
