// three.js + 自前曲線評価で 3 手法を同時可視化するインタラクティブデモ.
//
// 講義要件:
//  - three.js 内蔵の曲線 API (CatmullRomCurve3 など) は使わず, 自前で評価する.
//  - インタラクティブ要素: 制御点ドラッグ, 追加/削除, パラメタスライダ, 手法トグル.

import * as THREE from "three";
import { bezierPolyline } from "./curves/bezier.js";
import {
  catmullRomPolyline,
  withGhostEndpoints,
} from "./curves/catmullRom.js";
import * as KappaMod from "./curves/kappa.js";
const { solveKappaCurves, kappaPolyline } = KappaMod;

// ---------- 状態 ----------
const state = {
  controlPoints: [
    // 初期はハート形を意識した 8 点 (オリジナル絵の一例)
    { x: 0, y: 1.2 },
    { x: 0.9, y: 1.6 },
    { x: 1.7, y: 0.8 },
    { x: 1.3, y: -0.6 },
    { x: 0, y: -1.6 },
    { x: -1.3, y: -0.6 },
    { x: -1.7, y: 0.8 },
    { x: -0.9, y: 1.6 },
  ],
  show: { bezier: true, catmullRom: true, kappa: true, polygon: true },
  knotMode: "centripetal", // uniform / chordal / centripetal
  kappaIterations: 30,
  samples: 48,
  closed: true,
};

// ---------- three.js セットアップ ----------
const canvas = document.getElementById("scene");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setClearColor(0x111419);

const scene = new THREE.Scene();
// OrthographicCamera: 2D 風セットアップ. ワールド座標 [-3, 3] 程度を画面に収める.
const viewHalf = 3;
const camera = new THREE.OrthographicCamera(-viewHalf, viewHalf, viewHalf, -viewHalf, -10, 10);
camera.position.z = 1;

function resize() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  const aspect = w / h;
  camera.left = -viewHalf * aspect;
  camera.right = viewHalf * aspect;
  camera.top = viewHalf;
  camera.bottom = -viewHalf;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

// ---------- 描画オブジェクト ----------
function makeLine(color, width = 2) {
  const geo = new THREE.BufferGeometry();
  const mat = new THREE.LineBasicMaterial({ color, linewidth: width });
  const line = new THREE.Line(geo, mat);
  scene.add(line);
  return line;
}

const lineBezier = makeLine(0xff6f61); // 赤橙
const lineCatmull = makeLine(0x4dd0e1); // 水色
const lineKappa = makeLine(0xffd54f); // 黄
const linePolygon = makeLine(0x666666); // 制御多角形 (グレー)

// 制御点メッシュ
const pointGroup = new THREE.Group();
scene.add(pointGroup);
function rebuildPointMeshes() {
  pointGroup.clear();
  const geo = new THREE.CircleGeometry(0.08, 24);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (let i = 0; i < state.controlPoints.length; i++) {
    const m = new THREE.Mesh(geo, mat);
    const p = state.controlPoints[i];
    m.position.set(p.x, p.y, 0.01);
    m.userData.pointIndex = i;
    pointGroup.add(m);
  }
}

// 折れ線の頂点を更新するヘルパ
function setLineFromPoints(line, pts2d) {
  if (!pts2d || pts2d.length === 0) {
    line.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(0), 3));
    line.geometry.computeBoundingSphere();
    return;
  }
  const arr = new Float32Array(pts2d.length * 3);
  for (let i = 0; i < pts2d.length; i++) {
    arr[i * 3 + 0] = pts2d[i].x;
    arr[i * 3 + 1] = pts2d[i].y;
    arr[i * 3 + 2] = 0;
  }
  line.geometry.setAttribute("position", new THREE.BufferAttribute(arr, 3));
  line.geometry.computeBoundingSphere();
}

// ---------- 曲線再計算 ----------
function recompute() {
  const cp = state.controlPoints;

  // Bezier: 4 点ずつ. 点数が足りない場合は何も描かない.
  if (state.show.bezier && cp.length >= 4) {
    const pts = bezierPolyline(cp, state.samples);
    setLineFromPoints(lineBezier, pts);
  } else {
    setLineFromPoints(lineBezier, []);
  }

  // Catmull-Rom: ゴースト点で端点も含める.
  if (state.show.catmullRom && cp.length >= 2) {
    const withGhost = withGhostEndpoints(cp);
    const pts = catmullRomPolyline(withGhost, state.knotMode, state.samples);
    setLineFromPoints(lineCatmull, pts);
  } else {
    setLineFromPoints(lineCatmull, []);
  }

  // κ-Curves: 閉曲線として解く.
  if (state.show.kappa && cp.length >= 3) {
    const sol = solveKappaCurves(cp, {
      closed: state.closed,
      iterations: state.kappaIterations,
    });
    const pts = kappaPolyline(sol, state.samples);
    if (state.closed && pts.length > 0) pts.push(pts[0]);
    setLineFromPoints(lineKappa, pts);
  } else {
    setLineFromPoints(lineKappa, []);
  }

  // 制御多角形
  if (state.show.polygon && cp.length >= 2) {
    const poly = cp.slice();
    if (state.closed) poly.push(cp[0]);
    setLineFromPoints(linePolygon, poly);
  } else {
    setLineFromPoints(linePolygon, []);
  }
}

// ---------- ドラッグ/クリック操作 ----------
const raycaster = new THREE.Raycaster();
raycaster.params.Points = { threshold: 0.15 };
const pointer = new THREE.Vector2();
let dragging = -1;

