"""
Blender 4.2+ procedural 1:1 architectural generator for the Guangdong Museum of
Traditional Chinese Medicine (GZUCM University Town Campus).
Reference photo: D:\\产品经理\\gzucm-reference\\museum.jpg

Proportions (symmetrical "山"-shaped three-part silhouette, low and broad):
- X (West - / East +): [-33.0, +33.0]  (66.0 m main width; eaves flare subtly to ±33.6 m)
- Z (North - / South + front): [-20.0, +24.6] (44.6 m total depth including front steps/landing)
- Y (Up +): [0.0, 24.5]  (central tower crowns at 24.5 m; 3-story side wings eaves 13.6 m, attic 15.35 m, ridge ornament 16.3 m)

Front elevation (+Z, south-facing, matches museum.jpg 1:1):
1. Broad full-width 7-step stone podium stair compactly hugging the building front (z = 16.4 -> 23.8 m).
2. Central tower (x in [-14.8, +14.8]):
   - Ground curved convex stone entrance lobby (arc facade with subtle horizontal reveals).
   - Recessed glass double doors + flanked sidelight bays + dark LED lintel/transom.
   - Cantilevered lightweight white steel-truss glass canopy with diagonal bracing & tension rods.
   - Brushed gold plaque "廣東中醫藥博物館" mounted proud on the curved stone frieze.
   - Upper deep-teal reflective glass curtain wall revealing dark interior atrium & warm glow strips.
   - Flanking solid stone piers with 3x2 deep-recessed small square teal windows & jade-teal vertical bands.
   - Signature protruding white 3D "井"-shaped exoskeleton frame.
   - Top 6-column white roof colonnade, stepped parapet, coping & flat light-grey stone roof.
3. Symmetrical 3-story side wings (|x| in [14.8, 33.0]):
   - Inner vertical deep-recessed open loggia/balcony with jade-teal piers, balustrades & white handrails.
   - Outer 2x3 horizontal teal ribbon windows, teal plinth band & cantilevered horizontal teal eaves cornice.
   - Set-back attic clerestory with low ribbon windows & cool light-grey upturned Chinese ridge ornaments.
4. Materials & Realism:
   - Packed procedural 512x512 stone panel & plaza paver textures (zero external dependencies).
   - Selective bevel chamfers (0.04-0.05 m) on hero columns, exoskeleton, parapets & steps.
   - NO `roof` material slot so realistic theme never tints roof brick-red.
   - Static materials (`interiorDark`, `interiorGlow`, `goldAccent`) preserved by glbUpgrade.js.

Usage:
  D:\\Tools\\blender\\blender.exe --background --python scripts/blender/build_museum.py
"""

import os
import random
import bpy
import bmesh
from mathutils import Vector

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_GLB = os.path.join(ROOT_DIR, "public", "models", "museum.glb")
OUT_BLEND = os.path.join(ROOT_DIR, "debug", "museum.blend")

MAX_H = 24.5

MATERIALS_SPEC = {
    "museum":       {"mesh": "Museum_Walls",        "hex": 0xEDF0F2, "roughness": 0.78, "metallic": 0.02, "tex": "stone"},
    "glass":        {"mesh": "Museum_Glass",        "hex": 0x1A7E71, "roughness": 0.06, "metallic": 0.48, "alpha": 0.72},
    "glassFrame":   {"mesh": "Museum_TealTrim",     "hex": 0x2E8E80, "roughness": 0.30, "metallic": 0.38},
    "steel":        {"mesh": "Museum_Steel",        "hex": 0xE8EDEF, "roughness": 0.24, "metallic": 0.58},
    "base":         {"mesh": "Museum_Base",         "hex": 0xC8CED1, "roughness": 0.85, "metallic": 0.02},
    "plaza":        {"mesh": "Museum_Plaza",        "hex": 0xDFE4E5, "roughness": 0.90, "metallic": 0.00, "tex": "plaza"},
    "interiorDark": {"mesh": "Museum_InteriorDark", "hex": 0x162425, "roughness": 0.95, "metallic": 0.00},
    "interiorGlow": {"mesh": "Museum_InteriorGlow", "hex": 0xFFF1D4, "roughness": 0.50, "metallic": 0.00, "emissive": 0xFFE6B3, "emissive_strength": 1.2},
    "goldAccent":   {"mesh": "Museum_GoldSign",     "hex": 0xCFA648, "roughness": 0.26, "metallic": 0.88},
}


def srgb_to_linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_rgba(h: int, alpha: float = 1.0):
    r = srgb_to_linear(((h >> 16) & 0xFF) / 255.0)
    g = srgb_to_linear(((h >> 8) & 0xFF) / 255.0)
    b = srgb_to_linear((h & 0xFF) / 255.0)
    return (r, g, b, alpha)


def make_stone_grid_image(name: str = "mus_stone_grid", size: int = 512):
    """Cool light-grey architectural stone cladding with crisp panel reveals & fine mineral grain."""
    img = bpy.data.images.new(name, width=size, height=size, alpha=False)
    rnd = random.Random(108)
    pixels = [1.0] * (size * size * 4)
    rows = 8
    cols = 4
    cw = size // cols
    ch = size // rows
    for y in range(size):
        r_idx = y // ch
        in_h_seam = (y % ch) < 3
        for x in range(size):
            c_idx = x // cw
            in_v_seam = (x % cw) < 3
            panel_hash = ((r_idx * 71 + c_idx * 137) % 17) / 17.0
            val = 0.94 + panel_hash * 0.05 + (rnd.random() - 0.5) * 0.025
            if in_h_seam or in_v_seam:
                val *= 0.78
            elif (y % ch) == 3 or (x % cw) == 3:
                val = min(1.0, val * 1.03)
            val = max(0.0, min(1.0, val))
            idx = (y * size + x) * 4
            pixels[idx] = val
            pixels[idx + 1] = val
            pixels[idx + 2] = val
            pixels[idx + 3] = 1.0
    img.pixels.foreach_set(pixels)
    img.pack()
    return img


