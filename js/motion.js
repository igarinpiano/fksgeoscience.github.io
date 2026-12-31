// スマホの傾きと方位磁石から「いまどちらを向いているか」を求める（観測モードの「かざす」）。
// 座標は観測モードと同じで、+X 東、+Y 天頂、-Z 北（真北）。
import * as THREE from 'three';

const DEG = Math.PI / 180;
// 磁石の北は真北より西にずれている。国土地理院の磁気図 2020.0年値の近似式による松本の偏角（西偏）
export const DECLINATION = 8.0;
const wrap = (d) => ((d + 540) % 360 + 360) % 360 - 180;

export const canMove = () => 'DeviceOrientationEvent' in window && matchMedia('(pointer: coarse)').matches;

export function createMotion() {
    const pose = new THREE.Quaternion(), raw = new THREE.Quaternion(), yaw = new THREE.Quaternion();
    const euler = new THREE.Euler(), flat = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), roll = new THREE.Quaternion();
    const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), top = new THREE.Vector3(), out = new THREE.Vector3();
    let on = false, seen = false, absolute = false, offset = null, since = 0, lock = null;

    // offset：端末のセンサーの「0度」が、磁北から時計回りに何度ずれているか
    function onEvent(e) {
        if (e.alpha === null || e.beta === null || e.gamma === null) return;
        const abs = e.type === 'deviceorientationabsolute' || (e.absolute === true && e.webkitCompassHeading === undefined);
        if (absolute && !abs) return; // 方角つきの値が来る端末では、そちらだけ使う
        absolute = abs;
        raw.setFromEuler(euler.set(e.beta * DEG, e.alpha * DEG, -e.gamma * DEG, 'YXZ')).multiply(flat);
        if (abs) offset = 0;
        else if (e.webkitCompassHeading !== undefined && e.webkitCompassAccuracy >= 0) compass(e.webkitCompassHeading, e.timeStamp);
        const angle = screen.orientation?.angle ?? window.orientation ?? 0;
        raw.multiply(roll.setFromAxisAngle(Z, -angle * DEG));
        if (!seen) { seen = true; pose.copy(raw); }
    }
    // iPhone の方位は端末の上端が指す向き。画面を立てるとあいまいになるので、寝かせ気味のときに合わせ、
    // 空へ向けているあいだは、いまの向きと大きく食い違わない値だけをゆっくり取り入れる
    function compass(heading, now) {
        top.copy(Y).applyQuaternion(raw);
        out.set(0, 0, -1).applyQuaternion(raw);
        if (Math.hypot(top.x, top.z) < 0.35) return;
        const d = wrap(heading - Math.atan2(top.x, -top.z) / DEG), steady = out.y < -0.05;
        const dt = Math.min(0.2, Math.max(0, (now - since) / 1000));
        since = now;
        if (offset === null) { if (steady) offset = d; return; }
        let e = wrap(d - offset);
        if (!steady) { if (Math.abs(e) > 90) e = wrap(e + 180); if (Math.abs(e) > 40) return; }
        offset = wrap(offset + e * (1 - Math.exp(-dt / (steady ? 0.8 : 6))));
    }
    const wake = () => { if (on && document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then((l) => { if (on) lock = l; else l.release(); }).catch(() => {}); };

    return {
        get on() { return on; },
        get seen() { return seen; },
        get hasNorth() { return offset !== null; },
        /** ボタンを押したその場で呼ぶこと（iPhone は、操作の直後でないと許可を出せない） */
        async start() {
            const ask = window.DeviceOrientationEvent?.requestPermission;
            if (ask && await ask.call(window.DeviceOrientationEvent) !== 'granted') return false;
            on = true; seen = false; absolute = false; offset = null;
            addEventListener('deviceorientationabsolute', onEvent);
            addEventListener('deviceorientation', onEvent);
            document.addEventListener('visibilitychange', wake);
            wake();
            return true;
        },
        stop() {
            on = false;
            removeEventListener('deviceorientationabsolute', onEvent);
            removeEventListener('deviceorientation', onEvent);
            document.removeEventListener('visibilitychange', wake);
            lock?.release().catch(() => {});
            lock = null;
        },
        /** 手ぶれをならした向きを q に入れる。trim は手で合わせたぶん（度、時計回り） */
        read(q, dt, trim) {
            pose.slerp(raw, 1 - Math.exp(-dt * 16));
            return q.copy(pose).premultiply(yaw.setFromAxisAngle(Y, -((offset ?? 0) - DECLINATION * (offset === null ? 0 : 1) + trim) * DEG));
        },
    };
}
