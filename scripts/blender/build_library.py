"""
Blender 4.2+ procedural generator for the GZUCM University Town Campus Library (library.glb).
Reference: D:\\产品经理\\gzucm-reference\\library.jpg
Modeling guide: D:\\产品经理\\city-sandbox\\references\\landmark-modeling.md

Coordinate convention:
- Helper functions take Three.js local meter coordinates:
    x: East (+) / West (-),   [-28.574, +28.574]  (52 px * 1.099 m/px = 57.148 m)
    y: Up (+),                [  0.000, +46.000]  (nominal height = 46.0 m)
    z: South/Front (+) / North/Back (-), [-36.267, +36.267] (66 px * 1.099 = 72.534 m)
- Converted internally to Blender Z-up: (bx, by, bz) = (x, -z, y)
- Exported with export_yup=True so GLB matches Three.js Y-up, ground y=0, XZ centered.

Material slots (match src/theme/themes.js & src/world/glbUpgrade.js):
- library    (walls)      roughness 0.80, metallic 0.00
- glass      (curtain)    roughness 0.07, metallic 0.50
- glassFrame (mullions)   roughness 0.28, metallic 0.38
- steel      (truss/fins) roughness 0.22, metallic 0.65
- roof       (parapet)    roughness 0.88, metallic 0.00
- base       (plinth)     roughness 0.90, metallic 0.00
- plaza      (paving)     roughness 0.92, metallic 0.00

Usage:
  D:\\Tools\\blender\\blender.exe --background --python scripts/blender/build_library.py
"""

import os
import math
import bpy
import bmesh
from mathutils import Vector

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_GLB = os.path.join(ROOT_DIR, "public", "models", "library.glb")
OUT_BLEND = os.path.join(ROOT_DIR, "debug", "library.blend")

# Nominal footprint (meters) matching landmarks.json / layout.json
HALF_W = 52 * 1.099 * 0.5   # 28.574 m
HALF_D = 66 * 1.099 * 0.5   # 36.267 m
MAX_H = 46.0                # 46.0 m

# Material definitions (sRGB hex converted to linear for Blender Principled BSDF)
MATERIALS_SPEC = {
    "library":    {"mesh": "Library_Walls",      "hex": 0xF6F2E8, "roughness": 0.80, "metallic": 0.00},
    "glass":      {"mesh": "Library_Glass",      "hex": 0x2FA89A, "roughness": 0.07, "metallic": 0.50},
    "glassFrame": {"mesh": "Library_GlassFrame", "hex": 0x1F7F78, "roughness": 0.28, "metallic": 0.38},
    "steel":      {"mesh": "Library_Steel",      "hex": 0xDDE5E2, "roughness": 0.22, "metallic": 0.65},
    "roof":       {"mesh": "Library_Roof",       "hex": 0xB9B2A4, "roughness": 0.88, "metallic": 0.00},
    "base":       {"mesh": "Library_Base",       "hex": 0xC9C3B6, "roughness": 0.90, "metallic": 0.00},
    "plaza":      {"mesh": "Library_Plaza",      "hex": 0xDFE3E1, "roughness": 0.92, "metallic": 0.00},
}


def srgb_to_linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_rgba(h: int):
    r = srgb_to_linear(((h >> 16) & 0xFF) / 255.0)
    g = srgb_to_linear(((h >> 8) & 0xFF) / 255.0)
    b = srgb_to_linear((h & 0xFF) / 255.0)
    return (r, g, b, 1.0)


