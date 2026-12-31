// ガラス窓まわりの動き（出現・傾き・ナビ・画像ビューア）。
// 3D背景は sky.js。こちらは WebGL がなくても動きます。
(() => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
    const root = document.documentElement;
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

    // レイアウト用の画面高さ（--vh）。タッチ端末ではツールバーの出し入れによる高さの変化を無視し、
    // 幅が変わったとき（回転など）だけ取り直す。そうしないとスクロール中に各節の高さが変わって位置が飛ぶ
    const touch = matchMedia('(pointer: coarse)').matches;
    let layoutW = innerWidth;
    addEventListener('resize', () => {
        if (touch && innerWidth === layoutW) return;
        layoutW = innerWidth;
        root.style.setProperty('--vh', `${innerHeight * 0.01}px`);
    });

    // XPモードから戻ってきたときの起動画面
    if (root.classList.contains('booting')) {
        const boot = document.createElement('div');
        boot.className = 'mboot';
        boot.innerHTML = '<div class="mboot__inner"><img class="mboot__logo" src="./favicon.png" alt=""><div class="mboot__bar" role="progressbar" aria-label="起動しています"><i></i></div></div>';
        document.body.append(boot);
        root.classList.replace('booting', 'mbooting');
        let done = false;
        const finish = () => {
            if (done) return;
            done = true;
            root.classList.remove('mbooting');
            boot.classList.add('is-done');
            boot.addEventListener('animationend', (ev) => { if (ev.target === boot) boot.remove(); });
        };
        setTimeout(finish, reduce ? 600 : 2600);
        boot.addEventListener('pointerdown', finish);
    }

    // 隠しモード（地学會 XP）への入口：フッターの小さな「スタート」と、トップの「マルチな部活」
    const leaveTo = (url) => {
        if (document.querySelector('.crtoff')) return;
        const off = document.createElement('div');
        off.className = 'crtoff';
        off.innerHTML = '<i></i>';
        document.body.append(off);
        setTimeout(() => { location.href = url; }, reduce ? 150 : 820);
    };
    const toXP = () => leaveTo('./xp.htm');
    const toTerm = () => leaveTo('./term.htm');
    // もうひとつの隠しモード（ターミナル版）は、フッターの「>_」か Ctrl+Alt+T
    addEventListener('keydown', (ev) => { if (ev.ctrlKey && ev.altKey && ev.code === 'KeyT') { ev.preventDefault(); toTerm(); } });
    // 「戻る」で帰ってきたときに、暗転したままにしない
    addEventListener('pageshow', (ev) => { if (ev.persisted) document.querySelector('.crtoff')?.remove(); });
    const meta = document.querySelector('.footer__meta');
    if (meta) {
        const egg = document.createElement('button');
        egg.type = 'button';
        egg.className = 'egg';
        egg.textContent = 'スタート';
        egg.setAttribute('aria-label', 'なつかしいほうの地学會（XPモード）をひらく');
        egg.addEventListener('click', toXP);
        const tty = document.createElement('button');
        tty.type = 'button';
        tty.className = 'egg egg--term';
        tty.textContent = '>_';
        tty.setAttribute('aria-label', 'ターミナル版の地学會をひらく');
        tty.addEventListener('click', toTerm);
        const eggs = document.createElement('span');
        eggs.className = 'eggs';
        eggs.append(egg, tty);
        meta.append(eggs);
    }
    const crtGif = document.querySelector('.crt img');
    if (crtGif) {
        crtGif.tabIndex = 0;
        crtGif.setAttribute('role', 'button');
        crtGif.addEventListener('click', toXP);
        crtGif.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') toXP(); });
    }

    // 見出しを1文字ずつ起こす
    document.querySelectorAll('[data-split]').forEach((el) => {
        const text = el.textContent;
        el.setAttribute('aria-label', text);
        el.textContent = '';
        // 縦書きなので、続いた数字は1文字ぶんにまとめる（縦中横）
        const chars = text.match(/\d+|./gu);
        el.parentElement.style.setProperty('--n', chars.length);
        chars.forEach((ch, i) => {
            const s = document.createElement('span');
            s.className = 'char';
            s.style.setProperty('--i', i);
            s.setAttribute('aria-hidden', 'true');
            s.textContent = ch;
            el.append(s);
        });
    });

    // 出現
    const revealer = new IntersectionObserver((entries) => {
        for (const e of entries) {
            if (!e.isIntersecting) continue;
            e.target.classList.add('is-in');
            revealer.unobserve(e.target);
        }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
    document.querySelectorAll('[data-reveal]').forEach((el) => revealer.observe(el));

    // スクロール位置に合わせた傾き
    const tilts = [...document.querySelectorAll('[data-tilt]')];
    const onScreen = new Set();
    const watcher = new IntersectionObserver((entries) => {
        for (const e of entries) e.isIntersecting ? onScreen.add(e.target) : onScreen.delete(e.target);
    }, { rootMargin: '10% 0px' });
    tilts.forEach((el) => watcher.observe(el));

    let queued = false, lastY = scrollY;
    const frame = () => {
        queued = false;
        const vh = innerHeight;
        const max = Math.max(1, root.scrollHeight - vh);
        root.style.setProperty('--scroll', clamp(scrollY / max, 0, 1).toFixed(4));
        root.classList.toggle('is-scrolled', scrollY > 40);
        // 狭い画面では、読み進めているあいだ右下の道具をしまう（上へ戻すと出る）
        if (Math.abs(scrollY - lastY) > 6) { root.classList.toggle('is-down', scrollY > lastY && scrollY > 200); lastY = scrollY; }
        if (reduce) return;
        for (const el of onScreen) {
            const r = el.getBoundingClientRect();
            const p = (r.top + r.height / 2 - vh / 2) / (vh / 2 + r.height / 2);
            el.style.setProperty('--sy', clamp(p, -1, 1).toFixed(3));
            el.style.setProperty('--amp', clamp(vh / r.height, 0.12, 1).toFixed(3));
        }
    };
    const queue = () => { if (!queued) { queued = true; requestAnimationFrame(frame); } };
    addEventListener('scroll', queue, { passive: true });
    addEventListener('resize', queue);
    frame();

    // ポインタに合わせた光沢と傾き
    if (fine && !reduce) {
        document.querySelectorAll('.glass').forEach((el) => {
            const tilt = el.hasAttribute('data-tilt');
            el.addEventListener('pointermove', (ev) => {
                const r = el.getBoundingClientRect();
                const x = (ev.clientX - r.left) / r.width;
                const y = (ev.clientY - r.top) / r.height;
                el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
                el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
                el.style.setProperty('--sheen', '1');
                if (!tilt) return;
                const k = clamp(520 / Math.max(r.width, r.height), 0.15, 1) * 5;
                el.style.setProperty('--ry', `${((x - 0.5) * k).toFixed(2)}deg`);
                el.style.setProperty('--rx', `${((0.5 - y) * k).toFixed(2)}deg`);
            });
            el.addEventListener('pointerleave', () => {
                el.style.setProperty('--sheen', '0');
                el.style.setProperty('--rx', '0deg');
                el.style.setProperty('--ry', '0deg');
            });
        });
    }

    // ナビの「液滴」
    const links = document.querySelector('.nav__links');
    if (links) {
        const blob = document.createElement('i');
        blob.className = 'nav__blob';
        blob.setAttribute('aria-hidden', 'true');
        links.prepend(blob);
        const current = links.querySelector('[aria-current="page"]');
        const moveTo = (a) => {
            if (!a) { links.style.setProperty('--bo', '0'); return; }
            links.style.setProperty('--bx', `${a.offsetLeft}px`);
            links.style.setProperty('--bw', `${a.offsetWidth}px`);
            links.style.setProperty('--bo', '1');
        };
        links.querySelectorAll('a').forEach((a) => {
            a.addEventListener('pointerenter', () => moveTo(a));
            a.addEventListener('focus', () => moveTo(a));
        });
        links.addEventListener('pointerleave', () => moveTo(current));
        links.addEventListener('focusout', () => moveTo(current));
        addEventListener('resize', () => moveTo(current));
        (document.fonts?.ready ?? Promise.resolve()).then(() => moveTo(current));
        moveTo(current);
        current?.scrollIntoView({ block: 'nearest', inline: 'center' });
    }

    // 写真へのリンクは、縮小した写真そのものを並べておく
    document.querySelectorAll('a.btn--photo').forEach((a) => {
        const im = document.createElement('img');
        im.src = a.getAttribute('href').replace('/img/', '/img/thumb/').replace(/\.\w+$/, '.webp');
        im.alt = '';
        im.loading = 'lazy';
        im.decoding = 'async';
        im.addEventListener('error', () => im.remove());
        a.prepend(im);
        a.parentElement.classList.add('shots');
    });

    // 押すとページ内の窓で開く。前後の写真へ送れて、拡大して隅々まで見られる
    const photos = [...document.querySelectorAll('a.btn--photo')];
    if (photos.length && 'showModal' in HTMLDialogElement.prototype) {
        const dialog = document.createElement('dialog');
        dialog.className = 'lightbox';
        dialog.innerHTML = `<div class="lightbox__view"><img alt="" draggable="false"></div>
            <div class="lightbox__bar glass"><span></span><button class="tool" type="button" data-go="-1">前へ</button><button class="tool" type="button" data-go="1">次へ</button><button class="tool" type="button" data-zoom>拡大</button><button class="tool" type="button" data-close>とじる</button></div>`;
        document.body.append(dialog);
        const view = dialog.querySelector('.lightbox__view'), img = view.firstElementChild, cap = dialog.querySelector('span'), zoomBtn = dialog.querySelector('[data-zoom]');
        let set = [], at = 0, z = 1, x = 0, y = 0, held = null, dist = 0;
        const fingers = new Map();
        const place = () => {
            const r = view.getBoundingClientRect(), w = img.offsetWidth * z, h = img.offsetHeight * z;
            const mx = Math.max(0, (w - r.width) / 2), my = Math.max(0, (h - r.height) / 2);
            x = clamp(x, -mx, mx); y = clamp(y, -my, my);
            img.style.transform = `translate(${x}px, ${y}px) scale(${z})`;
            dialog.classList.toggle('is-zoomed', z > 1);
            zoomBtn.textContent = z > 1 ? 'もとの大きさ' : '拡大';
        };
        const zoomTo = (n, cx = innerWidth / 2, cy = innerHeight / 2) => {
            const r = view.getBoundingClientRect(), nz = clamp(n, 1, 6), px = cx - r.left - r.width / 2, py = cy - r.top - r.height / 2;
            x = px - (px - x) * nz / z; y = py - (py - y) * nz / z; z = nz;
            place();
        };
        const show = (n) => {
            at = (n + set.length) % set.length;
            const a = set[at], name = a.textContent.trim();
            z = 1; x = y = 0;
            img.src = a.href;
            img.alt = name;
            const title = a.closest('.window')?.querySelector('h2')?.firstChild.textContent.trim() || '';
            const head = a.closest('h3')?.firstChild.textContent.trim() || title;
            cap.textContent = `${head ? `${head}　` : ''}${name}${set.length > 1 ? `（${at + 1}/${set.length}）` : ''}`;
            dialog.querySelectorAll('[data-go]').forEach((b) => { b.hidden = set.length < 2; });
            place();
        };
        photos.forEach((a) => a.addEventListener('click', (ev) => {
            if (ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
            ev.preventDefault();
            set = photos.filter((b) => b.parentElement === a.parentElement);
            dialog.showModal();
            show(set.indexOf(a));
        }));
        dialog.addEventListener('click', (ev) => {
            const b = ev.target.closest('button');
            if (!b) { if (ev.target === dialog) dialog.close(); return; }
            if (b.dataset.go) show(at + +b.dataset.go);
            else if ('zoom' in b.dataset) zoomTo(z > 1 ? 1 : 2.5);
            else dialog.close();
        });
        dialog.addEventListener('keydown', (ev) => {
            if (ev.key === 'ArrowLeft' && set.length > 1) show(at - 1);
            else if (ev.key === 'ArrowRight' && set.length > 1) show(at + 1);
            else if (ev.key === '+' || ev.key === ';') zoomTo(z * 1.4);
            else if (ev.key === '-') zoomTo(z / 1.4);
        });
        view.addEventListener('wheel', (ev) => { ev.preventDefault(); zoomTo(z * Math.exp(-ev.deltaY * 0.002), ev.clientX, ev.clientY); }, { passive: false });
        view.addEventListener('dblclick', (ev) => zoomTo(z > 1 ? 1 : 2.5, ev.clientX, ev.clientY));
        view.addEventListener('pointerdown', (ev) => { view.setPointerCapture(ev.pointerId); fingers.set(ev.pointerId, [ev.clientX, ev.clientY]); held = [ev.clientX, ev.clientY, 0]; dist = 0; });
        view.addEventListener('pointermove', (ev) => {
            const f = fingers.get(ev.pointerId);
            if (!f) return;
            const dx = ev.clientX - f[0], dy = ev.clientY - f[1];
            f[0] = ev.clientX; f[1] = ev.clientY;
            if (fingers.size === 2) {
                const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
                if (dist) zoomTo(z * d / dist, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
                dist = d; held[2] = 99;
                return;
            }
            held[2] += Math.abs(dx) + Math.abs(dy);
            if (z > 1) { x += dx; y += dy; place(); }
        });
        view.addEventListener('pointerup', (ev) => {
            fingers.delete(ev.pointerId);
            if (!held || fingers.size) return;
            const dx = ev.clientX - held[0];
            // 等倍なら横になぞって前後へ、余白を押したらとじる
            if (z === 1 && Math.abs(dx) > 60 && set.length > 1) show(at + (dx < 0 ? 1 : -1));
            else if (held[2] < 6 && document.elementFromPoint(ev.clientX, ev.clientY) !== img) dialog.close();
            held = null;
        });
        view.addEventListener('pointercancel', (ev) => { fingers.delete(ev.pointerId); held = null; });
        img.addEventListener('load', place);
        dialog.addEventListener('close', () => { set[at]?.focus({ preventScroll: true }); });
    }

    // 赤色灯：観測中に目の暗順応をこわさないための、赤い明かり
    {
        let bar = document.querySelector('.tools');
        if (!bar) { bar = document.createElement('div'); bar.className = 'tools'; document.body.append(bar); }
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tool tool--red';
        b.textContent = '赤色灯';
        const set = (on) => {
            root.classList.toggle('is-red', on);
            b.setAttribute('aria-pressed', on);
            try { on ? sessionStorage.setItem('fks-red', '1') : sessionStorage.removeItem('fks-red'); } catch (e) {}
        };
        let on = false;
        try { on = !!sessionStorage.getItem('fks-red'); } catch (e) {}
        set(on);
        b.addEventListener('click', () => set(!root.classList.contains('is-red')));
        bar.append(b);
    }

    // 分光器の欄に、光源を切り替えられるスペクトルを置く
    const fukasis = document.getElementById('fukasis');
    if (fukasis) import('./spectro.js').then((m) => m.mountPanel(fukasis)).catch(() => {});
})();
