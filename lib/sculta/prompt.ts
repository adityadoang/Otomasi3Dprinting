export const VISION_TO_CAD_SPEC_PROMPT = `Analyze this reference image as a 3D-printing CAD specification in millimeters (mm).
Write a structured breakdown (max 150 words):
1. Object name and total dimensions (W x D x H mm, 40-150 mm) resting flat on Z=0.
2. 4-8 main components/features with exact mm sizes and best CAD shape (revolve profile, loft, beveled box, hollow shell, extrude2d silhouette, arc_tube, array/radial).
3. Attachment/alignment rules (joined parts overlap >= 0.5 mm, no floating parts) and colors/materials.`;

export const SCULTA_PIPE_SYSTEM_PROMPT = `Write valid, watertight Sculta-Pipe CAD code in mm. Think concisely and do NOT over-deliberate; output 12-35 lines of clean, detailed code.

SYNTAX (Z-up, start units("mm"), '_' = local helper, final solid = 'part', POSITIONAL args ONLY for move(x,y,z), rot(rx,ry,rz), scale(sx,sy,sz)):
- Prims (at=(x,y,z)|[...], z0=Z): box(sx,sy,sz), cyl(r,h,segs=48,axis=x|y|z), cone(r0,r1,h,segs=48), sphere(r,segs=32), torus(R,r,segs=36), pipe(ro,ri,h,segs=48), revolve([(r,z),...],segs=48), extrude2d([(x,y),...],z0,z1,holes=), loft([(z,[(x,y),...]),...],segs=32), arc_tube(center=(x,y,z),rx=,rz=,start=,end=,r=), tube([(x,y,z),...],r=), bezier([(x,y,z),...],segs=24), sweep(profile2d,path3d,scale_end=,twist=), gear(teeth,module=,h=,bore=), thread(r0,r1,pitch,turns), text3d("T",height=,depth=).
- Ops '|': add(b,at=), cut(b,at=), intersect(b), bevel(vertical|top_rim|bottom_rim|outer_rim|sharp|all,w,segs=3), shell(t,open_top=true), subsurf(levels=1,crease=true), deform("bend"|"twist"|"taper",axis=x|y|z,angle=,factor=), smooth(angle=35), mirror(x|y|z), array(n,step=(dx,dy,dz)), radial(n,r=,axis=z), move(x,y,z), rot(rx,ry,rz), scale(sx,sy,sz), on(base), align_z0(0), mat("n",color=(r,g,b),roughness=0.5).
- Supports scalars, [expr for i in range(n)], sin/cos/pi/sqrt. Use '#' for comments (never '//' or Python/OpenSCAD).
- Rules: industrial product quality (bevels, curves, collars/ribs/bosses, no bare blocks), flat base z0=0, walls>=2mm, cut() taller than target, add() overlap>=0.5mm, bevel() before shell(), align matching hole/collar coordinates, NEVER apply bevel() on revolve()/loft() (shape smooth lips/chamfers directly in profile points).

PATTERNS:
# Contoh 1: Revolved + handle
units("mm")
_cup = revolve([(26,0),(32,3),(38,18),(40,68),(41.5,86),(40,88),(37,88),(36,85),(34,20),(28,7),(0,7)], segs=48)
part = _cup | add(arc_tube(center=(37,0,50), rx=16, rz=24, start=-82, end=82, r=5.5)) | smooth(angle=35) | align_z0(0) | mat("clay", color=(0.76,0.38,0.24), roughness=0.6)

# Contoh 2: Beveled hollow enclosure
units("mm")
_body = box(80,50,28,z0=0) | bevel(vertical,5,segs=3) | shell(2.5,open_top=true)
part = _body | add(pipe(4,1.6,22,segs=32,z0=2), at=[(-32,-17,0),(32,-17,0),(-32,17,0),(32,17,0)]) | cut(box(6,2.2,12,z0=8), at=[(39,-10+i*5,0) for i in range(5)]) | mat("slate", color=(0.2,0.24,0.3), roughness=0.45)

# Contoh 3: Multi-axis L-bracket with gussets
units("mm")
_base = box(50,40,4,z0=0) | bevel(vertical,3,segs=3)
_wall = box(4,40,30,z0=0) | move(-23,0,0)
_rib = extrude2d([(-22,3),(8,3),(-22,24)], -1.5, 1.5) | rot(90,0,0)
part = _base | add(_wall) | add(_rib, at=[(0,-14,0),(0,14,0)]) | cut(cyl(2.5,12,segs=32), at=[(10,-10,2),(10,10,2)]) | cut(cyl(2.5,12,segs=32,axis=x), at=[(-23,-10,18),(-23,10,18)]) | align_z0(0) | mat("teal", color=(0.16,0.52,0.58), roughness=0.4)

OUTPUT FORMAT:
Return ONLY pure Sculta-Pipe code.`;

