// 天文計算。恒星時・太陽・月・惑星の位置と、松本から見た高度・方位。
// 角度は度、時刻は Date。精度は太陽 0.02°、月と惑星 0.3° 程度（眺めるぶんには十分）。

export const MATSUMOTO = { lat: 36.24, lon: 137.97 };

const D = Math.PI / 180;
const sin = (d) => Math.sin(d * D), cos = (d) => Math.cos(d * D);
const mod = (a, n = 360) => ((a % n) + n) % n;

const days = (date) => date.getTime() / 86400000 - 10957.5; // J2000.0 からの日数

/** 地方恒星時（度） */
export function lst(date, lon = MATSUMOTO.lon) {
    return mod(280.46061837 + 360.98564736629 * days(date) + lon);
}

const obliquity = (d) => 23.4393 - 3.563e-7 * d;

function eclToEq(lon, lat, d) {
    const e = obliquity(d);
    const x = cos(lon) * cos(lat), y = sin(lon) * cos(lat), z = sin(lat);
    const ye = y * cos(e) - z * sin(e), ze = y * sin(e) + z * cos(e);
    return { ra: mod(Math.atan2(ye, x) / D), dec: Math.asin(ze) / D };
}

/** 太陽 */
export function sun(date) {
    const d = days(date);
    const g = 357.529 + 0.98560028 * d, q = 280.459 + 0.98564736 * d;
    const lon = q + 1.915 * sin(g) + 0.02 * sin(2 * g);
    return { ...eclToEq(lon, 0, d), lon: mod(lon) };
}

/** 月（主な摂動だけ）。phase は 0=新月 180=満月、age は月齢 */
export function moon(date, observerLst) {
    const d = days(date);
    const L = 218.316 + 13.176396 * d, M = 134.963 + 13.064993 * d, F = 93.272 + 13.22935 * d;
    const Ms = 357.529 + 0.98560028 * d, Dm = 297.85 + 12.190749 * d;
    const lon = L + 6.289 * sin(M) - 1.274 * sin(M - 2 * Dm) + 0.658 * sin(2 * Dm) + 0.214 * sin(2 * M) - 0.186 * sin(Ms)
        - 0.114 * sin(2 * F) + 0.059 * sin(2 * Dm - 2 * M) + 0.057 * sin(2 * Dm - Ms - M) + 0.053 * sin(M + 2 * Dm) + 0.046 * sin(2 * Dm - Ms);
    const lat = 5.128 * sin(F) + 0.281 * sin(M + F) - 0.278 * sin(F - M) - 0.173 * sin(F - 2 * Dm) + 0.055 * sin(2 * Dm - M + F);
    let eq = eclToEq(lon, lat, d);
    if (observerLst !== undefined) {
        // 地平視差（最大で約1°）
        const par = 0.9507 + 0.0518 * cos(M);
        const h = observerLst - eq.ra, phi = MATSUMOTO.lat;
        eq = {
            ra: mod(eq.ra - par * cos(phi) * sin(h) / cos(eq.dec)),
            dec: eq.dec - par * (sin(phi) * cos(eq.dec) - cos(phi) * cos(h) * sin(eq.dec)),
        };
    }
    const phase = mod(lon - sun(date).lon);
    return { ...eq, phase, age: phase / 360 * 29.530589 };
}

// JPL の近似軌道要素（1800〜2050年）。a, e, I, L, 近日点黄経, 昇交点黄経 とその100年あたりの変化
const ELEMENTS = {
    earth: [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0, 0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0],
    水星: [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593, 0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
    金星: [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255, 0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418],
    火星: [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
    木星: [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, -0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
    土星: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, -0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
};
export const PLANETS = {
    // h: 等級の基準値 / k: 位相角による減光の係数
    水星: { bv: 0.9, h: -0.42, k: [0.038, -0.000273, 0.000002] }, 金星: { bv: 0.8, h: -4.4, k: [0.0009, 0.000239, -0.00000065] },
    火星: { bv: 1.4, h: -1.52, k: [0.016, 0, 0] }, 木星: { bv: 0.8, h: -9.4, k: [0.005, 0, 0] }, 土星: { bv: 1.0, h: -8.9, k: [0.044, 0, 0] },
};

function helio(name, T) {
    const k = ELEMENTS[name];
    const [a, e, I, L, w, O] = [0, 1, 2, 3, 4, 5].map((i) => k[i] + k[i + 6] * T);
    const M = mod(L - w + 180) - 180;
    let E = M + e / D * sin(M);
    for (let i = 0; i < 6; i++) E += (M - (E - e / D * sin(E))) / (1 - e * cos(E));
    const x = a * (cos(E) - e), y = a * Math.sqrt(1 - e * e) * sin(E), p = w - O;
    return [
        (cos(p) * cos(O) - sin(p) * sin(O) * cos(I)) * x + (-sin(p) * cos(O) - cos(p) * sin(O) * cos(I)) * y,
        (cos(p) * sin(O) + sin(p) * cos(O) * cos(I)) * x + (-sin(p) * sin(O) + cos(p) * cos(O) * cos(I)) * y,
        sin(p) * sin(I) * x + cos(p) * sin(I) * y,
    ];
}

/** 肉眼で見える5惑星 */
export function planets(date) {
    const d = days(date), T = d / 36525;
    const earth = helio('earth', T);
    return Object.keys(PLANETS).map((name) => {
        const h = helio(name, T);
        const v = h.map((c, i) => c - earth[i]);
        const r = Math.hypot(...h), dist = Math.hypot(...v);
        // 位置は J2000 分点。恒星カタログと同じ座標系なので歳差はかけない
        const eq = eclToEq(Math.atan2(v[1], v[0]) / D, Math.asin(v[2] / dist) / D, 0);
        const i = Math.acos((r * r + dist * dist - earth[0] ** 2 - earth[1] ** 2 - earth[2] ** 2) / (2 * r * dist)) / D;
        const { h: H, k, bv } = PLANETS[name];
        return { name, ...eq, mag: H + 5 * Math.log10(r * dist) + k[0] * i + k[1] * i * i + k[2] * i ** 3, bv };
    });
}

/** 赤経・赤緯 → 松本での高度・方位（北0 東90） */
export function altAz({ ra, dec }, theta, lat = MATSUMOTO.lat) {
    const h = theta - ra;
    const alt = Math.asin(sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(h)) / D;
    const az = mod(Math.atan2(-cos(dec) * sin(h), sin(dec) * cos(lat) - cos(dec) * cos(h) * sin(lat)) / D);
    return { alt, az };
}

/** 太陽がまっすぐ上にある地点（昼夜の境目を本物どおりに置くため） */
export function subsolar(date) {
    const s = sun(date);
    return { lat: s.dec, lon: mod(s.ra - lst(date, 0) + 180) - 180 };
}

const sunAlt = (date) => altAz(sun(date), lst(date)).alt;

/** その時刻を含む（昼なら次に来る）夜の、日没と日の出 */
export function nightOf(date) {
    const step = 5 * 60000, limit = -0.83;
    let a = date.getTime();
    if (sunAlt(date) > limit) while (sunAlt(new Date(a)) > limit) a += step;
    else while (sunAlt(new Date(a - step)) <= limit) a -= step;
    let b = a + step;
    while (sunAlt(new Date(b)) <= limit) b += step;
    return { set: new Date(a), rise: new Date(b) };
}

export function sunAltitude(date) { return sunAlt(date); }
