// The 3D map. One column per mile: height is the number of crashes, color compares the mile with average.
// Selecting a mile zooms in and swaps its column for one small block per crash, at the exact spot on the road.
// It shares its filters and numbers with app.js.
window.Map3D = (() => {
  const T = window.THREE, MID = [37.93, -121.28], K = 69, KX = 69.17 * Math.cos(MID[0] * Math.PI / 180);
  const pos = (lat, lon) => [(lon - MID[1]) * KX, -(lat - MID[0]) * K];      // one unit = one mile
  const COLORS = ['#d3d3d9', '#f9b27c', '#f0691f', '#ad2400'].map(c => new T.Color(c)), CRASH = ['#1d1d1f', '#d63a00', '#f7a66b', '#a9a9b0'];
  const HEIGHT = 0.16, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let ready = false, dirty = true, renderer, scene, camera, controls, wide, slim, blocks = null, cols = [], labels = [], selected = null, tour = -1, fly = null, playing = null, homeAt = null;

  const seg = (r, s) => D.segments.find(g => g.route === r && g.seg === s);
  const n = (...ids) => ids.reduce((a, [r, s]) => a + D.crashes.filter(c => c[0] === r && c[1] === s).length, 0);
  const TOUR = [
    { t: 'Two highways, 89 miles', at: null, p: () => `Each column is one mile of road. Taller means more crashes. Darker orange means more crashes than average for how many trucks use that mile.` },
    { t: 'Austin Road, Manteca', at: [[99, 4], [99, 5]], p: () => `These two miles of Highway 99, right where it meets Highway 120, stand out the most. They had ${n([99, 4], [99, 5])} crashes in five years. For their truck traffic, that is two and a half to three times the average.` },
    { t: 'I-5 between I-205 and Highway 120', at: [[5, 13], [5, 14]], p: () => `This is where the most crashes happened: ${n([5, 13], [5, 14])} in two miles. But about ${fmt(seg(5, 13).trucks / 1000) + ',000'} trucks use part of it every day, so it scores lower than Austin Road.` },
    { t: 'Highway 99 through Stockton', at: [[99, 17], [99, 19], [99, 20]], p: () => `Three hotspots sit close together, from Golden Gate Avenue up to Waterloo Road, where Highways 4, 26 and 88 all meet Highway 99. They had ${n([99, 17], [99, 19], [99, 20])} crashes.` },
    { t: 'Highway 99 in Ripon', at: [[99, 1], [99, 2]], p: () => `Two more hotspots, by Fulton Avenue and Jack Tone Road, had ${n([99, 1], [99, 2])} crashes. They are closer to average, so they are less certain than Austin Road.` },
    { t: 'Where people were killed or badly hurt', at: null, sev: 'severe', p: () => { const bad = D.crashes.filter(c => c[3] < 2), i5 = bad.filter(c => c[0] === 5 && c[1] >= 15 && c[1] < 25).length; return `Now you only see the ${bad.length} worst crashes, and the pattern changes. They are more spread out. The biggest group is on I-5 from Lathrop into south Stockton, with ${i5} in ten miles.`; } },
    { t: 'What this can’t tell you', at: null, p: () => 'The map shows where crashes involving trucks happen. It does not show who was at fault. Some truck counts are old, so treat the comparisons as good estimates.' }];

  // One flat strip per line, all in a single mesh so the map stays fast.
  function ribbons(lines, width, y, color) {
    const v = [], idx = [];
    for (const pts of lines) { const start = v.length / 3; pts.forEach(([x, z], i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l * width / 2, nz = (b[0] - a[0]) / l * width / 2;
      v.push(x + nx, y, z + nz, x - nx, y, z - nz); if (i) { const k = start + i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); } }); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setIndex(idx);
    const m = new T.Mesh(g, new T.MeshBasicMaterial({ color, side: T.DoubleSide })); scene.add(m); return m;
  }
  const flatShape = (ring, y, color) => { const m = new T.Mesh(new T.ShapeGeometry(new T.Shape(ring.map(([lat, lon]) => { const [x, z] = pos(lat, lon); return new T.Vector2(x, -z); }))), new T.MeshBasicMaterial({ color })); m.rotation.x = -Math.PI / 2; m.position.y = y; scene.add(m); };

  function build() {
    renderer = new T.WebGLRenderer({ canvas: $('gl'), antialias: true }); renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
    scene = new T.Scene(); scene.background = new T.Color('#ffffff'); scene.fog = new T.Fog('#ffffff', 150, 260);
    camera = new T.PerspectiveCamera(36, 1, 0.1, 400);
    controls = new T.OrbitControls(camera, $('gl')); Object.assign(controls, { enableDamping: true, dampingFactor: .09, maxPolarAngle: 1.4, minDistance: 1.6, maxDistance: 160, screenSpacePanning: false });
    controls.addEventListener('change', () => { dirty = true; }); controls.addEventListener('start', () => { fly = null; });
    scene.add(new T.HemisphereLight('#ffffff', '#e6e6ec', 2.3));
    const sun = new T.DirectionalLight('#ffffff', 1.7); sun.position.set(-38, 60, 26); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 160 }); sun.shadow.normalBias = .06; sun.shadow.radius = 5; scene.add(sun);

    const shape = new T.Shape(D.county.map(([lat, lon]) => { const [x, z] = pos(lat, lon); return new T.Vector2(x, -z); }));
    const land = new T.Mesh(new T.ExtrudeGeometry(shape, { depth: .7, bevelEnabled: false }), [new T.MeshBasicMaterial({ color: '#f6f6f8' }), new T.MeshBasicMaterial({ color: '#d9d9de' })]);
    land.rotation.x = -Math.PI / 2; land.position.y = -.7; scene.add(land);
    for (const u of P.urban) flatShape(u, .008, '#e9e9ee');
    const line = l => l.map(p => pos(p[0], p[1])).filter((p, i, a) => !i || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > .02);
    const bend = (a, b, c) => { const t = Math.abs(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])); return Math.min(t, 2 * Math.PI - t); };
    const trim = l => { if (l.length > 3 && bend(...l.slice(-3)) > .7) l = l.slice(0, -1); return l.length > 3 && bend(...l.slice(0, 3)) > .7 ? l.slice(1) : l; };      // drop the ramp stub at the end of a highway
    ribbons(P.streets.filter(s => s[0] === 5).map(s => line(s[1])), .03, .014, '#dcdce2'); ribbons(P.streets.filter(s => s[0] < 5).map(s => line(s[1])), .055, .018, '#d0d0d7');
    ribbons(D.other.map(o => trim(line(o[1]))), .13, .022, '#b3b3bb');
    const main = [5, 99].map(r => D.road[r].map(p => pos(p[1], p[2])));
    wide = ribbons(main, .42, .03, '#3a3a3e'); slim = ribbons(main, .1, .03, '#a4a4ac'); slim.visible = false; slim.add(ribbons(main, .012, .036, '#ffffff'));
    // Short marks where each street or river crosses. They show the exact spot, not the street's true angle.
    const marksAt = river => [5, 99].flatMap(r => P.crossings[r].filter(c => isRoad(c) !== river && c[2] !== 'highway').map(c => { const [x, z, a] = onRoad(r, c[0]), dx = -Math.sin(a) * .3, dz = Math.cos(a) * .3; return [[x - dx, z - dz], [x + dx, z + dz]]; }));
    slim.add(ribbons(marksAt(false), .035, .026, '#8a8a92'), ribbons(marksAt(true), .05, .025, '#8fc3e0'));
    const floor = new T.Mesh(new T.PlaneGeometry(90, 90), new T.ShadowMaterial({ opacity: .13 })); floor.rotation.x = -Math.PI / 2; floor.position.y = .04; floor.receiveShadow = true; scene.add(floor);

    const box = new T.BoxGeometry(.6, 1, .6); box.translate(0, .5, 0);
    for (const g of D.segments) {
      const [x, z, a] = onRoad(g.route, g.seg + g.len / 2), m = new T.Mesh(box, new T.MeshStandardMaterial({ roughness: .55, transparent: true }));
      m.position.set(x, .05, z); m.rotation.y = -a; m.scale.y = .01; m.castShadow = true; m.userData = { g, tall: D.crashes.filter(c => c[0] === g.route && c[1] === g.seg).length * HEIGHT, h: .01, to: .01, c: COLORS[0].clone(), level: -1 }; cols.push(m); scene.add(m);
    }
    // Names. "show" decides when each one appears, so the map is calm from far away and detailed up close.
    const place = (text, cls, lat, lon, show, y = .1) => { const [x, z] = pos(lat, lon), s = label(text, cls, () => [x, y, z], d => show(d, Math.hypot(controls.target.x - x, controls.target.z - z))); if (/shield|minor/.test(cls)) s.replaceChildren(shield(text, cls === 'shield' ? 36 : 24)); };
    for (const [t, lat, lon] of [['Stockton', 37.965, -121.42], ['Lodi', 38.128, -121.33], ['Manteca', 37.797, -121.235], ['Tracy', 37.735, -121.435], ['Lathrop', 37.815, -121.375], ['Ripon', 37.735, -121.085], ['French Camp', 37.875, -121.35], ['Acampo', 38.177, -121.29], ['Thornton', 38.227, -121.45]]) place(t, 'town', lat, lon, d => ['French Camp', 'Acampo', 'Thornton'].includes(t) ? d < 45 : d > 7);
    for (const [t, lat, lon] of P.marks) place(t, 'mark', lat, lon, (d, far) => d < 34 && far < 10);
    for (const r of [5, 99]) for (const [mile, t, kind, lat, lon] of P.crossings[r]) place(t, kind === 'river' ? 'river' : 'street', lat, lon, (d, far) => far < (selected ? 1.5 : d * .33) && d < (kind === 'highway' ? 30 : 17), .06);
    for (const r of [5, 99]) for (const at of [.03, .66]) { const road = D.road[r], p = road[at < .1 ? road.length - 4 : Math.round(road.length * (r === 5 ? .2 : .24))]; place(String(r), 'shield', p[1], p[2], d => at < .1 ? d > 24 : d > 20 && d < 70, .3); }
    for (const [t, lat, lon] of [['205', 37.7655, -121.42], ['580', 37.62, -121.36], ['120', 37.785, -121.25], ['4', 37.945, -121.12], ['26', 38.0, -121.13], ['88', 38.09, -121.1], ['12', 38.115, -121.42], ['132', 37.665, -121.25]]) place(t, 'minor', lat, lon, d => d < 64, .06);
    $('dotKey3d').querySelector('.key').append(...WORDS.map(([t], i) => { const s = make('i'); s.style.background = CRASH[i]; return make('span', {}, s, t); }));
    pointer(); bar(); search(); $('reset').onclick = reset; $('south').onclick = () => step(-1); $('north').onclick = () => step(1); new ResizeObserver(size).observe($('gl')); size(); listeners.push(update);
    ready = true; renderer.setAnimationLoop(frame);
  }
  // Where a given mile is on the map, and which way the road points there.
  function onRoad(route, mile) { const road = D.road[route]; let i = road.findIndex(p => p[0] >= mile); if (i < 1) i = i < 0 ? road.length - 1 : 1; const p = road[i - 1], q = road[i], t = Math.min(1, Math.max(0, (mile - p[0]) / (q[0] - p[0] || 1))), a = pos(p[1], p[2]), b = pos(q[1], q[2]); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, Math.atan2(b[1] - a[1], b[0] - a[0])]; }
  function label(text, cls, at, show = () => true) { const s = document.createElement('span'); s.textContent = text; s.className = cls; $('labels').append(s); labels.push({ s, at, cls, show }); return s; }

  function size() { const c = $('gl'), w = c.clientWidth, h = c.clientHeight; if (!w || !h) return; const still = !homeAt || !away(); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); if (still) home(true); dirty = true; }
  function view(target, dist, now, tilt = [.12, .62, .78]) {
    // On wide screens the info panel covers the left side, so aim a little to the left of the target.
    const big = $('gl').clientWidth > 900, d = dist * (camera.aspect < 1 ? 1.2 : 1), off = new T.Vector3(...tilt).normalize().multiplyScalar(d);
    const t = new T.Vector3(...target); if (big) t.x -= d * .05;
    go3d(t, t.clone().add(off), now);
  }
  function go3d(t, p, now) {
    const to = { t, p };
    if (now || calm) { controls.target.copy(to.t); camera.position.copy(to.p); fly = null; controls.update(); } else fly = { k: 0, frames: 75, t0: controls.target.clone(), p0: camera.position.clone(), ...to };
    dirty = true;
  }
  // The starting view looks in from the west, so both highways run across the screen with north on the left and Highway 99 above I-5. It nudges the camera until the county and its columns sit in the middle of the open space, on any screen.
  const SIDE = new T.Vector3(-.72, .64, .2).normalize();
  function fit() {
    const w = $('gl').clientWidth, h = $('gl').clientHeight, big = innerWidth > 900, cam = camera.clone(), way = SIDE, flat = Math.hypot(way.x, way.z), t = new T.Vector3(0, 0, 0), v = new T.Vector3();
    const top = big ? 84 : 56, bottom = big ? 98 : 16, room = [big ? Math.max(w * .5, w - 640) : w - 28, h - top - bottom], points = D.county.map(([lat, lon]) => { const [x, z] = pos(lat, lon); return [x, 0, z]; }).concat(cols.map(m => [m.position.x, m.userData.tall, m.position.z]));
    let d = 86; for (let i = 0; i < 12; i++) {
      cam.position.copy(t).addScaledVector(way, d); cam.lookAt(t); cam.updateMatrixWorld(); const xs = [], ys = []; for (const p of points) { v.set(...p).project(cam); xs.push((v.x + 1) / 2 * w); ys.push((1 - v.y) / 2 * h); }
      const l = Math.min(...xs), r = Math.max(...xs), a = Math.min(...ys), b = Math.max(...ys), mile = h / (2 * d * Math.tan(cam.fov * Math.PI / 360));
      const over = ((l + r) / 2 - w / 2) / mile / flat, near = ((a + b) / 2 - (top + (h - bottom)) / 2) / mile / way.y / flat;      // how far off center, across and toward the camera
      t.x += way.z * over + way.x * near; t.z += -way.x * over + way.z * near; d = Math.min(145, d * Math.max((r - l) / room[0], (b - a) / room[1]));
    }
    return [t, d];
  }
  const home = now => { const [t, d] = fit(); go3d(t, t.clone().add(SIDE.clone().multiplyScalar(d)), now); homeAt = fly?.p || camera.position.clone(); };
  // The reset button only shows once there is something to reset.
  const away = () => !!selected || tour >= 0 || (fly?.p || camera.position).distanceTo(homeAt) > .5;

  function update(r) {
    if (!ready) return; const by = new Map(r.segs.map(g => [g.route + '-' + g.seg, g]));
    // Smaller selections are drawn taller so they can be read. The page says so.
    const up = (state.year === 'all' ? 1 : 3.2) * { all: 1, damage: 1.4, hurt: 2.5, severe: 12 }[state.sev];
    for (const m of cols) { const g = by.get(m.userData.g.route + '-' + m.userData.g.seg); m.userData.now = g; if (g) { m.userData.to = Math.max(.05, g.n * HEIGHT * up); m.userData.c = onlyCount() ? new T.Color(g.n ? '#d63a00' : '#d3d3d9') : COLORS[g.level]; } }
    $('scale').textContent = up === 1 ? '' : `Columns are drawn ${+up.toFixed(1)} times taller for this selection.`;
    focus(); marks(); card(); dirty = true;
  }
  function focus() {      // zoomed in: hide the columns, narrow the road, and stack one block per crash
    if (selected && !selected.userData.now) selected = null;
    wide.visible = !selected; slim.visible = !!selected; for (const m of cols) m.visible = !!m.userData.now && !selected;
    if (blocks) { scene.remove(blocks); blocks.traverse(b => b.geometry?.dispose()); blocks = null; } if (!selected) return;
    blocks = new T.Group(); const g = selected.userData.g, steps = Array.from({ length: 21 }, (_, i) => onRoad(g.route, g.seg + g.len * i / 20).slice(0, 2)); blocks.add(ribbons([steps], .1, .032, '#1d1d1f')); const stack = {}, geo = new T.BoxGeometry(.036, .026, .036);
    const list = compute().crashes.filter(c => c[0] === g.route && Math.abs(c[10] - g.seg - g.len / 2) < 1.6).sort((a, b) => b[3] - a[3]);
    const mats = [0, 1].map(dim => CRASH.map(c => new T.MeshStandardMaterial({ color: c, roughness: .6, transparent: !!dim, opacity: dim ? .28 : 1 })));
    for (const c of list) { const bin = Math.round(c[10] / .04) * .04, [x, z, a] = onRoad(g.route, bin), side = c[11] === 1 ? 1 : c[11] === 2 ? -1 : 0, key = bin.toFixed(2) + side, i = stack[key] = (stack[key] || 0) + 1;
      const m = new T.Mesh(geo, mats[c[1] === g.seg ? 0 : 1][c[3]]); m.position.set(x - Math.sin(a) * side * .1, .03 + i * .03, z + Math.cos(a) * side * .1); m.rotation.y = -a; m.userData = { crash: c }; blocks.add(m); }
    scene.add(blocks);
  }
  function marks() {      // name the columns that matter right now
    labels.filter(l => l.cls === 'hot').forEach(l => l.s.remove()); labels = labels.filter(l => l.cls !== 'hot'); if (selected) return;
    const stop = TOUR[tour]?.at, live = cols.filter(m => m.userData.now);
    const show = stop ? live.filter(m => stop.some(([r, s]) => m.userData.g.route === r && m.userData.g.seg === s)) : live.filter(m => onlyCount() ? m.userData.now.n > 1 : m.userData.now.level > 1).sort((a, b) => onlyCount() ? b.userData.now.n - a.userData.now.n : b.userData.now.x - a.userData.now.x).reduce((kept, m) => kept.length < ($('gl').clientWidth < 600 ? 1 : 3) && kept.every(k => k.position.distanceTo(m.position) > 4) ? [...kept, m] : kept, []);
    const across = m => m.position.x * SIDE.z - m.position.z * SIDE.x, right = Math.max(...show.map(across));      // left to right on the starting view
    for (const m of show) { label(m.userData.g.where.title, 'hot', () => [m.position.x, m.userData.h + .4, m.position.z]).append(make('small', { textContent: `${m.userData.now.n} crashes` + (fair(m.userData.now) ? `, ${times(m.userData.now.x)} average` : '') })); labels.at(-1).side = stop ? (m.userData.g.route === 5 ? -1 : 1) : across(m) === right ? 1 : -1; }      // names open away from each other: by highway on a tour stop, and otherwise only the farthest right one opens right
  }
  function frame() {
    if ($('view-map').hidden) return;
    if (fly) { fly.k = Math.min(1, fly.k + 1 / fly.frames); const e = fly.k < .5 ? 4 * fly.k ** 3 : 1 - (-2 * fly.k + 2) ** 3 / 2; controls.target.lerpVectors(fly.t0, fly.t, e); camera.position.lerpVectors(fly.p0, fly.p, e); if (fly.k === 1) fly = null; dirty = true; }
    for (const m of cols) { const u = m.userData; if (Math.abs(u.to - u.h) > .004) { u.h = calm ? u.to : u.h + (u.to - u.h) * .12; m.scale.y = u.h; dirty = true; } if (!m.material.color.equals(u.c)) { m.material.color.lerp(u.c, calm ? 1 : .15); if (Math.abs(m.material.color.r - u.c.r) + Math.abs(m.material.color.g - u.c.g) < .004) m.material.color.copy(u.c); dirty = true; } }
    controls.update(); if (!dirty) return; dirty = false; $('mapnav').hidden = !away(); renderer.render(scene, camera); names();
  }
  const ORDER = ['hot', 'shield', 'street', 'town', 'minor', 'mark', 'river'];
  function names() {      // put each name on screen, most important first, and skip any that would overlap
    const w = $('gl').clientWidth, h = $('gl').clientHeight, big = innerWidth > 900, P1 = $('panel'), P2 = $('side'), v = new T.Vector3(), used = [], d = camera.position.distanceTo(controls.target);
    for (const l of [...labels].sort((a, b) => ORDER.indexOf(a.cls) - ORDER.indexOf(b.cls))) {
      v.set(...l.at()).project(camera); const on = l.show(d) && v.z < 1, lw = l.s.offsetWidth, lh = l.s.offsetHeight; let x = (v.x + 1) / 2 * w - lw / 2, y = (1 - v.y) / 2 * h - lh; if (l.side) x += l.side * (lw / 2 - (TOUR[tour]?.at ? 18 : 0)); if (l.cls === 'street' || l.cls === 'river' || l.cls === 'mark') { x += lw / 2 + (selected ? 46 : 16); y += lh / 2; }
      if (l.cls === 'hot' && on) x = Math.max(big && y < P1.offsetTop + P1.offsetHeight + 6 ? P1.offsetLeft + P1.offsetWidth + 8 : 6, Math.min((big && y < P2.offsetTop + P2.offsetHeight + 6 ? P2.offsetLeft - 8 : w - 6) - lw, x));      // keep the key labels on screen and clear of the panels
      for (let i = 0; i < 40 && used.some(u => x < u[0] + u[2] + 4 && x + lw + 4 > u[0] && y < u[1] + u[3] + 3 && y + lh + 3 > u[1]); i++) y -= l.cls === 'hot' ? 6 : 0;
      const hit = !on || x < 0 || x + lw > w || used.some(u => x < u[0] + u[2] && x + lw > u[0] && y < u[1] + u[3] && y + lh > u[1]);
      l.s.style.visibility = hit ? 'hidden' : 'visible'; l.s.style.transform = `translate(${x}px,${y}px)`; if (!hit) used.push([x, y, lw, lh]);
    }
  }
  function pointer() {
    const ray = new T.Raycaster(), c = $('gl'); let down = null;
    const pick = e => { const b = c.getBoundingClientRect(); ray.setFromCamera(new T.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), camera); return ray.intersectObjects(blocks ? blocks.children.filter(b => b.userData.crash) : cols.filter(m => m.visible))[0]?.object; };
    c.onpointermove = e => { if (e.buttons) return hideTip(); const m = pick(e); c.style.cursor = m ? 'pointer' : 'grab'; if (!m) return hideTip(); const k = m.userData.crash; if (k) tip(e, WORDS[k[3]][0], crashLines(k)); else tip(e, m.userData.g.where.title, segLines(m.userData.now)); };
    c.onpointerleave = hideTip; c.onpointerdown = e => { down = [e.clientX, e.clientY]; };
    c.onpointerup = e => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6) { const m = pick(e); if (!m) return; const k = m.userData.crash; if (k && (k[0] !== selected.userData.g.route || k[1] === selected.userData.g.seg)) return; choose(k ? column(k[0], k[1]) : m); } };
  }
  const column = (r, s) => cols.find(m => m.userData.g.route === r && m.userData.g.seg === s);
  const beside = d => { const g = selected?.userData.g, m = g && column(g.route, g.seg + d); return m?.userData.now ? m : null; };      // the next mile south (-1) or north (1)
  function step(d) { const m = beside(d); if (m) choose(m); }
  const crashLines = k => [`${MONTHS[k[6] - 1]} ${k[2]}, around ${clock(k[4])}`, `${TYPES[D.types[k[5]]][0]}, ${LIGHT[k[8]].toLowerCase()}`, ['Direction not recorded', 'Northbound', 'Southbound'][k[11]]];
  const showMap = () => { if (innerWidth <= 900 && scrollY > 80) scrollTo({ top: 0 }); };      // on a phone the map sits above the panel
  function choose(m) { showMap(); stop(); if (TOUR[tour]?.sev) state.sev = 'all'; tour = -1; selected = m; draw(); if (!selected) return; const [x, z] = onRoad(m.userData.g.route, m.userData.g.seg + m.userData.g.len / 2); view([x, 0, z], 3.4, false, [.05, .74, .67]); }
  function go(i) {
    stop(); tour = i; selected = null; Object.assign(state, { route: 'all', year: 'all', sev: TOUR[i].sev || 'all' }); draw(); const at = TOUR[i].at; if (!at) return home();
    const ms = cols.filter(m => at.some(([r, s]) => m.userData.g.route === r && m.userData.g.seg === s)); view([ms.reduce((a, m) => a + m.position.x, 0) / ms.length, 4, ms.reduce((a, m) => a + m.position.z, 0) / ms.length], 33);
  }
  const button = (text, fn, go) => make('button', { className: 'btn' + (go ? ' go' : ''), textContent: text, onclick: fn });

  // The close-up in the panel: this mile drawn like a paper map, north at the top.
  // Southbound crashes sit left of the road and northbound right, the way the lanes really are.
  function closeUp(host, g) {
    const W = host.clientWidth || 300, H = 162, pad = .18, a = g.seg - pad, b = g.seg + g.len + pad, y = m => H - 12 - (m - a) / (b - a) * (H - 30), mid = 92, svg = el(host, 'svg', { height: H, role: 'img', 'aria-label': `Close-up of this mile with ${g.where.inside.map(c => c[1]).join(', ') || 'no cross streets'}` });
    el(svg, 'rect', { x: 0, y: y(g.seg + g.len), width: W, height: y(g.seg) - y(g.seg + g.len), rx: 12, fill: '#f5f5f7' }); el(svg, 'text', { x: mid - 12, y: 11, 'text-anchor': 'end' }, 'Southbound'); el(svg, 'text', { x: mid + 12, y: 11 }, 'Northbound');
    let last = 1e9; for (const c of P.crossings[g.route].filter(c => c[0] > a && c[0] < b)) { const cy = y(c[0]), ty = Math.min(cy + 4, last - 16); last = ty; const river = c[2] === 'river'; el(svg, 'line', { x1: 14, x2: W - 128, y1: cy, y2: cy, stroke: river ? '#8fc3e0' : '#b4b4ba', 'stroke-width': river ? 3 : 2 }); if (Math.abs(ty - cy - 4) > 1) el(svg, 'line', { x1: W - 128, x2: W - 122, y1: cy, y2: ty - 4, stroke: '#b4b4ba' });
      const name = c[1].length > 17 ? (c[1].split(' / ').find(s => !s.startsWith('Hwy')) || c[1]).replace('Martin Luther King Jr', 'MLK') .replace('Stockton Deep Water', 'Deep Water') : c[1]; el(svg, 'text', { x: W - 119, y: ty, class: river ? '' : 'b' }, name); }
    el(svg, 'line', { x1: mid, x2: mid, y1: 18, y2: H - 4, stroke: '#3a3a3e', 'stroke-width': 7 });
    const list = compute().crashes.filter(c => c[0] === g.route && c[1] === g.seg).sort((p, q) => p[3] - q[3]), stack = {}, bin = c => Math.round(c[10] / .05) + (c[11] === 2 ? 'S' : 'N'), size = {}; list.forEach(c => { size[bin(c)] = (size[bin(c)] || 0) + 1; });
    for (const c of list) { const k = bin(c), i = stack[k] = (stack[k] || 0) + 1, side = c[11] === 2 ? -1 : 1, room = side < 0 ? 78 : W - 128 - mid - 6, step = Math.min(7.5, room / size[k]); const m = el(svg, 'circle', { cx: mid + side * (3 + i * step), cy: y(Math.min(g.seg + g.len, Math.max(g.seg, parseInt(k) * .05))), r: 3.3, fill: CRASH[c[3]], stroke: '#fff', 'stroke-width': .7 }); hover(m, WORDS[c[3]][0], () => crashLines(c)); }
  }
  function cluster(g) {      // the cross street with the most crashes right around it
    const list = compute().crashes.filter(c => c[0] === g.route && c[1] === g.seg), seen = g.where.inside.filter(isRoad), best = (seen.length ? seen : g.where.inside).map(c => [near(g.route, c[0], list), c[1], c[2]]).sort((a, b) => b[0] - a[0])[0];
    return best && best[0] > 1 && list.length > 4 ? `${best[0]} of the ${list.length} were within a quarter mile of ${the(best[1])}.` : '';
  }
  function card() {
    $('south').hidden = $('north').hidden = !selected; $('south').disabled = !beside(-1); $('north').disabled = !beside(1); $('panel').scrollTop = 0;
    $('mileKey').hidden = !!selected; $('mileNote').textContent = onlyCount() ? 'Taller means more crashes. There are too few of these to score miles fairly.' : 'Taller means more crashes. Color shows how each mile compares with average, after allowing for truck traffic.'; $('dotKey3d').hidden = !selected; const c = $('card'), h = make('h2'), p = make('p'), b = make('div', { className: 'btns' }); c.replaceChildren();
    if (selected) {
      const g = selected.userData.now, bad = compute({ ...state, sev: state.sev === 'damage' ? 'damage' : 'severe' }).crashes.filter(k => k[0] === g.route && k[1] === g.seg && k[3] < 2).length, mid = D.road[g.route].find(q => q[0] >= g.where.main?.[0] || !g.where.main && q[0] >= g.seg + .5) || D.road[g.route].at(-1);
      h.textContent = g.where.title; p.textContent = g.where.text; const zoom = make('div', { id: 'zoom' }), dl = make('dl'), stat = (v, t) => dl.append(make('div', {}, make('dt', { textContent: t }), make('dd', { textContent: v })));
      stat(g.n, g.n === 1 ? 'crash' : 'crashes'); stat(fair(g) ? times(g.x) : 'Too few', fair(g) ? 'the average' : 'to compare fairly'); stat(bad, 'killed or badly hurt');
      // California's white roadside markers show the route, the county and the postmile.
      const marker = make('div', { className: 'marker', title: 'The white roadside marker near the start of this mile' }, `${g.route}`, make('br'), 'SJ', make('br'), g.pm.replace(/0$/, ''));
      c.append(make('div', { className: 'where' }, shield(g.route, 40), h, marker), dl, zoom, ...(cluster(g) ? [make('p', { textContent: cluster(g) })] : []), ...(g.where.inside.length ? [] : [p]),
        make('p', {}, make('a', { href: `https://www.google.com/maps/search/?api=1&query=${mid[1]},${mid[2]}`, target: '_blank', rel: 'noopener', textContent: 'See this spot in Google Maps' })), make('p', { className: 'fine', textContent: `About ${fmt(g.trucks)} trucks a day use this mile.` })); closeUp(zoom, g);
    } else if (tour >= 0) {
      h.textContent = TOUR[tour].t; p.textContent = TOUR[tour].p(); const back = button('Back', () => go(tour - 1)); back.disabled = !tour;
      b.append(back, tour < TOUR.length - 1 ? button('Next', () => go(tour + 1), true) : button('Finish', reset, true), make('span', { textContent: `${tour + 1} of ${TOUR.length}` })); c.append(h, p, b);
    } else { h.textContent = 'Every mile, side by side'; p.textContent = 'Select a column to zoom in and see exactly where on the road each crash was. Or take the tour for the main findings.'; b.append(button('Start the tour', () => go(0), true)); c.append(h, p, b); }
  }
  // Back to the whole county from anywhere. The highway, year and crash filters stay as they were.
  function reset() {
    const was = TOUR[tour]?.sev; if (playing) state.year = 'all'; stop(); tour = -1; selected = null; if (was) state.sev = 'all';
    showMap(); $('find').value = ''; $('findMsg').textContent = ''; hideTip(); draw(); home(); if (fly) fly.frames = 40; if (document.activeElement !== $('find')) $('gl').focus({ preventScroll: true });
  }
  function stop() { clearInterval(playing); playing = null; if ($('play')) $('play').textContent = 'Play years'; }
  function play() {
    if (playing) { stop(); return set('year', 'all'); }
    tour = -1; if (selected) { selected = null; home(); } let i = 0; const step = () => { if (i === YEARS.length) { stop(); return set('year', 'all'); } set('year', String(YEARS[i++])); };
    $('play').textContent = 'Stop'; step(); playing = setInterval(step, 2200);
  }
  function bar() { const b = $('bar'); filters(b); b.querySelectorAll('.seg button').forEach(x => x.addEventListener('click', stop)); b.querySelectorAll('.pick').forEach(x => x.addEventListener('change', stop)); const p = button('Play years', play); p.id = 'play'; b.append(p); }
  function search() {
    const spots = [5, 99].flatMap(r => P.crossings[r].filter(isRoad).map(c => { const s = Math.min(Math.floor(c[0]), r === 5 ? 49 : 38), city = townOf(r, c[0]).match(/^in (?:north )?([\w ]+)/)?.[1]; return { text: `${c[1]}${city ? ', ' + city : ''} (${HWY[r]})`, r, s }; })), box = $('find');
    $('spots').append(...spots.map(s => make('option', { value: s.text })));
    const find = exact => { const q = box.value.trim().toLowerCase().replace(/\broad\b/, 'rd').replace(/\blane\b/, 'ln').replace(/\bavenue\b/, 'ave').replace(/\bstreet\b/, 'st').replace(/\bhighway\b/, 'hwy'), hit = q && (spots.find(s => s.text.toLowerCase() === box.value.trim().toLowerCase()) || !exact && spots.find(s => s.text.toLowerCase().includes(q)));
      $('findMsg').textContent = hit || !q || exact ? '' : 'No cross street by that name. Try one near it.'; if (hit) { state.route = 'all'; choose(column(hit.r, hit.s)); } };
    box.addEventListener('input', () => find(true)); box.addEventListener('change', () => find(false));
  }
  // Outline the map only for someone moving around with the Tab key, not after a click or Esc.
  addEventListener('keydown', e => { if (e.key === 'Tab') document.body.classList.add('tabbing'); }); addEventListener('pointerdown', () => document.body.classList.remove('tabbing'));
  addEventListener('keydown', e => { if ($('view-map').hidden) return; if (e.key === 'Escape') return reset(); if (e.target.closest?.('input')) return; const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; if (selected) step(d); else if (tour >= 0 && TOUR[tour + d]) go(tour + d); });
  function start() { if (ready) return; try { build(); update(compute()); } catch (err) { console.error(err); $('card').textContent = 'This browser could not start the 3D view. The overview page has all the same numbers.'; } }
  return { start, select: (r, s) => { start(); if (!ready) return; state.route = state.route === 'all' || +state.route === r ? state.route : 'all'; choose(column(r, s)); }, go, debug: () => ({ frame, renderer, camera, controls }) };
})();
route();