class GeometryBuckets:
    def __init__(self):
        self.bms = {key: bmesh.new() for key in MATERIALS_SPEC}

    def box(self, key: str, x0: float, x1: float, y0: float, y1: float, z0: float, z1: float):
        """Add axis-aligned box given Three.js local meter bounds (x, y-up, z-front)."""
        if x1 < x0:
            x0, x1 = x1, x0
        if y1 < y0:
            y0, y1 = y1, y0
        if z1 < z0:
            z0, z1 = z1, z0
        if (x1 - x0) < 1e-4 or (y1 - y0) < 1e-4 or (z1 - z0) < 1e-4:
            return
        # Map Three.js (x, y_up, z_front) -> Blender (x, -z_front, y_up)
        bx0, bx1 = x0, x1
        by0, by1 = -z1, -z0
        bz0, bz1 = y0, y1

        bm = self.bms[key]
        verts = [
            bm.verts.new((bx0, by0, bz0)),
            bm.verts.new((bx1, by0, bz0)),
            bm.verts.new((bx1, by1, bz0)),
            bm.verts.new((bx0, by1, bz0)),
            bm.verts.new((bx0, by0, bz1)),
            bm.verts.new((bx1, by0, bz1)),
            bm.verts.new((bx1, by1, bz1)),
            bm.verts.new((bx0, by1, bz1)),
        ]
        # Outward-facing CCW quads
        faces = (
            (0, 3, 2, 1),  # bottom (-bz)
            (4, 5, 6, 7),  # top (+bz)
            (0, 1, 5, 4),  # front (-by)
            (2, 3, 7, 6),  # back (+by)
            (0, 4, 7, 3),  # left (-bx)
            (1, 2, 6, 5),  # right (+bx)
        )
        for idx in faces:
            bm.faces.new([verts[i] for i in idx])

    def tilted_strut(self, key: str, p0, p1, radius: float = 0.08, sides: int = 6):
        """Add slender strut/tie-rod between two Three.js local points (x, y, z)."""
        v0 = Vector((p0[0], -p0[2], p0[1]))
        v1 = Vector((p1[0], -p1[2], p1[1]))
        axis = v1 - v0
        length = axis.length
        if length < 1e-4:
            return
        axis_n = axis.normalized()
        up = Vector((0, 0, 1)) if abs(axis_n.z) < 0.9 else Vector((1, 0, 0))
        u = axis_n.cross(up).normalized()
        v = axis_n.cross(u).normalized()

        bm = self.bms[key]
        ring0 = []
        ring1 = []
        for i in range(sides):
            ang = 2.0 * math.pi * i / sides
            off = (u * math.cos(ang) + v * math.sin(ang)) * radius
            ring0.append(bm.verts.new(v0 + off))
            ring1.append(bm.verts.new(v1 + off))
        for i in range(sides):
            j = (i + 1) % sides
            bm.faces.new((ring0[i], ring0[j], ring1[j], ring1[i]))
        bm.faces.new(list(reversed(ring0)))
        bm.faces.new(ring1)

    def build_objects(self, collection, root_obj):
        objects = []
        for key, spec in MATERIALS_SPEC.items():
            bm = self.bms[key]
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            # Generate simple meter-scale box UVs so future textures map cleanly
            uv_layer = bm.loops.layers.uv.new("UVMap")
            for f in bm.faces:
                n = f.normal
                ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
                for loop in f.loops:
                    co = loop.vert.co
                    if az >= ax and az >= ay:
                        loop[uv_layer].uv = (co.x * 0.125, co.y * 0.125)
                    elif ax >= ay:
                        loop[uv_layer].uv = (co.y * 0.125, co.z * 0.125)
                    else:
                        loop[uv_layer].uv = (co.x * 0.125, co.z * 0.125)

            mesh = bpy.data.meshes.new(spec["mesh"])
            bm.to_mesh(mesh)
            bm.free()

            mat = bpy.data.materials.new(name=key)
            mat.use_nodes = True
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            if bsdf:
                bsdf.inputs["Base Color"].default_value = hex_to_rgba(spec["hex"])
                bsdf.inputs["Roughness"].default_value = spec["roughness"]
                bsdf.inputs["Metallic"].default_value = spec["metallic"]
                if key == "glass":
                    if "Specular IOR Level" in bsdf.inputs:
                        bsdf.inputs["Specular IOR Level"].default_value = 0.75
            mesh.materials.append(mat)

            obj = bpy.data.objects.new(spec["mesh"], mesh)
            collection.objects.link(obj)
            obj.parent = root_obj
            objects.append(obj)
        return objects


