"use client";

import { useEffect, useRef, useState } from "react";
import {
  Grid3x3,
  Loader2,
  Maximize,
  RotateCw,
  type LucideIcon,
} from "lucide-react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { cn } from "@/lib/utils";

export type ViewerModelFormat = "glb" | "stl" | "obj";

function setObjectWireframe(root: THREE.Object3D, wireframe: boolean) {
  root.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      const mat = child.material;
      if (Array.isArray(mat)) {
        for (const m of mat) {
          if ("wireframe" in m) {
            m.wireframe = wireframe;
          }
        }
      } else if (mat && "wireframe" in mat) {
        mat.wireframe = wireframe;
      }
    }
  });
}

function setObjectColor(root: THREE.Object3D, color: string) {
  root.traverse((child) => {
    if (
      child instanceof THREE.Mesh &&
      child.material instanceof THREE.MeshStandardMaterial
    ) {
      child.material.color.set(color);
    }
  });
}

function disposeObject3D(root: THREE.Object3D) {
  root.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
      const mat = child.material;
      if (Array.isArray(mat)) {
        for (const m of mat) {
          m.dispose();
        }
      } else if (mat) {
        mat.dispose();
      }
    }
  });
}

function ViewerButton({
  label,
  icon: Icon,
  pressed,
  onClick,
}: {
  label: string;
  icon: LucideIcon;
  pressed?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "flex h-9 w-9 items-center justify-center rounded-full border transition-colors",
        pressed
          ? "border-ink bg-ink text-white"
          : "bg-white text-neutral-700 hover:bg-neutral-100"
      )}
    >
      <Icon className="h-4 w-4" strokeWidth={1.5} aria-hidden />
    </button>
  );
}

