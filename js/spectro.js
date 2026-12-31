// 分光器「FUKASIS」にちなんだ、スペクトルの計算と見くらべパネル。
// 光源ごとの波長は実在の輝線・吸収線。強さは見やすさのための概数で、実測データではありません。

export const LMIN = 380, LMAX = 720;

// lines: [波長nm, 強さ, 名前]
export const SOURCES = {
    sun: { name: '太陽光', absorb: true, lines: [[393.4, 0.75, 'K'], [396.8, 0.72, 'H'], [410.2, 0.35, 'h'], [430.8, 0.5, 'G'], [438.4, 0.25], [486.1, 0.5, 'F'], [495.8, 0.18], [516.7, 0.42], [518.4, 0.48, 'b'], [527.0, 0.4, 'E'], [532.8, 0.18], [540.6, 0.14], [589.0, 0.52, 'D'], [589.6, 0.48], [627.7, 0.2, 'a'], [656.3, 0.62, 'C'], [686.7, 0.6, 'B'], [688.4, 0.35], [718.5, 0.3]] },
    hydrogen: { name: '水素', lines: [[656.3, 1, 'Hα'], [486.1, 0.5, 'Hβ'], [434.0, 0.26, 'Hγ'], [410.2, 0.15, 'Hδ'], [397.0, 0.08, 'Hε']] },
    sodium: { name: 'ナトリウム', lines: [[589.0, 1, 'D₂'], [589.6, 0.55, 'D₁'], [568.8, 0.06], [615.7, 0.03], [498.3, 0.02]] },
    mercury: { name: '水銀', lines: [[404.7, 0.42], [407.8, 0.05], [435.8, 0.85], [491.6, 0.03], [546.1, 1], [577.0, 0.36], [579.1, 0.38]] },
};

/** 波長（nm）→ リニアRGB。人の目の感度をまねた近似 */
export function wavelengthRGB(nm) {
    // 目に見える範囲の端では、色あいは変わらず暗くなっていくだけ
    const l = Math.min(668, Math.max(414, nm)), end = Math.exp(-(((nm - l) / (nm < l ? 24 : 34)) ** 2) * 0.9);
    const g = (m, a, b) => { const t = (l - m) / (l < m ? a : b); return Math.exp(-0.5 * t * t); };
    const X = 1.056 * g(599.8, 37.9, 31) + 0.362 * g(442, 16, 26.7) - 0.065 * g(501.1, 20.4, 26.2);
    const Y = 0.821 * g(568.8, 46.9, 40.5) + 0.286 * g(530.9, 16.3, 31.1);
    const Z = 1.217 * g(437, 11.8, 36) + 0.681 * g(459, 26, 13.8);
    let c = [3.24 * X - 1.54 * Y - 0.5 * Z, -0.97 * X + 1.88 * Y + 0.04 * Z, 0.056 * X - 0.2 * Y + 1.06 * Z];
    const lo = Math.min(...c);
    if (lo < 0) c = c.map((v) => v - lo * 0.8);
    // 端のほうも見えるように少し持ち上げる
    const m = Math.max(...c, 1e-4);
    return c.map((v) => Math.max(0, v / m * Math.pow(m, 0.42) * end));
}

/** 波長ごとの強さ（0〜1）。R は波長分解能 λ/Δλ */
export function intensity(key, l, R) {
    const s = SOURCES[key], sig = l / R / 2.355;
    let v = 0;
    if (!s.absorb) {
        for (const [c, k] of s.lines) v += k * Math.exp(-0.5 * ((l - c) / sig) ** 2);
        return v;
    }
    // 5800K の黒体放射に、フラウンホーファー線の刻み。線そのものの幅は 0.35nm とみなす
    const planck = (nm) => { const x = nm * 1e-9; return 1 / (x ** 5 * (Math.exp(0.014388 / (x * 5800)) - 1)); };
    const b = planck(l) / planck(500);
    const w0 = 0.35 / 2.355, w = Math.hypot(sig, w0);
    let t = 1;
    for (const [c, k] of s.lines) t *= 1 - k * (w0 / w) ** 0.55 * Math.exp(-0.5 * ((l - c) / w) ** 2);
    return Math.min(1, b) * 0.97 * t;
}

/** 3Dのプリズムから出る光の帯に貼る色の並び（RGBA, 0〜255） */
export function spectrumStrip(key, n = 512) {
    const out = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
        const l = LMIN + (LMAX - LMIN) * i / (n - 1);
        const v = Math.min(1, intensity(key, l, SOURCES[key].absorb ? 260 : 70) * (SOURCES[key].absorb ? 1 : 1.5));
        const c = wavelengthRGB(l);
        out.set([...c.map((q) => Math.min(255, q * v * 235)), 255], i * 4);
    }
    return out;
}