def make_plaza_tile_image(name: str = "mus_plaza_tiles", size: int = 512):
    """Light-grey courtyard paver texture with subtle rhythmic band stripes."""
    img = bpy.data.images.new(name, width=size, height=size, alpha=False)
    rnd = random.Random(204)
    pixels = [1.0] * (size * size * 4)
    n = 16
    cell = size // n
    for y in range(size):
        ri = y // cell
        h_seam = (y % cell) < 2
        band = 0.94 if (ri % 8 == 0) else 1.0
        for x in range(size):
            ci = x // cell
            v_seam = (x % cell) < 2
            tint = 0.95 + (((ri * 29 + ci * 61) % 13) / 13.0) * 0.045 + (rnd.random() - 0.5) * 0.02
            val = tint * band
            if h_seam or v_seam:
                val *= 0.80
            val = max(0.0, min(1.0, val))
            idx = (y * size + x) * 4
            pixels[idx] = val
            pixels[idx + 1] = val
            pixels[idx + 2] = val
            pixels[idx + 3] = 1.0
    img.pixels.foreach_set(pixels)
    img.pack()
    return img


class GeometryBuckets:
    def __init__(self):
        self.bms = {key: bmesh.new() for key in MATERIALS_SPEC}
        self.hero_bms = {"museum_bevel": bmesh.new(), "base_bevel": bmesh.new()}

    def _to_blender(self, x: float, y: float, z: float):
        # Three.js (x, y-up, z-front) -> Blender (x, -z, y)
        return (x, -z, y)

    def box(self, key: str, x0: float, x1: float, y0: float, y1: float, z0: float, z1: float, bevel: bool = False):
        """Add axis-aligned box using Three.js local meter coords (x, y-up, z-front)."""
        if x1 < x0:
            x0, x1 = x1, x0
        if y1 < y0:
            y0, y1 = y1, y0
        if z1 < z0:
            z0, z1 = z1, z0
        if (x1 - x0) < 1e-4 or (y1 - y0) < 1e-4 or (z1 - z0) < 1e-4:
            return
        bx0, bx1 = x0, x1
        by0, by1 = -z1, -z0
        bz0, bz1 = y0, y1

        if bevel and key == "museum":
            bm = self.hero_bms["museum_bevel"]
        elif bevel and key == "base":
            bm = self.hero_bms["base_bevel"]
        else:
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
        for idx in (
            (0, 3, 2, 1),
            (4, 5, 6, 7),
            (0, 1, 5, 4),
            (2, 3, 7, 6),
            (0, 4, 7, 3),
            (1, 2, 6, 5),
        ):
            bm.faces.new([verts[i] for i in idx])

    def quad_prism(self, key: str, p0, p1, p2, p3, y0: float, y1: float):
        """Extrude an XZ convex quad (Three.js coords) vertically between y0 and y1."""
        bm = self.bms[key]
        bot = [bm.verts.new(self._to_blender(px, y0, pz)) for (px, pz) in (p0, p1, p2, p3)]
        top = [bm.verts.new(self._to_blender(px, y1, pz)) for (px, pz) in (p0, p1, p2, p3)]
        bm.faces.new([bot[0], bot[3], bot[2], bot[1]])
        bm.faces.new([top[0], top[1], top[2], top[3]])
        for i in range(4):
            j = (i + 1) % 4
            bm.faces.new([bot[i], bot[j], top[j], top[i]])

    def bar(self, key: str, a, b, radius: float = 0.09):
        """Create a slender square-section structural bar/rod between two 3D Three.js points."""
        va = Vector(self._to_blender(*a))
        vb = Vector(self._to_blender(*b))
        d = vb - va
        length = d.length
        if length < 1e-4:
            return
        d_norm = d / length
        up = Vector((0.0, 0.0, 1.0)) if abs(d_norm.z) < 0.9 else Vector((1.0, 0.0, 0.0))
        u = d_norm.cross(up).normalized() * radius
        v = d_norm.cross(u).normalized() * radius

        bm = self.bms[key]
        ring_a = [
            bm.verts.new(va - u - v),
            bm.verts.new(va + u - v),
            bm.verts.new(va + u + v),
            bm.verts.new(va - u + v),
        ]
        ring_b = [
            bm.verts.new(vb - u - v),
            bm.verts.new(vb + u - v),
            bm.verts.new(vb + u + v),
            bm.verts.new(vb - u + v),
        ]
        bm.faces.new([ring_a[0], ring_a[3], ring_a[2], ring_a[1]])
        bm.faces.new([ring_b[0], ring_b[1], ring_b[2], ring_b[3]])
        for i in range(4):
            j = (i + 1) % 4
            bm.faces.new([ring_a[i], ring_a[j], ring_b[j], ring_b[i]])

    def _apply_bevel_and_merge(self, target_key: str, bevel_key: str, offset: float = 0.045):
        hb = self.hero_bms[bevel_key]
        if len(hb.edges) > 0:
            bmesh.ops.bevel(
                hb,
                geom=list(hb.edges),
                offset=offset,
                offset_type="OFFSET",
                segments=1,
                profile=0.5,
                affect="EDGES",
                clamp_overlap=True,
            )
            tmp = bpy.data.meshes.new(f"_tmp_{bevel_key}")
            hb.to_mesh(tmp)
            self.bms[target_key].from_mesh(tmp)
            bpy.data.meshes.remove(tmp)
        hb.free()

    def build_objects(self, collection, root_obj):
        self._apply_bevel_and_merge("museum", "museum_bevel", offset=0.05)
        self._apply_bevel_and_merge("base", "base_bevel", offset=0.04)

        stone_img = make_stone_grid_image()
        plaza_img = make_plaza_tile_image()
        images = {"stone": stone_img, "plaza": plaza_img}

        objects = []
        for key, spec in MATERIALS_SPEC.items():
            bm = self.bms[key]
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            uv_scale = 0.125 if spec.get("tex") == "stone" else (0.104 if spec.get("tex") == "plaza" else 0.125)
            uv_layer = bm.loops.layers.uv.new("UVMap")
            for f in bm.faces:
                n = f.normal
                ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
                for loop in f.loops:
                    co = loop.vert.co
                    if az >= ax and az >= ay:
                        loop[uv_layer].uv = (co.x * uv_scale, co.y * uv_scale)
                    elif ax >= ay:
                        loop[uv_layer].uv = (co.y * uv_scale, co.z * uv_scale)
                    else:
                        loop[uv_layer].uv = (co.x * uv_scale, co.z * uv_scale)

            mesh = bpy.data.meshes.new(spec["mesh"])
            bm.to_mesh(mesh)
            bm.free()

            mat = bpy.data.materials.new(name=key)
            mat.use_nodes = True
            nt = mat.node_tree
            bsdf = nt.nodes.get("Principled BSDF")
            if bsdf:
                bsdf.inputs["Base Color"].default_value = hex_to_rgba(spec["hex"])
                bsdf.inputs["Roughness"].default_value = spec["roughness"]
                bsdf.inputs["Metallic"].default_value = spec["metallic"]
                if "alpha" in spec:
                    bsdf.inputs["Alpha"].default_value = spec["alpha"]
                    mat.blend_method = "BLEND" if hasattr(mat, "blend_method") else "OPAQUE"
                if "emissive" in spec and "Emission Color" in bsdf.inputs:
                    bsdf.inputs["Emission Color"].default_value = hex_to_rgba(spec["emissive"])
                    bsdf.inputs["Emission Strength"].default_value = spec.get("emissive_strength", 1.0)
                if key == "glass" and "Specular IOR Level" in bsdf.inputs:
                    bsdf.inputs["Specular IOR Level"].default_value = 0.85
                tex_key = spec.get("tex")
                if tex_key and tex_key in images:
                    tex_node = nt.nodes.new("ShaderNodeTexImage")
                    tex_node.image = images[tex_key]
                    nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])

            mesh.materials.append(mat)
            obj = bpy.data.objects.new(spec["mesh"], mesh)
            collection.objects.link(obj)
            obj.parent = root_obj
            objects.append(obj)
        return objects