def build_podium_and_plaza(g: GeometryBuckets):
    # 1. Wide front plaza slab (y = 0..0.35), reaching exact +HALF_D and ±HALF_W
    g.box("plaza", -HALF_W, HALF_W, 0.0, 0.35, 25.0, HALF_D)
    # Subtle curb border along outer plaza flanks (inset/raised slightly to prevent Z-fighting)
    g.box("base", -HALF_W, -HALF_W + 0.65, 0.36, 0.72, 25.2, HALF_D - 0.2)
    g.box("base", HALF_W - 0.65, HALF_W, 0.36, 0.72, 25.2, HALF_D - 0.2)

    # Low axial planter/sculpture plinth in front plaza (echoes library.jpg courtyard focal point)
    g.box("base", -4.2, 4.2, 0.36, 0.92, 29.8, 33.4)
    g.box("plaza", -3.9, 3.9, 0.94, 1.08, 30.1, 33.1)
    # Flanking low courtyard bench planters near wing steps
    for sx in (-1, 1):
        g.box("base", sx * 12.2, sx * 21.0, 0.36, 0.88, 28.4, 30.2)
        g.box("plaza", sx * 12.4, sx * 20.8, 0.90, 1.04, 28.6, 30.0)

    # 2. Grand central entrance staircase (6 wide risers climbing y=0.35 -> 2.40)
    steps = 6
    z_start = 24.8
    z_end = 18.8
    step_d = (z_start - z_end) / steps
    y_base = 0.35
    y_top = 2.40
    step_h = (y_top - y_base) / steps
    for i in range(steps):
        y0 = y_base + i * step_h
        y1 = y0 + step_h - 0.06  # 6cm reserved for protruding tread
        z_front = z_start - i * step_d
        g.box("base", -9.6, 9.6, y0, y1, z_end - 0.2, z_front)
        g.box("plaza", -9.75, 9.75, y1 + 0.01, y0 + step_h, z_end - 0.2, z_front + 0.12)

    # Flanking step cheeks / ramp curbs
    for sx in (-1, 1):
        g.box("base", sx * 9.85, sx * 11.4, 0.36, 1.55, 18.8, 25.0)
        g.box("plaza", sx * 9.75, sx * 11.5, 1.57, 1.72, 18.7, 25.1)

    # Flanking secondary stepped terraces under wings
    for sx in (-1, 1):
        for i in range(5):
            y0 = y_base + i * (y_top - y_base) / 5.0
            y1 = y0 + (y_top - y_base) / 5.0 - 0.06
            zf = 24.2 - i * 1.08
            g.box("base", sx * 13.0, sx * 25.0, y0, y1, 18.5, zf)
            g.box("plaza", sx * 13.0, sx * 25.0, y1 + 0.01, y0 + (y_top - y_base) / 5.0, 18.5, zf + 0.10)

    # 3. Main raised podium base under entire building footprint
    g.box("base", -27.9, 27.9, 0.0, 2.40, -35.8, 18.6)
    # Recessed top terrace paving slab (0.14m thick, 0.02m gap above base)
    g.box("plaza", -27.5, 27.5, 2.42, 2.56, -35.4, 18.45)

    # Subtle rear entrance step apron (north side)
    for i in range(4):
        y0 = 0.0 + i * 0.60
        g.box("base", -6.5, 6.5, y0, y0 + 0.54, -36.267, -35.8 + (3 - i) * 0.02)
        g.box("plaza", -6.6, 6.6, y0 + 0.55, y0 + 0.60, -36.267 - 0.00, -35.75)


