import React, { useRef, useEffect, useState } from "react";
import * as THREE from "three";
import { Button } from "@/components/ui/button";
import { Box } from "lucide-react";
import { buildConstructionGroup } from "@/lib/construction3d";
import { tr } from "@/lib/i18n";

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

export default function ConstructionType3D({ type, sides = [], angles = [], radius = 0, length = 0, profileW = 0, profileH = 0, lightDirection = "down", roundedCorners = false, cornerRadius = 0, filled = false, width = 280, height = 180, circleTruncated = false, truncationMode = "angle", truncationAngle = 0, truncationChord = 0, truncationArc = 0, truncationRound = false, truncationRoundRadius = 0, ellipseRx = 0, ellipseRy = 0, eggWidth = 0, eggHeight = 0, eggK = 0 }) {
  const mountRef = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf1f4f9);

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 5000);
    camera.position.set(0, 175, 250);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.6));
    const d1 = new THREE.DirectionalLight(0xffffff, 0.8);
    d1.position.set(120, 200, 160);
    scene.add(d1);
    const d2 = new THREE.DirectionalLight(0xdfe6f0, 0.4);
    d2.position.set(-100, 80, -120);
    scene.add(d2);

    const group = buildConstructionGroup({ type, sides, angles, radius, length, width: profileW, height: profileH, lightDirection, roundedCorners, cornerRadius, filled, circleTruncated, truncationMode, truncationAngle, truncationChord, truncationArc, truncationRound, truncationRoundRadius, ellipseRx, ellipseRy, eggWidth, eggHeight, eggK });
    (group.userData.labels || []).forEach((l) => {
      const sp = makeDimSprite(l.text);
      sp.position.set(l.pos[0], l.pos[1], l.pos[2]);
      group.add(sp);
    });
    const spin = new THREE.Group();
    spin.add(group);
    scene.add(spin);

    let raf;
    const animate = () => {
      spin.rotation.y += 0.006;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(animate);
    };
    animate();

    return () => {
      cancelAnimationFrame(raf);
      renderer.dispose();
      if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
    };
  }, [visible, type, JSON.stringify(sides), JSON.stringify(angles), radius, length, profileW, profileH, lightDirection, roundedCorners, cornerRadius, filled, width, height, circleTruncated, truncationMode, truncationAngle, truncationChord, truncationArc, truncationRound, truncationRoundRadius, ellipseRx, ellipseRy, eggWidth, eggHeight, eggK]);

  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-full gap-1.5"
        onClick={() => setVisible((v) => !v)}
      >
        <Box className="w-4 h-4" />
        {visible ? tr("Скрыть 3D модель") : tr("Показать 3D модель")}
      </Button>
      {visible && (
        <div ref={mountRef} style={{ width, height }} className="mx-auto rounded-md border border-zinc-200 overflow-hidden bg-[#f1f4f9]" />
      )}
    </div>
  );
}