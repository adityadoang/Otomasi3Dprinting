#!/usr/bin/env python3
"""3D mesh validation, auto-repair, decimation, scaling, and printability analyzer."""

from __future__ import annotations

import argparse
import json
import math
import sys
from typing import Any

import numpy as np
import trimesh


def parse_bool(value: str) -> bool:
    return value.strip().lower() in ("1", "true", "yes", "on")


def parse_build_plate(value: str) -> tuple[float, float, float]:
    parts = [float(p.strip()) for p in value.split(",") if p.strip()]
    if len(parts) != 3 or any(p <= 0 for p in parts):
        raise ValueError(f"Invalid build plate dimensions: {value}")
    return (parts[0], parts[1], parts[2])


def load_as_mesh(input_path: str) -> trimesh.Trimesh:
    loaded = trimesh.load(input_path, force="mesh", process=False)
    if isinstance(loaded, trimesh.Scene):
        geoms = [g for g in loaded.geometry.values() if isinstance(g, trimesh.Trimesh) and len(g.faces) > 0]
        if not geoms:
            raise ValueError("Input scene contains no valid triangle meshes.")
        mesh = trimesh.util.concatenate(geoms)
    elif isinstance(loaded, trimesh.Trimesh):
        mesh = loaded
    else:
        raise ValueError(f"Unsupported mesh type loaded from {input_path}")

    if len(mesh.faces) == 0 or len(mesh.vertices) == 0:
        raise ValueError("Input mesh is empty (0 faces or 0 vertices).")
    return mesh


def compute_topology_metrics(mesh: trimesh.Trimesh) -> dict[str, Any]:
    is_watertight = bool(mesh.is_watertight)
    is_winding_consistent = bool(mesh.is_winding_consistent)

    edges_sorted = mesh.edges_sorted
    if len(edges_sorted) == 0:
        return {
            "is_watertight": False,
            "is_winding_consistent": False,
            "boundary_edges": 0,
            "non_manifold_edges": 0,
            "non_manifold_vertices": 0,
        }

    unique_edges, counts = np.unique(edges_sorted, axis=0, return_counts=True)
    boundary_mask = counts == 1
    non_manifold_mask = counts > 2

    boundary_edges = int(np.sum(boundary_mask))
    non_manifold_edges = int(np.sum(non_manifold_mask))
    if non_manifold_edges > 0:
        nm_verts = np.unique(unique_edges[non_manifold_mask].reshape(-1))
        non_manifold_vertices = int(len(nm_verts))
    else:
        non_manifold_vertices = 0

    return {
        "is_watertight": is_watertight,
        "is_winding_consistent": is_winding_consistent,
        "boundary_edges": boundary_edges,
        "non_manifold_edges": non_manifold_edges,
        "non_manifold_vertices": non_manifold_vertices,
    }


def remove_bad_faces(mesh: trimesh.Trimesh, repair_actions: list[str]) -> None:
    before = len(mesh.faces)
    try:
        nondeg = mesh.nondegenerate_faces()
        if not np.all(nondeg):
            mesh.update_faces(nondeg)
            repair_actions.append("remove_degenerate_faces")
    except Exception:
        pass

    try:
        uniq = mesh.unique_faces()
        if not np.all(uniq):
            mesh.update_faces(uniq)
            repair_actions.append("remove_duplicate_faces")
    except Exception:
        pass

    if len(mesh.faces) != before or len(mesh.referenced_vertices) < len(mesh.vertices):
        try:
            mesh.remove_unreferenced_vertices()
        except Exception:
            pass