def build_wing(g: GeometryBuckets, side: int):
    """Build one symmetric wing (side = -1 for West, +1 for East).
    Outer walls sit with real deep-recessed vertical window slots and square upper windows."""
    # Wing X span: inner edge at ±11.55, outer edge at ±27.60 (width 16.05m)
    x_in = 11.55 * side
    x_out = 27.60 * side
    x0, x1 = min(x_in, x_out), max(x_in, x_out)
    z0, z1 = -35.2, 17.4
    y0, y1 = 2.60, 32.0

    # Inner solid core recessed behind outer facade walls (0.95m recess -> genuine deep window bays!)
    recess = 0.72
    g.box("library", x0 + recess, x1 - recess, y0, y1 - 0.15, z0 + recess, z1 - recess)

    # --- Helper for pier wall strips with deep-recessed vertical glass slots ---
    def build_slotted_facade_z(z_face: float, normal_sign: int):
        """Front (+1 at z1) or Back (-1 at z0) wing facade with 5 tall vertical recessed window bays."""
        # Pier outer plane is z_face, glass sits recessed 0.55m inward
        zf0 = z_face - 0.62 if normal_sign > 0 else z_face
        zf1 = z_face if normal_sign > 0 else z_face + 0.62
        zg = z_face - 0.48 if normal_sign > 0 else z_face + 0.48
        zm = z_face - 0.30 if normal_sign > 0 else z_face + 0.30

        # Base spandrel band & mid lintel above tall slots & upper parapet fascia
        g.box("library", x0, x1, y0, 4.10, zf0, zf1)
        g.box("library", x0, x1, 22.8, 25.0, zf0, zf1)
        g.box("library", x0, x1, 29.0, y1, zf0, zf1)

        # 5 bays across wing width (16.05m -> 6 vertical piers + 5 recessed window slots)
        n_bays = 5
        span = x1 - x0
        pier_w = 1.48
        bay_w = (span - (n_bays + 1) * pier_w) / n_bays
        for i in range(n_bays + 1):
            px0 = x0 + i * (pier_w + bay_w)
            g.box("library", px0, px0 + pier_w, 4.12, 22.78, zf0, zf1)
            g.box("library", px0, px0 + pier_w, 25.02, 28.98, zf0, zf1)

        for i in range(n_bays):
            bx0 = x0 + pier_w + i * (pier_w + bay_w)
            bx1 = bx0 + bay_w
            # Deep recessed tall vertical teal glass curtain slot
            g.box("glass", bx0 + 0.04, bx1 - 0.04, 4.14, 22.76, zg - 0.10, zg + 0.10)
            # Horizontal floor mullions (protruding proud of glass)
            for fy in (7.8, 11.5, 15.2, 18.9):
                g.box("glassFrame", bx0 + 0.02, bx1 - 0.02, fy - 0.14, fy + 0.14, zm - 0.10, zm + 0.10)
            # Central vertical mullion
            mid_x = (bx0 + bx1) * 0.5
            g.box("glassFrame", mid_x - 0.09, mid_x + 0.09, 4.14, 22.76, zm - 0.08, zm + 0.08)

            # Upper signature square window hole (echoing library.jpg left wing)
            g.box("glass", bx0 + 0.06, bx1 - 0.06, 25.06, 28.94, zg - 0.10, zg + 0.10)
            g.box("glassFrame", mid_x - 0.08, mid_x + 0.08, 25.06, 28.94, zm - 0.07, zm + 0.07)
            g.box("glassFrame", bx0 + 0.04, bx1 - 0.04, 26.90, 27.10, zm - 0.07, zm + 0.07)

        # Crisp steel horizontal cornice / shading trim ledge
        trim0 = z_face + 0.06 if normal_sign > 0 else z_face - 0.34
        trim1 = z_face + 0.34 if normal_sign > 0 else z_face - 0.06
        g.box("steel", x0 + 0.08, x1 - 0.08, 22.92, 23.22, trim0, trim1)
        g.box("steel", x0 + 0.08, x1 - 0.08, 31.62, 31.94, trim0, trim1)

    build_slotted_facade_z(z1, +1)
    build_slotted_facade_z(z0, -1)

    # Outer side elevation (±X) with 8 deep-recessed tall vertical window slots
    x_face = x1 if side > 0 else x0
    xf0 = x_face - 0.62 if side > 0 else x_face
    xf1 = x_face if side > 0 else x_face + 0.62
    xg = x_face - 0.48 if side > 0 else x_face + 0.48
    zm_x = x_face - 0.30 if side > 0 else x_face + 0.30

    g.box("library", xf0, xf1, y0, 4.10, z0 + 0.66, z1 - 0.66)
    g.box("library", xf0, xf1, 22.8, 25.0, z0 + 0.66, z1 - 0.66)
    g.box("library", xf0, xf1, 29.0, y1, z0 + 0.66, z1 - 0.66)

    n_side = 8
    z_span = (z1 - 0.66) - (z0 + 0.66)
    spier = 2.40
    sbay = (z_span - (n_side + 1) * spier) / n_side
    for i in range(n_side + 1):
        pz0 = (z0 + 0.66) + i * (spier + sbay)
        g.box("library", xf0, xf1, 4.12, 22.78, pz0, pz0 + spier)
        g.box("library", xf0, xf1, 25.02, 28.98, pz0, pz0 + spier)
    for i in range(n_side):
        bz0 = (z0 + 0.66) + spier + i * (spier + sbay)
        bz1 = bz0 + sbay
        g.box("glass", xg - 0.10, xg + 0.10, 4.14, 22.76, bz0 + 0.05, bz1 - 0.05)
        for fy in (7.8, 11.5, 15.2, 18.9):
            g.box("glassFrame", zm_x - 0.10, zm_x + 0.10, fy - 0.14, fy + 0.14, bz0 + 0.03, bz1 - 0.03)
        mid_z = (bz0 + bz1) * 0.5
        g.box("glassFrame", zm_x - 0.08, zm_x + 0.08, 4.14, 22.76, mid_z - 0.09, mid_z + 0.09)
        # Upper square window
        g.box("glass", xg - 0.10, xg + 0.10, 25.06, 28.94, bz0 + 0.06, bz1 - 0.06)
        g.box("glassFrame", zm_x - 0.07, zm_x + 0.07, 25.06, 28.94, mid_z - 0.08, mid_z + 0.08)

    # Outer side horizontal steel trim bands (strictly inside ±HALF_W = 28.574)
    tx0 = x_face + 0.06 if side > 0 else x_face - 0.34
    tx1 = x_face + 0.34 if side > 0 else x_face - 0.06
    g.box("steel", tx0, tx1, 22.92, 23.22, z0 + 0.72, z1 - 0.72)
    g.box("steel", tx0, tx1, 31.62, 31.94, z0 + 0.72, z1 - 0.72)

    # Roof slab & parapet walls (inset to avoid coplanar overlap)
    g.box("roof", x0 + 0.18, x1 - 0.18, y1 + 0.04, y1 + 0.65, z0 + 0.18, z1 - 0.18)
    par_h = 1.65
    par_t = 0.62
    py0 = y1 + 0.72
    py1 = py0 + par_h
    g.box("roof", x0 + 0.18, x1 - 0.18, py0, py1, z1 - 0.18 - par_t, z1 - 0.18)
    g.box("roof", x0 + 0.18, x1 - 0.18, py0, py1, z0 + 0.18, z0 + 0.18 + par_t)
    g.box("roof", x0 + 0.18, x0 + 0.18 + par_t, py0, py1, z0 + 0.18 + par_t + 0.05, z1 - 0.18 - par_t - 0.05)
    g.box("roof", x1 - 0.18 - par_t, x1 - 0.18, py0, py1, z0 + 0.18 + par_t + 0.05, z1 - 0.18 - par_t - 0.05)
    # Metal coping cap rail
    cap_y0, cap_y1 = py1 + 0.06, py1 + 0.28
    g.box("steel", x0 + 0.14, x1 - 0.14, cap_y0, cap_y1, z1 - 0.24 - par_t, z1 - 0.12)
    g.box("steel", x0 + 0.14, x1 - 0.14, cap_y0, cap_y1, z0 + 0.12, z0 + 0.24 + par_t)
    g.box("steel", x0 + 0.12, x0 + 0.24 + par_t, cap_y0, cap_y1, z0 + 0.28 + par_t, z1 - 0.28 - par_t)
    g.box("steel", x1 - 0.24 - par_t, x1 - 0.12, cap_y0, cap_y1, z0 + 0.28 + par_t, z1 - 0.28 - par_t)

    # Rooftop mechanical room (towards rear, recessed inside wing roof)
    mx0 = x0 + 3.2
    mx1 = x1 - 3.2
    g.box("base", mx0, mx1, y1 + 0.72, y1 + 4.4, -26.5, -14.5)
    g.box("steel", mx0 - 0.14, mx1 + 0.14, y1 + 4.48, y1 + 4.78, -26.64, -14.36)
    for ly in (y1 + 1.8, y1 + 2.6, y1 + 3.4):
        g.box("steel", mx0 + 1.0, mx1 - 1.0, ly, ly + 0.22, -14.42, -14.22)

    # Iconic Wing Rooftop Steel Lattice Pergola Truss (echoing library.jpg)
    # Kept strictly inside ±28.574 so it never overhangs the east lake!
    px_in = 10.6 * side
    px_out = 26.8 * side
    px0, px1 = min(px_in, px_out), max(px_in, px_out)
    pz0, pz1 = -10.5, 16.5
    post_y0 = y1 + 0.72
    beam_y0 = 38.0
    beam_y1 = 38.75

    # Vertical steel support posts (two rows in X, 4 in Z)
    for px in (x0 + 1.8, x1 - 1.8):
        for pz in (-9.0, -0.5, 8.0, 15.6):
            g.box("steel", px - 0.28, px + 0.28, post_y0, beam_y0 - 0.06, pz - 0.28, pz + 0.28)
    # Double longitudinal main edge beams (along Z)
    for bx in (px0 + 0.4, px1 - 0.4):
        g.box("steel", bx - 0.30, bx + 0.30, beam_y0, beam_y1, pz0, pz1)
    # Mid longitudinal spine beam
    mid_px = (px0 + px1) * 0.5
    g.box("steel", mid_px - 0.22, mid_px + 0.22, beam_y0, beam_y1, pz0 + 0.1, pz1 - 0.1)
    # Closely spaced transverse lattice rafters (along X, slightly above main beam)
    n_ribs = 12
    for i in range(n_ribs):
        rz = pz0 + 0.3 + i * ((pz1 - pz0 - 0.6) / (n_ribs - 1))
        g.box("steel", px0, px1, beam_y1 + 0.06, beam_y1 + 0.48, rz - 0.16, rz + 0.16)
    # Top light fascia bar along front & back edges of pergola
    g.box("steel", px0, px1, beam_y1 + 0.54, beam_y1 + 0.78, pz1 - 0.24, pz1 + 0.08)
    g.box("steel", px0, px1, beam_y1 + 0.54, beam_y1 + 0.78, pz0 - 0.08, pz0 + 0.24)


