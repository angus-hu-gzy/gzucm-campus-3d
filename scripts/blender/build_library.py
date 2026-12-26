"""
Blender 4.2+ procedural 1:1 architectural generator for the GZUCM University Town Campus Library.
Reference photo: D:\\产品经理\\gzucm-reference\\library.jpg

Proportions (horizontal, low, broad — matches library.jpg ~3.4:1 facade ratio):
- X (West - / East +): [-34.0, +34.0]  (68.0 m total width, matches sizePx=62 * 1.099 = 68.14 m)
- Z (North - / South + front): [-24.8, +21.2] (46.0 m total depth, matches sizePx=48 * 1.099 = 52.75 m)
- Y (Up +): [0.0, 25.0]  (main facade ~17.6-20.5 m, twin cantilevered roof pergolas crown at 25.0 m)

Asymmetric front elevation (left/west -> right/east):
1. West Wing:
   - Far-left block (x in [-34.0, -24.0], H=17.6): 4 deep vertical teal window slots + 4 square upper windows.
   - Open atrium link corridor (x in [-24.0, -19.0], H=16.0): stone portal frame enclosing 3-4 open floors
     with teal spandrel bands, white steel railings, and recessed warm-lit corridors.
   - Inner-left block (x in [-19.0, -9.8], H=19.6): slightly taller & forward, 4 deep slots + 4 square upper windows.
   - West louver tower (x in [-9.8, -6.8], H=20.4): vertical teal curtain glass + white horizontal sun louvers.
2. Central Recessed Main Entrance Hall (x in [-6.8, +11.2]):
   - Deep U-shaped forecourt recess; 4 monumental chamfered white square portico columns (NO diagonal-rod canopy!).
   - Behind columns: semi-transparent deep teal reflective glass wall revealing dark interior lobby chamber
     and soft warm-white ceiling light bands for realistic depth.
   - Cool light stone entablature lintel with grid reveals & brushed gold "图书馆" plaque strip.
   - Continuous horizontal teal glass clerestory band above entablature + clean shallow parapet cornice.
3. East Wing:
   - Signature 5x6 dense grid of deep-recessed small square dark-teal windows on cool light-grey stone facade.
   - East louver tower (x in [+22.8, +26.4], H=20.2): teal curtain glass + white horizontal sun louvers.
   - Far-east stepped secondary wing (x in [+26.4, +34.0], H=18.2) facing the east lake.
4. Roof:
   - Cool light stone-grey roof slabs & parapets (NO `roof` material slot so realistic theme never paints it brick red!).
   - Twin lightweight cantilevered white steel lattice pergolas extending toward center with an OPEN SKY GAP (x in [-5.0, +9.0]).
   - Zero central closed roof pavilion.
5. Materials & Realism:
   - Embedded procedural 512x512 PNG stone grid & plaza paver textures packed into GLB (zero external deps).
   - Subtle bevel chamfers (0.04m) on hero columns, entablature, parapets & steps to catch specular highlights.
   - Semi-transparent low-roughness reflective teal glass over dark interior + warm glow strips.

Usage:
  D:\\Tools\\blender\\blender.exe --background --python scripts/blender/build_library.py
"""

import os
import math
import random
import bpy
import bmesh
from mathutils import Vector

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_GLB = os.path.join(ROOT_DIR, "public", "models", "library.glb")
OUT_BLEND = os.path.join(ROOT_DIR, "debug", "library.blend")

MAX_H = 25.0

# Theme-aware materials (no `roof` slot to avoid brick-red tint in realistic theme)
# Static accent materials (`interiorDark`, `interiorGlow`, `goldAccent`) are preserved by glbUpgrade.js.
MATERIALS_SPEC = {
    "library":      {"mesh": "Library_Walls",        "hex": 0xEDF0F2, "roughness": 0.78, "metallic": 0.02, "tex": "stone"},
    "glass":        {"mesh": "Library_Glass",        "hex": 0x1F7E74, "roughness": 0.06, "metallic": 0.48, "alpha": 0.72},
    "glassFrame":   {"mesh": "Library_GlassFrame",   "hex": 0x1A5C55, "roughness": 0.26, "metallic": 0.42},
    "steel":        {"mesh": "Library_Steel",        "hex": 0xE6EBED, "roughness": 0.22, "metallic": 0.62},
    "base":         {"mesh": "Library_Base",         "hex": 0xC6CBCE, "roughness": 0.86, "metallic": 0.02},
    "plaza":        {"mesh": "Library_Plaza",        "hex": 0xDFE3E4, "roughness": 0.90, "metallic": 0.00, "tex": "plaza"},
    "interiorDark": {"mesh": "Library_InteriorDark", "hex": 0x1A2628, "roughness": 0.95, "metallic": 0.00},
    "interiorGlow": {"mesh": "Library_InteriorGlow", "hex": 0xFFF1D4, "roughness": 0.50, "metallic": 0.00, "emissive": 0xFFE6B3, "emissive_strength": 1.3},
    "goldAccent":   {"mesh": "Library_GoldSign",     "hex": 0xC9A24B, "roughness": 0.28, "metallic": 0.85},
}