def z_arc(x: float, half_span: float = 11.4, base_z: float = 15.0, bulge: float = 1.6) -> float:
    """Convex arc front profile for the lower central entrance facade."""
    t = max(-1.0, min(1.0, x / half_span))
    return base_z + bulge * (1.0 - t * t)


def build_podium_and_steps(g: GeometryBuckets):
    """Broad low stone podium with 7 full-width front steps compactly hugging Z in [-20.0, +24.6]."""
    # Main building podium (y = 0.0 -> 1.60)
    g.box("base", -33.0, 33.0, 0.0, 1.58, -20.0, 16.4, bevel=True)
    # Podium top stone tile surface (y = 1.60 -> 1.66)
    g.box("plaza", -32.75, 32.75, 1.60, 1.66, -19.75, 16.25)

    # Compact front landing apron (y = 0.0 -> 0.08, z = 23.8 -> 24.6)
    g.box("plaza", -32.6, 32.6, 0.0, 0.08, 23.82, 24.6)

    # 7 full-width beveled steps descending from z=16.4, y=1.60 to z=23.8, y=0.0
    n_steps = 7
    step_h = 1.58 / n_steps
    step_d = (23.8 - 16.4) / n_steps
    for i in range(n_steps):
        y_top = 1.58 - i * step_h
        y_bot = max(0.0, y_top - step_h)
        z_front = 16.42 + (i + 1) * step_d
        z_back = 16.42 + i * step_d - 0.10
        g.box("base", -32.5, 32.5, y_bot, y_top - 0.04, z_back, z_front, bevel=True)
        g.box("plaza", -32.48, 32.48, y_top - 0.03, y_top + 0.02, z_back + 0.04, z_front + 0.02)

    # Low stone cheek curbs flanking the wide steps
    for sx in (-1, 1):
        cx0 = -33.0 if sx < 0 else 32.54
        cx1 = -32.54 if sx < 0 else 33.0
        g.box("base", cx0, cx1, 0.0, 0.85, 16.42, 23.8, bevel=True)


def add_recessed_window_z(g: GeometryBuckets, x0: float, x1: float, y0: float, y1: float, z_face: float, normal_sign: int = 1, cols: int = 3, rows: int = 1):
    """Recessed teal ribbon/grid window opening with backing interiorDark & protruding glassFrame mullions."""
    s = normal_sign
    z_int = z_face - s * 0.72
    z_glass = z_face - s * 0.34
    z_mul = z_face - s * 0.18
    # Dark interior backing
    g.box("interiorDark", x0 + 0.02, x1 - 0.02, y0 + 0.02, y1 - 0.02, z_int - 0.08, z_int + 0.08)
    # Semi-transparent reflective teal glass
    g.box("glass", x0 + 0.04, x1 - 0.04, y0 + 0.04, y1 - 0.04, z_glass - 0.06, z_glass + 0.06)
    # Perimeter frame
    t = 0.08
    g.box("glassFrame", x0, x1, y0, y0 + t, z_mul - 0.08, z_mul + 0.08)
    g.box("glassFrame", x0, x1, y1 - t, y1, z_mul - 0.08, z_mul + 0.08)
    g.box("glassFrame", x0, x0 + t, y0 + t, y1 - t, z_mul - 0.08, z_mul + 0.08)
    g.box("glassFrame", x1 - t, x1, y0 + t, y1 - t, z_mul - 0.08, z_mul + 0.08)
    # Vertical mullions
    for c in range(1, cols):
        mx = x0 + (x1 - x0) * (c / cols)
        g.box("glassFrame", mx - 0.06, mx + 0.06, y0 + t, y1 - t, z_mul - 0.07, z_mul + 0.07)
    # Horizontal transoms
    for r in range(1, rows):
        my = y0 + (y1 - y0) * (r / rows)
        g.box("glassFrame", x0 + t, x1 - t, my - 0.06, my + 0.06, z_mul - 0.07, z_mul + 0.07)


