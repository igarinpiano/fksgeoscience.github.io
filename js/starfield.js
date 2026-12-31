// 本物の星空。恒星カタログ（8等まで約4万個）・天の川・星座線・M45の散光星雲・月と惑星。
// 置き方は2通り：ツアー中は M45 が決まった方角に来るように、観測モードでは松本の空のとおりに回す。
import * as THREE from 'three';
import { lst, moon, planets, MATSUMOTO } from './astro.js';

const DEG = Math.PI / 180;
export const SKY_R = 900;
export const M45 = { ra: 56.75, dec: 24.12 };

/** 赤経・赤緯（度）→ 星空グループの中での向き。北極が +Y */
export function eqDir(ra, dec, out = new THREE.Vector3()) {
    const c = Math.cos(dec * DEG);
    return out.set(c * Math.cos(ra * DEG), Math.sin(dec * DEG), -c * Math.sin(ra * DEG));
}

// 色指数 B-V → 色（温度に直して黒体放射の近似。見分けやすいように彩度を少し上げる）
function starColor(bv) {
    const T = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62)) / 100;
    let r, g, b;
    if (T <= 66) { r = 1; g = (99.47 * Math.log(T) - 161.12) / 255; b = T <= 19 ? 0 : (138.52 * Math.log(T - 10) - 305.04) / 255; }
    else { r = 329.7 * Math.pow(T - 60, -0.1332) / 255; g = 288.12 * Math.pow(T - 60, -0.0755) / 255; b = 1; }
    const c = [r, g, b].map((v) => Math.min(1, Math.max(0, v)));
    const l = (c[0] + c[1] + c[2]) / 3;
    return c.map((v) => Math.max(0, l + (v - l) * 1.5));
}

const STAR_VS = /* glsl */`
    attribute vec3 aColor; attribute float aMag;
    uniform float uTime, uDpr, uDeep, uGain, uHorizon, uTwinkle, uBig, uSize;
    varying vec3 vColor;
    void main(){
        vec4 w = modelMatrix * vec4(position, 1.0);
        vec3 dir = normalize(w.xyz - cameraPosition);
        gl_Position = projectionMatrix * viewMatrix * w;
        // 地平線に近いほど大気で暗く、またたきも大きい
        float air = uHorizon * 0.2 / max(dir.y + 0.02, 0.03);
        float m = aMag - uDeep + min(air, 5.0);
        float f = pow(10.0, -0.4 * (m - 2.0));
        float ph = fract(sin(dot(position.xy, vec2(12.9898, 78.233))) * 43758.5453);
        float tw = 1.0 - uTwinkle * (0.16 + 0.05 * min(air, 4.0)) * (0.5 + 0.5 * sin(uTime * (3.0 + ph * 6.0) + ph * 40.0));
        gl_PointSize = clamp(uSize * pow(f, 0.25) * mix(1.0, uBig, smoothstep(0.3, 6.0, f)), 2.0, 64.0) * uDpr;
        float I = min(1.9 * pow(f, 0.6), 7.0) * uGain * tw * step(-0.03, dir.y * uHorizon + (1.0 - uHorizon));
        vColor = mix(aColor, vec3(1.0), clamp(0.55 - 0.3 * f, 0.0, 0.4)) * I;
        if (I < 0.012) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    }`;
const STAR_FS = /* glsl */`
    varying vec3 vColor;
    void main(){
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = exp(-d * d * 5.5) * 0.55 + exp(-d * d * 34.0) * 0.75;
        a *= 1.0 - smoothstep(0.55, 1.0, d);
        if (a <= 0.0) discard;
        gl_FragColor = vec4(vColor * a, a);
    }`;