def repair_mesh(
    mesh: trimesh.Trimesh,
    initial_topo: dict[str, Any],
    enable_voxel_fallback: bool,
) -> tuple[trimesh.Trimesh, list[str], bool]:
    repair_actions: list[str] = []
    needs_repair = (
        not initial_topo["is_watertight"]
        or not initial_topo["is_winding_consistent"]
        or initial_topo["boundary_edges"] > 0
        or initial_topo["non_manifold_edges"] > 0
    )

    if needs_repair:
        mesh.merge_vertices()
        repair_actions.append("merge_vertices")

    remove_bad_faces(mesh, repair_actions)

    if needs_repair and len(mesh.faces) > 0:
        try:
            trimesh.repair.fill_holes(mesh)
            repair_actions.append("fill_holes")
        except Exception:
            pass

        try:
            trimesh.repair.fix_winding(mesh)
            repair_actions.append("fix_winding")
        except Exception:
            pass

        try:
            trimesh.repair.fix_inversion(mesh)
            repair_actions.append("fix_inversion")
        except Exception:
            pass

        try:
            trimesh.repair.fix_normals(mesh)
            repair_actions.append("fix_normals")
        except Exception:
            pass

    post_topo = compute_topology_metrics(mesh)
    needs_remesh = not post_topo["is_watertight"] or post_topo["non_manifold_edges"] > 0

    if needs_remesh and enable_voxel_fallback and len(mesh.faces) > 0:
        extents = mesh.extents
        max_extent = float(np.max(extents))
        if max_extent > 1e-6:
            pitch = max_extent / 96.0
            try:
                vox = mesh.voxelized(pitch=pitch)
                vox = vox.fill()
                remeshed = vox.marching_cubes
                if isinstance(remeshed, trimesh.Trimesh) and len(remeshed.faces) > 0:
                    remeshed.apply_scale(pitch)
                    # Align remeshed bbox to original min corner
                    remeshed.apply_translation(mesh.bounds[0] - remeshed.bounds[0])
                    trimesh.repair.fix_normals(remeshed)
                    remesh_topo = compute_topology_metrics(remeshed)
                    if remesh_topo["is_watertight"] or remesh_topo["boundary_edges"] < post_topo["boundary_edges"]:
                        mesh = remeshed
                        repair_actions.append("voxel_remesh_fallback")
                        post_topo = remesh_topo
                        needs_remesh = not post_topo["is_watertight"] or post_topo["non_manifold_edges"] > 0
            except Exception:
                pass

    return mesh, repair_actions, needs_remesh


def vertex_cluster_decimate(mesh: trimesh.Trimesh, max_triangles: int) -> trimesh.Trimesh:
    verts = mesh.vertices.astype(np.float64)
    faces = mesh.faces
    bmin = verts.min(axis=0)
    span = np.maximum(verts.max(axis=0) - bmin, 1e-6)

    # Search grid resolution targeting face count <= max_triangles
    best_mesh: trimesh.Trimesh | None = None
    res = max(8, int(round(math.sqrt(max_triangles / 2.0))))
    for _ in range(8):
        voxel_size = float(np.max(span)) / float(res)
        q = np.floor((verts - bmin) / voxel_size).astype(np.int64)
        _, unique_idx, inverse_idx = np.unique(q, axis=0, return_index=True, return_inverse=True)

        # Average vertices per cluster cell
        new_verts = np.zeros((len(unique_idx), 3), dtype=np.float64)
        counts = np.bincount(inverse_idx)
        for ax in range(3):
            new_verts[:, ax] = np.bincount(inverse_idx, weights=verts[:, ax]) / counts

        new_faces = inverse_idx[faces]
        # Drop degenerate triangles created by vertex collapse
        valid_mask = (
            (new_faces[:, 0] != new_faces[:, 1])
            & (new_faces[:, 1] != new_faces[:, 2])
            & (new_faces[:, 2] != new_faces[:, 0])
        )
        filtered = new_faces[valid_mask]
        if len(filtered) >= 4:
            candidate = trimesh.Trimesh(vertices=new_verts, faces=filtered, process=True)
            best_mesh = candidate
            if len(candidate.faces) <= max_triangles:
                break
        res = max(4, int(res * 0.72))

    if best_mesh is not None and len(best_mesh.faces) < len(mesh.faces):
        try:
            trimesh.repair.fix_normals(best_mesh)
        except Exception:
            pass
        return best_mesh
    return mesh


def decimate_if_needed(mesh: trimesh.Trimesh, max_triangles: int) -> tuple[trimesh.Trimesh, dict[str, Any]]:
    triangles_before = int(len(mesh.faces))
    if triangles_before <= max_triangles:
        return mesh, {
            "decimated": False,
            "method": None,
            "triangles_before": triangles_before,
            "triangles_after": triangles_before,
            "max_triangles_cap": max_triangles,
        }

    # Primary: Quadric Error Metric decimation (requires fast_simplification)
    try:
        simplified = mesh.simplify_quadric_decimation(face_count=max_triangles)
        if isinstance(simplified, trimesh.Trimesh) and len(simplified.faces) >= 4:
            try:
                trimesh.repair.fix_normals(simplified)
            except Exception:
                pass
            return simplified, {
                "decimated": True,
                "method": "quadric_decimation",
                "triangles_before": triangles_before,
                "triangles_after": int(len(simplified.faces)),
                "max_triangles_cap": max_triangles,
            }
    except Exception:
        pass

    # Fallback: adaptive spatial vertex clustering (pure numpy/trimesh)
    clustered = vertex_cluster_decimate(mesh, max_triangles)
    return clustered, {
        "decimated": int(len(clustered.faces)) < triangles_before,
        "method": "vertex_clustering_fallback",
        "triangles_before": triangles_before,
        "triangles_after": int(len(clustered.faces)),
        "max_triangles_cap": max_triangles,
    }