def build_glass_louver_towers(g: GeometryBuckets):
    """Build the two vertical teal-glass curtain stair/atrium towers with white horizontal sun louvers
    flanking the central hall (highly recognizable feature in library.jpg)."""
    for side in (-1, 1):
        xa = 8.35 * side
        xb = 11.35 * side
        x0, x1 = min(xa, xb), max(xa, xb)
        z0, z1 = 12.6, 18.05
        y0, y1 = 2.60, 38.0

        # Inner teal glass core
        g.box("glass", x0 + 0.12, x1 - 0.12, y0, y1 - 0.4, z0, z1 - 0.24)
        # Rear backing panel connecting cleanly to wings/atrium
        g.box("library", x0 + 0.06, x1 - 0.06, y0, y1, z0 - 4.0, z0 - 0.08)

        # Vertical corner & center aluminum mullions
        for mx in (x0 + 0.08, (x0 + x1) * 0.5, x1 - 0.08):
            g.box("glassFrame", mx - 0.11, mx + 0.11, y0, y1 - 0.3, z1 - 0.18, z1 + 0.04)

        # Signature horizontal white sun-shading louver blades (proud of glass by 0.28m)
        y = 5.2
        while y < 36.8:
            g.box("steel", x0 - 0.04, x1 + 0.04, y, y + 0.20, z1 + 0.08, z1 + 0.42)
            # Side louver return
            if side < 0:
                g.box("steel", x0 - 0.28, x0 - 0.06, y, y + 0.20, z0 + 0.2, z1 + 0.36)
            else:
                g.box("steel", x1 + 0.06, x1 + 0.28, y, y + 0.20, z0 + 0.2, z1 + 0.36)
            y += 1.85

        # Top steel cornice cap
        g.box("steel", x0 - 0.12, x1 + 0.12, y1 + 0.06, y1 + 0.52, z0 - 0.2, z1 + 0.38)
        g.box("roof", x0 + 0.06, x1 - 0.06, y1 - 0.34, y1 + 0.02, z0 - 3.9, z1 - 0.10)