function pickPointIndex(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(pointGroup.children, false);
  if (hits.length > 0) return hits[0].object.userData.pointIndex;
  return -1;
}

function screenToWorld(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
  const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
  const v = new THREE.Vector3(nx, ny, 0);
  v.unproject(camera);
  return { x: v.x, y: v.y };
}

canvas.addEventListener("pointerdown", (e) => {
  const idx = pickPointIndex(e.clientX, e.clientY);
  if (idx >= 0) {
    dragging = idx;
    canvas.setPointerCapture(e.pointerId);
  } else if (e.shiftKey) {
    // Shift+クリックで制御点追加 (末尾)
    const w = screenToWorld(e.clientX, e.clientY);
    state.controlPoints.push(w);
    rebuildPointMeshes();
    recompute();
  }
});

canvas.addEventListener("pointermove", (e) => {
  if (dragging < 0) return;
  const w = screenToWorld(e.clientX, e.clientY);
  state.controlPoints[dragging] = w;
  pointGroup.children[dragging].position.set(w.x, w.y, 0.01);
  recompute();
});

canvas.addEventListener("pointerup", (e) => {
  if (dragging >= 0) {
    canvas.releasePointerCapture(e.pointerId);
    dragging = -1;
  }
});

// 右クリックで削除
canvas.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  const idx = pickPointIndex(e.clientX, e.clientY);
  if (idx >= 0 && state.controlPoints.length > 3) {
    state.controlPoints.splice(idx, 1);
    rebuildPointMeshes();
    recompute();
  }
});

// ---------- UI ----------
function bindCheckbox(id, key) {
  const el = document.getElementById(id);
  el.checked = state.show[key];
  el.addEventListener("change", () => {
    state.show[key] = el.checked;
    recompute();
  });
}
bindCheckbox("toggle-bezier", "bezier");
bindCheckbox("toggle-catmull", "catmullRom");
bindCheckbox("toggle-kappa", "kappa");
bindCheckbox("toggle-polygon", "polygon");

const knotSel = document.getElementById("knot-mode");
knotSel.value = state.knotMode;
knotSel.addEventListener("change", () => {
  state.knotMode = knotSel.value;
  recompute();
});

const iterSlider = document.getElementById("kappa-iter");
const iterLabel = document.getElementById("kappa-iter-label");
iterSlider.value = state.kappaIterations;
iterLabel.textContent = state.kappaIterations;
iterSlider.addEventListener("input", () => {
  state.kappaIterations = +iterSlider.value;
  iterLabel.textContent = state.kappaIterations;
  recompute();
});

const samplesSlider = document.getElementById("samples");
const samplesLabel = document.getElementById("samples-label");
samplesSlider.value = state.samples;
samplesLabel.textContent = state.samples;
samplesSlider.addEventListener("input", () => {
  state.samples = +samplesSlider.value;
  samplesLabel.textContent = state.samples;
  recompute();
});

const closedToggle = document.getElementById("toggle-closed");
closedToggle.checked = state.closed;
closedToggle.addEventListener("change", () => {
  state.closed = closedToggle.checked;
  recompute();
});

// プリセット (オリジナル絵)
document.getElementById("preset-heart").addEventListener("click", () => {
  state.controlPoints = [
    { x: 0, y: 1.2 }, { x: 0.9, y: 1.6 }, { x: 1.7, y: 0.8 },
    { x: 1.3, y: -0.6 }, { x: 0, y: -1.6 }, { x: -1.3, y: -0.6 },
    { x: -1.7, y: 0.8 }, { x: -0.9, y: 1.6 },
  ];
  rebuildPointMeshes();
  recompute();
});
document.getElementById("preset-leaf").addEventListener("click", () => {
  state.controlPoints = [
    { x: 0, y: 2 }, { x: 0.6, y: 0.6 }, { x: 1.8, y: 0.0 },
    { x: 0.6, y: -0.6 }, { x: 0, y: -2 }, { x: -0.6, y: -0.6 },
    { x: -1.8, y: 0.0 }, { x: -0.6, y: 0.6 },
  ];
  rebuildPointMeshes();
  recompute();
});
document.getElementById("preset-zigzag").addEventListener("click", () => {
  state.controlPoints = [
    { x: -2, y: 1 }, { x: -1, y: -1 }, { x: 0, y: 1 },
    { x: 1, y: -1 }, { x: 2, y: 1 },
  ];
  rebuildPointMeshes();
  recompute();
});

// ノット選択の効果を観察するための「密疎混在」プリセット (Yuksel 論文の図に倣う).
// Uniform だと中央密集部で曲線が膨らみ、Centripetal だと収まる挙動が見える.
const presetKnotBtn = document.getElementById("preset-knot");
if (presetKnotBtn) {
  presetKnotBtn.addEventListener("click", () => {
    state.controlPoints = [
      { x: -2.5, y: 0 },
      { x: -0.1, y: 0.2 },
      { x: 0.0, y: 0.0 },
      { x: 0.1, y: 0.2 },
      { x: 2.5, y: 0 },
    ];
    rebuildPointMeshes();
    recompute();
  });
}

// デバッグ用エントリ (レポート用の数値計測・スクリーンショットに使用).
// 本番運用では削除しても良いが, レポートで再現性を示すために残す.
window.__debug = {
  state, recompute, lineBezier, lineCatmull, lineKappa, rebuildPointMeshes, KappaMod,
  renderer, scene, camera,
  snapshot() {
    renderer.render(scene, camera);
    return canvas.toDataURL('image/png');
  },
};

// ---------- 初期化 ----------
rebuildPointMeshes();
recompute();

function animate() {
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}
animate();