def scale_and_align(
    mesh: trimesh.Trimesh,
    width_mm: float | None,
    depth_mm: float | None,
    height_mm: float | None,
    proportional: bool,
) -> trimesh.Trimesh:
    extents = mesh.extents
    sx, sy, sz = float(extents[0]), float(extents[1]), float(extents[2])
    if max(sx, sy, sz) <= 1e-8:
        raise ValueError("Mesh has zero extents.")

    targets: list[tuple[int, float]] = []
    if width_mm is not None and width_mm > 0 and sx > 1e-8:
        targets.append((0, width_mm / sx))
    if depth_mm is not None and depth_mm > 0 and sy > 1e-8:
        targets.append((1, depth_mm / sy))
    if height_mm is not None and height_mm > 0 and sz > 1e-8:
        targets.append((2, height_mm / sz))

    if len(targets) == 1:
        s = targets[0][1]
        mesh.apply_scale([s, s, s])
    elif len(targets) > 1:
        if proportional:
            s = min(ratio for _, ratio in targets)
            mesh.apply_scale([s, s, s])
        else:
            avg_scale = sum(ratio for _, ratio in targets) / len(targets)
            factors = [avg_scale, avg_scale, avg_scale]
            for axis, ratio in targets:
                factors[axis] = ratio
            mesh.apply_scale(factors)

    bounds = mesh.bounds
    cx = (bounds[0][0] + bounds[1][0]) / 2.0
    cy = (bounds[0][1] + bounds[1][1]) / 2.0
    min_z = bounds[0][2]
    mesh.apply_translation([-cx, -cy, -min_z])
    return mesh


def analyze_overhangs(mesh: trimesh.Trimesh, threshold_deg: float) -> dict[str, Any]:
    normals = mesh.face_normals
    areas = mesh.area_faces
    total_area = float(np.sum(areas))
    if total_area <= 1e-9 or len(normals) == 0:
        return {
            "threshold_deg": threshold_deg,
            "overhang_area_percent": 0.0,
            "extreme_overhang_area_percent": 0.0,
            "needs_supports": False,
        }

    # Exclude faces resting flat on the build plate (max Z <= 0.5 mm)
    face_max_z = mesh.triangles[:, :, 2].max(axis=1)
    elevated = face_max_z > 0.5

    # Surface overhanging by theta deg from vertical has normal N_z = -sin(theta)
    warn_nz = -math.sin(math.radians(threshold_deg))
    extreme_nz = -math.sin(math.radians(60.0))

    overhang_area = float(np.sum(areas[elevated & (normals[:, 2] < warn_nz)]))
    extreme_area = float(np.sum(areas[elevated & (normals[:, 2] < extreme_nz)]))

    overhang_pct = round((overhang_area / total_area) * 100.0, 2)
    extreme_pct = round((extreme_area / total_area) * 100.0, 2)
    needs_supports = overhang_pct >= 5.0 or extreme_pct >= 2.0

    return {
        "threshold_deg": threshold_deg,
        "overhang_area_percent": overhang_pct,
        "extreme_overhang_area_percent": extreme_pct,
        "needs_supports": needs_supports,
    }


def round3(val: float) -> float:
    return round(float(val), 3)