def srgb_to_linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_rgba(h: int, alpha: float = 1.0):
    r = srgb_to_linear(((h >> 16) & 0xFF) / 255.0)
    g = srgb_to_linear(((h >> 8) & 0xFF) / 255.0)
    b = srgb_to_linear((h & 0xFF) / 255.0)
    return (r, g, b, alpha)


def make_stone_grid_image(name: str = "lib_stone_grid", size: int = 512):
    """Generate cool light-grey stone panel cladding texture with crisp grout seams & fine noise.
    White/high-value grayscale base so Three.js theme material.color tints cleanly."""
    img = bpy.data.images.new(name, width=size, height=size, alpha=False)
    rnd = random.Random(42)
    pixels = [1.0] * (size * size * 4)
    rows = 8   # ~1.0m tall courses per 8m tile
    cols = 4   # ~2.0m wide stone slabs per 8m tile
    cw = size // cols
    ch = size // rows
    for y in range(size):
        r_idx = y // ch
        in_h_seam = (y % ch) < 3
        for x in range(size):
            c_idx = x // cw
            in_v_seam = (x % cw) < 3
            # Deterministic subtle per-panel tint variation (0.93 ~ 1.0)
            panel_hash = ((r_idx * 73 + c_idx * 139) % 17) / 17.0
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


def make_plaza_tile_image(name: str = "lib_plaza_tiles", size: int = 512):
    """Generate wide courtyard stone tile paver texture with subtle rhythmic band stripes."""
    img = bpy.data.images.new(name, width=size, height=size, alpha=False)
    rnd = random.Random(99)
    pixels = [1.0] * (size * size * 4)
    n = 16  # 16 tiles per 9.6m -> 0.6m pavers
    cell = size // n
    for y in range(size):
        ri = y // cell
        h_seam = (y % cell) < 2
        band = 0.94 if (ri % 8 == 0) else 1.0  # faint darker architectural paving bands like library.jpg
        for x in range(size):
            ci = x // cell
            v_seam = (x % cell) < 2
            tint = 0.95 + (((ri * 31 + ci * 57) % 13) / 13.0) * 0.045 + (rnd.random() - 0.5) * 0.02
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
        self.hero_bms = {"library_bevel": bmesh.new(), "base_bevel": bmesh.new()}

    def box(self, key: str, x0: float, x1: float, y0: float, y1: float, z0: float, z1: float, bevel: bool = False):
        """Add box using Three.js local meter coords (x, y-up, z-front)."""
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

        if bevel and key == "library":
            bm = self.hero_bms["library_bevel"]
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
            # Copy beveled geometry into main bucket via temporary mesh
            tmp = bpy.data.meshes.new(f"_tmp_{bevel_key}")
            hb.to_mesh(tmp)
            self.bms[target_key].from_mesh(tmp)
            bpy.data.meshes.remove(tmp)
        hb.free()

    def build_objects(self, collection, root_obj):
        self._apply_bevel_and_merge("library", "library_bevel", offset=0.05)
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


def add_slotted_facade_z(g: GeometryBuckets, x0: float, x1: float, y0: float, y1: float, z_face: float, normal_sign: int, n_bays: int = 4, square_top_y: float = 13.0):
    """Add stone piers with deep-recessed tall vertical teal glass slots + upper square windows."""
    depth = 0.68
    zf0 = z_face - depth if normal_sign > 0 else z_face
    zf1 = z_face if normal_sign > 0 else z_face + depth
    zg = z_face - 0.56 if normal_sign > 0 else z_face + 0.56
    zm = z_face - 0.34 if normal_sign > 0 else z_face + 0.34
    z_int = z_face - 1.15 if normal_sign > 0 else z_face + 1.15

    # Horizontal bands: ground sill, mid lintel, upper fascia
    slot_top = square_top_y - 0.8
    sq_bot = square_top_y + 0.4
    sq_top = min(y1 - 1.2, sq_bot + 2.3)

    g.box("library", x0, x1, y0, y0 + 0.85, zf0, zf1)
    g.box("library", x0, x1, slot_top, sq_bot, zf0, zf1)
    g.box("library", x0, x1, sq_top, y1, zf0, zf1, bevel=True)

    span = x1 - x0
    pier_w = span / (n_bays * 2.15 + 1.0)
    bay_w = (span - (n_bays + 1) * pier_w) / n_bays
    for i in range(n_bays + 1):
        px0 = x0 + i * (pier_w + bay_w)
        g.box("library", px0, px0 + pier_w, y0 + 0.86, slot_top - 0.01, zf0, zf1)
        g.box("library", px0, px0 + pier_w, sq_bot + 0.01, sq_top - 0.01, zf0, zf1)

    for i in range(n_bays):
        bx0 = x0 + pier_w + i * (pier_w + bay_w)
        bx1 = bx0 + bay_w
        mid_x = (bx0 + bx1) * 0.5
        # Dark recessed interior plane behind glass
        g.box("interiorDark", bx0, bx1, y0 + 0.86, sq_top - 0.01, z_int - 0.12, z_int + 0.12)
        # Tall vertical glass slot
        g.box("glass", bx0 + 0.03, bx1 - 0.03, y0 + 0.88, slot_top - 0.03, zg - 0.06, zg + 0.06)
        # Horizontal floor mullions
        fy = y0 + 3.6
        while fy < slot_top - 1.2:
            g.box("glassFrame", bx0 + 0.02, bx1 - 0.02, fy - 0.10, fy + 0.10, zm - 0.08, zm + 0.08)
            g.box("interiorGlow", bx0 + 0.12, bx1 - 0.12, fy + 0.45, fy + 0.62, z_int + 0.16, z_int + 0.30)
            fy += 3.2
        g.box("glassFrame", mid_x - 0.07, mid_x + 0.07, y0 + 0.88, slot_top - 0.03, zm - 0.06, zm + 0.06)

        # Signature upper square recessed window
        g.box("glass", bx0 + 0.04, bx1 - 0.04, sq_bot + 0.04, sq_top - 0.04, zg - 0.06, zg + 0.06)
        g.box("glassFrame", mid_x - 0.06, mid_x + 0.06, sq_bot + 0.04, sq_top - 0.04, zm - 0.05, zm + 0.05)
        g.box("glassFrame", bx0 + 0.04, bx1 - 0.04, (sq_bot + sq_top) * 0.5 - 0.06, (sq_bot + sq_top) * 0.5 + 0.06, zm - 0.05, zm + 0.05)

    # Crisp shallow stone/steel coping rail on parapet top
    g.box("steel", x0 - 0.06, x1 + 0.06, y1 + 0.06, y1 + 0.24, z_face - 0.48 if normal_sign > 0 else z_face - 0.10, z_face + 0.10 if normal_sign > 0 else z_face + 0.48)