def add_recessed_window_x(g: GeometryBuckets, z0: float, z1: float, y0: float, y1: float, x_face: float, normal_sign: int = 1, cols: int = 3, rows: int = 1):
    """Recessed teal window opening on side (±X) walls."""
    s = normal_sign
    x_int = x_face - s * 0.68
    x_glass = x_face - s * 0.32
    x_mul = x_face - s * 0.16
    g.box("interiorDark", x_int - 0.08, x_int + 0.08, y0 + 0.02, y1 - 0.02, z0 + 0.02, z1 - 0.02)
    g.box("glass", x_glass - 0.06, x_glass + 0.06, y0 + 0.04, y1 - 0.04, z0 + 0.04, z1 - 0.04)
    t = 0.08
    g.box("glassFrame", x_mul - 0.08, x_mul + 0.08, y0, y0 + t, z0, z1)
    g.box("glassFrame", x_mul - 0.08, x_mul + 0.08, y1 - t, y1, z0, z1)
    g.box("glassFrame", x_mul - 0.08, x_mul + 0.08, y0 + t, y1 - t, z0, z0 + t)
    g.box("glassFrame", x_mul - 0.08, x_mul + 0.08, y0 + t, y1 - t, z1 - t, z1)
    for c in range(1, cols):
        mz = z0 + (z1 - z0) * (c / cols)
        g.box("glassFrame", x_mul - 0.07, x_mul + 0.07, y0 + t, y1 - t, mz - 0.06, mz + 0.06)
    for r in range(1, rows):
        my = y0 + (y1 - y0) * (r / rows)
        g.box("glassFrame", x_mul - 0.07, x_mul + 0.07, my - 0.06, my + 0.06, z0 + t, z1 - t)