export function createStarfield({ uTime, reduce }) {
    const group = new THREE.Group();
    const add = { blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, transparent: true };
    const uniforms = {
        uTime, uDpr: { value: 1 }, uDeep: { value: 0 }, uGain: { value: 1 }, uHorizon: { value: 0 }, uTwinkle: { value: reduce ? 0 : 1 }, uBig: { value: 1 }, uSize: { value: 5.4 },
    };
    const starMat = new THREE.ShaderMaterial({ uniforms, vertexShader: STAR_VS, fragmentShader: STAR_FS, ...add });

    // ---------- 天の川 ----------
    const milkyMat = new THREE.ShaderMaterial({
        uniforms: { tMap: { value: null }, uGain: { value: 0 }, uHorizon: uniforms.uHorizon },
        vertexShader: /* glsl */`varying vec3 vP; varying vec3 vW; void main(){ vP = position; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: /* glsl */`
            uniform sampler2D tMap; uniform float uGain, uHorizon; varying vec3 vP; varying vec3 vW;
            float h(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
            float n(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
                return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
                           mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
            void main(){
                vec3 p = normalize(vP);
                vec2 uv = vec2(fract(atan(-p.z, p.x) / 6.2831853), 0.5 + asin(clamp(p.y, -1.0, 1.0)) / 3.14159265);
                float m = textureLod(tMap, uv, 0.0).r;
                if (m < 0.012 || uGain < 0.002) discard; // 天の川から外れた空では何もしない
                m -= 0.012;
                // 暗黒星雲のちぎれた感じと、星の集まりの粒
                vec3 q = p + 0.05 * vec3(n(p * 9.0), n(p * 9.0 + 7.0), n(p * 9.0 + 19.0));
                float d = n(q * 17.0) * 0.4 + n(q * 41.0) * 0.28 + n(q * 97.0) * 0.18 + n(q * 230.0) * 0.14;
                m = pow(m, 0.8) * mix(1.0, smoothstep(0.26, 0.62, d) * 1.35, 0.72);
                vec3 c = mix(vec3(0.5, 0.58, 0.8), vec3(0.92, 0.84, 0.74), smoothstep(0.2, 0.9, m));
                float up = normalize(vW).y;
                float air = mix(1.0, smoothstep(0.0, 0.4, up), uHorizon);
                gl_FragColor = vec4(c * m * uGain * air, 1.0);
            }`,
        side: THREE.BackSide, ...add,
    });
    const milky = new THREE.Mesh(new THREE.SphereGeometry(SKY_R * 1.03, 48, 32), milkyMat);
    milky.renderOrder = -12;
    milky.frustumCulled = false;
    new THREE.TextureLoader().load('./data/milkyway.webp', (t) => { t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; milkyMat.uniforms.tMap.value = t; milkyMat.uniforms.uGain.value = milkyGain; });
    let milkyGain = 0.12;
    group.add(milky);

    // ---------- M45 の散光星雲（星の光を反射している塵） ----------
    const NEB = [[56.871, 24.105, 1], [56.582, 23.948, 1.15], [56.457, 24.368, 0.8], [56.219, 24.113, 0.75], [57.291, 24.053, 0.45]];
    const nebMat = new THREE.ShaderMaterial({
        uniforms: { uStars: { value: NEB.map(([ra, de, k]) => new THREE.Vector3((M45.ra - ra) * Math.cos(M45.dec * DEG), de - M45.dec, k)) }, uGain: { value: 0 } },
        vertexShader: /* glsl */`varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */`
            uniform vec3 uStars[5]; uniform float uGain; varying vec2 vP;
            float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
            float n(vec2 x){ vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + 1.0), f.x), f.y); }
            float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++){ s += a * n(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return s; }
            void main(){
                vec2 p = vP / ${(SKY_R * DEG).toFixed(4)};
                vec2 q = p + 0.05 * vec2(fbm(p * 7.0), fbm(p * 7.0 + 9.0));
                // 刷毛でなでたような筋
                float wisp = 0.12 + 1.9 * pow(fbm(vec2(dot(q, vec2(0.8, 0.6)) * 4.0, dot(q, vec2(-0.6, 0.8)) * 34.0) + 3.0), 1.6);
                float s = 0.0;
                for (int i = 0; i < 5; i++){ vec2 d = q - uStars[i].xy; float r = dot(d, d); s += uStars[i].z * (exp(-r * 340.0) * 0.9 + exp(-r * 60.0) * 0.42 + exp(-r * 14.0) * 0.16); }
                gl_FragColor = vec4(vec3(0.22, 0.42, 1.0) * s * wisp * uGain, 1.0);
            }`,
        ...add,
    });
    const neb = new THREE.Mesh(new THREE.PlaneGeometry(SKY_R * DEG * 2.6, SKY_R * DEG * 2.2), nebMat);
    neb.position.copy(eqDir(M45.ra, M45.dec)).multiplyScalar(SKY_R * 0.999);
    {
        // 面を原点に向け、上を天の北に合わせる（+X が西＝赤経の小さいほう）
        const z = neb.position.clone().normalize().negate();
        const x = new THREE.Vector3(0, 1, 0).cross(z).normalize();
        neb.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z));
    }
    neb.renderOrder = -11;
    group.add(neb);

    // ---------- 惑星と月 ----------
    const wander = new THREE.Points(new THREE.BufferGeometry(), starMat);
    wander.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(15), 3));
    wander.geometry.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(15), 3));
    wander.geometry.setAttribute('aMag', new THREE.BufferAttribute(new Float32Array(5), 1));
    wander.frustumCulled = false;
    wander.visible = false;
    group.add(wander);

    const moonMat = new THREE.ShaderMaterial({
        uniforms: { tMap: { value: null }, uSun: { value: new THREE.Vector3(1, 0, 0) }, uGain: { value: 1 } },
        vertexShader: /* glsl */`varying vec2 vUv; varying vec3 vN; void main(){ vUv = uv; vN = normalize(normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */`
            uniform sampler2D tMap; uniform vec3 uSun; uniform float uGain; varying vec2 vUv; varying vec3 vN;
            void main(){ float l = smoothstep(-0.03, 0.12, dot(normalize(vN), uSun)); vec3 c = texture2D(tMap, vUv).rgb; gl_FragColor = vec4(c * (l * 2.4 + 0.012) * uGain, 1.0); }`,
    });
    const moonMesh = new THREE.Mesh(new THREE.SphereGeometry(SKY_R * 0.95 * Math.tan(0.26 * DEG), 48, 32), moonMat);
    moonMesh.visible = false;
    moonMesh.renderOrder = -8;
    group.add(moonMesh);

    const self = {
        group, uniforms, milky, neb, moonMesh, stars: null, sky: null, lines: null, bodies: [], ready: null,
        setGlow(milkyWay, nebula) { milkyGain = milkyWay; if (milkyMat.uniforms.tMap.value) milkyMat.uniforms.uGain.value = milkyWay; nebMat.uniforms.uGain.value = nebula; },

        /** ツアー用：M45 が dir の方角に、天の北がおおよそ上に来るように置く（roll で傾ける） */
        orientTour(dir, roll = 0) {
            const lz = eqDir(M45.ra, M45.dec), lx = new THREE.Vector3(0, 1, 0).cross(lz).normalize(), ly = lz.clone().cross(lx);
            const wz = dir.clone().normalize(), wx = new THREE.Vector3(0, 1, 0).cross(wz).normalize().applyAxisAngle(wz, roll), wy = wz.clone().cross(wx);
            const a = new THREE.Matrix4().makeBasis(lx, ly, lz), b = new THREE.Matrix4().makeBasis(wx, wy, wz);
            group.quaternion.setFromRotationMatrix(b.multiply(a.transpose()));
        },

        /** 観測モード用：松本の、その時刻の空（+Y 天頂、-Z 北、+X 東） */
        orientHorizon(date) {
            const th = lst(date) * DEG, ph = MATSUMOTO.lat * DEG;
            const S = new THREE.Vector3(0, Math.cos(ph), Math.sin(ph)), W = new THREE.Vector3(-1, 0, 0), P = new THREE.Vector3(0, Math.sin(ph), -Math.cos(ph));
            const X = S.clone().multiplyScalar(Math.cos(th)).addScaledVector(W, Math.sin(th));
            const Z = S.clone().multiplyScalar(-Math.sin(th)).addScaledVector(W, Math.cos(th));
            group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, P, Z));
        },

        /** 月と惑星をその時刻の位置へ */
        setBodies(date) {
            const theta = lst(date), g = wander.geometry, v = new THREE.Vector3();
            const list = planets(date);
            list.forEach((p, i) => {
                eqDir(p.ra, p.dec, v).multiplyScalar(SKY_R * 0.99);
                g.attributes.position.setXYZ(i, v.x, v.y, v.z);
                g.attributes.aColor.setXYZ(i, ...starColor(p.bv));
                g.attributes.aMag.setX(i, p.mag);
            });
            for (const k of ['position', 'aColor', 'aMag']) g.attributes[k].needsUpdate = true;
            const m = moon(date, theta);
            eqDir(m.ra, m.dec, v);
            moonMesh.position.copy(v).multiplyScalar(SKY_R * 0.95);
            // 表側（経度0 = +X）を地球へ、北を上へ
            const x = v.clone().negate(), z = x.clone().cross(new THREE.Vector3(0, 1, 0)).normalize();
            moonMesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z));
            // 太陽の向きを月面の座標で：満ちていくときは西（赤経の小さい側）が光る
            const ph = m.phase * DEG;
            moonMat.uniforms.uSun.value.set(-Math.cos(ph), 0, Math.sin(ph) * -1);
            self.bodies = [{ name: '月', ra: m.ra, dec: m.dec, mag: -12, age: m.age }, ...list];
            return self.bodies;
        },
        showBodies(on) {
            wander.visible = moonMesh.visible = on;
            if (on && !moonMat.uniforms.tMap.value) {
                moonMat.uniforms.tMap.value = new THREE.TextureLoader().load('./img/moon.webp', (t) => { t.anisotropy = 4; });
                moonMat.uniforms.tMap.value.colorSpace = THREE.SRGBColorSpace;
            }
        },
    };

    self.ready = Promise.all([
        fetch('./data/stars.bin').then((r) => r.arrayBuffer()),
        fetch('./data/sky.json').then((r) => r.json()),
    ]).then(([buf, sky]) => {
        const dv = new DataView(buf), N = buf.byteLength / 6;
        const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), mag = new Float32Array(N), v = new THREE.Vector3();
        const lut = Array.from({ length: 256 }, (_, i) => starColor(i / 100 - 0.5));
        for (let i = 0; i < N; i++) {
            eqDir(dv.getUint16(i * 6, true) / 65536 * 360, dv.getInt16(i * 6 + 2, true) / 32767 * 90, v);
            pos.set([v.x * SKY_R, v.y * SKY_R, v.z * SKY_R], i * 3);
            mag[i] = dv.getUint8(i * 6 + 4) / 25 - 2;
            col.set(lut[dv.getUint8(i * 6 + 5)], i * 3);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
        g.setAttribute('aMag', new THREE.BufferAttribute(mag, 1));
        const pts = new THREE.Points(g, starMat);
        pts.frustumCulled = false;
        pts.renderOrder = -10;
        group.add(pts);
        self.stars = { pos, mag, count: N };
        self.sky = sky;

        // 星座線。星に触れないよう両端を少し空ける（星図の描き方）
        const seg = [], a = new THREE.Vector3(), b = new THREE.Vector3();
        for (const c of sky.cons) {
            for (const l of c[5]) {
                for (let i = 0; i + 3 < l.length; i += 2) {
                    eqDir(l[i], l[i + 1], a);
                    eqDir(l[i + 2], l[i + 3], b);
                    const ang = a.angleTo(b), k = Math.min(0.3, 0.9 * DEG / ang);
                    const p = a.clone().lerp(b, k), q = b.clone().lerp(a, k);
                    seg.push(p.x, p.y, p.z, q.x, q.y, q.z);
                }
            }
        }
        const lg = new THREE.BufferGeometry();
        lg.setAttribute('position', new THREE.Float32BufferAttribute(seg.map((s) => s * SKY_R * 0.98), 3));
        self.lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x9db8ff, opacity: 0, ...add }));
        self.lines.frustumCulled = false;
        self.lines.visible = false;
        self.lines.renderOrder = -9;
        group.add(self.lines);
        return self;
    });
    return self;
}