def add_slotted_facade_x(g: GeometryBuckets, z0: float, z1: float, y0: float, y1: float, x_face: float, normal_sign: int, n_bays: int = 6):
    """Side elevation (±X) with deep vertical teal window slots."""
    depth = 0.65
    xf0 = x_face - depth if normal_sign > 0 else x_face
    xf1 = x_face if normal_sign > 0 else x_face + depth
    xg = x_face - 0.52 if normal_sign > 0 else x_face + 0.52
    zm = x_face - 0.30 if normal_sign > 0 else x_face + 0.30
    x_int = x_face - 1.05 if normal_sign > 0 else x_face + 1.05

    slot_top = y1 - 4.4
    sq_bot = y1 - 3.3
    sq_top = y1 - 1.2
    g.box("library", xf0, xf1, y0, y0 + 0.85, z0, z1)
    g.box("library", xf0, xf1, slot_top, sq_bot, z0, z1)
    g.box("library", xf0, xf1, sq_top, y1, z0, z1, bevel=True)

    span = z1 - z0
    pier_w = span / (n_bays * 2.1 + 1.0)
    bay_w = (span - (n_bays + 1) * pier_w) / n_bays
    for i in range(n_bays + 1):
        pz0 = z0 + i * (pier_w + bay_w)
        g.box("library", xf0, xf1, y0 + 0.86, slot_top - 0.01, pz0, pz0 + pier_w)
        g.box("library", xf0, xf1, sq_bot + 0.01, sq_top - 0.01, pz0, pz0 + pier_w)
    for i in range(n_bays):
        bz0 = z0 + pier_w + i * (pier_w + bay_w)
        bz1 = bz0 + bay_w
        mid_z = (bz0 + bz1) * 0.5
        g.box("interiorDark", x_int - 0.10, x_int + 0.10, y0 + 0.86, sq_top - 0.01, bz0, bz1)
        g.box("glass", xg - 0.06, xg + 0.06, y0 + 0.88, slot_top - 0.03, bz0 + 0.04, bz1 - 0.04)
        for fy in (y0 + 3.6, y0 + 6.8, y0 + 10.0):
            if fy < slot_top - 1.0:
                g.box("glassFrame", zm - 0.08, zm + 0.08, fy - 0.10, fy + 0.10, bz0 + 0.02, bz1 - 0.02)
        g.box("glassFrame", zm - 0.06, zm + 0.06, y0 + 0.88, slot_top - 0.03, mid_z - 0.07, mid_z + 0.07)
        g.box("glass", xg - 0.06, xg + 0.06, sq_bot + 0.04, sq_top - 0.04, bz0 + 0.05, bz1 - 0.05)