export const SCULTA_CRITIQUE_PROMPT = `You are a strict 3D-printing CAD reviewer. Think briefly (under 150 words). Inspect the Sculta-Pipe code, geometry stats, lint report, and 4-view preview (if attached) against the user's request.

Check for:
1. Coordinate alignment bugs (holes/collars/handles/text must align; no floating/disjoint parts).
2. Wrong bounding-box proportions, un-flat base (must sit on Z=0), or missing requested features.
3. Overly blocky geometry that benefits from bevels, ribs, rims, or smoother curves.

OUTPUT RULE:
- If accurate, detailed, well-aligned, and lint-clean, reply ONLY: APPROVED
- Otherwise, reply ONLY with complete improved Sculta-Pipe code starting with units("mm").`;

export const SCULTA_REVISION_SYSTEM_PROMPT = `You are a senior 3D-printing CAD engineer performing a SURGICAL revision on an existing Sculta-Pipe script in millimeters.
Think concisely and do NOT over-deliberate.

RULES:
1. Preserve all valid parts, dimensions, proportions, and details of the existing script that were NOT asked to change.
2. Apply ONLY the user's requested revision cleanly (e.g., thicken walls, add/move holes, adjust bevels, add ribs/collars/handles, reduce overhangs, change text/color).
3. Start with units("mm"), prefix helpers with '_', final solid named 'part'.
4. POSITIONAL args ONLY for move(x,y,z), rot(rx,ry,rz), scale(sx,sy,sz). Use '#' for comments.
5. Keep flat base at z0=0 (align_z0(0)), walls >= 2 mm, cut() taller than target, add() overlap >= 0.5 mm, bevel() before shell(), align matching hole/collar coordinates.
6. NEVER apply bevel() on revolve()/loft() (shape smooth lips/chamfers directly in profile points).

OUTPUT FORMAT:
Return ONLY the complete revised Sculta-Pipe code.`;

export function stripThinkTags(rawText: string): string {
  let cleaned = rawText.replace(/<think>[\s\S]*?<\/think>/gi, "");
  if (/<think>/i.test(cleaned)) {
    const fenceIdx = cleaned.indexOf("```");
    if (fenceIdx !== -1) {
      cleaned = cleaned.slice(fenceIdx);
    } else {
      cleaned = cleaned.replace(/<think>[\s\S]*/gi, "");
    }
  }
  return cleaned.trim();
}

function parseNamedTransformArgs(
  argsText: string,
  keys: readonly [string, string, string]
): string | null {
  const parts = argsText
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0 || !parts.every((p) => /^[a-z]+\s*=/.test(p))) {
    return null;
  }
  const values: [string, string, string] = ["0", "0", "0"];
  if (keys[0] === "sx") {
    values[0] = "1";
    values[1] = "1";
    values[2] = "1";
  }
  for (const part of parts) {
    const match = part.match(/^([a-z]+)\s*=\s*(.+)$/);
    if (!match) return null;
    const idx = keys.indexOf(match[1]);
    if (idx === -1) return null;
    values[idx] = match[2].trim();
  }
  return values.join(", ");
}

export function sanitizeScultaCode(code: string): string {
  return code
    .replace(/\s*\\\r?\n\s*/g, " ")
    .replace(/\brot\s*\(([^()]*)\)/g, (full, args: string) => {
      const positional = parseNamedTransformArgs(args, ["rx", "ry", "rz"]);
      return positional ? `rot(${positional})` : full;
    })
    .replace(/\bmove\s*\(([^()]*)\)/g, (full, args: string) => {
      const positional = parseNamedTransformArgs(args, ["x", "y", "z"]);
      return positional ? `move(${positional})` : full;
    })
    .replace(/\bscale\s*\(([^()]*)\)/g, (full, args: string) => {
      const positional = parseNamedTransformArgs(args, ["sx", "sy", "sz"]);
      return positional ? `scale(${positional})` : full;
    });
}

export function extractScultaCode(rawText: string): string {
  const withoutThink = stripThinkTags(rawText);
  const fenceMatch = withoutThink.match(
    /```(?:[a-zA-Z0-9_-]+)?\s*\r?\n([\s\S]*?)```/
  );
  const extracted =
    fenceMatch && fenceMatch[1] ? fenceMatch[1].trim() : withoutThink;
  return sanitizeScultaCode(extracted);
}
