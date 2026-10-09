import React, { useRef, useEffect } from "react";
import * as THREE from "three";
import { buildConstructionGroup } from "@/lib/construction3d";

function makeDimSprite(text) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const fontSize = 40;
  ctx.font = `600 ${fontSize}px Arial`;
  const padX = 16, padY = 10;
  const w = Math.ceil(ctx.measureText(text).width) + padX * 2;
  const h = fontSize + padY * 2;
  canvas.width = w; canvas.height = h;
  ctx.font = `600 ${fontSize}px Arial`;
  ctx.fillStyle = "rgba(255,255,255,0.95)";
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 3;
  if (ctx.roundRect) {
    ctx.beginPath(); ctx.roundRect(1.5, 1.5, w - 3, h - 3, 10); ctx.fill(); ctx.stroke();
  } else {
    ctx.fillRect(0, 0, w, h); ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
  }
  ctx.fillStyle = "#0f172a";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(text, w / 2, h / 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(w * 0.3, h * 0.3, 1);
  sp.renderOrder = 999;
  return sp;
}

const VIEW_ANGLES = {
  iso: [0, 175, 250],
  iso2d: [0, 175, 250],
  top: [0, 320, 0.5],
  front: [0, 60, 280],
  side: [280, 60, 0],
};

export default function ConstructionSnapshot3D({ type, sides = [], angles = [], radius = 0, length = 0, profileW = 0, profileH = 0, lightDirection = "down", roundedCorners = false, cornerRadius = 0, filled = false, viewAngle = "iso", onSnapshot, circleTruncated = false, truncationMode = "angle", truncationAngle = 0, truncationChord = 0, truncationArc = 0, truncationRound = false, truncationRoundRadius = 0 }) {
  const mountRef = useRef(null);
  const cbRef = useRef(onSnapshot);
  cbRef.current = onSnapshot;

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const W = 480, H = 320;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xffffff);

    const camPos = VIEW_ANGLES[viewAngle] || VIEW_ANGLES.iso;
    let camera;
    if (viewAngle === "iso2d" || viewAngle === "top") {
      const aspect = W / H;
      const halfH = 130;
      camera = new THREE.OrthographicCamera(-halfH * aspect, halfH * aspect, halfH, -halfH, 0.1, 5000);
    } else {
      camera = new THREE.PerspectiveCamera(34, W / H, 0.1, 5000);
    }
    camera.position.set(...camPos);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(W, H);
    renderer.setPixelRatio(2);
    mount.innerHTML = "";
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.6));
    const d1 = new THREE.DirectionalLight(0xffffff, 0.8);
    d1.position.set(120, 200, 160);
    scene.add(d1);
    const d2 = new THREE.DirectionalLight(0xdfe6f0, 0.4);
    d2.position.set(-100, 80, -120);
    scene.add(d2);

    const group = buildConstructionGroup({ type, sides, angles, radius, length, width: profileW, height: profileH, lightDirection, roundedCorners, cornerRadius, filled, circleTruncated, truncationMode, truncationAngle, truncationChord, truncationArc, truncationRound, truncationRoundRadius });
    (group.userData.labels || []).forEach((l) => {
      const sp = makeDimSprite(l.text);
      sp.position.set(l.pos[0], l.pos[1], l.pos[2]);
      group.add(sp);
    });
    scene.add(group);

    renderer.render(scene, camera);
    try {
      const url = renderer.domElement.toDataURL("image/png");
      cbRef.current(url);
    } catch (e) {
      /* ignore capture errors */
    }

    return () => {
      renderer.dispose();
      mount.innerHTML = "";
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
    };
  }, [type, JSON.stringify(sides), JSON.stringify(angles), radius, length, profileW, profileH, lightDirection, roundedCorners, cornerRadius, filled, viewAngle, circleTruncated, truncationMode, truncationAngle, truncationChord, truncationArc, truncationRound, truncationRoundRadius]);

  return (
    <div ref={mountRef} aria-hidden style={{ position: "fixed", top: 0, left: 0, width: 480, height: 320, opacity: 0, pointerEvents: "none", zIndex: -1 }} />
  );
}