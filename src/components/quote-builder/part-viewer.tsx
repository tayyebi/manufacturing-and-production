"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";

/**
 * Renders the uploaded part from the bytes already in the browser -- nothing is
 * fetched back from the server. Drag to rotate, scroll to zoom; it turns slowly
 * on its own until the first interaction so a static card still reads as 3D.
 */
export function PartViewer({
  source,
  extension,
  className = "",
}: {
  source: ArrayBuffer | null;
  extension: string;
  className?: string;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || !source) return;

    let frame = 0;
    let disposed = false;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 5000);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    let geometry: THREE.BufferGeometry;
    try {
      geometry = loadGeometry(source, extension);
    } catch {
      setError("Preview unavailable");
      renderer.dispose();
      return;
    }

    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox ?? new THREE.Box3();
    const centre = bounds.getCenter(new THREE.Vector3());
    // Recentre the geometry itself so rotation happens about the part's middle.
    geometry.translate(-centre.x, -centre.y, -centre.z);

    const radius = bounds.getSize(new THREE.Vector3()).length() / 2 || 1;

    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({
        color: 0x9aa3ad,
        roughness: 0.55,
        metalness: 0.12,
        flatShading: false,
      }),
    );
    // Z-up in CAD, Y-up in three: tip the model so it stands the way it prints.
    mesh.rotation.x = -Math.PI / 2;

    const pivot = new THREE.Group();
    pivot.add(mesh);
    scene.add(pivot);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x404050, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 1.5);
    key.position.set(1, 1.4, 1).multiplyScalar(radius * 3);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.5);
    fill.position.set(-1.2, -0.4, -1).multiplyScalar(radius * 3);
    scene.add(fill);

    let distance = radius * 3.1;
    camera.position.set(0, radius * 0.5, distance);
    camera.lookAt(0, 0, 0);

    container.appendChild(renderer.domElement);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.touchAction = "none";
    renderer.domElement.style.cursor = "grab";

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = container;
      if (w === 0 || h === 0) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    // --- interaction ------------------------------------------------------
    let autoRotate = true;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (event: PointerEvent) => {
      dragging = true;
      autoRotate = false;
      lastX = event.clientX;
      lastY = event.clientY;
      renderer.domElement.setPointerCapture(event.pointerId);
      renderer.domElement.style.cursor = "grabbing";
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!dragging) return;
      pivot.rotation.y += (event.clientX - lastX) * 0.01;
      // Clamp pitch so the part can never be flipped fully upside down.
      pivot.rotation.x = clamp(
        pivot.rotation.x + (event.clientY - lastY) * 0.01,
        -Math.PI / 2,
        Math.PI / 2,
      );
      lastX = event.clientX;
      lastY = event.clientY;
    };
    const onPointerUp = (event: PointerEvent) => {
      dragging = false;
      renderer.domElement.releasePointerCapture?.(event.pointerId);
      renderer.domElement.style.cursor = "grab";
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      autoRotate = false;
      distance = clamp(distance * (1 + event.deltaY * 0.001), radius * 1.4, radius * 9);
    };

    const el = renderer.domElement;
    el.addEventListener("pointerdown", onPointerDown);
    el.addEventListener("pointermove", onPointerMove);
    el.addEventListener("pointerup", onPointerUp);
    el.addEventListener("pointercancel", onPointerUp);
    el.addEventListener("wheel", onWheel, { passive: false });

    const tick = () => {
      if (disposed) return;
      if (autoRotate) pivot.rotation.y += 0.004;
      camera.position.setLength(distance);
      camera.lookAt(0, 0, 0);
      renderer.render(scene, camera);
      frame = requestAnimationFrame(tick);
    };
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      el.removeEventListener("pointerdown", onPointerDown);
      el.removeEventListener("pointermove", onPointerMove);
      el.removeEventListener("pointerup", onPointerUp);
      el.removeEventListener("pointercancel", onPointerUp);
      el.removeEventListener("wheel", onWheel);
      el.remove();
      geometry.dispose();
      mesh.material.dispose();
      renderer.dispose();
    };
  }, [source, extension]);

  if (error || !source) {
    return (
      <div
        className={`flex items-center justify-center rounded-md text-xs ${className}`}
        style={{ background: "var(--color-surface)", color: "var(--color-ink-faint)" }}
      >
        {error ?? "No preview"}
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      className={`overflow-hidden rounded-md ${className}`}
      style={{ background: "var(--color-surface)" }}
      aria-label="3D preview of the uploaded part"
    />
  );
}

function loadGeometry(source: ArrayBuffer, extension: string): THREE.BufferGeometry {
  if (extension === "obj") {
    const group = new OBJLoader().parse(new TextDecoder().decode(source));
    const meshes: THREE.BufferGeometry[] = [];
    group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) meshes.push((child as THREE.Mesh).geometry as THREE.BufferGeometry);
    });
    if (meshes.length === 0) throw new Error("No mesh in OBJ");
    // Take the first mesh: OBJ groups are for materials, and the preview only
    // needs to show the customer they uploaded the right part.
    return meshes[0];
  }
  return new STLLoader().parse(source);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
