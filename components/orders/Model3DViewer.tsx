"use client";

import { useEffect, useRef, useState } from "react";
import { Box, Grid, Loader2, RotateCcw, RotateCw } from "lucide-react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { Button } from "@/components/ui/button";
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

export function Model3DViewer({
  url,
  format,
  heightClassName = "h-72",
  autoRotateDefault = true,
}: {
  url: string;
  format: ViewerModelFormat;
  heightClassName?: string;
  autoRotateDefault?: boolean;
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
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    setLoading(true);
    setErrorMsg(null);

    const width = Math.max(container.clientWidth, 240);
    const height = Math.max(container.clientHeight, 220);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf1f5f9);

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
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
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
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x94a3b8, 1.15);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
    keyLight.position.set(4, 7, 5);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xe0f2fe, 0.65);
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
      gridHelper = new THREE.GridHelper(gridSize, 16, 0x94a3b8, 0xcbd5e1);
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
            color: 0x0284c7,
            roughness: 0.42,
            metalness: 0.08,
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
            color: 0x0284c7,
            roughness: 0.45,
            metalness: 0.08,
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
        "relative w-full overflow-hidden rounded-lg border bg-slate-100 select-none",
        heightClassName
      )}
    >
      <div ref={containerRef} className="h-full w-full cursor-grab active:cursor-grabbing" />

      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-100/80 text-xs font-medium text-slate-600">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-sky-600" />
          <span>Memuat model 3D...</span>
        </div>
      )}

      {errorMsg && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-100 p-4 text-center text-xs text-red-600">
          {errorMsg}
        </div>
      )}

      {!loading && !errorMsg && (
        <>
          <div className="absolute top-2 right-2 flex items-center gap-1">
            <Button
              type="button"
              size="xs"
              variant={autoRotate ? "default" : "outline"}
              onClick={() => setAutoRotate((prev) => !prev)}
              className="h-6 gap-1 bg-white/90 text-[11px] text-slate-800 shadow-xs hover:bg-white data-[active=true]:bg-sky-600"
              style={
                autoRotate
                  ? { backgroundColor: "#0284c7", color: "#ffffff" }
                  : undefined
              }
            >
              <RotateCw className="h-3 w-3" />
              <span>Putar</span>
            </Button>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => setWireframe((prev) => !prev)}
              className="h-6 gap-1 bg-white/90 text-[11px] text-slate-800 shadow-xs hover:bg-white"
              style={
                wireframe
                  ? { backgroundColor: "#0f172a", color: "#ffffff" }
                  : undefined
              }
            >
              <Grid className="h-3 w-3" />
              <span>Mesh</span>
            </Button>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={handleResetCamera}
              className="h-6 gap-1 bg-white/90 text-[11px] text-slate-800 shadow-xs hover:bg-white"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </Button>
          </div>

          <div className="pointer-events-none absolute bottom-2 left-2 inline-flex items-center gap-1.5 rounded-full bg-slate-900/75 px-2.5 py-1 text-[10px] font-medium text-white backdrop-blur-xs">
            <Box className="h-3 w-3 text-sky-300" />
            <span>Geser untuk putar 360° • Scroll untuk zoom</span>
          </div>
        </>
      )}
    </div>
  );
}
