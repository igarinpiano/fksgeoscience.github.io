// 3Dの展示物に「さわる」ための画面側。つかんで回す・たたく、部品への引出線、展示物ごとの操作盤。
import * as THREE from 'three';
import { M45 } from './starfield.js';
import { sunAltitude, altAz, lst, moon } from './astro.js';
import { SOURCES } from './spectro.js';

// 引出線の先に出す名前。文言は「地学會について」「つくったもの」にあるものだけを使う
const NOTES = {
    dome: [['tube', 'タカハシ FCT-150', '15cm屈折の「主砲」', 1, -1], ['mount', 'タカハシ EM500 Temma500', '赤道儀', -1, -1], ['dome', '天体ドーム', '約直径5 m', -1, 0.9]],
    cansat: [['wheel', 'リアクションホイール', '3軸姿勢制御', -1, 0.5], ['panel', 'ソーラーパネル', '太陽光発電', 1, -0.6], ['board', '自作基板', '', -1, -0.8]],
    crt: [['pc', 'タカハシ 計算機', 'Windows98', -1, -0.8]],
};
const SEVEN = ['アルキオネ', 'アトラス', 'エレクトラ', 'マイア', 'メローペ', 'タイゲタ', 'プレイオネ', 'ケレノ'];

export function createStage({ camera, rigs, observe, starfield, planet, reduce, coarse, canvas, parts, go }) {
    const main = document.querySelector('main');
    const column = document.querySelector('.column');
    const root = document.documentElement;

    // ---------- つかんで回す ----------
    // 文章やボタンの上では何もしない。スマホは縦がスクロール、横が回転
    const UI = 'a, button, input, select, label, dialog, .glass, .card, .nav, .hero__copy, .hero__now, h1, h2, p, ul, figure, .panel, .tools';
    let station = 'earth', shot = '', grab = null, moved = 0, last = 0;
    const turnable = () => (station === 'm45' ? null : rigs[station]);
    main.addEventListener('pointerdown', (e) => {
        if (e.button || e.target.closest(UI) || observe.active) return;
        const r = turnable();
        grab = { id: e.pointerId, x: e.clientX, y: e.clientY, r, station };
        moved = 0; last = e.timeStamp;
        if (r) { r.hold = true; r.vy = r.vp = 0; r.idle = 0; if (station === 'cansat') parts.cansat.att.hold = e.pointerType !== 'touch'; }
        root.classList.add('is-grabbing');
    });
    addEventListener('pointermove', (e) => {
        if (!grab || e.pointerId !== grab.id) return;
        const dx = e.clientX - grab.x, dy = e.clientY - grab.y, dt = Math.max(8, e.timeStamp - last) / 1000;
        grab.x = e.clientX; grab.y = e.clientY; last = e.timeStamp;
        moved += Math.abs(dx) + Math.abs(dy);
        const r = grab.r;
        if (!r) return;
        const k = grab.station === 'earth' ? 0.0042 : 0.0075, ky = e.pointerType === 'touch' ? 0 : k * 0.8;
        if (grab.station === 'cansat') {
            const a = parts.cansat.att;
            a.hold = true;
            a.a[1] += dx * k; a.a[0] = THREE.MathUtils.clamp(a.a[0] + dy * ky, -0.9, 0.9);
            a.w[1] = a.w[1] * 0.5 + dx * k / dt * 0.5; a.w[0] = a.w[0] * 0.5 + dy * ky / dt * 0.5;
            return;
        }
        r.yaw += dx * k; r.pitch += dy * ky;
        r.vy = r.vy * 0.5 + dx * k / dt * 0.5; r.vp = r.vp * 0.5 + dy * ky / dt * 0.5;
    });
    const drop = (e) => {
        if (!grab || e.pointerId !== grab.id) return;
        const { r, station: st } = grab;
        grab = null;
        root.classList.remove('is-grabbing');
        if (r) { r.hold = false; r.idle = 0; if (reduce || e.timeStamp - last > 90) r.vy = r.vp = 0; }
        if (st === 'cansat') { const a = parts.cansat.att; a.hold = false; if (e.timeStamp - last > 90) a.w[0] = a.w[1] = 0; a.w = a.w.map((w) => THREE.MathUtils.clamp(w, -9, 9)); }
        if (e.type === 'pointerup' && moved < 7) tap(e.clientX, e.clientY);
    };
    addEventListener('pointerup', drop);
    addEventListener('pointercancel', drop);

    // ---------- たたく・さわる ----------
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    function cast(x, y, obj) {
        ndc.set(x / canvas.clientWidth * 2 - 1, 1 - y / canvas.clientHeight * 2);
        ray.setFromCamera(ndc, camera);
        return ray.intersectObject(obj, true)[0];
    }
    function tap(x, y) {
        if (station === 'island' || station === 'dome') {
            const u = parts.island;
            if (u.gems.some((g) => cast(x, y, g))) { u.ring(); return; }
            const d = cast(x, y, u.domeGroup), c = cast(x, y, u.cliff);
            if (d && (!c || d.distance < c.distance)) toggleSlit();
            else if (c) u.strike(c.point.clone(), c.face.normal.clone());
        } else if (station === 'cansat' && cast(x, y, rigs.cansat.pivot)) parts.cansat.att.kick();
        else if (station === 'crt' && cast(x, y, rigs.crt.pivot)) parts.crt.degauss();
        else if (station === 'prism' && cast(x, y, rigs.prism.pivot)) { const k = Object.keys(SOURCES); setSource(k[(k.indexOf(parts.prism.state.source) + 1) % k.length]); }
    }

    // ---------- 引出線 ----------
    const NS = 'http://www.w3.org/2000/svg';
    const layer = document.createElement('div');
    layer.className = 'notes';
    layer.setAttribute('aria-hidden', 'true');
    const svg = layer.appendChild(document.createElementNS(NS, 'svg'));
    document.body.insertBefore(layer, main);
    const notes = {};
    const make = (text, sub, sx, sy, at) => {
        const path = svg.appendChild(document.createElementNS(NS, 'path')), dot = svg.appendChild(document.createElementNS(NS, 'circle'));
        dot.setAttribute('r', 2.5);
        const tag = layer.appendChild(document.createElement('span'));
        tag.className = sx < 0 ? 'is-left' : '';
        const b = tag.appendChild(document.createElement('b'));
        b.textContent = text;
        if (sub) tag.appendChild(document.createElement('i')).textContent = sub;
        return { path, dot, tag, sx, sy, at, a: 0 };
    };
    for (const [st, list] of Object.entries(NOTES)) {
        const u = parts[st === 'dome' ? 'island' : st];
        notes[st] = list.map(([m, text, sub, sx, sy]) => make(text, sub, sx, sy, (v) => u.marks[m].getWorldPosition(v)));
    }
    notes.earth = [make('松本', '', 1, -0.7, (v) => { planet.dirOf(undefined, undefined, v); return v.multiplyScalar(10.02); })];
    notes.earth[0].hide = (v) => v.clone().sub(camera.position).dot(v) > -0.6;
    starfield.ready.then(({ sky, stars }) => {
        notes.m45 = sky.names.filter((n) => SEVEN.includes(n[1]) && / ?Tau$/.test(n[2])).map((n) => {
            const right = { アトラス: 1, プレイオネ: 1 }[n[1]] ? -1 : 1; // 東（左）側の星は左へ
            return Object.assign(make(n[1], '', right, { タイゲタ: 0.1, マイア: -1.3, ケレノ: 0.1, エレクトラ: 0.5, メローペ: 0.9, アルキオネ: 0.9, プレイオネ: -0.7, アトラス: 0.6 }[n[1]], (v) => v.fromArray(stars.pos, n[0] * 3).applyQuaternion(starfield.group.quaternion).add(camera.position)), { short: true });
        });
    });
    const p = new THREE.Vector3();
    function drawNotes(near, dt) {
        const W = innerWidth, H = canvas.clientHeight, small = W < 700;
        for (const [st, list] of Object.entries(notes)) {
            list.forEach((n, i) => {
                let on = near && st === station && !observe.active && (st !== 'earth' || /limb|hero|rise/.test(shot)) && !(small && st !== 'm45' && i > 1);
                let x = 0, y = 0;
                if (on || n.a > 0.01) {
                    n.at(p);
                    if (n.hide && n.hide(p)) on = false;
                    p.project(camera);
                    x = (p.x + 1) / 2 * W; y = (1 - p.y) / 2 * H;
                    // 読みものの列にかかる引出線は出さない
                    if (column && scrollY > H * 0.3 && x - 230 < column.getBoundingClientRect().right && n.sx < 0) on = false;
                    if (p.z > 1 || x < 8 || x > W - 8 || y < 70 || y > H - 20) on = false;
                }
                n.a += ((on ? 1 : 0) - n.a) * (reduce ? 1 : Math.min(1, dt * 7));
                const show = n.a > 0.01;
                n.tag.style.visibility = n.path.style.visibility = n.dot.style.visibility = show ? 'visible' : 'hidden';
                if (!show) return;
                const d = (n.short ? 26 : small ? 34 : 62) * (0.4 + 0.6 * n.a);
                const lx = x + n.sx * d * 0.8, ly = y + n.sy * d, ex = lx + n.sx * (n.short ? 8 : small ? 12 : 26);
                n.path.setAttribute('d', `M${x.toFixed(1)} ${y.toFixed(1)}L${lx.toFixed(1)} ${ly.toFixed(1)}H${ex.toFixed(1)}`);
                n.path.style.opacity = n.dot.style.opacity = n.tag.style.opacity = n.a.toFixed(2);
                n.dot.setAttribute('cx', x); n.dot.setAttribute('cy', y);
                n.tag.style.transform = `translate(${(ex + n.sx * 7).toFixed(1)}px, ${ly.toFixed(1)}px) translate(${n.sx < 0 ? '-100%' : '0'}, -50%)`;
            });
        }
    }

    // ---------- 操作盤（いま主役の展示物に合わせて中身が変わる） ----------
    const panel = document.createElement('aside');
    panel.className = 'panel';
    panel.setAttribute('aria-label', '3Dの展示物の操作');
    main.after(panel);
    const drag = coarse ? '横になぞると' : 'つかむと';
    const PANELS = {
        earth: `<p>${drag}回ります。昼と夜の境目は、いまのとおりです</p>`,
        island: `${coarse ? '' : '<p>岩をクリックするとたたけます</p>'}<button type="button" class="tool" data-do="hammer">たたく</button><button type="button" class="tool" data-do="gem">鉱物を光らせる</button>`,
        dome: '<button type="button" class="tool" data-do="slit" aria-pressed="true">スリット</button><button type="button" class="tool is-main" data-do="sky">ここから空を見る</button>',
        cansat: `<div class="att"><canvas width="1" height="1" role="img" aria-label="姿勢のずれと、3つのホイールの回転"></canvas></div><button type="button" class="tool" data-do="kick">はじく</button><button type="button" class="tool" data-do="ctrl" aria-pressed="true">姿勢制御</button>`,
        crt: '<button type="button" class="tool" data-do="gauss">消磁する</button>',
        prism: `<div class="seg" role="group" aria-label="光源">${Object.entries(SOURCES).map(([k, s]) => `<button type="button" data-src="${k}">${s.name}</button>`).join('')}</div><button type="button" class="tool" data-do="tilt">傾ける</button>`,
        projector: `<p>${drag}回ります</p><button type="button" class="tool is-main" data-do="sky">暗くして空を見る</button>`,
        m45: '<button type="button" class="tool is-main" data-do="m45">双眼鏡で見る</button>',
    };
    let shown = null, att = null;
    function setPanel(name) {
        if (shown === name) return;
        shown = name;
        panel.innerHTML = PANELS[name] || '';
        panel.classList.remove('is-in');
        void panel.offsetWidth;
        panel.classList.add('is-in');
        att = panel.querySelector('.att canvas');
        sync();
    }
    function sync() {
        panel.querySelectorAll('[data-src]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.src === parts.prism.state.source));
        const c = panel.querySelector('[data-do="ctrl"]');
        if (c) c.setAttribute('aria-pressed', parts.cansat.att.on);
        const s = panel.querySelector('[data-do="slit"]');
        if (s) { s.setAttribute('aria-pressed', parts.island.slit.want > 0.5); s.textContent = parts.island.slit.want > 0.5 ? 'スリットを閉じる' : 'スリットを開ける'; s.removeAttribute('aria-pressed'); }
    }
    function toggleSlit() { const s = parts.island.slit; s.want = s.want > 0.5 ? 0 : 1; sync(); }
    function setSource(k) { dispatchEvent(new CustomEvent('fks:source', { detail: k })); }
    addEventListener('fks:source', (e) => { parts.prism.setSource(e.detail); sync(); });
    const actions = {
        slit: toggleSlit,
        sky: () => observe.open({ season: document.title.includes('とんぼ祭') ? '夏' : '今夜' }),
        kick: () => parts.cansat.att.kick(),
        ctrl: () => { parts.cansat.att.on = !parts.cansat.att.on; sync(); },
        gauss: () => parts.crt.degauss(),
        gem: () => parts.island.ring(),
        hammer: () => {
            const w = innerWidth, h = canvas.clientHeight;
            for (let i = 0; i < 40; i++) { const c = cast(w * (0.1 + Math.random() * 0.8), h * (0.15 + Math.random() * 0.7), parts.island.cliff); if (c) { parts.island.strike(c.point.clone(), c.face.normal.clone()); return; } }
        },
        tilt: () => { const r = rigs.prism; r.idle = 0; r.vy = r.yaw < -0.2 ? 2.6 : -2.2; },
        // M45 が沈んでいる時間なら、冬の空で見せる
        m45: () => { const now = new Date(); const alt = altAz(M45, lst(now)).alt; observe.open({ season: alt > 12 && sunAltitude(now) < -10 ? '今夜' : '冬', find: M45, bino: true }); },
    };
    panel.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.src) setSource(b.dataset.src); else actions[b.dataset.do]?.();
    });

    // 缶サットのテレメトリ：左に姿勢のずれ、右にホイール3つの回転
    const hist = new Float32Array(120);
    let hi = 0;
    function drawAtt() {
        const a = parts.cansat.att, d = Math.min(devicePixelRatio || 1, 3), cs = getComputedStyle(att), w = att.clientWidth - parseFloat(cs.paddingLeft) * 2, h = att.clientHeight - parseFloat(cs.paddingTop) * 2;
        if (w < 1) return;
        if (att.width !== Math.round(w * d)) { att.width = Math.round(w * d); att.height = Math.round(h * d); }
        const c = att.getContext('2d');
        c.setTransform(d, 0, 0, d, 0, 0);
        c.clearRect(0, 0, w, h);
        hist[hi++ % 120] = a.err;
        c.font = '12px "Zen Kaku Gothic New", sans-serif';
        c.fillStyle = 'rgb(228 236 255 / .76)';
        c.fillText('姿勢のずれ', 0, 12);
        c.fillStyle = '#fff';
        c.textAlign = 'right';
        c.fillText(`${a.err.toFixed(0)}°`, w * 0.46, 12);
        c.textAlign = 'left';
        c.beginPath();
        for (let i = 0; i < 120; i++) { const v = hist[(hi + i) % 120]; c.lineTo(i / 119 * w * 0.46, h - 3 - Math.min(1, v / 120) * (h - 24)); }
        c.strokeStyle = '#ffe66b'; c.lineWidth = 1.5; c.lineJoin = 'round'; c.stroke();
        ['x', 'y', 'z'].forEach((n, i) => {
            const cx = w * 0.6 + i * w * 0.165, cy = h * 0.6, r = Math.min(h * 0.3, w * 0.07), f = a.h[i] / 240;
            c.beginPath(); c.arc(cx, cy, r, 0, 7); c.strokeStyle = 'rgb(255 255 255 / .18)'; c.lineWidth = 3; c.stroke();
            c.beginPath(); c.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 1.95, f < 0); c.strokeStyle = Math.abs(f) > 0.97 ? '#ff6a4d' : '#fff'; c.stroke();
            c.fillStyle = 'rgb(228 236 255 / .76)'; c.textAlign = 'center'; c.fillText(n, cx, cy + 4);
        });
        c.textAlign = 'left';
        c.fillText('ホイール', w * 0.53, 12);
    }

    // ---------- どのページにもある道具 ----------
    const tools = document.createElement('div');
    tools.className = 'tools';
    tools.innerHTML = '<button type="button" class="tool" data-tool="sky">松本の空</button>';
    document.body.append(tools);
    document.addEventListener('click', (e) => { if (e.target.closest('[data-tool="sky"]')) observe.open(); });

    const meta = document.querySelector('.footer__meta');
    if (meta) {
        const src = document.createElement('span');
        src.textContent = '3Dの素材：地球の画像 NASA ほか　海岸線 Natural Earth　星 d3-celestial　山の標高 国土地理院';
        meta.querySelector('.eggs') ? meta.querySelector('.eggs').before(src) : meta.append(src);
    }

    // トップには「いまの松本」を出す
    const copy = document.querySelector('.hero:not(.hero--sub) .hero__copy');
    if (copy) {
        const now = document.createElement('div');
        now.className = 'hero__now';
        now.innerHTML = '<p></p><button type="button" class="btn btn--star" data-tool="sky">いまの空を見る</button>';
        const line = now.firstElementChild;
        const tick = () => {
            const d = new Date(), a = sunAltitude(d);
            const j = new Date(d.getTime() + 9 * 3600000);
            const state = a > -0.8 ? '昼' : a > -18 ? '薄明' : '夜';
            line.textContent = `いまの松本は${state}（${j.getUTCHours()}:${String(j.getUTCMinutes()).padStart(2, '0')}）　月齢 ${moon(d).age.toFixed(1)}`;
            now.querySelector('button').textContent = a > -6 ? '今夜の空を見る' : 'いまの空を見る';
        };
        tick();
        setInterval(tick, 20000);
        copy.after(now);
    }

    // 機材の一覧から、対応する3Dへカメラを向ける
    const LINKS = { 'タカハシ FCT-150': 'dome-r', 'タカハシ EM500 Temma500': 'scope-r', 'タカハシ 計算機': 'crt-close', '自作 地学會可視光低分散分光器「FUKASIS」': 'prism-r' };
    document.querySelectorAll('.spec dt').forEach((dt) => {
        const s = LINKS[dt.textContent.trim()];
        if (!s) return;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'look';
        b.textContent = '3Dで見る';
        b.setAttribute('aria-label', `${dt.textContent.trim()}を3Dで見る`);
        b.addEventListener('click', () => { go(s); document.querySelectorAll('.look').forEach((q) => q.classList.toggle('is-on', q === b)); });
        dt.append(b);
    });

    let slowTick = 0;
    return {
        update(s) {
            station = s.station; shot = s.shot;
            // 読みもののページでは、文章の列に重ならない幅があるときか、ヒーローにいるときだけ操作盤を出す
            const room = !column || innerWidth > 1180 || scrollY < innerHeight * 0.45;
            const end = scrollY + innerHeight > document.documentElement.scrollHeight - innerHeight * 0.3 && shot === 'far';
            panel.classList.toggle('is-off', !s.near || !room || end || (station === 'earth' && !/hero|earth-r$|night/.test(shot)));
            panel.classList.toggle('is-leftside', s.side < 0);
            setPanel(station);
            root.classList.toggle('can-grab', station !== 'm45' && !coarse);
            drawNotes(s.near, s.dt);
            if (att && !(slowTick++ % 2)) drawAtt();
            if (innerWidth !== svg._w || canvas.clientHeight !== svg._h) { svg._w = innerWidth; svg._h = canvas.clientHeight; svg.setAttribute('width', svg._w); svg.setAttribute('height', svg._h); }
        },
    };
}