export function Model3DViewer({
  url,
  format,
  heightClassName = "h-72",
  autoRotateDefault = false,
  color = "#8a8a90",
}: {
  url: string;
  format: ViewerModelFormat;
  heightClassName?: string;
  autoRotateDefault?: boolean;
  color?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const defaultCamPosRef = useRef<THREE.Vector3>(new THREE.Vector3(2, 1.5, 2));
  const defaultTargetRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 0.5, 0));
  const modelRootRef = useRef<THREE.Object3D | null>(null);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [autoRotate, setAutoRotate] = useState(autoRotateDefault);
  const [wireframe, setWireframe] = useState(false);
  const wireframeRef = useRef(wireframe);
  wireframeRef.current = wireframe;
  const colorRef = useRef(color);
  colorRef.current = color;

  useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.autoRotate = autoRotate;
    }
  }, [autoRotate]);

  useEffect(() => {
    if (modelRootRef.current) {
      setObjectWireframe(modelRootRef.current, wireframe);
    }
  }, [wireframe]);

  useEffect(() => {
    // GLB membawa warnanya sendiri.
    if (format !== "glb" && modelRootRef.current) {
      setObjectColor(modelRootRef.current, color);
    }
  }, [color, format]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    setLoading(true);
    setErrorMsg(null);

    const width = Math.max(container.clientWidth, 240);
    const height = Math.max(container.clientHeight, 220);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf3f3f4);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.01, 10000);
    cameraRef.current = camera;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      setErrorMsg("Browser tidak mendukung WebGL untuk pratinjau 3D interaktif.");
      setLoading(false);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.autoRotate = autoRotateDefault;
    controls.autoRotateSpeed = 1.8;
    controls.enablePan = true;
    controlsRef.current = controls;

    // 3-point studio lighting
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xa8a8ac, 2);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
    keyLight.position.set(4, 7, 5);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xffffff, 0.6);
    fillLight.position.set(-5, 3, -4);
    scene.add(fillLight);

    let gridHelper: THREE.GridHelper | null = null;
    let frameId = 0;

    const animate = () => {
      if (disposed) return;
      frameId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const resizeObserver = new ResizeObserver((entries) => {
      if (disposed) return;
      const entry = entries[0];
      if (!entry) return;
      const nextW = Math.max(entry.contentRect.width, 100);
      const nextH = Math.max(entry.contentRect.height, 100);
      camera.aspect = nextW / nextH;
      camera.updateProjectionMatrix();
      renderer.setSize(nextW, nextH);
    });
    resizeObserver.observe(container);

    const mountLoadedObject = (root: THREE.Object3D) => {
      if (disposed) {
        disposeObject3D(root);
        return;
      }

      const rawBox = new THREE.Box3().setFromObject(root);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      rawBox.getSize(size);
      rawBox.getCenter(center);

      // Center horizontally on X/Z and rest bottom cleanly on build plate Y=0
      root.position.x -= center.x;
      root.position.z -= center.z;
      root.position.y -= rawBox.min.y;

      const maxDim = Math.max(size.x, size.y, size.z, 0.01);
      const sphereRadius = Math.max(size.length() * 0.5, 0.01);

      const gridSize = Math.max(maxDim * 2.4, 0.1);
      gridHelper = new THREE.GridHelper(gridSize, 16, 0xc4c4c8, 0xdcdcdf);
      scene.add(gridHelper);

      const targetY = size.y * 0.48;
      const target = new THREE.Vector3(0, targetY, 0);
      const camDistance = sphereRadius * 2.35;
      const camPos = new THREE.Vector3(
        camDistance * 0.72,
        targetY + camDistance * 0.52,
        camDistance * 0.85
      );

      camera.near = Math.max(maxDim * 0.002, 0.0001);
      camera.far = Math.max(maxDim * 80, 100);
      camera.position.copy(camPos);
      camera.updateProjectionMatrix();

      controls.target.copy(target);
      controls.minDistance = sphereRadius * 0.35;
      controls.maxDistance = sphereRadius * 8;
      controls.update();

      defaultCamPosRef.current.copy(camPos);
      defaultTargetRef.current.copy(target);
      modelRootRef.current = root;
      setObjectWireframe(root, wireframeRef.current);

      scene.add(root);
      setLoading(false);
    };

    const handleLoadError = () => {
      if (disposed) return;
      setErrorMsg("Gagal memuat model 3D untuk pratinjau interaktif.");
      setLoading(false);
    };

    if (format === "glb") {
      const loader = new GLTFLoader();
      loader.load(
        url,
        (gltf) => {
          mountLoadedObject(gltf.scene);
        },
        undefined,
        handleLoadError
      );
    } else if (format === "stl") {
      const loader = new STLLoader();
      loader.load(
        url,
        (geometry) => {
          geometry.computeVertexNormals();
          const material = new THREE.MeshStandardMaterial({
            color: colorRef.current,
            roughness: 0.8,
            metalness: 0,
          });
          const mesh = new THREE.Mesh(geometry, material);
          // 3D print STL files use Z-up; rotate onto Three.js Y-up build plate
          mesh.rotation.x = -Math.PI / 2;
          const group = new THREE.Group();
          group.add(mesh);
          mountLoadedObject(group);
        },
        undefined,
        handleLoadError
      );
    } else {
      const loader = new OBJLoader();
      loader.load(
        url,
        (obj) => {
          const fallbackMat = new THREE.MeshStandardMaterial({
            color: colorRef.current,
            roughness: 0.8,
            metalness: 0,
          });
          obj.traverse((child) => {
            if (child instanceof THREE.Mesh) {
              child.geometry.computeVertexNormals();
              child.material = fallbackMat.clone();
            }
          });
          fallbackMat.dispose();
          obj.rotation.x = -Math.PI / 2;
          const group = new THREE.Group();
          group.add(obj);
          mountLoadedObject(group);
        },
        undefined,
        handleLoadError
      );
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      controls.dispose();
      controlsRef.current = null;
      cameraRef.current = null;
      if (modelRootRef.current) {
        disposeObject3D(modelRootRef.current);
        modelRootRef.current = null;
      }
      if (gridHelper) {
        gridHelper.geometry.dispose();
        if (Array.isArray(gridHelper.material)) {
          for (const m of gridHelper.material) {
            m.dispose();
          }
        } else {
          gridHelper.material.dispose();
        }
      }
      renderer.dispose();
    };
  }, [url, format, autoRotateDefault]);

  function handleResetCamera() {
    if (!cameraRef.current || !controlsRef.current) return;
    cameraRef.current.position.copy(defaultCamPosRef.current);
    controlsRef.current.target.copy(defaultTargetRef.current);
    controlsRef.current.update();
  }

  return (
    <div
      className={cn(
        "relative w-full overflow-hidden rounded-xl bg-neutral-100 select-none",
        heightClassName
      )}
    >
      <div ref={containerRef} className="h-full w-full cursor-grab active:cursor-grabbing" />

      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-neutral-100/80 text-xs font-medium text-neutral-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-neutral-900" />
          <span>Memuat model 3D</span>
        </div>
      )}

      {errorMsg && (
        <div className="absolute inset-0 flex items-center justify-center bg-neutral-100 p-4 text-center text-xs text-red-600">
          {errorMsg}
        </div>
      )}

      {!loading && !errorMsg && (
        <>
          <div className="absolute top-3 right-3 flex items-center gap-2">
            <ViewerButton
              label="Putar otomatis"
              pressed={autoRotate}
              onClick={() => setAutoRotate((prev) => !prev)}
              icon={RotateCw}
            />
            <ViewerButton
              label="Tampilkan rangka"
              pressed={wireframe}
              onClick={() => setWireframe((prev) => !prev)}
              icon={Grid3x3}
            />
            <ViewerButton
              label="Kembalikan sudut pandang"
              onClick={handleResetCamera}
              icon={Maximize}
            />
          </div>
          <p className="pointer-events-none absolute bottom-3 left-4 text-xs text-ink-soft">
            Geser untuk memutar
          </p>
        </>
      )}
    </div>
  );
}