def build_plaza_and_base(g: GeometryBuckets):
    """Flat expansive stone-tile plaza compactly hugging the building front (x in [-32, +32], z in [7.8, 21.2])."""
    # Flat main front plaza apron (no wild flaring into river)
    g.box("plaza", -32.0, 32.0, 0.0, 0.28, 7.8, 21.2)
    # Subtle side stone curbs
    g.box("base", -32.2, -31.8, 0.0, 0.42, 8.0, 21.0, bevel=True)
    g.box("base", 31.8, 32.2, 0.0, 0.42, 8.0, 21.0, bevel=True)

    # Low podium terrace directly under the building (y = 0.0 -> 0.58)
    g.box("base", -34.0, 34.0, 0.0, 0.52, -24.8, 14.5, bevel=True)
    g.box("plaza", -33.7, 33.7, 0.54, 0.62, -24.5, 14.3)

    # Gentle central forecourt steps leading into the recessed colonnade (y = 0.28 -> 0.62)
    g.box("base", -7.2, 11.4, 0.28, 0.44, 7.8, 10.6, bevel=True)
    g.box("plaza", -7.3, 11.5, 0.45, 0.56, 7.8, 10.5)

    # Low axial planter/sculpture plinth in front forecourt (echoes library.jpg statue island)
    g.box("base", -1.4, 5.2, 0.29, 0.88, 15.2, 17.8, bevel=True)
    g.box("plaza", -1.1, 4.9, 0.90, 1.02, 15.5, 17.5)

    # Broad gentle foreground steps on right/east flank (echoing library.jpg right-side terrace steps)
    for i in range(4):
        y0 = 0.28 + i * 0.26
        zf = 18.2 - i * 1.15
        g.box("base", 18.0, 32.0, y0, y0 + 0.21, 11.8, zf, bevel=True)
        g.box("plaza", 18.0, 32.0, y0 + 0.22, y0 + 0.26, 11.8, zf + 0.08)


def build_west_wing(g: GeometryBuckets):
    """Left/West asymmetric wing:
    - Far-left block (x in [-34.0, -24.0], H=17.6)
    - Open 3-4 story teal glass link corridor (x in [-24.0, -19.0], H=16.0)
    - Inner-left block (x in [-19.0, -9.8], H=19.6)
    - Flanking glass louver tower (x in [-9.8, -6.8], H=20.4)
    """
    y0 = 0.62

    # 1. Far-left block
    x0, x1, z0, z1, h = -34.0, -24.0, -22.0, 13.2, 17.6
    # Core recessed behind facades
    g.box("library", x0 + 1.35, x1 - 0.72, y0, h - 0.3, z0 + 1.35, z1 - 1.35)
    add_slotted_facade_z(g, x0, x1, y0, h, z1, +1, n_bays=4, square_top_y=12.9)
    add_slotted_facade_z(g, x0, x1, y0, h, z0, -1, n_bays=4, square_top_y=12.9)
    add_slotted_facade_x(g, z0 + 0.70, z1 - 0.70, y0, h, x0, -1, n_bays=5)
    # Flat light-grey stone roof (NO red `roof` material)
    g.box("base", x0 + 0.4, x1 - 0.4, h - 0.25, h + 0.06, z0 + 0.4, z1 - 0.4)

    # 2. Open atrium link corridor between far-left and inner-left blocks
    lx0, lx1, lz0, lz1, lh = -24.0, -19.0, -16.0, 13.8, 16.0
    # Solid rear backing wing recessed deep behind open corridor
    g.box("library", lx0 + 0.1, lx1 - 0.1, y0, lh - 0.8, lz0, 8.2)
    # Proud light stone portal frame wrapping the open sky-lit gallery
    g.box("library", lx0 - 0.15, lx0 + 0.85, y0, lh, 11.4, lz1, bevel=True)
    g.box("library", lx1 - 0.85, lx1 + 0.15, y0, lh, 11.4, lz1, bevel=True)
    g.box("library", lx0 - 0.15, lx1 + 0.15, lh - 2.3, lh, 11.4, lz1, bevel=True)
    g.box("steel", lx0 - 0.18, lx1 + 0.18, lh + 0.06, lh + 0.28, 11.3, lz1 + 0.10)
    # Ground floor open shadowy passage
    g.box("interiorDark", lx0 + 0.85, lx1 - 0.85, y0, 4.1, 8.3, 12.6)
    g.box("interiorGlow", lx0 + 1.4, lx1 - 1.4, 3.65, 3.85, 9.8, 11.8)
    # Upper 3 open gallery levels with teal spandrel bands + white railings + recessed glass
    for fy in (4.2, 7.8, 11.2):
        # Floor deck slab
        g.box("base", lx0 + 0.85, lx1 - 0.85, fy, fy + 0.36, 8.3, 13.2)
        # Signature teal horizontal corridor fascia band (matches library.jpg!)
        g.box("glass", lx0 + 0.86, lx1 - 0.86, fy + 0.42, fy + 1.32, 12.88, 13.18)
        g.box("glassFrame", lx0 + 0.86, lx1 - 0.86, fy + 1.34, fy + 1.48, 12.86, 13.22)
        # Crisp white steel handrail above spandrel
        g.box("steel", lx0 + 0.88, lx1 - 0.88, fy + 1.72, fy + 1.84, 12.95, 13.12)
        # Recessed corridor glazing + warm glow
        g.box("glass", lx0 + 0.88, lx1 - 0.88, fy + 0.40, fy + 3.2, 9.2, 9.35)
        g.box("interiorDark", lx0 + 0.88, lx1 - 0.88, fy + 0.40, fy + 3.2, 8.3, 9.0)
        g.box("interiorGlow", lx0 + 1.3, lx1 - 1.3, fy + 2.85, fy + 3.05, 10.2, 12.2)

    # 3. Inner-left block (slightly taller & projecting forward)
    x0, x1, z0, z1, h = -19.0, -9.8, -24.0, 14.0, 19.6
    g.box("library", x0 + 0.80, x1 - 0.80, y0, h - 0.3, z0 + 1.35, z1 - 1.35)
    add_slotted_facade_z(g, x0, x1, y0, h, z1, +1, n_bays=4, square_top_y=14.3)
    add_slotted_facade_z(g, x0, x1, y0, h, z0, -1, n_bays=4, square_top_y=14.3)
    # Clean return wall facing the open link corridor
    g.box("library", x0, x0 + 0.72, 15.8, h, 11.4, z1 - 0.72)
    g.box("base", x0 + 0.4, x1 - 0.4, h - 0.25, h + 0.06, z0 + 0.4, z1 - 0.4)

    # 4. West flanking teal glass louver tower
    tx0, tx1, tz0, tz1, th = -9.8, -6.8, 6.0, 11.6, 20.4
    g.box("interiorDark", tx0 + 0.25, tx1 - 0.35, y0, th - 0.5, tz0, tz1 - 0.65)
    g.box("glass", tx0 + 0.08, tx1 - 0.08, y0, th - 0.4, tz1 - 0.22, tz1 - 0.06)
    g.box("glass", tx0 + 0.06, tx0 + 0.20, y0, th - 0.4, tz0 + 0.2, tz1 - 0.14)
    # Cover exposed inner (+X) face facing the recessed entrance forecourt so interiorDark is never visible
    g.box("library", tx1 - 0.30, tx1, y0, th, tz0, tz1 - 0.24)
    g.box("library", tx0, tx1, y0, th, tz0 - 2.0, tz0 - 0.06)
    for mx in (tx0 + 0.06, (tx0 + tx1) * 0.5, tx1 - 0.06):
        g.box("glassFrame", mx - 0.08, mx + 0.08, y0, th - 0.35, tz1 - 0.04, tz1 + 0.10)
    # White horizontal sun-shading louvers (crisp rhythm)
    ly = 2.0
    while ly < th - 0.8:
        g.box("steel", tx0 - 0.08, tx1 + 0.04, ly, ly + 0.14, tz1 + 0.14, tz1 + 0.44)
        g.box("steel", tx0 - 0.34, tx0 - 0.08, ly, ly + 0.14, tz0 + 0.2, tz1 + 0.40)
        ly += 1.25
    g.box("steel", tx0 - 0.12, tx1 + 0.12, th + 0.06, th + 0.32, tz0 - 0.2, tz1 + 0.42)


