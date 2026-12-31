// 観測モード「松本の空」。その時刻に松本から実際に見える空を、つかんで見回せます。
// 稜線は国土地理院の山頂データ、双眼鏡の視野は部室の五藤光学 7×50（7.1°）に合わせてあります。
import * as THREE from 'three';
import { lst, nightOf, altAz, sunAltitude, sun as sunPos } from './astro.js';
import { SKY_R, M45, eqDir } from './starfield.js';
import { createMotion, canMove } from './motion.js';

const DEG = Math.PI / 180;
const JST = 9 * 3600000;
const clamp = THREE.MathUtils.clamp;
const COMPASS = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'];
const compass = (az) => COMPASS[Math.round(az / 45) % 8];
const WIDE = 62, BINO = 7.1;

// 季節の代表日（20時30分）と、そのとき目を向ける方角
const SEASONS = { 春: [3, 20, 175, 20], 夏: [6, 25, 180, 20], 秋: [9, 25, 150, 20], 冬: [0, 25, 175, 20] };

export function createObserve({ camera, starfield, reduce, onChange }) {
    const { uniforms } = starfield;
    const root = new THREE.Group();
    root.visible = false;

    // ---------- 空の地色（薄明と、地平線ちかくの明るさ） ----------
    const airMat = new THREE.ShaderMaterial({
        uniforms: { uSun: { value: new THREE.Vector3(0, -1, 0) }, uAlt: { value: -30 } },
        vertexShader: /* glsl */`varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */`
            uniform vec3 uSun; uniform float uAlt; varying vec3 vP;
            void main(){
                vec3 p = normalize(vP);
                float up = max(p.y, 0.0);
                float d = smoothstep(-18.0, 1.0, uAlt);
                vec3 zen = mix(vec3(0.0016, 0.0028, 0.008), vec3(0.02, 0.06, 0.2), d * d);
                vec3 hor = mix(vec3(0.011, 0.016, 0.026), vec3(0.12, 0.2, 0.36), d * d);
                vec3 c = mix(hor, zen, 1.0 - exp(-up * 5.0));
                float az = max(dot(normalize(vec3(p.x, 0.0001, p.z)), normalize(vec3(uSun.x, 0.0001, uSun.z))), 0.0);
                c += vec3(1.0, 0.36, 0.09) * d * d * 0.7 * pow(az, 3.0) * exp(-up * 9.0);
                c += vec3(0.035, 0.024, 0.012) * exp(-up * 16.0); // 盆地の街あかり
                gl_FragColor = vec4(c, 1.0);
            }`,
        side: THREE.BackSide, depthWrite: false, depthTest: false,
    });
    const air = new THREE.Mesh(new THREE.SphereGeometry(SKY_R * 1.08, 48, 32), airMat);
    air.renderOrder = -30;
    root.add(air);

    const groundMat = new THREE.ShaderMaterial({
        uniforms: { uAlt: airMat.uniforms.uAlt },
        vertexShader: /* glsl */`attribute float aTop; varying float vTop; varying float vY; void main(){ vTop = aTop; vY = position.y / ${(SKY_R * 0.9).toFixed(1)}; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */`
            uniform float uAlt; varying float vTop; varying float vY;
            void main(){
                float d = smoothstep(-14.0, 0.0, uAlt);
                vec3 c = mix(vec3(0.0022, 0.0032, 0.0055), vec3(0.008, 0.014, 0.03), d) + vec3(0.006, 0.0085, 0.013) * smoothstep(0.05, 0.0, vY) * step(0.0, vY);
                c += vec3(0.035, 0.02, 0.008) * exp(-abs(vY) * 80.0) * 0.35;
                gl_FragColor = vec4(c, 1.0);
            }`,
        side: THREE.DoubleSide,
    });
    function buildRidge(ridge) {
        const pos = [], top = [], idx = [], R = SKY_R * 0.9, N = ridge.length;
        for (let i = 0; i <= N; i++) {
            const az = i / N * 360 * DEG, a = ridge[i % N] * DEG;
            for (const [alt, t] of [[a, 1], [0, 0.4], [-0.35, 0], [-1.57, 0]]) {
                pos.push(Math.sin(az) * Math.cos(alt) * R, Math.sin(alt) * R, -Math.cos(az) * Math.cos(alt) * R);
                top.push(t);
            }
            if (i < N) for (let k = 0; k < 3; k++) { const a0 = i * 4 + k, b0 = a0 + 4; idx.push(a0, a0 + 1, b0, b0, a0 + 1, b0 + 1); }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('aTop', new THREE.Float32BufferAttribute(top, 1));
        g.setIndex(idx);
        const m = new THREE.Mesh(g, groundMat);
        m.frustumCulled = false;
        root.add(m);
    }

    // ---------- 画面の部品 ----------
    const el = document.createElement('section');
    el.className = 'obs';
    el.hidden = true;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', '松本の空');
    el.innerHTML = `
        <div class="obs__view" tabindex="0" role="application" aria-label="星空。矢印キーで見回し、プラスとマイナスで拡大・縮小します"></div>
        <div class="obs__bino" aria-hidden="true"></div>
        <div class="obs__labels" aria-hidden="true"></div>
        <i class="obs__ring" aria-hidden="true" hidden></i>
        <header class="obs__head">
            <div><h2>松本の空</h2><p class="obs__time"></p></div>
            <div class="obs__exit"><button type="button" class="tool" data-act="close">とじる</button></div>
        </header>
        <p class="obs__tip" aria-live="polite"></p>
        <i class="obs__guide" aria-hidden="true" hidden></i>
        <p class="obs__info" aria-live="polite"></p>
        <div class="obs__dock">
            <label class="obs__night"><span data-t="set"></span><input type="range" min="0" max="1000" step="1" aria-label="時刻"><span data-t="rise"></span></label>
            <div class="obs__row">
                <div class="seg" role="group" aria-label="日付">
                    <button type="button" data-season="今夜">今夜</button>${Object.keys(SEASONS).map((s) => `<button type="button" data-season="${s}">${s}</button>`).join('')}
                </div>
                ${canMove() ? '<button type="button" class="tool" data-act="move" aria-pressed="false">空にかざす</button>' : ''}
                <select class="tool" aria-label="天体をさがす"><option value="">さがす</option></select>
                <button type="button" class="tool" data-act="lines" aria-pressed="true">星座線</button>
                <button type="button" class="tool" data-act="bino" aria-pressed="false">双眼鏡 7×50</button>
            </div>
            <p class="obs__src">稜線は、国土地理院「日本の主な山岳標高」の山頂の位置と高さから描いたおおよその形です</p>
        </div>`;
    document.body.append(el);
    const $ = (s) => el.querySelector(s);
    const view = $('.obs__view'), labels = $('.obs__labels'), ring = $('.obs__ring'), info = $('.obs__info'), range = $('input'), select = $('select'), tip = $('.obs__tip'), guide = $('.obs__guide');

    // ---------- 状態 ----------
    const S = { on: false, date: new Date(), night: null, season: '今夜', az: 180, alt: 35, fov: WIDE, wantFov: WIDE, vaz: 0, valt: 0, target: null, lines: true, bino: false, picked: null, dirty: true, theta: 0, move: false, trim: 0, live: false, guide: null };
    const motion = createMotion();
    let built = false, last = null, opener = null;

    const jst = (d) => new Date(d.getTime() + JST);
    const hm = (d) => { const j = jst(d); return `${j.getUTCHours()}:${String(j.getUTCMinutes()).padStart(2, '0')}`; };

    function setDate(date) {
        S.date = date;
        S.theta = lst(date);
        starfield.orientHorizon(date);
        starfield.setBodies(date);
        const sa = sunAltitude(date), sp = altAz(sunPos(date), S.theta);
        airMat.uniforms.uAlt.value = sa;
        airMat.uniforms.uSun.value.set(Math.sin(sp.az * DEG), 0, -Math.cos(sp.az * DEG));
        const j = jst(date);
        $('.obs__time').textContent = `${j.getUTCFullYear()}年${j.getUTCMonth() + 1}月${j.getUTCDate()}日 ${hm(date)}`;
        range.setAttribute('aria-valuetext', hm(date));
        S.dirty = true;
    }
    function setNight(around, date) {
        S.night = nightOf(around);
        $('[data-t="set"]').textContent = `日没 ${hm(S.night.set)}`;
        $('[data-t="rise"]').textContent = `日の出 ${hm(S.night.rise)}`;
        const t = clamp(date.getTime(), S.night.set.getTime(), S.night.rise.getTime());
        range.value = Math.round((t - S.night.set) / (S.night.rise - S.night.set) * 1000);
        setDate(new Date(t));
        fillTargets();
    }
    function setSeason(name) {
        S.season = name;
        el.querySelectorAll('[data-season]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.season === name));
        const now = new Date();
        S.live = false;
        if (name === '今夜') {
            const n = nightOf(now);
            // 昼間に開いたら、その晩のとっぷり暮れたころを見せる
            const dark = new Date(n.set.getTime() + 110 * 60000);
            S.live = now >= dark; // いまの空なら、開いているあいだ時刻も進める
            setNight(now, now >= dark ? now : dark);
            look(155, innerWidth < 700 ? 14 : 20);
        } else {
            const [m, d, az, alt] = SEASONS[name];
            // いちばん近い年のその季節
            const y = jst(now).getUTCFullYear();
            const t = [y - 1, y, y + 1].map((q) => new Date(Date.UTC(q, m, d, 20, 30) - JST)).sort((a, b) => Math.abs(a - now) - Math.abs(b - now))[0];
            setNight(t, t);
            look(az, innerWidth < 700 ? alt - 6 : alt);
        }
        pick(null);
    }

    // さがす：いま地平線の上にあるものだけ選べる
    function fillTargets() {
        if (!starfield.sky) return;
        const list = [['M45', 'M45 プレアデス星団', M45.ra, M45.dec]];
        for (const b of starfield.bodies) list.push([b.name, b.name === '月' ? `月（月齢 ${b.age.toFixed(1)}）` : b.name, b.ra, b.dec]);
        const cons = starfield.sky.cons.filter((c) => c[2] <= 2).map((c) => [c[0], c[1], c[3], c[4]]);
        const opt = (x) => { const o = document.createElement('option'); const h = altAz({ ra: x[2], dec: x[3] }, S.theta); o.value = `${x[2]},${x[3]}`; o.textContent = h.alt > 3 ? x[1] : `${x[1]}（地平線の下）`; o.disabled = h.alt <= 3; o.dataset.name = x[1]; return o; };
        const g1 = document.createElement('optgroup'), g2 = document.createElement('optgroup');
        g1.label = '天体'; g2.label = '星座';
        g1.append(...list.map(opt)); g2.append(...cons.map(opt));
        select.replaceChildren(select.options[0], g1, g2);
        select.value = '';
    }

    function look(az, alt) { if (S.move) return; S.vaz = S.valt = 0; if (reduce || !S.on) { S.az = az; S.alt = alt; S.target = null; } else S.target = { az, alt }; S.dirty = true; }
    function lookAtEq(ra, dec) { if (S.move) { S.guide = eqDir(ra, dec); S.dirty = true; return; } const h = altAz({ ra, dec }, S.theta); look(h.az, h.alt); }

    // ---------- 名札 ----------
    const pool = [];
    const v = new THREE.Vector3();
    function project(dir) {
        v.copy(dir).multiplyScalar(100).project(camera);
        return v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05 ? [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight] : null;
    }
    const tmp = new THREE.Vector3();
    const eqWorld = (ra, dec) => eqDir(ra, dec, tmp).applyQuaternion(starfield.group.quaternion);
    const horDir = (az, alt) => tmp.set(Math.sin(az * DEG) * Math.cos(alt * DEG), Math.sin(alt * DEG), -Math.cos(az * DEG) * Math.cos(alt * DEG));
    function layout() {
        const { sky, stars, bodies } = starfield;
        if (!sky) return;
        const want = [], f = S.fov, narrow = innerWidth < 700;
        // 山のかげに入ったものには名札を付けない
        const hidden = (d) => Math.asin(clamp(d.y, -1, 1)) / DEG < sky.ridge[Math.round((Math.atan2(d.x, -d.z) / DEG + 360) * 2) % sky.ridge.length];
        const put = (dir, text, cls, dy = 0) => { if (cls === 'is-dir' ? dir.y < -0.03 : cls !== 'is-peak' && hidden(dir)) return; const p = project(dir); if (p && p[1] < innerHeight - (narrow ? 158 : 120)) want.push([p[0], p[1] + dy, text, cls]); };
        if (!S.bino) {
            COMPASS.forEach((n, i) => put(horDir(i * 45, 0), n, 'is-dir', 4));
            if (f > 20) for (const [n, az, alt] of sky.peaks) put(horDir(az, alt), n, 'is-peak', -12);
        }
        for (const b of bodies) put(eqWorld(b.ra, b.dec), b.name, 'is-body', 16);
        const lim = f > 50 ? (narrow ? 1.0 : 1.7) : f > 30 ? 2.4 : f > 14 ? 3.6 : 5.6;
        for (const [i, n] of sky.names) {
            if (stars.mag[i] > lim) break;
            tmp.fromArray(stars.pos, i * 3).divideScalar(SKY_R).applyQuaternion(starfield.group.quaternion);
            put(tmp, n, 'is-star', 15);
        }
        if (S.lines && !S.bino) for (const c of sky.cons) if (c[2] <= (f > 50 ? (narrow ? 1 : 2) : 3)) put(eqWorld(c[3], c[4]), c[1], 'is-con');
        const placed = [];
        let n = 0;
        for (const [x, y, text, cls] of want) {
            const w = text.length * 7 + 6;
            if (n > 70 || placed.some((q) => Math.abs(q[0] - x) < q[2] + w && Math.abs(q[1] - y) < 17)) continue;
            if (S.bino && Math.hypot(x - innerWidth / 2, y - innerHeight / 2) > Math.min(innerWidth, innerHeight) * 0.4) continue;
            placed.push([x, y, w]);
            const s = pool[n] || (pool[n] = labels.appendChild(document.createElement('span')));
            if (s.textContent !== text) s.textContent = text;
            if (s.className !== cls) s.className = cls;
            s.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
            s.hidden = false;
            n++;
        }
        for (; n < pool.length; n++) pool[n].hidden = true;
        if (S.picked) {
            const p = S.picked.dir ? project(tmp.copy(S.picked.dir).applyQuaternion(starfield.group.quaternion)) : null;
            ring.hidden = !p;
            if (p) ring.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px) translate(-50%, -50%)`;
        } else ring.hidden = true;
        // かざしているときに「さがす」と、画面の外にある相手のほうへ矢印を出す
        guide.hidden = !S.guide;
        if (S.guide) {
            v.copy(S.guide).applyQuaternion(starfield.group.quaternion).applyQuaternion(inv.copy(camera.quaternion).invert());
            const off = v.angleTo(FWD) / DEG;
            if (off < S.fov * 0.16) { S.guide = null; guide.hidden = true; } else {
                const a = Math.atan2(v.x, v.y), R = Math.min(innerWidth, innerHeight) * 0.36;
                guide.style.transform = `translate(${(innerWidth / 2 + Math.sin(a) * R).toFixed(1)}px, ${(innerHeight / 2 - Math.cos(a) * R).toFixed(1)}px) translate(-50%, -50%) rotate(${a.toFixed(3)}rad)`;
            }
        }
    }
    const FWD = new THREE.Vector3(0, 0, -1), inv = new THREE.Quaternion();

    // タップした星の名前・明るさ・方角
    function pick(p) {
        S.picked = p;
        S.dirty = true;
        info.textContent = p ? p.text : '';
        el.classList.toggle('has-info', !!p);
    }
    function describe(dir, name, mag, extra = '') {
        const w = tmp.copy(dir).applyQuaternion(starfield.group.quaternion);
        const alt = Math.asin(clamp(w.y, -1, 1)) / DEG, az = (Math.atan2(w.x, -w.z) / DEG + 360) % 360;
        return `${name}${extra}　${mag === null ? '' : `${mag.toFixed(1)}等　`}${compass(az)}・高度${Math.round(alt)}°`;
    }
    function pickAt(x, y) {
        const { stars, sky, bodies } = starfield;
        if (!stars) return;
        let best = null, score = 26;
        for (const b of bodies) {
            const p = project(eqWorld(b.ra, b.dec));
            if (!p) continue;
            const d = Math.hypot(p[0] - x, p[1] - y) - 10;
            if (d < score && eqWorld(b.ra, b.dec).y > 0) { score = d; const dir = eqDir(b.ra, b.dec); best = { dir, text: describe(dir, b.name, b.name === '月' ? null : b.mag, b.name === '月' ? `　月齢${b.age.toFixed(1)}` : '') }; }
        }
        const limit = S.fov > 30 ? 5.2 : 8.2;
        for (let i = 0; i < stars.count && stars.mag[i] < limit; i++) {
            tmp.fromArray(stars.pos, i * 3).divideScalar(SKY_R).applyQuaternion(starfield.group.quaternion);
            if (tmp.y < 0.01) continue;
            const p = project(tmp);
            if (!p) continue;
            const d = Math.hypot(p[0] - x, p[1] - y) + stars.mag[i] * 1.6;
            if (d < score) { score = d; best = { i }; }
        }
        if (best && best.i !== undefined) {
            const n = sky.names.find((q) => q[0] === best.i);
            const dir = new THREE.Vector3().fromArray(stars.pos, best.i * 3).normalize();
            best = { dir, text: describe(dir, n ? n[1] : '名前のついていない星', stars.mag[best.i], n && n[2] ? `（${n[2]}）` : '') };
        }
        pick(best);
    }

    // ---------- 操作 ----------
    const ptr = new Map();
    let moved = 0, pinch = 0, lastT = 0;
    view.addEventListener('pointerdown', (e) => { view.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; pinch = 0; S.vaz = S.valt = 0; S.target = null; lastT = e.timeStamp; view.classList.add('is-grab'); });
    view.addEventListener('pointermove', (e) => {
        const p = ptr.get(e.pointerId);
        if (!p) return;
        const dx = e.clientX - p[0], dy = e.clientY - p[1];
        p[0] = e.clientX; p[1] = e.clientY;
        if (ptr.size === 2) {
            const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
            if (pinch && !S.bino) S.wantFov = S.fov = clamp(S.fov * pinch / d, 8, 80);
            pinch = d; moved = 99; S.dirty = true;
            return;
        }
        moved += Math.abs(dx) + Math.abs(dy);
        const k = S.fov / innerHeight, dt = Math.max(8, e.timeStamp - lastT) / 1000;
        lastT = e.timeStamp;
        const daz = -dx * k / Math.max(0.25, Math.cos(S.alt * DEG)), dalt = dy * k;
        if (S.move) { S.trim += daz; S.dirty = true; return; } // かざしているあいだは、方角のずれを手で合わせる
        S.az += daz; S.alt += dalt;
        S.vaz = S.vaz * 0.6 + daz / dt * 0.4; S.valt = S.valt * 0.6 + dalt / dt * 0.4;
        S.dirty = true;
    });
    const up = (e) => {
        if (!ptr.delete(e.pointerId)) return;
        view.classList.toggle('is-grab', ptr.size > 0);
        if (e.type === 'pointerup' && moved < 6) { S.vaz = S.valt = 0; pickAt(e.clientX, e.clientY); }
        if (reduce || e.timeStamp - lastT > 80) S.vaz = S.valt = 0;
    };
    view.addEventListener('pointerup', up);
    view.addEventListener('pointercancel', up);
    view.addEventListener('wheel', (e) => { e.preventDefault(); if (!S.bino) S.wantFov = clamp(S.wantFov * Math.exp(e.deltaY * 0.0012), 8, 80); }, { passive: false });
    view.addEventListener('keydown', (e) => {
        const k = S.fov / 12, m = { ArrowLeft: [-k, 0], ArrowRight: [k, 0], ArrowUp: [0, k], ArrowDown: [0, -k] }[e.key];
        if (m) { S.target = null; S.az += m[0]; S.alt += m[1]; S.dirty = true; e.preventDefault(); }
        else if ((e.key === '+' || e.key === '=' || e.key === ';') && !S.bino) S.wantFov = clamp(S.wantFov * 0.85, 8, 80);
        else if (e.key === '-' && !S.bino) S.wantFov = clamp(S.wantFov / 0.85, 8, 80);
        else if (e.key === 'Enter' || e.key === ' ') { pickAt(innerWidth / 2, innerHeight / 2); e.preventDefault(); }
    });
    range.addEventListener('input', () => { S.live = false; setDate(new Date(S.night.set.getTime() + (S.night.rise - S.night.set) * range.value / 1000)); });
    range.addEventListener('change', fillTargets);
    select.addEventListener('change', () => {
        const o = select.selectedOptions[0];
        if (!o || !o.value) return;
        const [ra, dec] = o.value.split(',').map(Number);
        lookAtEq(ra, dec);
        const dir = eqDir(ra, dec);
        if (o.parentElement.label === '天体') pick({ dir, text: describe(dir, o.dataset.name, null) });
        else { pick(null); info.textContent = ''; }
        select.value = '';
    });
    function setBino(on) {
        S.bino = on;
        el.classList.toggle('is-bino', on);
        $('[data-act="bino"]').setAttribute('aria-pressed', on);
        S.wantFov = on ? binoFov() : WIDE;
        if (on && S.picked && S.picked.dir) { const w = tmp.copy(S.picked.dir).applyQuaternion(starfield.group.quaternion); look((Math.atan2(w.x, -w.z) / DEG + 360) % 360, Math.asin(w.y) / DEG); }
        S.dirty = true;
    }
    // ---------- 空にかざす（スマホの向きに合わせる） ----------
    let tipTimer = 0;
    function say(text, ms = 9000) {
        tip.textContent = text;
        el.classList.toggle('has-tip', !!text);
        clearTimeout(tipTimer);
        if (text && ms) tipTimer = setTimeout(() => el.classList.remove('has-tip'), ms);
    }
    function follow() {
        // 夜なら、いまの時刻の空にそろえて進める
        const now = new Date();
        if (now > S.night.set && now < S.night.rise) { range.value = Math.round((now - S.night.set) / (S.night.rise - S.night.set) * 1000); setDate(now); return true; }
        return false;
    }
    let moveSince = 0, warned = false, tick = 0;
    function setMove(on) {
        const b = $('[data-act="move"]');
        if (!on) {
            const was = S.move;
            S.move = false; S.guide = null;
            motion.stop();
            b?.setAttribute('aria-pressed', false);
            if (was) { say(''); S.vaz = S.valt = 0; S.target = null; S.dirty = true; }
            return;
        }
        motion.start().then((ok) => {
            if (!S.on) { motion.stop(); return; }
            if (!ok) { say('向きのセンサーが許可されなかったので、かざして見られません。ページを開き直すと、もう一度えらべます。'); return; }
            S.move = true; S.trim = 0; S.target = null; S.vaz = S.valt = 0; warned = false; moveSince = performance.now();
            b.setAttribute('aria-pressed', true);
            if (S.season === '今夜') S.live = follow();
            say(`スマホを空に向けてください。ずれていたら、横になぞると方角を合わせられます。${S.season === '今夜' && !S.live ? 'まだ明るいので、出ているのは今夜の空です。' : ''}`);
        }).catch(() => say('この端末では、向きを読み取れませんでした。'));
    }
    // 視野円の直径（画面の短いほうの 82%）が 7.1° になる画角
    const binoFov = () => 2 * Math.atan(Math.tan(BINO / 2 * DEG) * innerHeight / (Math.min(innerWidth, innerHeight) * 0.82)) / DEG;
    el.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.season) setSeason(b.dataset.season);
        else if (b.dataset.act === 'close') close();
        else if (b.dataset.act === 'move') setMove(!S.move);
        else if (b.dataset.act === 'bino') setBino(!S.bino);
        else if (b.dataset.act === 'lines') { S.lines = !S.lines; b.setAttribute('aria-pressed', S.lines); S.dirty = true; }
    });
    el.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); close(); return; }
        if (e.key !== 'Tab') return;
        el.classList.add('is-key');
        const f = [...el.querySelectorAll('button, input, select, [tabindex="0"]')];
        const a = f[0], z = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { z.focus(); e.preventDefault(); } else if (!e.shiftKey && document.activeElement === z) { a.focus(); e.preventDefault(); }
    });

    // ---------- 出入り（いちど暗転する） ----------
    const others = () => [...document.body.children].filter((n) => n !== el && n.id !== 'sky' && !/SCRIPT/.test(n.tagName));
    const fade = (fn) => { document.documentElement.classList.add('is-dark'); setTimeout(() => { fn(); document.documentElement.classList.remove('is-dark'); }, reduce ? 0 : 420); };
    function open({ season = '今夜', find = null, bino = false } = {}) {
        if (S.on) return;
        opener = document.activeElement;
        starfield.ready.then(() => fade(() => {
            if (!built) { built = true; buildRidge(starfield.sky.ridge); }
            last = { gain: uniforms.uGain.value, deep: uniforms.uDeep.value, tw: uniforms.uTwinkle.value };
            uniforms.uHorizon.value = 1;
            uniforms.uGain.value = 2.4;
            starfield.showBodies(true);
            root.visible = true;
            el.hidden = false;
            others().forEach((n) => { n.inert = true; });
            // 赤色灯のボタンは、開いているあいだこちらの見出しに移しておく
            const red = document.querySelector('.tools .tool--red');
            if (red) $('.obs__exit').prepend(red);
            document.documentElement.classList.add('is-observing');
            setSeason(season);
            S.fov = S.wantFov = WIDE;
            S.on = true;
            if (find) lookAtEq(find.ra, find.dec);
            S.az = S.target ? S.target.az : S.az; S.alt = S.target ? S.target.alt : S.alt; S.target = null;
            if (bino) setBino(true);
            onChange(true);
            view.focus({ preventScroll: true });
        }));
    }
    function close() {
        if (!S.on) return;
        fade(() => {
            S.on = false;
            setMove(false);
            setBino(false);
            pick(null);
            root.visible = false;
            el.hidden = true;
            starfield.showBodies(false);
            uniforms.uHorizon.value = 0;
            uniforms.uGain.value = last.gain; uniforms.uBig.value = 1; uniforms.uSize.value = 5.4; uniforms.uDeep.value = last.deep; uniforms.uTwinkle.value = last.tw;
            if (starfield.lines) starfield.lines.visible = false;
            const red = $('.tool--red');
            if (red) document.querySelector('.tools').append(red);
            others().forEach((n) => { n.inert = false; });
            document.documentElement.classList.remove('is-observing');
            onChange(false);
            setTimeout(() => opener?.focus?.({ preventScroll: true }), 80); // 見えるようになってから
        });
    }

    let lineA = 0;
    return {
        root, open, close,
        get active() { return S.on; },
        resize() { if (S.bino) S.wantFov = S.fov = binoFov(); S.dirty = true; },
        update(dt) {
            if (S.live && performance.now() - tick > 5000) { tick = performance.now(); S.live = follow(); }
            if (S.move) {
                const wait = performance.now() - moveSince;
                if (!motion.seen) { if (wait > 2500) { setMove(false); say('この端末では、向きを読み取れませんでした。'); } }
                else if (!motion.hasNorth && !warned && wait > 4000) { warned = true; say('方角を読み取れません。いちど画面を上に向けて寝かせるか、横になぞって合わせてください。', 12000); }
            } else if (S.target) {
                const k = 1 - Math.exp(-dt * 4), d = ((S.target.az - S.az + 540) % 360) - 180, e = S.target.alt - S.alt;
                S.az += d * k; S.alt += e * k; S.dirty = true;
                if (Math.abs(d) + Math.abs(e) < 0.01) S.target = null;
            } else if (!ptr.size && (S.vaz || S.valt)) {
                S.az += S.vaz * dt; S.alt += S.valt * dt;
                const f = Math.exp(-dt * 3.2);
                S.vaz *= f; S.valt *= f; S.dirty = true;
                if (Math.abs(S.vaz) + Math.abs(S.valt) < 0.05) S.vaz = S.valt = 0;
            }
            S.az = (S.az + 360) % 360;
            S.alt = clamp(S.alt, S.bino ? 1 : -4, 89.5);
            if (Math.abs(S.fov - S.wantFov) > 0.01) { S.fov = reduce ? S.wantFov : Math.exp(THREE.MathUtils.lerp(Math.log(S.fov), Math.log(S.wantFov), 1 - Math.exp(-dt * 5))); S.dirty = true; }
            camera.fov = S.fov;
            camera.position.set(0, 0, 0);
            camera.up.set(0, 1, 0);
            if (S.move && motion.seen) {
                inv.copy(camera.quaternion);
                motion.read(camera.quaternion, dt, S.trim);
                if (inv.angleTo(camera.quaternion) > 0.0004) S.dirty = true;
                v.copy(FWD).applyQuaternion(camera.quaternion);
                S.az = (Math.atan2(v.x, -v.z) / DEG + 360) % 360; S.alt = Math.asin(clamp(v.y, -1, 1)) / DEG;
            } else camera.lookAt(horDir(S.az, S.alt));
            camera.updateProjectionMatrix();
            camera.updateMatrixWorld();
            // 拡大するほど暗い星まで見える。薄明のあいだは星が減る
            const dusk = THREE.MathUtils.smoothstep(airMat.uniforms.uAlt.value, -15, -2);
            uniforms.uBig.value = clamp(WIDE / S.fov / 3, 1, 2);
            uniforms.uSize.value = 7.4;
            uniforms.uDeep.value = 1.25 + 1.05 * Math.log2(WIDE / S.fov) - dusk * 4.5;
            starfield.moonMesh.scale.setScalar(clamp(S.fov / 24, 1, 2.6));
            starfield.setGlow(0.17 * (1 - dusk) * clamp(S.fov / 40, 0.25, 1), S.fov < 20 ? 0.32 * (1 - dusk) : 0.05);
            const la = S.lines && !S.bino ? 0.24 * clamp(S.fov / 40, 0.5, 1) : 0;
            lineA += (la - lineA) * (reduce ? 1 : Math.min(1, dt * 6));
            if (starfield.lines) { starfield.lines.material.opacity = lineA; starfield.lines.visible = lineA > 0.01; }
            if (S.dirty) { S.dirty = false; layout(); }
        },
    };
}