def build_curved_entrance_lobby(g: GeometryBuckets):
    """Ground-floor convex curved light-grey stone entrance hall, glass doors, dark LED lintel,
    cantilevered white steel-truss glass canopy & brushed gold "廣東中醫藥博物館" plaque."""
    y0 = 1.66
    y_door_top = 7.0
    y_frieze_top = 11.45

    # Solid curved side cheek walls (|x| in [7.8, 11.4], y = 1.66 -> 11.45)
    n_seg_side = 4
    for sx in (-1, 1):
        xs = [sx * (7.8 + (11.4 - 7.8) * (i / n_seg_side)) for i in range(n_seg_side + 1)]
        if sx < 0:
            xs.reverse()
        for i in range(n_seg_side):
            xa, xb = xs[i], xs[i + 1]
            za, zb = z_arc(xa), z_arc(xb)
            g.quad_prism("museum", (xa, 13.0), (xb, 13.0), (xb, zb), (xa, za), y0, y_frieze_top)
            # Subtle horizontal reveal trims on the curved cheeks
            for ry in (3.5, 5.3, 7.05, 8.9):
                g.quad_prism("steel", (xa, za + 0.04), (xb, zb + 0.04), (xb, zb + 0.12), (xa, za + 0.12), ry - 0.03, ry + 0.03)

    # Full-span curved upper stone frieze above the glass entrance doors (x in [-7.8, +7.8], y = 7.02 -> 11.45)
    n_seg_mid = 10
    for i in range(n_seg_mid):
        xa = -7.8 + 15.6 * (i / n_seg_mid)
        xb = -7.8 + 15.6 * ((i + 1) / n_seg_mid)
        za, zb = z_arc(xa), z_arc(xb)
        g.quad_prism("museum", (xa, 13.2), (xb, 13.2), (xb, zb), (xa, za), y_door_top + 0.02, y_frieze_top)
        # Subtle horizontal stone reveal lines across curved frieze
        for ry in (8.6, 10.9):
            g.quad_prism("steel", (xa, za + 0.04), (xb, zb + 0.04), (xb, zb + 0.11), (xa, za + 0.11), ry - 0.03, ry + 0.03)
    # Crisp thin steel cap trim along top of curved stone frieze
    for i in range(14):
        xa = -11.45 + 22.9 * (i / 14)
        xb = -11.45 + 22.9 * ((i + 1) / 14)
        za, zb = z_arc(xa), z_arc(xb)
        g.quad_prism("steel", (xa, za - 0.25), (xb, zb - 0.25), (xb, zb + 0.16), (xa, za + 0.16), y_frieze_top + 0.04, y_frieze_top + 0.20)

    # Ground-floor recessed glass entrance lobby (x in [-7.8, +7.8], y = 1.66 -> 7.0)
    z_lobby_glass = 14.35
    g.box("interiorDark", -7.8, 7.8, y0, y_door_top - 0.05, 11.4, 11.7)
    g.box("interiorDark", -7.8, -7.4, y0, y_door_top - 0.05, 11.7, z_lobby_glass - 0.15)
    g.box("interiorDark", 7.4, 7.8, y0, y_door_top - 0.05, 11.7, z_lobby_glass - 0.15)
    g.box("interiorDark", -7.8, 7.8, y_door_top - 0.35, y_door_top - 0.05, 11.7, z_lobby_glass - 0.15)
    for lx in (-5.0, 0.0, 5.0):
        g.box("interiorGlow", lx - 1.4, lx + 1.4, 6.25, 6.42, 12.2, 13.7)

    # Semi-transparent teal entrance glazing
    g.box("glass", -7.75, 7.75, y0, y_door_top - 0.04, z_lobby_glass - 0.08, z_lobby_glass + 0.06)
    # Flanking mullions (4 bays left & right of central portal)
    for mx in (-7.65, -6.45, -5.25, -4.05, -2.85, 2.85, 4.05, 5.25, 6.45, 7.65):
        g.box("glassFrame", mx - 0.08, mx + 0.08, y0, y_door_top - 0.04, z_lobby_glass + 0.10, z_lobby_glass + 0.24)
    for my in (3.85, 5.90):
        g.box("glassFrame", -7.70, -2.80, my - 0.07, my + 0.07, z_lobby_glass + 0.10, z_lobby_glass + 0.24)
        g.box("glassFrame", 2.80, 7.70, my - 0.07, my + 0.07, z_lobby_glass + 0.10, z_lobby_glass + 0.24)

    # Central double glass entrance portal + dark horizontal LED transom/lintel
    g.box("glassFrame", -2.82, 2.82, 4.58, 4.76, z_lobby_glass + 0.12, z_lobby_glass + 0.36)
    g.box("glassFrame", -2.82, -2.62, y0, y_door_top - 0.04, z_lobby_glass + 0.12, z_lobby_glass + 0.34)
    g.box("glassFrame", 2.62, 2.82, y0, y_door_top - 0.04, z_lobby_glass + 0.12, z_lobby_glass + 0.34)
    # Double doors inside portal
    for mx in (-1.35, 0.0, 1.35):
        g.box("glassFrame", mx - 0.07, mx + 0.07, y0 + 0.04, 4.54, z_lobby_glass + 0.14, z_lobby_glass + 0.28)
    # Dark horizontal LED/lintel fascia box directly above doors
    g.box("interiorDark", -2.58, 2.58, 4.82, 6.45, z_lobby_glass + 0.14, z_lobby_glass + 0.32)
    g.box("glassFrame", -2.62, 2.62, 6.48, 6.66, z_lobby_glass + 0.12, z_lobby_glass + 0.36)

    # Cantilevered lightweight white steel-truss glass canopy (x in [-9.6, +9.6], z = 15.6 -> 20.8)
    can_y0 = 7.25
    can_y1 = 7.98
    can_z0 = 15.85
    can_z1 = 20.80
    # Outer white steel perimeter chords (lower & upper)
    for cy in (can_y0, can_y1):
        g.box("steel", -9.6, 9.6, cy - 0.08, cy + 0.08, can_z1 - 0.09, can_z1 + 0.09)
        g.box("steel", -9.6, 9.6, cy - 0.08, cy + 0.08, can_z0 - 0.09, can_z0 + 0.09)
        g.box("steel", -9.68, -9.52, cy - 0.08, cy + 0.08, can_z0, can_z1)
        g.box("steel", 9.52, 9.68, cy - 0.08, cy + 0.08, can_z0, can_z1)
    # Translucent canopy glass roof pane (clear of truss beams)
    g.box("glass", -9.48, 9.48, can_y1 + 0.12, can_y1 + 0.22, can_z0 + 0.06, can_z1 - 0.04)
    # 7 transverse steel truss ribs with diagonal lattice bracing
    n_ribs = 7
    rib_xs = [-9.2 + 18.4 * (i / (n_ribs - 1)) for i in range(n_ribs)]
    for rx in rib_xs:
        g.bar("steel", (rx, can_y0, can_z0), (rx, can_y0, can_z1), radius=0.07)
        g.bar("steel", (rx, can_y1, can_z0), (rx, can_y1, can_z1), radius=0.07)
        for s in range(4):
            za = can_z0 + (can_z1 - can_z0) * (s / 4)
            zb = can_z0 + (can_z1 - can_z0) * ((s + 1) / 4)
            g.bar("steel", (rx, can_y0, za), (rx, can_y1, zb), radius=0.05)
            g.bar("steel", (rx, can_y1, za), (rx, can_y0, zb), radius=0.05)
    # Longitudinal mid-chord & front diagonal truss web
    g.bar("steel", (-9.6, can_y0, (can_z0 + can_z1) * 0.5), (9.6, can_y0, (can_z0 + can_z1) * 0.5), radius=0.065)
    g.bar("steel", (-9.6, can_y1, (can_z0 + can_z1) * 0.5), (9.6, can_y1, (can_z0 + can_z1) * 0.5), radius=0.065)
    for i in range(n_ribs - 1):
        xa, xb = rib_xs[i], rib_xs[i + 1]
        g.bar("steel", (xa, can_y0, can_z1), (xb, can_y1, can_z1), radius=0.05)
        g.bar("steel", (xa, can_y1, can_z1), (xb, can_y0, can_z1), radius=0.05)
    # Diagonal tension tie-rods anchoring canopy back to curved stone facade
    for tx in (-7.6, -4.6, -1.6, 1.6, 4.6, 7.6):
        anchor_z = z_arc(tx) + 0.08
        g.bar("steel", (tx, can_y1, can_z1 - 1.4), (tx, 9.55, anchor_z), radius=0.055)
        g.box("steel", tx - 0.16, tx + 0.16, 9.38, 9.72, anchor_z - 0.08, anchor_z + 0.14)

    # Brushed gold "廣東中醫藥博物館" plaque blocks proud along curved upper frieze (y = 9.4 -> 10.65)
    glyph_xs = [-6.3 + i * 1.72 for i in range(8)]
    for gx in glyph_xs:
        gz = z_arc(gx) + 0.24
        g.box("goldAccent", gx - 0.42, gx + 0.42, 9.52, 10.58, gz, gz + 0.14)
        # Subtle inner calligraphy relief variation
        g.box("goldAccent", gx - 0.30, gx + 0.30, 9.72, 10.38, gz + 0.15, gz + 0.22)
    # Small gold vertical seal block on right end (echoes museum.jpg!)
    seal_x = 7.15
    seal_z = z_arc(seal_x) + 0.24
    g.box("goldAccent", seal_x - 0.20, seal_x + 0.20, 9.58, 10.52, seal_z, seal_z + 0.16)