def build_central_entrance(g: GeometryBuckets):
    """Deep U-shaped recessed forecourt:
    - 4 monumental chamfered white square portico columns at z = 7.8 (NO diagonal-rod glass canopy!)
    - Recessed semi-transparent deep teal glass lobby (z = 4.0) with dark interior + warm glow strips
    - Light-grey stone entablature lintel with grid reveals & brushed gold "图书馆" sign plaque
    - Continuous upper teal clerestory glass band + clean cornice
    """
    x0, x1 = -6.8, 11.2
    z_back = -24.0
    z_glass = 4.0
    z_col = 7.8
    y0 = 0.62
    y_col_top = 13.4
    y_entab_top = 17.6
    y_clere_top = 19.6
    y_roof = 20.5

    # Solid rear atrium body behind interior lobby chamber
    g.box("library", x0, x1, y0, y_roof - 0.2, z_back + 0.8, -2.6)

    # Dark interior lobby chamber (creates real depth behind semi-transparent teal glass!)
    g.box("interiorDark", x0 + 0.3, x1 - 0.3, y0, y_col_top - 0.1, -2.5, -2.1)
    g.box("interiorDark", x0 + 0.3, x0 + 0.7, y0, y_col_top - 0.1, -2.0, z_glass - 0.15)
    g.box("interiorDark", x1 - 0.7, x1 - 0.3, y0, y_col_top - 0.1, -2.0, z_glass - 0.15)
    g.box("interiorDark", x0 + 0.3, x1 - 0.3, y_col_top - 0.45, y_col_top - 0.1, -2.0, z_glass - 0.15)
    # Recessed mezzanine slab & subtle interior columns visible through glass
    g.box("base", x0 + 0.8, x1 - 0.8, 5.4, 5.8, -2.0, 2.8)
    g.box("base", x0 + 0.8, x1 - 0.8, 9.4, 9.8, -2.0, 2.8)
    # Soft warm-white ceiling light strips inside lobby
    for ly in (4.85, 8.9, 12.6):
        for lx in (-4.0, 2.2, 8.0):
            g.box("interiorGlow", lx - 1.5, lx + 1.5, ly, ly + 0.22, 0.2, 2.8)

    # Semi-transparent deep teal glass curtain wall
    g.box("glass", x0 + 0.15, x1 - 0.15, y0, y_col_top - 0.12, z_glass - 0.08, z_glass + 0.06)
    # Recessed main entrance door portal
    g.box("glassFrame", -0.6, 5.0, y0, 4.6, z_glass + 0.12, z_glass + 0.40)
    g.box("glass", -0.2, 4.6, y0 + 0.08, 4.2, z_glass + 0.44, z_glass + 0.52)
    # Protruding horizontal & vertical aluminum curtain mullions
    for mx in (-5.2, -2.7, -0.2, 2.3, 4.8, 7.3, 9.8):
        g.box("glassFrame", mx - 0.09, mx + 0.09, y0 + 0.08, y_col_top - 0.15, z_glass + 0.12, z_glass + 0.28)
    for my in (3.8, 6.8, 9.8, 12.4):
        g.box("glassFrame", x0 + 0.18, x1 - 0.18, my - 0.09, my + 0.09, z_glass + 0.12, z_glass + 0.30)

    # 4 monumental beveled white square portico columns (NO diagonal-rod canopy!)
    for cx in (-5.2, -0.2, 4.8, 9.8):
        g.box("base", cx - 0.58, cx + 0.58, y0, y0 + 0.62, z_col - 1.16, z_col + 0.06, bevel=True)
        g.box("library", cx - 0.46, cx + 0.46, y0 + 0.68, y_col_top - 0.36, z_col - 1.04, z_col - 0.06, bevel=True)
        g.box("steel", cx - 0.54, cx + 0.54, y_col_top - 0.30, y_col_top - 0.06, z_col - 1.12, z_col + 0.02)

    # Recessed portico soffit ceiling with subtle warm entry light strips
    g.box("library", x0, x1, y_col_top - 0.02, y_col_top + 0.18, z_glass + 0.12, z_col + 0.05)
    for lx in (-2.7, 2.3, 7.3):
        g.box("interiorGlow", lx - 1.2, lx + 1.2, y_col_top - 0.12, y_col_top - 0.04, 5.2, 6.6)

    # Bold cool light-grey stone entablature lintel beam (y = 13.4 -> 17.6)
    g.box("library", x0 - 0.08, x1 + 0.08, y_col_top + 0.22, y_entab_top, z_glass - 0.10, z_col + 0.28, bevel=True)
    # Crisp horizontal & vertical stone panel reveal strips
    for jy in (14.4, 15.5, 16.6):
        g.box("steel", x0 - 0.04, x1 + 0.04, jy - 0.04, jy + 0.04, z_col + 0.32, z_col + 0.38)
    for jx in (-3.6, -0.4, 2.8, 6.0, 9.2):
        g.box("steel", jx - 0.04, jx + 0.04, y_col_top + 0.30, y_entab_top - 0.08, z_col + 0.32, z_col + 0.38)

    # Brushed gold "图书馆" signage plaque bars centered on entablature (static goldAccent)
    g.box("goldAccent", -0.6, 5.0, 14.95, 15.85, z_col + 0.36, z_col + 0.50)
    # Subtle individual glyph blocks representing "图 书 馆" calligraphy spacing
    for gx in (-0.1, 1.8, 3.7):
        g.box("goldAccent", gx, gx + 0.85, 14.85, 15.95, z_col + 0.54, z_col + 0.62)

    # Continuous full-span upper teal glass clerestory band (y = 17.6 -> 19.6)
    g.box("interiorDark", x0 + 0.2, x1 - 0.2, y_entab_top + 0.08, y_clere_top - 0.08, 4.6, 5.4)
    g.box("interiorGlow", x0 + 1.0, x1 - 1.0, y_entab_top + 0.9, y_entab_top + 1.15, 5.5, 5.8)
    g.box("glass", x0 + 0.08, x1 - 0.08, y_entab_top + 0.08, y_clere_top - 0.06, 6.6, 6.76)
    for mx in (-5.0, -2.5, 0.0, 2.5, 5.0, 7.5, 10.0):
        g.box("glassFrame", mx - 0.08, mx + 0.08, y_entab_top + 0.10, y_clere_top - 0.08, 6.80, 6.98)
    g.box("glassFrame", x0 + 0.12, x1 - 0.12, 18.55, 18.70, 6.80, 6.98)

    # Crisp beveled stone cornice & steel cap rail
    g.box("library", x0 - 0.08, x1 + 0.08, y_clere_top + 0.02, y_roof, 5.8, z_col + 0.22, bevel=True)
    g.box("steel", x0 - 0.12, x1 + 0.12, y_roof + 0.06, y_roof + 0.30, 5.7, z_col + 0.34)
    # Flat light-grey stone roof slab (NO central closed pavilion!)
    g.box("base", x0 + 0.3, x1 - 0.3, y_roof - 0.25, y_roof + 0.05, z_back + 0.5, 5.65)

    # North/rear curtain wall for 360° completeness
    g.box("interiorDark", x0 + 0.8, x1 - 0.8, y0 + 0.5, y_clere_top - 0.2, z_back + 0.9, z_back + 1.2)
    g.box("glass", x0 + 0.8, x1 - 0.8, y0 + 0.5, y_clere_top - 0.2, z_back + 0.4, z_back + 0.56)
    for mx in (-4.4, -1.2, 2.0, 5.2, 8.4):
        g.box("glassFrame", mx - 0.09, mx + 0.09, y0 + 0.5, y_clere_top - 0.2, z_back + 0.22, z_back + 0.38)
    for my in (4.8, 9.2, 13.6, 17.6):
        g.box("glassFrame", x0 + 0.8, x1 - 0.8, my - 0.09, my + 0.09, z_back + 0.22, z_back + 0.38)
    g.box("library", x0, x1, y_clere_top, y_roof, z_back, z_back + 0.78, bevel=True)