/** 「つくったもの」の FUKASIS の欄に、触れるスペクトルを差し込む */
export function mountPanel(host) {
    const fig = document.createElement('figure');
    fig.className = 'spectro';
    fig.innerHTML = `
        <div class="spectro__bar">
            <div class="seg" role="group" aria-label="光源">${Object.entries(SOURCES).map(([k, s]) => `<button type="button" data-src="${k}">${s.name}</button>`).join('')}</div>
            <label class="spectro__r">分解能 <output>R=600</output><input type="range" min="2" max="3.6" step="0.01" value="2.778" aria-label="波長分解能"></label>
        </div>
        <canvas role="img"></canvas>
        <figcaption>光源と分解能を変えると、線の見え方が変わります。計算で描いたもので、FUKASISの測定データではありません。</figcaption>`;
    host.append(fig);
    const cv = fig.querySelector('canvas'), ctx = cv.getContext('2d'), rEl = fig.querySelector('input'), out = fig.querySelector('output');
    let key = 'sun', R = 600, W = 0, H = 0, hover = null, shown = null, raf = 0;
    const N = 1400;
    const curve = (k) => Float32Array.from({ length: N }, (_, i) => intensity(k, LMIN + (LMAX - LMIN) * i / (N - 1), R));
    const rgb = Array.from({ length: N }, (_, i) => wavelengthRGB(LMIN + (LMAX - LMIN) * i / (N - 1)));
    let goal = curve(key);
    shown = goal.slice();

    function draw() {
        const d = Math.min(devicePixelRatio || 1, 3);
        const w = cv.clientWidth, h = cv.clientHeight;
        if (!w) return;
        if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
        W = w; H = h;
        ctx.setTransform(d, 0, 0, d, 0, 0);
        ctx.clearRect(0, 0, w, h);
        const strip = Math.round(h * 0.34), base = h - 22, top = strip + 26;
        const px = cv.width, img = ctx.createImageData(px, 1);
        const at = (x) => { const f = x / (px - 1) * (N - 1), i = Math.min(N - 2, f | 0); return [i, f - i]; };
        for (let x = 0; x < px; x++) {
            const [i, f] = at(x), v = Math.min(1, shown[i] * (1 - f) + shown[i + 1] * f);
            for (let c = 0; c < 3; c++) img.data[x * 4 + c] = 255 * Math.pow(Math.min(1, rgb[i][c] * v), 1 / 2.2);
            img.data[x * 4 + 3] = 255;
        }
        const t = document.createElement('canvas');
        t.width = px; t.height = 1;
        t.getContext('2d').putImageData(img, 0, 0);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(t, 0, 0, w, strip);
        // 強さのグラフ
        const g = ctx.createLinearGradient(0, 0, w, 0);
        for (let i = 0; i <= 24; i++) { const c = rgb[Math.round(i / 24 * (N - 1))].map((q) => Math.round(255 * Math.pow(Math.min(1, q + 0.03), 1 / 2.2))); g.addColorStop(i / 24, `rgb(${c})`); }
        ctx.beginPath();
        ctx.moveTo(0, base);
        for (let i = 0; i < N; i++) ctx.lineTo(i / (N - 1) * w, base - Math.min(1.02, shown[i]) * (base - top));
        ctx.lineTo(w, base);
        ctx.closePath();
        ctx.fillStyle = g; ctx.globalAlpha = 0.28; ctx.fill();
        ctx.globalAlpha = 1; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.25; ctx.lineJoin = 'round'; ctx.stroke();
        ctx.font = '12px "Zen Kaku Gothic New", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgb(228 236 255 / .72)';
        for (let l = 400; l <= 700; l += 50) {
            const x = (l - LMIN) / (LMAX - LMIN) * w;
            ctx.fillRect(x - 0.5, base, 1, 5);
            ctx.fillText(l === 700 ? '700 nm' : l, x, base + 18);
        }
        ctx.fillStyle = '#fff';
        let lastX = -99;
        for (const [l, , n] of [...SOURCES[key].lines].sort((a, b) => a[0] - b[0])) {
            const x = (l - LMIN) / (LMAX - LMIN) * w, label = n || (SOURCES[key].absorb ? '' : l.toFixed(0));
            if (!label || x - lastX < 17) continue;
            ctx.fillText(label, x, strip + 17);
            lastX = x;
        }
        if (hover !== null) {
            const l = LMIN + (LMAX - LMIN) * hover / w;
            ctx.fillStyle = '#ffe66b';
            ctx.fillRect(hover - 0.5, 0, 1, base);
            ctx.textAlign = hover > w - 70 ? 'right' : 'left';
            ctx.fillText(`${l.toFixed(1)} nm`, hover + (hover > w - 70 ? -7 : 7), base - 8);
        }
    }
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    function step() {
        raf = 0;
        let busy = false;
        for (let i = 0; i < N; i++) { const q = goal[i] - shown[i]; if (Math.abs(q) > 0.004 && !calm) { shown[i] += q * 0.22; busy = true; } else shown[i] = goal[i]; }
        draw();
        if (busy) kick();
    }
    const kick = () => { if (!raf) raf = requestAnimationFrame(step); };
    function set(k, tell = true) {
        key = k;
        goal = curve(k);
        fig.querySelectorAll('[data-src]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.src === k));
        cv.setAttribute('aria-label', `${SOURCES[k].name}のスペクトル。分解能 R=${R}`);
        kick();
        if (tell) dispatchEvent(new CustomEvent('fks:source', { detail: k }));
    }
    fig.addEventListener('click', (e) => { const b = e.target.closest('[data-src]'); if (b) set(b.dataset.src); });
    rEl.addEventListener('input', () => { R = Math.round(10 ** rEl.value / 10) * 10; out.textContent = `R=${R}`; rEl.setAttribute('aria-valuetext', `R=${R}`); set(key, false); });
    addEventListener('fks:source', (e) => { if (e.detail !== key) set(e.detail, false); });
    const mv = (e) => { hover = Math.max(0, Math.min(W, e.clientX - cv.getBoundingClientRect().left)); kick(); };
    cv.addEventListener('pointermove', mv);
    cv.addEventListener('pointerdown', mv);
    cv.addEventListener('pointerleave', () => { hover = null; kick(); });
    new ResizeObserver(draw).observe(cv);
    document.fonts?.ready.then(draw);
    set('sun', false);
}