def build_central_tower(g: GeometryBuckets):
    """Central tall museum tower (x in [-14.8, +14.8], y = 1.66 -> 24.5 m)."""
    y0 = 1.66
    z_back = -20.0
    z_front = 15.0

    # Rear & main interior structural core recessed cleanly behind front curtain wall
    g.box("museum", -14.8, 14.8, y0, 22.0, z_back + 0.6, 11.4)
    # Upper stepped core behind top 6-column colonnade (x in [-11.8, +11.8])
    g.box("museum", -11.8, 11.8, 22.0, 24.38, z_back + 0.8, 11.8)

    # Curved ground entrance lobby, glass doors, canopy & gold plaque
    build_curved_entrance_lobby(g)

    # Flanking solid stone piers (|x| in [10.8, 14.8], y = 1.66 -> 22.0) with 3x2 recessed square teal windows
    for sx in (-1, 1):
        px0 = -14.8 if sx < 0 else 10.8
        px1 = -10.8 if sx < 0 else 14.8
        # Solid pier wall behind & around 3x2 window band (y = 17.6 -> 20.6)
        g.box("museum", px0, px1, y0, 17.58, 11.45, z_front, bevel=True)
        g.box("museum", px0, px1, 20.62, 22.0, 11.45, z_front, bevel=True)
        g.box("museum", px0, px1, 17.59, 20.61, 11.45, z_front - 0.82)
        # Front pier frame surrounding the 3x2 square windows
        g.box("museum", px0, px0 + 0.55, 17.59, 20.61, z_front - 0.50, z_front)
        g.box("museum", px1 - 0.55, px1, 17.59, 20.61, z_front - 0.50, z_front)
        g.box("museum", px0 + 0.56, px1 - 0.56, 18.88, 19.32, z_front - 0.50, z_front)
        # 3 cols x 2 rows real recessed small square teal windows
        grid_x0 = px0 + 0.62
        grid_x1 = px1 - 0.62
        cell_w = (grid_x1 - grid_x0) / 3.0
        for c in range(3):
            cx = grid_x0 + (c + 0.5) * cell_w
            # Vertical piers between window holes
            if c > 0:
                vx = grid_x0 + c * cell_w
                g.box("museum", vx - 0.16, vx + 0.16, 17.59, 20.61, z_front - 0.50, z_front)
            for ry0, ry1 in ((17.95, 18.78), (19.42, 20.25)):
                g.box("interiorDark", cx - 0.30, cx + 0.30, ry0, ry1, z_front - 0.78, z_front - 0.64)
                g.box("glass", cx - 0.28, cx + 0.28, ry0 + 0.02, ry1 - 0.02, z_front - 0.44, z_front - 0.32)
        # Subtle steel coping rail on flanking pier parapet
        g.box("steel", px0 - 0.06, px1 + 0.06, 22.06, 22.24, 11.4, z_front + 0.10)
        # Flat light-grey roof on flanking step-down shoulders
        g.box("base", px0 + 0.2, px1 - 0.2, 21.92, 22.04, z_back + 0.7, 11.35)

        # Inner vertical jade-teal cladding bands framing the upper curtain wall (|x| in [9.1, 10.8])
        tx0 = -10.75 if sx < 0 else 9.10
        tx1 = -9.10 if sx < 0 else 10.75
        g.box("glassFrame", tx0, tx1, 11.50, 22.35, 14.08, 14.88)
        for ty in (13.4, 15.6, 17.8, 20.0):
            g.box("steel", tx0 - 0.03, tx1 + 0.03, ty - 0.04, ty + 0.04, 14.90, 14.98)

    # Upper central deep-teal reflective glass curtain wall (x in [-9.1, +9.1], y = 11.50 -> 22.65)
    z_curtain = 13.84
    g.box("interiorDark", -9.05, 9.05, 11.50, 22.65, 11.45, 11.80)
    # 3 interior recessed floor slabs & warm ceiling glow strips (realistic depth behind glass)
    for fy in (14.4, 17.3, 20.1):
        g.box("base", -8.8, 8.8, fy, fy + 0.34, 11.82, 13.35)
        for gx in (-6.0, -2.0, 2.0, 6.0):
            g.box("interiorGlow", gx - 1.2, gx + 1.2, fy + 2.45, fy + 2.62, 12.1, 13.0)
    # Semi-transparent deep-teal glass plane
    g.box("glass", -9.02, 9.02, 11.52, 22.62, z_curtain - 0.08, z_curtain + 0.08)
    # Protruding 6-bay x 5-level aluminum mullions
    for i in range(7):
        mx = -9.0 + 18.0 * (i / 6.0)
        g.box("glassFrame", mx - 0.09, mx + 0.09, 11.54, 22.60, z_curtain + 0.14, z_curtain + 0.30)
    for my in (12.8, 14.6, 16.5, 18.4, 20.3, 22.0):
        g.box("glassFrame", -8.98, 8.98, my - 0.09, my + 0.09, z_curtain + 0.14, z_curtain + 0.30)

    # Signature protruding white 3D "井"-shaped exoskeleton frame (z = 15.15 -> 16.15)
    zf0, zf1 = 15.15, 16.15
    # 2 stout vertical white columns at x = ±3.4
    for cx in (-3.4, 3.4):
        g.box("museum", cx - 0.50, cx + 0.50, 12.60, 24.08, zf0, zf1, bevel=True)
        # Return brackets tying column cleanly into facade
        for by in (14.65, 19.32, 23.60):
            g.box("museum", cx - 0.42, cx + 0.42, by - 0.42, by + 0.42, 14.20, zf0 - 0.04)
    # Upper long horizontal crossbeam spanning x in [-12.2, +12.2], y = 18.80 -> 19.85
    g.box("museum", -12.2, 12.2, 18.80, 19.85, zf0 + 0.06, zf1 + 0.06, bevel=True)
    # Beam return ties at ends & outer intermediate bays
    for bx in (-11.6, -6.8, 6.8, 11.6):
        g.box("museum", bx - 0.36, bx + 0.36, 18.92, 19.72, 14.94 if abs(bx) > 9.0 else 14.20, zf0 + 0.02)
    # Lower shorter horizontal crossbeam spanning x in [-5.6, +5.6], y = 14.20 -> 15.15
    g.box("museum", -5.6, 5.6, 14.20, 15.15, zf0 + 0.06, zf1 + 0.06, bevel=True)

    # Top 6-column white roof colonnade & stepped parapet (x in [-11.8, +11.8], y = 19.9 -> 24.5)
    col_xs = (-10.2, -6.8, -3.4, 3.4, 6.8, 10.2)
    for cx in col_xs:
        if abs(cx) > 4.0:  # ±3.4 columns already extend to 24.08
            g.box("museum", cx - 0.48, cx + 0.48, 19.90, 23.56, 15.05, 16.05, bevel=True)
            g.box("museum", cx - 0.40, cx + 0.40, 22.90, 23.52, 13.80, 15.00)
    # Top colonnade lintel & parapet beam (y = 23.60 -> 24.42)
    g.box("museum", -11.8, 11.8, 23.60, 24.42, 11.85, 16.12, bevel=True)
    # Crisp steel coping rail crowning exactly at MAX_H = 24.50 m
    g.box("steel", -11.86, 11.86, 24.43, MAX_H, 11.78, 16.16)
    # Flat cool stone-grey roof slab on central crown (NO red `roof` material!)
    g.box("base", -11.4, 11.4, 24.18, 24.36, z_back + 1.0, 11.72)

    # Rear (-Z) & side (±X) facades of central tower for 360° completeness
    g.box("museum", -14.8, 14.8, 22.0, 22.6, z_back, z_back + 0.58, bevel=True)
    g.box("steel", -14.86, 14.86, 22.62, 22.78, z_back - 0.08, z_back + 0.62)
    add_recessed_window_z(g, -9.2, 9.2, 11.8, 20.6, z_back + 0.58, normal_sign=-1, cols=6, rows=3)
    add_recessed_window_z(g, -9.2, 9.2, 3.2, 9.8, z_back + 0.58, normal_sign=-1, cols=6, rows=2)
    for sx in (-1, 1):
        xf = -14.8 if sx < 0 else 14.8
        add_recessed_window_x(g, -15.5, 8.5, 16.0, 20.4, xf, normal_sign=sx, cols=5, rows=1)