def main() -> int:
    parser = argparse.ArgumentParser(description="Post-process and validate a 3D mesh for printing.")
    parser.add_argument("--input", required=True, help="Path to input mesh (.stl/.glb/.obj)")
    parser.add_argument("--output", required=True, help="Path to output binary STL")
    parser.add_argument("--max-triangles", type=int, default=300000)
    parser.add_argument("--build-plate", default="256,256,256")
    parser.add_argument("--width-mm", type=float, default=None)
    parser.add_argument("--depth-mm", type=float, default=None)
    parser.add_argument("--height-mm", type=float, default=None)
    parser.add_argument("--proportional", default="true")
    parser.add_argument("--overhang-angle-deg", type=float, default=45.0)
    parser.add_argument("--enable-voxel-fallback", default="false")
    args = parser.parse_args()

    build_plate = parse_build_plate(args.build_plate)
    proportional = parse_bool(args.proportional)
    enable_voxel = parse_bool(args.enable_voxel_fallback)
    max_triangles = max(16, int(args.max_triangles))

    mesh = load_as_mesh(args.input)
    initial_topo = compute_topology_metrics(mesh)

    mesh, repair_actions, needs_remesh = repair_mesh(mesh, initial_topo, enable_voxel)
    mesh, decimation = decimate_if_needed(mesh, max_triangles)
    mesh = scale_and_align(mesh, args.width_mm, args.depth_mm, args.height_mm, proportional)

    final_topo = compute_topology_metrics(mesh)
    extents = mesh.extents
    bbox = {
        "x": round3(extents[0]),
        "y": round3(extents[1]),
        "z": round3(extents[2]),
    }
    build_plate_obj = {
        "x": round3(build_plate[0]),
        "y": round3(build_plate[1]),
        "z": round3(build_plate[2]),
    }
    exceeds_build_plate = (
        bbox["x"] > build_plate[0]
        or bbox["y"] > build_plate[1]
        or bbox["z"] > build_plate[2]
    )

    try:
        volume_cm3 = round3(abs(float(mesh.volume)) / 1000.0)
    except Exception:
        volume_cm3 = 0.0

    overhang = analyze_overhangs(mesh, args.overhang_angle_deg)

    warnings: list[str] = []
    recommended_actions: list[str] = []

    auto_repaired = (
        (not initial_topo["is_watertight"] and final_topo["is_watertight"])
        or (not initial_topo["is_winding_consistent"] and final_topo["is_winding_consistent"])
        or ("fill_holes" in repair_actions and final_topo["boundary_edges"] < initial_topo["boundary_edges"])
    )

    if auto_repaired:
        warnings.append("Mesh otomatis diperbaiki (menutup lubang / memperbaiki normal permukaan).")

    if not final_topo["is_watertight"] or final_topo["non_manifold_edges"] > 0:
        warnings.append(
            f"Mesh masih non-manifold / berlubang (boundary={final_topo['boundary_edges']}, non_manifold={final_topo['non_manifold_edges']})."
        )
        recommended_actions.append(
            "Aktifkan voxel remeshing / thickening atau perbaiki file di software CAD/Blender sebelum slicing."
        )

    if decimation["decimated"]:
        warnings.append(
            f"Jumlah segitiga diturunkan otomatis ({decimation['triangles_before']} → {decimation['triangles_after']}) agar slicer tidak freeze."
        )

    if exceeds_build_plate:
        warnings.append(
            f"Ukuran model ({bbox['x']}×{bbox['y']}×{bbox['z']} mm) melebihi kapasitas build plate ({build_plate_obj['x']}×{build_plate_obj['y']}×{build_plate_obj['z']} mm)."
        )
        recommended_actions.append(
            f"Perkecil skala model agar muat di {build_plate_obj['x']}×{build_plate_obj['y']}×{build_plate_obj['z']} mm atau potong menjadi beberapa bagian."
        )

    if overhang["needs_supports"]:
        warnings.append(
            f"Terdeteksi area overhang miring >{overhang['threshold_deg']}° sebesar {overhang['overhang_area_percent']}% (ekstrem >60°: {overhang['extreme_overhang_area_percent']}%)."
        )
        recommended_actions.append(
            "Aktifkan struktur support (tree/organic support disarankan) atau putar orientasi cetak."
        )

    if volume_cm3 <= 0:
        warnings.append("Volume model terhitung 0 cm³; model mungkin tidak solid atau terlalu tipis.")
        recommended_actions.append("Periksa ketebalan dinding model atau buat ulang dengan geometri solid.")

    is_printable = (
        (final_topo["is_watertight"] or (final_topo["boundary_edges"] == 0 and final_topo["non_manifold_edges"] == 0))
        and not exceeds_build_plate
        and volume_cm3 > 0
    )

    mesh.export(args.output, file_type="stl")

    report = {
        "is_printable": is_printable,
        "processor": "python_trimesh",
        "warnings": warnings,
        "recommended_actions": recommended_actions,
        "bounding_box_mm": bbox,
        "build_plate_mm": build_plate_obj,
        "exceeds_build_plate": exceeds_build_plate,
        "triangle_count": int(len(mesh.faces)),
        "volume_cm3": volume_cm3,
        "repair": {
            "initial_is_watertight": initial_topo["is_watertight"],
            "final_is_watertight": final_topo["is_watertight"],
            "is_winding_consistent": final_topo["is_winding_consistent"],
            "boundary_edges": final_topo["boundary_edges"],
            "non_manifold_edges": final_topo["non_manifold_edges"],
            "non_manifold_vertices": final_topo["non_manifold_vertices"],
            "auto_repaired": auto_repaired,
            "repair_actions": repair_actions,
            "needs_remesh_or_thickening": needs_remesh,
        },
        "decimation": decimation,
        "overhang": overhang,
    }

    sys.stdout.write(json.dumps(report))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
