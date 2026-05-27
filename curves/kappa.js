// κ-Curves [Yan, Schiller, Wilensky, Carr, Schaefer, SIGGRAPH 2017] (簡略版)
//
// アイデア:
//   n 個の制御点 p_i を、各セグメントが 2 次ベジェである曲線で補間する。
//   隣接セグメント間は C^1 連続 (共有角点が両側の内側制御点 b1 を結ぶ直線上).
//
// オリジナル論文との違い (本実装は教育用の安定版):
//   元論文は各反復で「曲率極大が p_i にくる」よう t_i, λ_i を更新する非線形反復.
//   本実装は安定性のため:
//     - t_i, λ_i を弦長比から事前計算して固定 (centripetal-style)
//     - 残る線形連立 (b1_i の方程式) を Gauss-Seidel で反復解く
//   結果として「全制御点を C^1 連続な 2 次ベジェ列で補間」する曲線になる.
//   反復回数を増やすと b1 が収束し、曲線が安定する様子を観察できる.
//
// 解く式 (各 i について):
//   p_i = (1-t_i)^2 b0_i + 2 t_i (1-t_i) b1_i + t_i^2 b2_i
// ここで:
//   b0_i = (1-λ_{i-1}) b1_{i-1} + λ_{i-1} b1_i   (左隣との共有角点)
//   b2_i = (1-λ_i)     b1_i     + λ_i     b1_{i+1} (右隣との共有角点)
//
// b1 について整理すると 3 重対角 (閉曲線では巡回) の線形系になる.
// 反復 1 回で初期値 b1=p から大きく更新されない. 反復を増やすと収束する.

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const norm = (a) => Math.sqrt(a.x * a.x + a.y * a.y);
const lerp = (a, b, t) => ({ x: (1 - t) * a.x + t * b.x, y: (1 - t) * a.y + t * b.y });

function evalQuad(b0, b1, b2, t) {
  const u = 1 - t;
  return {
    x: u * u * b0.x + 2 * u * t * b1.x + t * t * b2.x,
    y: u * u * b0.y + 2 * u * t * b1.y + t * t * b2.y,
  };
}

// 弦長比に基づく λ_i (centripetal で安定する).
//   λ_i は b1_i と b1_{i+1} の間の内分比.
function computeLambda(points, closed) {
  const n = points.length;
  const out = new Array(n).fill(0.5);
  for (let i = 0; i < n; i++) {
    if (!closed && i >= n - 1) { out[i] = 0.5; continue; }
    const inext = (i + 1) % n;
    const inext2 = (i + 2) % n;
    const dCur = Math.sqrt(norm(sub(points[inext], points[i])));   // centripetal: √弦長
    const dNext = Math.sqrt(norm(sub(points[inext2], points[inext])));
    const sum = dCur + dNext;
    out[i] = sum < 1e-8 ? 0.5 : Math.max(0.1, Math.min(0.9, dCur / sum));
  }
  return out;
}

// 各 p_i を通過する param t_i. 弦長比で近似 (centripetal).
function computeT(points, closed) {
  const n = points.length;
  const out = new Array(n).fill(0.5);
  for (let i = 0; i < n; i++) {
    if (!closed && (i === 0 || i === n - 1)) { out[i] = i === 0 ? 0 : 1; continue; }
    const ip = (i - 1 + n) % n;
    const inext = (i + 1) % n;
    const dPrev = Math.sqrt(norm(sub(points[i], points[ip])));
    const dNext = Math.sqrt(norm(sub(points[inext], points[i])));
    const sum = dPrev + dNext;
    out[i] = sum < 1e-8 ? 0.5 : Math.max(0.1, Math.min(0.9, dPrev / sum));
  }
  return out;
}

// 主ソルバ.
export function solveKappaCurves(points, options = {}) {
  const closed = options.closed !== false;
  const iterations = options.iterations ?? 30;
  const n = points.length;
  if (n < 3) return { segments: [] };

  // b1_i の初期値: 制御点と同じ位置 (= 制御多角形と一致する)
  const b1 = points.map((p) => ({ x: p.x, y: p.y }));
  const lambda = computeLambda(points, closed);
  const tArr = computeT(points, closed);

  // Gauss-Seidel: 各反復で全 b1_i を順番に更新.
  // p_i = α b1_{i-1} + β b1_i + γ b1_{i+1} を b1_i について解く:
  //   b1_i = (p_i - α b1_{i-1} - γ b1_{i+1}) / β
  // 係数 (b0_i, b2_i の展開から):
  //   α = (1-t_i)^2 (1 - λ_{i-1})
  //   β = (1-t_i)^2 λ_{i-1} + 2 t_i (1-t_i) + t_i^2 (1 - λ_i)
  //   γ = t_i^2 λ_i
  for (let iter = 0; iter < iterations; iter++) {
    for (let i = 0; i < n; i++) {
      if (!closed && (i === 0 || i === n - 1)) {
        b1[i] = { x: points[i].x, y: points[i].y };
        continue;
      }
      const ip = (i - 1 + n) % n;
      const inext = (i + 1) % n;
      const ti = tArr[i];
      const lambdaPrev = lambda[ip];
      const lambdaCur = lambda[i];
      const u = 1 - ti;
      const alpha = u * u * (1 - lambdaPrev);
      const beta = u * u * lambdaPrev + 2 * ti * u + ti * ti * (1 - lambdaCur);
      const gamma = ti * ti * lambdaCur;
      if (Math.abs(beta) < 1e-8) continue;
      b1[i] = {
        x: (points[i].x - alpha * b1[ip].x - gamma * b1[inext].x) / beta,
        y: (points[i].y - alpha * b1[ip].y - gamma * b1[inext].y) / beta,
      };
    }
  }

  // セグメント列を構築
  const segments = [];
  const segCount = closed ? n : n - 1;
  for (let i = 0; i < segCount; i++) {
    const ip = (i - 1 + n) % n;
    const inext = (i + 1) % n;
    const b0 = i === 0 && !closed ? points[0] : lerp(b1[ip], b1[i], lambda[ip]);
    const b2 = i === n - 1 && !closed ? points[n - 1] : lerp(b1[i], b1[inext], lambda[i]);
    segments.push([b0, b1[i], b2]);
  }

  return { segments, b1Array: b1, lambda, tArr };
}

export function kappaPolyline(solution, samplesPerSegment = 32) {
  const out = [];
  if (!solution || !solution.segments) return out;
  for (const seg of solution.segments) {
    const [b0, b1, b2] = seg;
    for (let i = 0; i <= samplesPerSegment; i++) {
      const t = i / samplesPerSegment;
      out.push(evalQuad(b0, b1, b2, t));
    }
  }
  return out;
}