def build_central_atrium(g: GeometryBuckets):
    """Build the central monumental atrium: recessed colonnade portico, teal curtain wall with
    protruding mullions, projecting entrance canopy, entablature fascia, clerestory glass band,
    and crowning rooftop steel pergola reaching exactly MAX_H = 46.0 m."""
    x0, x1 = -8.15, 8.15
    z_back = -31.8
    z_glass_front = 12.2
    z_portico_front = 17.6
    y_base = 2.60
    y_entab_bot = 21.0
    y_entab_top = 27.6
    y_clere_top = 33.4
    y_roof = 35.8

    # 1. Rear solid atrium body behind front recessed portico
    g.box("library", x0, x1, y_base, y_roof - 0.2, z_back + 0.8, z_glass_front - 0.25)

    # 2. Recessed front teal glass curtain wall (inside portico shadow!)
    g.box("glass", x0 + 0.15, x1 - 0.15, y_base, y_entab_bot - 0.1, z_glass_front - 0.18, z_glass_front + 0.08)
    # Dark teal central entrance door portal frame
    g.box("glassFrame", -3.4, 3.4, y_base, 8.4, z_glass_front + 0.12, z_glass_front + 0.45)
    g.box("glass", -2.9, 2.9, y_base + 0.08, 7.8, z_glass_front + 0.48, z_glass_front + 0.56)
    # Protruding vertical & horizontal curtain mullions across recessed atrium wall
    for mx in (-7.2, -4.8, -2.4, 0.0, 2.4, 4.8, 7.2):
        g.box("glassFrame", mx - 0.11, mx + 0.11, y_base + 0.08, y_entab_bot - 0.18, z_glass_front + 0.14, z_glass_front + 0.34)
    for my in (6.4, 10.2, 14.0, 17.8):
        g.box("glassFrame", x0 + 0.18, x1 - 0.18, my - 0.11, my + 0.11, z_glass_front + 0.14, z_glass_front + 0.36)

    # 3. Four monumental portico columns
    for cx in (-6.8, -2.25, 2.25, 6.8):
        # Plinth
        g.box("base", cx - 0.68, cx + 0.68, y_base, y_base + 1.05, z_portico_front - 1.56, z_portico_front + 0.08)
        # Main square shaft
        g.box("library", cx - 0.55, cx + 0.55, y_base + 1.12, y_entab_bot - 0.55, z_portico_front - 1.42, z_portico_front - 0.08)
        # Steel neck collar
        g.box("steel", cx - 0.64, cx + 0.64, y_entab_bot - 0.48, y_entab_bot - 0.08, z_portico_front - 1.52, z_portico_front + 0.02)

    # 4. Sleek cantilevered steel-and-glass entrance canopy (stays behind steps, z <= 20.6)
    can_y0, can_y1 = 9.0, 9.42
    can_z0, can_z1 = 17.68, 20.85
    g.box("steel", -6.2, 6.2, can_y0, can_y1, can_z1 - 0.35, can_z1)
    g.box("steel", -6.2, -5.82, can_y0, can_y1, can_z0, can_z1 - 0.42)
    g.box("steel", 5.82, 6.2, can_y0, can_y1, can_z0, can_z1 - 0.42)
    for rx in (-3.2, 0.0, 3.2):
        g.box("steel", rx - 0.14, rx + 0.14, can_y0, can_y1, can_z0, can_z1 - 0.42)
    g.box("glass", -5.75, 5.75, can_y0 + 0.10, can_y0 + 0.24, can_z0 + 0.08, can_z1 - 0.46)
    # Tension tie-rods from canopy front back up to entablature face
    for tx in (-5.6, -2.25, 2.25, 5.6):
        g.tilted_strut("steel", (tx, can_y1 + 0.04, can_z1 - 0.25), (tx, 15.2, 17.65), radius=0.075, sides=6)

    # 5. Bold horizontal entablature / fascia header beam (echoing "图书馆" band in library.jpg)
    g.box("library", x0 - 0.10, x1 + 0.10, y_entab_bot, y_entab_top, z_glass_front - 0.18, z_portico_front + 0.25)
    # Crisp horizontal steel panel joint reveals
    for jy in (22.6, 24.3, 26.0):
        g.box("steel", x0 - 0.06, x1 + 0.06, jy - 0.07, jy + 0.07, z_portico_front + 0.32, z_portico_front + 0.44)
    # Vertical steel panel dividers
    for jx in (-6.0, -3.0, 3.0, 6.0):
        g.box("steel", jx - 0.06, jx + 0.06, y_entab_bot + 0.12, y_entab_top - 0.12, z_portico_front + 0.32, z_portico_front + 0.42)
    # Centered plaque backing plate (subtle raised architectural sign tablet)
    g.box("glassFrame", -2.6, 2.6, 23.4, 25.1, z_portico_front + 0.32, z_portico_front + 0.48)
    g.box("steel", -2.4, 2.4, 23.6, 24.9, z_portico_front + 0.52, z_portico_front + 0.60)

    # 6. Upper clerestory teal glass curtain wall band (y = 27.6 -> 33.4)
    g.box("glass", x0 + 0.12, x1 - 0.12, y_entab_top + 0.12, y_clere_top - 0.10, 14.6, 15.2)
    for mx in (-6.4, -4.0, -1.6, 0.0, 1.6, 4.0, 6.4):
        g.box("glassFrame", mx - 0.10, mx + 0.10, y_entab_top + 0.14, y_clere_top - 0.12, 15.26, 15.48)
    g.box("glassFrame", x0 + 0.15, x1 - 0.15, 30.35, 30.58, 15.26, 15.48)
    # Top cornice band
    g.box("library", x0 - 0.10, x1 + 0.10, y_clere_top, y_roof, 14.2, z_portico_front + 0.18)
    g.box("steel", x0 - 0.16, x1 + 0.16, y_roof + 0.08, y_roof + 0.46, 14.1, z_portico_front + 0.36)

    # 7. North/rear atrium glass curtain wall (for 360-degree viewing)
    g.box("glass", x0 + 0.8, x1 - 0.8, y_base + 1.0, y_clere_top - 0.2, z_back + 0.12, z_back + 0.42)
    for mx in (-5.6, -2.8, 0.0, 2.8, 5.6):
        g.box("glassFrame", mx - 0.11, mx + 0.11, y_base + 1.0, y_clere_top - 0.2, z_back - 0.08, z_back + 0.10)
    for my in (9.0, 15.5, 22.0, 28.5):
        g.box("glassFrame", x0 + 0.8, x1 - 0.8, my - 0.11, my + 0.11, z_back - 0.08, z_back + 0.10)
    g.box("library", x0, x1, y_clere_top, y_roof, z_back, z_back + 0.72)

    # 8. Roof slab, parapet, and mechanical penthouse
    g.box("roof", x0 + 0.15, x1 - 0.15, y_roof + 0.04, y_roof + 0.55, z_back + 0.2, 14.0)
    par_y0, par_y1 = y_roof + 0.62, y_roof + 2.05
    g.box("roof", x0 + 0.15, x1 - 0.15, par_y0, par_y1, z_back + 0.2, z_back + 0.85)
    g.box("roof", x0 + 0.15, x0 + 0.78, par_y0, par_y1, z_back + 0.92, 13.95)
    g.box("roof", x1 - 0.78, x1 - 0.15, par_y0, par_y1, z_back + 0.92, 13.95)
    g.box("base", -5.2, 5.2, y_roof + 0.62, y_roof + 4.2, -21.0, -9.5)
    g.box("steel", -5.36, 5.36, y_roof + 4.28, y_roof + 4.62, -21.16, -9.34)

    # 9. Iconic Central Rooftop Steel Pergola Truss Crown (reaches exact MAX_H = 46.0m)
    crown_base = y_roof + 0.62
    crown_beam_y0 = 44.3
    crown_beam_y1 = 45.15
    crown_top_y0 = 45.22
    crown_top_y1 = MAX_H  # 46.00 m exact!
    cz0, cz1 = -6.0, 17.2
    cx0, cx1 = -8.4, 8.4

    # Vertical steel posts supporting crown pergola
    for px in (-7.2, -2.4, 2.4, 7.2):
        for pz in (-4.8, 3.0, 10.6, 16.4):
            g.box("steel", px - 0.30, px + 0.30, crown_base if pz < 14.0 else y_roof + 0.52, crown_beam_y0 - 0.06, pz - 0.30, pz + 0.30)

    # Longitudinal steel trusses
    for bx in (-7.4, -2.4, 2.4, 7.4):
        g.box("steel", bx - 0.28, bx + 0.28, crown_beam_y0, crown_beam_y1, cz0, cz1)

    # Transverse rafters (creates crisp shadow lattice from aerial & ground views)
    n_ribs = 10
    for i in range(n_ribs):
        rz = cz0 + 0.35 + i * ((cz1 - cz0 - 0.70) / (n_ribs - 1))
        g.box("steel", cx0, cx1, crown_top_y0, crown_top_y1, rz - 0.20, rz + 0.20)


