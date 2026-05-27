// 3次ベジェ曲線 (Cubic Bezier).
// 講義: P(t) = (1-t)^3 P0 + 3t(1-t)^2 P1 + 3t^2(1-t) P2 + t^3 P3
// 4点ごとに1セグメントとし、複数セグメントは G1 連続を保つよう自動補正する選択肢を提供する。

// de Casteljau による数値安定な評価。pts は [P0,P1,P2,P3] (各点 {x,y})。
export function deCasteljau(pts, t) {
  let a = pts.map(p => ({ x: p.x, y: p.y }));
  for (let k = a.length - 1; k >= 1; k--) {
    for (let i = 0; i < k; i++) {
      a[i] = {
        x: (1 - t) * a[i].x + t * a[i + 1].x,
        y: (1 - t) * a[i].y + t * a[i + 1].y,
      };
    }
  }
  return a[0];
}

// 多項式直接評価 (比較用、講義の方法1)
export function bezierPoly(pts, t) {
  const u = 1 - t;
  const b0 = u * u * u;
  const b1 = 3 * t * u * u;
  const b2 = 3 * t * t * u;
  const b3 = t * t * t;
  return {
    x: b0 * pts[0].x + b1 * pts[1].x + b2 * pts[2].x + b3 * pts[3].x,
    y: b0 * pts[0].y + b1 * pts[1].y + b2 * pts[2].y + b3 * pts[3].y,
  };
}

// 制御点列 (>=4点) を 3 点ずつシフトしながら 3 次ベジェセグメント列として描画。
// modeBundle=true: 4点1セグメント [0..3],[3..6],...（典型的な PowerPoint/Illustrator のパス）
// 折れ点なく繋ぐには P3=P0_next & P3-P2 と P1_next-P0_next が同方向であること
// (本実装ではユーザが任意配置できる前提で、折れ目もそのまま表現する)
export function bezierPolyline(controlPoints, samples = 64) {
  const out = [];
  if (controlPoints.length < 4) return out;
  for (let s = 0; s + 3 < controlPoints.length; s += 3) {
    const seg = controlPoints.slice(s, s + 4);
    for (let i = 0; i < samples; i++) {
      const t = i / samples;
      out.push(deCasteljau(seg, t));
    }
  }
  // 終端の点を追加
  const last = controlPoints.slice(controlPoints.length - 4);
  if (last.length === 4) out.push(deCasteljau(last, 1));
  return out;
}