def build_side_wings(g: GeometryBuckets):
    """Symmetrical 3-story flanking wings (|x| in [14.8, 33.0], z in [-17.5, +13.6]):
    - Inner vertical deep-recessed open loggia / balcony (|x| in [14.8, 19.6])
    - Outer 2x3 horizontal teal ribbon windows + cantilevered teal eaves cornice (|x| in [19.6, 33.0])
    - Set-back attic clerestory + cool light-grey upturned Chinese ridge ornaments (y = 15.35 -> 16.3 m)
    """
    y0 = 1.66
    y_eave = 13.60
    y_attic = 15.35
    z_back = -17.5
    z_front = 13.6

    for sx in (-1, 1):
        def span(a, b):
            return (sx * a, sx * b) if sx > 0 else (sx * b, sx * a)

        # ---- 1. Inner vertical deep-recessed open loggia / balcony (|x| in [14.8, 19.6]) ----
        lx0, lx1 = span(14.8, 19.6)
        # Solid rear backing behind open gallery
        g.box("museum", lx0, lx1, y0, y_eave - 0.1, z_back, 8.8)
        # Vertical jade-teal framing piers on left & right of open loggia
        p_in0, p_in1 = span(14.8, 15.65)
        p_out0, p_out1 = span(18.75, 19.6)
        g.box("glassFrame", p_in0, p_in1, y0, y_eave, 10.6, z_front - 0.12)
        g.box("glassFrame", p_out0, p_out1, y0, y_eave, 10.6, z_front - 0.12)
        # Top teal header bridging the loggia
        g.box("glassFrame", lx0, lx1, 12.40, 13.52, 10.6, z_front + 0.08)
        g.box("steel", lx0 - 0.04, lx1 + 0.04, 13.56, 13.74, 10.55, z_front + 0.18)

        # 3 open loggia levels with floor slabs, teal balustrades, handrails & recessed corridor glazing
        bx0, bx1 = span(15.68, 18.72)
        for level_idx, fy in enumerate((y0, 5.45, 9.15)):
            if level_idx > 0:
                g.box("base", bx0, bx1, fy - 0.24, fy + 0.10, 8.82, 13.25)
                # Jade-teal balcony balustrade
                g.box("glassFrame", bx0, bx1, fy + 0.14, fy + 1.04, 12.92, 13.18)
                g.box("steel", bx0 + 0.02, bx1 - 0.02, fy + 1.18, fy + 1.30, 12.96, 13.14)
            # Recessed dark corridor chamber & warm glow
            g.box("interiorDark", bx0, bx1, fy + 0.12, fy + 3.25, 8.84, 9.04)
            g.box("glass", bx0 + 0.04, bx1 - 0.04, fy + 0.14, fy + 3.20, 9.40, 9.54)
            g.box("interiorGlow", bx0 + 0.45, bx1 - 0.45, fy + 2.85, fy + 3.02, 10.2, 12.0)

        # ---- 2. Outer 3-story wing block (|x| in [19.6, 33.0]) ----
        wx0, wx1 = span(19.6, 33.0)
        # Main recessed core wall
        g.box("museum", wx0 + (0.0 if sx < 0 else 0.0), wx1, y0, y_eave - 0.1, z_back + 0.65, z_front - 0.78)
        # Outer front stone cladding face with teal plinth & continuous eaves belt
        g.box("glassFrame", wx0, wx1, y0, 2.38, z_front - 0.74, z_front + 0.04)
        # Stone horizontal bands between 3 window rows
        for sy0, sy1 in ((2.40, 3.12), (5.24, 6.62), (8.74, 10.12)):
            g.box("museum", wx0, wx1, sy0, sy1, z_front - 0.74, z_front)
        # Solid stone margins framing 2 columns of horizontal windows
        m_in0, m_in1 = span(19.6, 20.55)
        m_mid0, m_mid1 = span(25.75, 26.85)
        m_out0, m_out1 = span(32.05, 33.0)
        for mx0, mx1 in ((m_in0, m_in1), (m_mid0, m_mid1), (m_out0, m_out1)):
            g.box("museum", mx0, mx1, 2.40, 12.36, z_front - 0.74, z_front)
        # 2 cols x 3 rows deep-recessed horizontal teal ribbon windows
        for ca, cb in ((20.58, 25.72), (26.88, 32.02)):
            cx0, cx1 = span(ca, cb)
            for wy0, wy1 in ((3.16, 5.20), (6.66, 8.70), (10.16, 12.20)):
                add_recessed_window_z(g, cx0, cx1, wy0, wy1, z_front, normal_sign=1, cols=3, rows=1)
                # Subtle white stone sill & lintel highlights
                g.box("steel", cx0 - 0.04, cx1 + 0.04, wy0 - 0.10, wy0 - 0.02, z_front + 0.04, z_front + 0.14)

        # Prominent cantilevered horizontal jade-teal eaves cornice (flaring to ±33.6 m!)
        e_in = 19.6
        e_out = 33.6
        ex0, ex1 = span(e_in, e_out)
        g.box("glassFrame", ex0, ex1, 12.40, 13.52, z_back - 0.50, z_front + 0.55)
        g.box("steel", ex0, ex1, 13.55, 13.72, z_back - 0.56, z_front + 0.62)
        # Flat light-grey wing roof deck
        g.box("base", wx0 + 0.1, wx1 - 0.1, 13.45, 13.58, z_back + 0.4, z_front - 0.3)

        # Side (±X) outer wing facade with 3-story recessed teal windows & plinth
        xf = sx * 33.0
        g.box("glassFrame", xf - 0.04 if sx > 0 else xf - 0.72, xf + 0.72 if sx > 0 else xf + 0.04, y0, 2.38, z_back, z_front - 0.06)
        for wz0, wz1 in ((-14.5, -5.0), (-1.5, 9.5)):
            for wy0, wy1 in ((3.16, 5.20), (6.66, 8.70), (10.16, 12.20)):
                add_recessed_window_x(g, wz0, wz1, wy0, wy1, xf, normal_sign=sx, cols=3, rows=1)

        # Rear (-Z) wing facade with matching 3-story recessed teal windows
        g.box("glassFrame", wx0, wx1, y0, 2.38, z_back - 0.04, z_back + 0.64)
        for ca, cb in ((20.58, 25.72), (26.88, 32.02)):
            cx0, cx1 = span(ca, cb)
            for wy0, wy1 in ((3.16, 5.20), (6.66, 8.70), (10.16, 12.20)):
                add_recessed_window_z(g, cx0, cx1, wy0, wy1, z_back + 0.64, normal_sign=-1, cols=3, rows=1)

        # ---- 3. Set-back attic clerestory (|x| in [19.6, 32.0], y = 13.6 -> 15.35) ----
        ax0, ax1 = span(19.6, 32.0)
        g.box("museum", ax0, ax1, 13.74, y_attic - 0.08, z_back + 1.4, 12.6, bevel=True)
        for ca, cb in ((20.8, 25.2), (26.6, 31.0)):
            cx0, cx1 = span(ca, cb)
            add_recessed_window_z(g, cx0, cx1, 14.08, 14.92, 12.6, normal_sign=1, cols=3, rows=1)
        g.box("steel", ax0 - 0.05, ax1 + 0.05, y_attic - 0.04, y_attic + 0.14, z_back + 1.32, 12.68)
        g.box("base", ax0 + 0.2, ax1 - 0.2, y_attic - 0.14, y_attic - 0.02, z_back + 1.6, 12.4)

        # ---- 4. Simple cool light-grey Chinese ridge roof ornaments (y = 15.35 -> 16.30, NO `roof` slot!) ----
        rx0, rx1 = span(20.8, 25.6)
        # Subtle stepped ridge plinth
        g.box("base", rx0, rx1, y_attic + 0.02, y_attic + 0.34, -3.6, 6.2, bevel=True)
        # Main longitudinal ridge beam along X
        g.box("base", rx0 - 0.15, rx1 + 0.15, y_attic + 0.36, y_attic + 0.68, 0.85, 1.75, bevel=True)
        # Upturned Chinese ridge finials at both ends
        for ex in (rx0 - 0.28, rx1 + 0.28):
            g.box("base", ex - 0.26, ex + 0.26, y_attic + 0.64, y_attic + 0.96, 0.82, 1.78, bevel=True)
            g.box("steel", ex - 0.22, ex + 0.22, y_attic + 0.98, y_attic + 1.08, 0.88, 1.72)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    col = bpy.data.collections.new("Museum")
    bpy.context.scene.collection.children.link(col)

    root = bpy.data.objects.new("Museum_Root", None)
    root.empty_display_type = "PLAIN_AXES"
    col.objects.link(root)

    g = GeometryBuckets()
    build_podium_and_steps(g)
    build_central_tower(g)
    build_side_wings(g)

    objs = g.build_objects(col, root)

    bpy.context.view_layer.update()
    xs, ys, zs = [], [], []
    for o in objs:
        for corner in o.bound_box:
            wc = o.matrix_world @ Vector(corner)
            xs.append(wc.x)
            ys.append(wc.y)
            zs.append(wc.z)
    print(
        f"[build_museum] Blender bbox: "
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
    print(f"[build_museum] Exported {OUT_GLB} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