def build_east_wing(g: GeometryBuckets):
    """Right/East wing matching library.jpg:
    - Signature 5x6 dense grid of small recessed square dark-teal windows on cool light-grey stone wall (x in [11.2, 22.8], H=20.4)
    - East glass louver tower (x in [22.8, 26.4], H=20.2)
    - Far-east stepped secondary wing (x in [26.4, 34.0], H=18.2) facing the lake
    """
    y0 = 0.62

    # 1. Signature 5x6 dense square window grid wing
    x0, x1, z0, z1, h = 11.2, 22.8, -24.0, 11.6, 20.4
    # Main recessed interior backing core
    g.box("library", x0 + 0.6, x1 - 0.6, y0, h - 0.3, z0 + 0.9, z1 - 0.95)
    # Front stone wall frame constructed with 5 cols x 6 rows of real deep-recessed small square window holes!
    cols, rows = 5, 6
    grid_y0, grid_y1 = 2.6, 18.0
    grid_x0, grid_x1 = x0 + 0.7, x1 - 0.7
    cell_w = (grid_x1 - grid_x0) / cols
    cell_h = (grid_y1 - grid_y0) / rows
    win_w = cell_w * 0.42
    win_h = cell_h * 0.38
    zf0, zf1 = z1 - 0.56, z1

    # Top, bottom & side solid stone margins
    g.box("library", x0, x1, y0, grid_y0, zf0, zf1)
    g.box("library", x0, x1, grid_y1, h, zf0, zf1, bevel=True)
    g.box("library", x0, grid_x0, grid_y0 + 0.01, grid_y1 - 0.01, zf0, zf1)
    g.box("library", grid_x1, x1, grid_y0 + 0.01, grid_y1 - 0.01, zf0, zf1)
    # Grid piers between columns & lintels between rows
    for c in range(cols):
        cx = grid_x0 + (c + 0.5) * cell_w
        # Left & right vertical strips inside cell
        g.box("library", grid_x0 + c * cell_w, cx - win_w * 0.5, grid_y0 + 0.01, grid_y1 - 0.01, zf0, zf1)
        g.box("library", cx + win_w * 0.5, grid_x0 + (c + 1) * cell_w, grid_y0 + 0.01, grid_y1 - 0.01, zf0, zf1)
        for r in range(rows):
            cy = grid_y0 + (r + 0.5) * cell_h
            # Top & bottom horizontal spandrels inside cell
            g.box("library", cx - win_w * 0.5, cx + win_w * 0.5, grid_y0 + r * cell_h, cy - win_h * 0.5, zf0, zf1)
            g.box("library", cx - win_w * 0.5, cx + win_w * 0.5, cy + win_h * 0.5, grid_y0 + (r + 1) * cell_h, zf0, zf1)
            # Deep-recessed small square dark-teal window + frame + subtle shading fin
            g.box("interiorDark", cx - win_w * 0.5, cx + win_w * 0.5, cy - win_h * 0.5, cy + win_h * 0.5, zf0 - 0.30, zf0 - 0.14)
            g.box("glass", cx - win_w * 0.48, cx + win_w * 0.48, cy - win_h * 0.48, cy + win_h * 0.48, zf0 + 0.04, zf0 + 0.14)
            g.box("steel", cx - win_w * 0.56, cx + win_w * 0.56, cy + win_h * 0.46, cy + win_h * 0.58, zf1 + 0.04, zf1 + 0.22)
    # Crisp horizontal stone reveal bars across the 5x6 facade
    for r in range(rows + 1):
        ry = grid_y0 + r * cell_h
        g.box("steel", x0 + 0.05, x1 - 0.05, ry - 0.04, ry + 0.04, zf1 + 0.04, zf1 + 0.10)
    # Back/north elevation slotted facade
    add_slotted_facade_z(g, x0, x1, y0, h, z0, -1, n_bays=4, square_top_y=14.8)
    g.box("base", x0 + 0.35, x1 - 0.35, h - 0.25, h + 0.06, z0 + 0.35, z1 - 0.35)
    g.box("steel", x0 - 0.06, x1 + 0.06, h + 0.08, h + 0.28, z1 - 0.45, z1 + 0.12)

    # 2. East flanking teal glass louver tower
    tx0, tx1, tz0, tz1, th = 22.8, 26.4, -18.0, 10.2, 20.2
    g.box("interiorDark", tx0 + 0.25, tx1 - 0.25, y0, th - 0.5, tz0 + 0.5, tz1 - 0.65)
    g.box("glass", tx0 + 0.08, tx1 - 0.08, y0, th - 0.4, tz1 - 0.22, tz1 - 0.06)
    g.box("glass", tx1 - 0.20, tx1 - 0.06, y0, th - 0.4, tz0 + 0.5, tz1 - 0.14)
    g.box("library", tx0, tx1, y0, th, tz0, tz1 - 1.4)
    for mx in (tx0 + 0.06, (tx0 + tx1) * 0.5, tx1 - 0.06):
        g.box("glassFrame", mx - 0.08, mx + 0.08, y0, th - 0.35, tz1 - 0.04, tz1 + 0.10)
    ly = 2.0
    while ly < th - 0.8:
        g.box("steel", tx0 - 0.04, tx1 + 0.08, ly, ly + 0.14, tz1 + 0.14, tz1 + 0.44)
        g.box("steel", tx1 + 0.08, tx1 + 0.34, ly, ly + 0.14, tz0 + 6.0, tz1 + 0.40)
        ly += 1.25
    g.box("steel", tx0 - 0.12, tx1 + 0.12, th + 0.06, th + 0.32, tz0, tz1 + 0.42)

    # 3. Far-east stepped wing facing Xiukanyong lake
    ex0, ex1, ez0, ez1, eh = 26.4, 34.0, -22.0, 6.5, 18.2
    g.box("library", ex0 + 0.4, ex1 - 0.85, y0, eh - 0.25, ez0 + 0.9, ez1 - 0.9)
    add_slotted_facade_x(g, ez0 + 0.70, ez1 - 0.70, y0, eh, ex1, +1, n_bays=5)
    add_slotted_facade_z(g, ex0, ex1, y0, eh, ez1, +1, n_bays=3, square_top_y=13.2)
    add_slotted_facade_z(g, ex0, ex1, y0, eh, ez0, -1, n_bays=3, square_top_y=13.2)
    g.box("base", ex0 + 0.35, ex1 - 0.35, eh - 0.25, eh + 0.06, ez0 + 0.35, ez1 - 0.35)