def main():
    # Clean scene
    bpy.ops.wm.read_factory_settings(use_empty=True)

    col = bpy.data.collections.new("Library")
    bpy.context.scene.collection.children.link(col)

    root = bpy.data.objects.new("Library_Root", None)
    root.empty_display_type = "PLAIN_AXES"
    col.objects.link(root)

    g = GeometryBuckets()
    build_podium_and_plaza(g)
    build_wing(g, side=-1)
    build_wing(g, side=+1)
    build_glass_louver_towers(g)
    build_central_atrium(g)

    objs = g.build_objects(col, root)

    # Verify world bounding box before export (Blender Z-up)
    bpy.context.view_layer.update()
    xs, ys, zs = [], [], []
    for o in objs:
        for corner in o.bound_box:
            wc = o.matrix_world @ Vector(corner)
            xs.append(wc.x)
            ys.append(wc.y)
            zs.append(wc.z)
    print(
        f"[build_library] Blender bbox: "
        f"X=[{min(xs):.3f}, {max(xs):.3f}] ({max(xs)-min(xs):.3f}m), "
        f"Y=[{min(ys):.3f}, {max(ys):.3f}] ({max(ys)-min(ys):.3f}m), "
        f"Z=[{min(zs):.3f}, {max(zs):.3f}] ({max(zs)-min(zs):.3f}m)"
    )

    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    os.makedirs(os.path.dirname(OUT_BLEND), exist_ok=True)

    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)

    bpy.ops.object.select_all(action="DESELECT")
    root.select_set(True)
    for o in objs:
        o.select_set(True)

    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_materials="EXPORT",
        export_normals=True,
        export_texcoords=True,
        export_apply=True,
    )

    size_kb = os.path.getsize(OUT_GLB) / 1024.0
    print(f"[build_library] Exported {OUT_GLB} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
