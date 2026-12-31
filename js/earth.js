// 本物の地球。陸・海底・標高・街あかり・雲は NASA の画像、海岸線は Natural Earth の1000万分の1データ。
// 太陽の真下にくる地点を計算して置いているので、昼と夜の境目は「いま」のとおりです。
// 手で回すと、地球だけでなく太陽と星空もいっしょに回る（見る側が地球のまわりを動くのと同じ）。
import * as THREE from 'three';
import { subsolar, MATSUMOTO } from './astro.js';

const DEG = Math.PI / 180;
export const EARTH_R = 10;

/** 緯度・経度 → 地球モデルの中での向き */
export function geoDir(lat, lon, out = new THREE.Vector3()) {
    const c = Math.cos(lat * DEG);
    return out.set(c * Math.cos(lon * DEG), Math.sin(lat * DEG), -c * Math.sin(lon * DEG));
}

export function createEarth({ uTime, noise, sun: sun0, high, reduce }) {
    const sun = sun0.clone(); // いま描いている太陽の向き。sun0 は回していないときの向き
    const group = new THREE.Group();
    const manager = new THREE.LoadingManager();
    const ready = new Promise((ok) => { manager.onLoad = ok; manager.onError = ok; setTimeout(ok, 6000); });
    const loader = new THREE.TextureLoader(manager);
    const size = high ? '4k' : '2k';
    const tex = (name, gray = true) => {
        const t = loader.load(`./img/earth/${name}.webp`);
        t.wrapS = THREE.RepeatWrapping;
        t.anisotropy = high ? 16 : 6;
        if (gray) t.format = THREE.RedFormat; else t.colorSpace = THREE.SRGBColorSpace;
        return t;
    };
    const uniforms = {
        uSun: { value: sun }, uTime, uNear: { value: 0 }, uOct: { value: 1 }, uTexel: { value: 1 / 2048 },
        tLand: { value: tex(`land-${size}`, false) }, tCoast: { value: tex(`coast-${size}`) }, tSea: { value: tex('sea-2k') },
        tElev: { value: tex('elev-2k') }, tNight: { value: tex(`night-${size}`) }, tCloud: { value: tex(`clouds-${size}`) },
    };
    const surface = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: /* glsl */`
            varying vec3 vObj; varying vec3 vN; varying vec3 vW; varying vec3 vE; varying vec2 vUv;
            void main(){
                vObj = position; vUv = uv;
                vN = normalize(mat3(modelMatrix) * normal);
                vE = mat3(modelMatrix) * vec3(position.z, 0.0, -position.x);
                vec4 w = modelMatrix * vec4(position, 1.0);
                vW = w.xyz;
                gl_Position = projectionMatrix * viewMatrix * w;
            }`,
        fragmentShader: /* glsl */`
            uniform vec3 uSun; uniform float uTime, uNear, uTexel; uniform int uOct;
            uniform sampler2D tLand, tCoast, tSea, tElev, tNight, tCloud;
            varying vec3 vObj; varying vec3 vN; varying vec3 vW; varying vec3 vE; varying vec2 vUv;
            ${noise}
            float cloudAt(vec2 uv){ return texture2D(tCloud, uv + vec2(uTime * 0.00006, 0.0)).r; }
            void main(){
                vec3 p = normalize(vObj);
                vec3 N = normalize(vN), L = uSun, Vd = normalize(cameraPosition - vW);
                vec3 E = normalize(vE), Nn = cross(N, E);
                float cosLat = max(0.08, sqrt(1.0 - p.y * p.y));

                // 海岸線：距離場なので、近づいてもぼやけない
                float cd = texture2D(tCoast, vUv).r - 0.5;
                if (uNear > 0.01) cd += uNear * (gFbm(p * 240.0, 3) - 0.44) * 0.03;
                float w = max(fwidth(cd), 0.004);
                float land = smoothstep(-w, w, cd);

                // 標高の勾配で法線を傾ける。近くでは細かい尾根を足す
                float e0 = texture2D(tElev, vUv).r;
                float dE = (texture2D(tElev, vUv + vec2(uTexel, 0.0)).r - texture2D(tElev, vUv - vec2(uTexel, 0.0)).r) / cosLat;
                float dN = texture2D(tElev, vUv + vec2(0.0, uTexel)).r - texture2D(tElev, vUv - vec2(0.0, uTexel)).r;
                vec3 Nr = normalize(N - (E * dE + Nn * dN) * 5.0 * land);
                #ifdef DETAIL
                if (uNear > 0.01) {
                    float b = gFbm(p * 130.0, 3) * (0.05 + e0 * 1.5) * land * uNear;
                    vec3 sx = dFdx(vW), sy = dFdy(vW);
                    vec3 r1 = cross(sy, N), r2 = cross(N, sx);
                    float det = dot(sx, r1);
                    vec3 g = sign(det) * (dFdx(b) * r1 + dFdy(b) * r2) / max(abs(det), 1e-9);
                    Nr = normalize(Nr - clamp(g * 0.16, -0.5, 0.5));
                }
                #endif

                vec3 ground = texture2D(tLand, vUv).rgb;
                ground = pow(ground, vec3(0.92)) * 1.25;
                if (uNear > 0.01) ground *= mix(1.0, 0.8 + 0.44 * gNoise(p * 260.0), uNear * 0.8);
                float sea = texture2D(tSea, vUv).r;
                vec3 ocean = mix(vec3(0.0025, 0.011, 0.042), vec3(0.012, 0.085, 0.17), sea * sea);
                ocean = mix(ocean, vec3(0.03, 0.21, 0.25), smoothstep(-0.16, 0.0, cd) * smoothstep(0.45, 0.95, sea) * 0.6);
                vec3 albedo = mix(ocean, ground, land);

                float c = cloudAt(vUv);
                #ifdef DETAIL
                if (c > 0.05) c *= mix(1.0, 0.55 + 0.9 * gFbm(p * 90.0 + vec3(uTime * 0.004), 3), 0.35 + 0.45 * uNear);
                #endif
                float cloud = smoothstep(0.06, 0.75, c);
                // 雲の影：太陽のほうへ少しずらして引く
                vec3 T = L - N * dot(N, L);
                vec2 off = vec2(dot(T, E) / cosLat, dot(T, Nn) * 2.0) * 0.0011;
                float shade = 1.0 - 0.55 * smoothstep(0.1, 0.8, cloudAt(vUv + off));

                float ndl = dot(N, L);
                float day = smoothstep(-0.12, 0.2, ndl);
                float diff = max(ndl, 0.0);
                float diffR = max(dot(Nr, L), 0.0) * smoothstep(-0.02, 0.16, ndl);
                vec3 col = albedo * mix(diff, diffR, land) * 2.1 * shade;

                // 海面のきらめき
                vec3 H = normalize(L + Vd);
                float nh = max(dot(N, H), 0.0);
                float glint = pow(nh, 260.0) * 1.5 + pow(nh, 36.0) * 0.16;
                glint *= mix(0.25, 1.0, smoothstep(0.0, 0.6, 1.0 - max(dot(Vd, H), 0.0))); // 真上から見る照り返しは弱い
                col += vec3(1.0, 0.9, 0.74) * glint * (1.0 - land) * (1.0 - cloud) * smoothstep(0.0, 0.1, ndl);

                float thick = smoothstep(0.3, 1.0, c);
                vec3 white = vec3(1.0, 0.985, 0.97) * (pow(diff, 0.85) * (0.82 + 0.32 * thick) + 0.004);
                col = mix(col, white, cloud * 0.94);

                // 夜側の街あかり。近くでは粒にほぐす
                float city = texture2D(tNight, vUv).r;
                city = pow(city, 1.35);
                if (uNear > 0.01 && city > 0.002) city *= mix(1.0, 2.6 * smoothstep(0.35, 0.8, gNoise(p * 900.0)) + 0.25, uNear);
                float night = 1.0 - smoothstep(-0.16, 0.04, ndl);
                col += vec3(1.0, 0.63, 0.28) * city * night * (1.0 - cloud * 0.8) * 3.0;
                // 月明かりていどに見える夜の地表
                col += (albedo * 0.035 + cloud * vec3(0.006, 0.008, 0.013)) * night;

                // 夕焼けの帯と、大気の青いヴェール
                float dusk = smoothstep(-0.12, 0.03, ndl) * (1.0 - smoothstep(0.03, 0.3, ndl));
                col = mix(col, col * vec3(1.35, 0.72, 0.42) + vec3(0.05, 0.012, 0.002) * cloud, dusk);
                float mu = clamp(dot(N, Vd), 0.0, 1.0);
                float haze = pow(1.0 - mu, 3.2);
                vec3 air = mix(vec3(0.9, 0.34, 0.1), vec3(0.2, 0.46, 1.0), smoothstep(-0.02, 0.25, ndl));
                col = mix(col, air * (day * 0.95), haze * 0.8 * (0.1 + 0.9 * day));
                col += vec3(0.05, 0.12, 0.26) * day * 0.09;
                gl_FragColor = vec4(col, 1.0);
            }`,
        defines: { DETAIL: 1 },
    });
    const globe = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R, high ? 256 : 160, high ? 192 : 110), surface);
    group.add(globe);

    // 大気の光の縁
    group.add(new THREE.Mesh(
        new THREE.SphereGeometry(EARTH_R * 1.075, 160, 120),
        new THREE.ShaderMaterial({
            uniforms: { uSun: { value: sun } },
            vertexShader: /* glsl */`varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
            fragmentShader: /* glsl */`
                uniform vec3 uSun; varying vec3 vW;
                void main(){
                    // 視線が地表にいちばん近づく点の高さで、光る量を決める
                    vec3 rd = normalize(vW - cameraPosition);
                    float t = max(-dot(cameraPosition, rd), 0.0);
                    vec3 q = cameraPosition + rd * t;
                    float h = (length(q) - ${EARTH_R.toFixed(1)}) / ${EARTH_R.toFixed(1)};
                    if (h < -0.004) discard;
                    float ndl = dot(normalize(q), uSun);
                    float lit = smoothstep(-0.28, 0.25, ndl);
                    float d = exp(-max(h, 0.0) * 95.0) * 1.5 + exp(-max(h, 0.0) * 34.0) * 0.36;
                    d *= smoothstep(0.075, 0.035, h);
                    vec3 c = mix(vec3(1.0, 0.36, 0.1), vec3(0.24, 0.55, 1.0), smoothstep(-0.12, 0.22, ndl));
                    c = mix(c, vec3(0.75, 0.9, 1.0), exp(-max(h, 0.0) * 160.0) * 0.6 * lit);
                    vec3 glow = vec3(0.08, 0.3, 0.16) * exp(-pow((h - 0.014) * 190.0, 2.0)) * (1.0 - lit) * 0.13; // 大気光
                    gl_FragColor = vec4(c * d * lit + glow, 1.0);
                }`,
            side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
        }),
    ));

    // 太陽直下点が sun0 の向きに来て、自転軸はできるだけ立つように置く
    const base = new THREE.Quaternion(), turn = new THREE.Quaternion(), tip = new THREE.Quaternion();
    const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(), side = new THREE.Vector3(), axis = new THREE.Vector3(), eq = new THREE.Vector3();
    let stamp = 0;
    function solve(date) {
        const s = subsolar(date);
        side.crossVectors(Y, sun0).normalize();
        axis.copy(sun0).applyAxisAngle(side, -(90 - s.lat) * DEG).normalize();
        eq.copy(sun0).addScaledVector(axis, -sun0.dot(axis)).normalize(); // 太陽の子午線と赤道の交点
        const a = geoDir(0, s.lon);
        const from = new THREE.Matrix4().makeBasis(a, Y, a.clone().cross(Y)), to = new THREE.Matrix4().makeBasis(eq, axis, eq.clone().cross(axis));
        base.setFromRotationMatrix(to.multiply(from.transpose()));
    }
    // 手で回したぶん。離すと惰性で回って止まる。別の場面へ移ると、もとの向きに戻る
    const user = { yaw: reduce ? 0 : -2.6, pitch: 0, vy: 0, vp: 0, hold: false, idle: 99 };
    let touched = false;

    return {
        group, globe, uniforms, surface, user, ready, turn,
        update(dt, away) {
            if (performance.now() - stamp > 20000 || !stamp) { stamp = performance.now() || 1; solve(new Date()); }
            if (user.hold) touched = true;
            else {
                if (away) touched = false;
                user.yaw += user.vy * dt; user.pitch += user.vp * dt;
                const f = Math.exp(-dt * 1.6);
                user.vy *= f; user.vp *= f;
                user.idle += dt;
                if (!touched) {
                    user.yaw = Math.atan2(Math.sin(user.yaw), Math.cos(user.yaw));
                    const k = reduce ? 1 : 1 - Math.exp(-dt * (away ? 3 : 1.15));
                    user.yaw += -user.yaw * k; user.pitch += -user.pitch * k;
                }
            }
            user.pitch = Math.min(1.2, Math.max(-1.2, user.pitch));
            turn.setFromAxisAngle(axis, user.yaw).premultiply(tip.setFromAxisAngle(X.set(Math.cos(28 * DEG), 0, Math.sin(28 * DEG)), user.pitch));
            globe.quaternion.copy(turn).multiply(base);
            sun.copy(sun0).applyQuaternion(turn);
        },
        /** 緯度経度の地点の、いまのワールド座標での向き */
        dirOf(lat = MATSUMOTO.lat, lon = MATSUMOTO.lon, out = new THREE.Vector3()) {
            return geoDir(lat, lon, out).applyQuaternion(globe.quaternion);
        },
    };
}