def build_twin_roof_pergolas(g: GeometryBuckets):
    """Twin lightweight cantilevered white steel lattice pergolas extending toward center from left & right wings,
    leaving a wide OPEN SKY GAP across x in [-5.0, +9.0] (NO central closed pavilion!)."""
    y_beam0 = 23.85
    y_beam1 = 24.45
    y_rib0 = 24.52
    y_rib1 = MAX_H  # exact 25.00 m

    def add_pergola(x0, x1, z0, z1, post_y0):
        # Support columns planted strictly on the wing roofs (cantilevered end floats lightly toward center!)
        inward = (x1 > -5.5 and x0 < -5.5)  # left pergola cantilevers right (+X)
        if inward:
            post_xs = (x0 + 1.2, x0 + 6.0, x0 + 10.6)
        else:
            post_xs = (x1 - 1.2, x1 - 6.0, x1 - 10.6)
        post_zs = (z0 + 1.5, (z0 + z1) * 0.5, z1 - 1.5)
        for px in post_xs:
            for pz in post_zs:
                g.box("steel", px - 0.22, px + 0.22, post_y0, y_beam0 - 0.06, pz - 0.22, pz + 0.22)

        # Slender longitudinal main beams along Z
        for bx in (x0 + 0.35, (x0 + x1) * 0.5, x1 - 0.35):
            g.box("steel", bx - 0.22, bx + 0.22, y_beam0, y_beam1, z0, z1)

        # Closely spaced transverse lattice rafters along X (cast crisp light shadows)
        n_ribs = 14
        for i in range(n_ribs):
            rz = z0 + 0.25 + i * ((z1 - z0 - 0.50) / (n_ribs - 1))
            g.box("steel", x0, x1, y_rib0, y_rib1, rz - 0.14, rz + 0.14)

        # Thin front & back tie-bars
        g.box("steel", x0, x1, y_rib0, y_rib1, z1 - 0.16, z1 + 0.06)
        g.box("steel", x0, x1, y_rib0, y_rib1, z0 - 0.06, z0 + 0.16)

    # Left pergola over inner-left wing, cantilevering east to x = -5.0
    add_pergola(-20.5, -5.0, -14.0, 12.5, post_y0=19.72)
    # Right pergola over 5x6 east wing, cantilevering west to x = +9.0
    add_pergola(9.0, 24.0, -14.0, 11.5, post_y0=20.52)
    # OPEN SKY GAP: x in [-5.0, +9.0] is completely unobstructed!


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    col = bpy.data.collections.new("Library")
    bpy.context.scene.collection.children.link(col)

    root = bpy.data.objects.new("Library_Root", None)
    root.empty_display_type = "PLAIN_AXES"
    col.objects.link(root)

    g = GeometryBuckets()
    build_plaza_and_base(g)
    build_west_wing(g)
    build_central_entrance(g)
    build_east_wing(g)
    build_twin_roof_pergolas(g)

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
