// 3次 Catmull-Rom スプライン (講義 modeling1.txt の 3 段階線形補間版).
//
// ステップ1: 隣接2点の直線補間 l_k(t)  (parametrized by t in [t_k, t_{k+1}])
// ステップ2: l_{k-1}, l_k を t in [t_{k-1}, t_{k+1}] で線形補間 -> q_k (2次曲線)
// ステップ3: q_k, q_{k+1} を t in [t_k, t_{k+1}] で線形補間 -> x_k (3次曲線)
//
// ノット列 t_k の与え方:
//   Uniform     : t_k = t_{k-1} + 1
//   Chordal     : t_k = t_{k-1} + |P_k - P_{k-1}|
//   Centripetal : t_k = t_{k-1} + sqrt(|P_k - P_{k-1}|)
// 参考: Yuksel, Schaefer, Keyser, "Parameterization of Catmull-Rom Curves", CAD 2011.

function dist(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

export function buildKnots(points, mode = "centripetal") {
  const t = [0];
  for (let i = 1; i < points.length; i++) {
    const d = dist(points[i - 1], points[i]);
    let dt;
    if (mode === "uniform") dt = 1;
    else if (mode === "chordal") dt = Math.max(d, 1e-8);
    else dt = Math.max(Math.sqrt(d), 1e-8); // centripetal
    t.push(t[i - 1] + dt);
  }
  return t;
}

// 1点 (区間 [t_k, t_{k+1}], k = index) の評価. 必要なのは P_{k-1}, P_k, P_{k+1}, P_{k+2}.
function evalSegment(P, T, k, t) {
  const lerp = (a, b, u) => ({ x: (1 - u) * a.x + u * b.x, y: (1 - u) * a.y + u * b.y });

  // ステップ1: 3つの線分
  const u_km1_k = (t - T[k - 1]) / (T[k] - T[k - 1]);
  const u_k_kp1 = (t - T[k]) / (T[k + 1] - T[k]);
  const u_kp1_kp2 = (t - T[k + 1]) / (T[k + 2] - T[k + 1]);
  const l_km1 = lerp(P[k - 1], P[k], u_km1_k);
  const l_k = lerp(P[k], P[k + 1], u_k_kp1);
  const l_kp1 = lerp(P[k + 1], P[k + 2], u_kp1_kp2);

  // ステップ2: 2次曲線
  const u_km1_kp1 = (t - T[k - 1]) / (T[k + 1] - T[k - 1]);
  const u_k_kp2 = (t - T[k]) / (T[k + 2] - T[k]);
  const q_k = lerp(l_km1, l_k, u_km1_kp1);
  const q_kp1 = lerp(l_k, l_kp1, u_k_kp2);

  // ステップ3: 3次曲線
  const u_final = (t - T[k]) / (T[k + 1] - T[k]);
  return lerp(q_k, q_kp1, u_final);
}

// 入力: P0..P_{n-1} (n>=4 推奨). 内部区間 [P_1..P_{n-2}] の間を描画する (両端は近傍点が必要)。
// 端点を含めたい場合は呼び出し側でゴーストポイントを追加すること。
export function catmullRomPolyline(points, mode = "centripetal", samplesPerSegment = 32) {
  const out = [];
  if (points.length < 4) return out;
  const T = buildKnots(points, mode);
  for (let k = 1; k < points.length - 2; k++) {
    for (let i = 0; i <= samplesPerSegment; i++) {
      const t = T[k] + (T[k + 1] - T[k]) * (i / samplesPerSegment);
      out.push(evalSegment(points, T, k, t));
    }
  }
  return out;
}

// 端点も含めて評価したいときのヘルパ: 両端にゴースト点を外挿で追加。
export function withGhostEndpoints(points) {
  if (points.length < 2) return points.slice();
  const first = points[0], second = points[1];
  const last = points[points.length - 1], penult = points[points.length - 2];
  const ghostStart = { x: 2 * first.x - second.x, y: 2 * first.y - second.y };
  const ghostEnd = { x: 2 * last.x - penult.x, y: 2 * last.y - penult.y };
  return [ghostStart, ...points, ghostEnd];
}
