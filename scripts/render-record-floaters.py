"""Render the floaters behind the connection record card (오늘 함께한 통화의 기념 카드): a small set of glass pieces in
the brand colours, each on a transparent background.

Writes, into the output folder (default src/assets/records/floaters next to this script, or $RECORD_FLOATERS_OUT):
  capsule-closed-a.webp / @256   closed glass capsule, frosted white half + violet half (1:1, seam in the middle),
                                 a soft light inside; tilted to the upper right
  capsule-closed-b.webp / @256   the same capsule turned toward the viewer, the seam reads as an ellipse; its frosted
                                 half dimmed to the brightness of A
  capsule-open.webp / @256       the capsule opened wide: the upper half lifted and tipped back, light filling the gap
                                 and a few motes of light drifting out
  heart.webp / @256              glossy lavender glass heart with bright rims
  hearts.webp / @256             three small glass hearts in a bunch (level up)
  headset.webp / @256            over-ear glass headset, frosted ear cushions (the call)
  laptop.webp / @256             small glass laptop, three-quarter view, lid up, keys, a soft violet screen
  hourglass.webp / @256          glass hourglass between violet caps, glowing sand (the time together)
  moon.webp / @256               plump glass crescent with one small sparkle (a night together)
  sparkle.webp / @256            four-point sparkle, white to lavender light
  sparkle-eight.webp / @256      eight-point sparkle, four long and four short points
  sparkle-six.webp / @256        six even short points, a small twinkle
  orb.webp                       a small blurred glass bead for depth (256 only)
Every image is trimmed to its content (plus its glow) and scaled so the long side is 512 (or 256).

Run it either way:
  /Applications/Blender.app/Contents/MacOS/Blender -b -P scripts/render-record-floaters.py [-- <output folder>]
  (in a running Blender) exec(compile(open(p).read(), p, 'exec'), {'__file__': p, '__name__': '__main__'})
$RECORD_FLOATERS_SAMPLES sets Cycles samples (default 384; 32 for a quick look), $RECORD_FLOATERS_ONLY a comma list
of names (e.g. heart,orb) to render only those. Raw 16-bit renders go to $RECORD_FLOATERS_RAW (default
<system temp>/record-floaters-raw), never into the repository.

Never runs in the application. Colours: BRAND_CAPSULE_COLORS (src/shared/three/capsule-shape.ts) and the violet
palette in docs/DESIGN_TOKENS.json. No gold (design rule). The capsule keeps CAPSULE_ASPECT (159.9 / 364.04) but,
unlike the logo, its two halves are equal here (seam in the middle), as decided 2026-11-29.
"""
import math
import os
import sys
import tempfile

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Vector

PREFIX = 'RF '
SCENE = 'RecordFloaters'
RENDER_PX = 1200

CAPSULE_ASPECT = 159.9 / 364.04
CAPSULE_LENGTH = 2.0
CAPSULE_RADIUS = CAPSULE_LENGTH * CAPSULE_ASPECT / 2
SHELL = 0.035


def hex_rgb(value):
    """CSS hex to linear RGB (Blender colour inputs are scene-linear)."""
    value = value.lstrip('#')
    srgb = [int(value[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb)


# Brand colours only: BRAND_CAPSULE_COLORS and the token violets.
LIGHT_HALF = hex_rgb('#EEE9FF')   # BRAND_CAPSULE_COLORS.lightHalf
TINT_HALF = hex_rgb('#C4B0FF')    # BRAND_CAPSULE_COLORS.tintHalf
GLOW = hex_rgb('#B9A3FB')         # BRAND_CAPSULE_COLORS.glow
VIOLET_400 = hex_rgb('#AC95F8')
VIOLET_300 = hex_rgb('#C4B9F3')
VIOLET_950 = hex_rgb('#241C3E')
WHITE = (1.0, 1.0, 1.0)


# ── Scene ──

def fresh_scene():
    old = bpy.data.scenes.get(SCENE)
    if old:
        for obj in list(old.collection.all_objects):
            bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.scenes.remove(old)
    purge()
    scene = bpy.data.scenes.new(SCENE)
    if bpy.context.window:
        bpy.context.window.scene = scene
    return scene


def purge():
    for block in (bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras, bpy.data.worlds,
                  bpy.data.metaballs, bpy.data.curves):
        for item in list(block):
            if item.name.startswith(PREFIX) and item.users == 0:
                block.remove(item)


def clear(scene):
    for obj in list(scene.collection.all_objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    purge()


def link(scene, name, data):
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    return obj


# ── Materials ──

def principled(name, color, roughness=0.3, transmission=0.0, ior=1.45, coat=0.0, coat_roughness=0.04,
               emission=None, strength=0.0, alpha=1.0, specular_tint=None):
    mat = bpy.data.materials.new(PREFIX + name)
    mat.use_nodes = True
    node = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    node.inputs['Base Color'].default_value = (*color, 1)
    node.inputs['Roughness'].default_value = roughness
    node.inputs['Transmission Weight'].default_value = transmission
    node.inputs['IOR'].default_value = ior
    node.inputs['Coat Weight'].default_value = coat
    node.inputs['Coat Roughness'].default_value = coat_roughness
    node.inputs['Alpha'].default_value = alpha
    if specular_tint:
        node.inputs['Specular Tint'].default_value = (*specular_tint, 1)
    if emission:
        node.inputs['Emission Color'].default_value = (*emission, 1)
        node.inputs['Emission Strength'].default_value = strength
    return mat


def volume_glow(name, color, strength, falloff=2.2):
    """A sphere of light with no surface: emission that fades from the centre to nothing at the sphere's edge, so the
    light inside the glass has no hard outline."""
    mat = bpy.data.materials.new(PREFIX + name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    for node in list(nodes):
        nodes.remove(node)
    out = nodes.new('ShaderNodeOutputMaterial')
    transparent = nodes.new('ShaderNodeBsdfTransparent')
    coords = nodes.new('ShaderNodeTexCoord')
    length = nodes.new('ShaderNodeVectorMath')
    length.operation = 'LENGTH'
    fade = nodes.new('ShaderNodeMapRange')
    fade.inputs['From Min'].default_value = 0.0
    fade.inputs['From Max'].default_value = 1.0
    fade.inputs['To Min'].default_value = 1.0
    fade.inputs['To Max'].default_value = 0.0
    curve = nodes.new('ShaderNodeMath')
    curve.operation = 'POWER'
    curve.inputs[1].default_value = falloff
    scale = nodes.new('ShaderNodeMath')
    scale.operation = 'MULTIPLY'
    scale.inputs[1].default_value = strength
    emit = nodes.new('ShaderNodeEmission')
    emit.inputs['Color'].default_value = (*color, 1)
    links.new(coords.outputs['Object'], length.inputs[0])
    links.new(length.outputs['Value'], fade.inputs['Value'])
    links.new(fade.outputs['Result'], curve.inputs[0])
    links.new(curve.outputs['Value'], scale.inputs[0])
    links.new(scale.outputs['Value'], emit.inputs['Strength'])
    links.new(transparent.outputs['BSDF'], out.inputs['Surface'])
    links.new(emit.outputs['Emission'], out.inputs['Volume'])
    return mat


def glow_ball(scene, name, radius, color, strength, falloff=2.2):
    """A unit sphere of volume light scaled to `radius` (the falloff runs over object space 0…1)."""
    obj = link(scene, name, sphere_mesh(name.lower(), 1.0, 48, 24))
    obj.data.materials.append(volume_glow(name.lower(), color, strength, falloff))
    obj.scale = (radius, radius, radius)
    obj.visible_shadow = False
    return obj


def glow_sprite(scene, name, radius, color, strength, opacity=0.85, power=2.0):
    """A soft ball of light that shows on the transparent film: emission mixed with transparency, densest where the
    surface faces the camera and fading to nothing at the outline. (Volume light outside the glass has no alpha, so
    on a transparent background it would vanish.)"""
    mat = bpy.data.materials.new(PREFIX + name.lower())
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    for node in list(nodes):
        nodes.remove(node)
    out = nodes.new('ShaderNodeOutputMaterial')
    weight = nodes.new('ShaderNodeLayerWeight')
    weight.inputs['Blend'].default_value = 0.5
    invert = nodes.new('ShaderNodeMath')
    invert.operation = 'SUBTRACT'
    invert.inputs[0].default_value = 1.0
    curve = nodes.new('ShaderNodeMath')
    curve.operation = 'POWER'
    curve.inputs[1].default_value = power
    scale = nodes.new('ShaderNodeMath')
    scale.operation = 'MULTIPLY'
    scale.inputs[1].default_value = opacity
    transparent = nodes.new('ShaderNodeBsdfTransparent')
    emit = nodes.new('ShaderNodeEmission')
    emit.inputs['Color'].default_value = (*color, 1)
    emit.inputs['Strength'].default_value = strength
    mix = nodes.new('ShaderNodeMixShader')
    links.new(weight.outputs['Facing'], invert.inputs[1])
    links.new(invert.outputs['Value'], curve.inputs[0])
    links.new(curve.outputs['Value'], scale.inputs[0])
    links.new(scale.outputs['Value'], mix.inputs['Fac'])
    links.new(transparent.outputs['BSDF'], mix.inputs[1])
    links.new(emit.outputs['Emission'], mix.inputs[2])
    links.new(mix.outputs['Shader'], out.inputs['Surface'])
    obj = link(scene, name, sphere_mesh(name.lower(), 1.0, 48, 24))
    obj.data.materials.append(mat)
    obj.scale = (radius, radius, radius)
    obj.visible_shadow = False
    obj.visible_diffuse = False
    obj.visible_glossy = False
    obj.visible_transmission = False
    return obj


def fresnel_glow(mat, color, strength, power=2.5):
    """Add a soft emissive rim (facing ratio) to a principled material: the bright glass edges, readable on the dark
    card without a light behind every piece."""
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    weight = nodes.new('ShaderNodeLayerWeight')
    weight.inputs['Blend'].default_value = 0.35
    curve = nodes.new('ShaderNodeMath')
    curve.operation = 'POWER'
    curve.inputs[1].default_value = power
    scale = nodes.new('ShaderNodeMath')
    scale.operation = 'MULTIPLY'
    scale.inputs[1].default_value = strength
    links.new(weight.outputs['Facing'], curve.inputs[0])
    links.new(curve.outputs['Value'], scale.inputs[0])
    bsdf.inputs['Emission Color'].default_value = (*color, 1)
    links.new(scale.outputs['Value'], bsdf.inputs['Emission Strength'])
    return mat


# ── Geometry ──

def to_mesh(bm, name):
    mesh = bpy.data.meshes.new(PREFIX + name)
    bm.to_mesh(mesh)
    bm.free()
    for poly in mesh.polygons:
        poly.use_smooth = True
    return mesh


def lathe(bm, profile, segments=128, closed=False):
    """Revolve a (radius, z) profile around Z. Points with radius 0 become poles. `closed` joins last to first."""
    rings = []
    for r, z in profile:
        if r < 1e-6:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(a), r * math.sin(a), z))
                          for a in (2 * math.pi * i / segments for i in range(segments))])
    pairs = list(zip(rings, rings[1:]))
    if closed:
        pairs.append((rings[-1], rings[0]))
    for a, b in pairs:
        if len(a) == 1 and len(b) == 1:
            continue
        if len(a) == 1:
            for i in range(segments):
                bm.faces.new((a[0], b[i], b[(i + 1) % segments]))
        elif len(b) == 1:
            for i in range(segments):
                bm.faces.new((a[i], b[0], a[(i + 1) % segments]))
        else:
            for i in range(segments):
                bm.faces.new((a[i], b[i], b[(i + 1) % segments], a[(i + 1) % segments]))


def capsule_radius_at(z, radius=CAPSULE_RADIUS, half=CAPSULE_LENGTH / 2):
    straight = half - radius
    beyond = abs(z) - straight
    return radius if beyond <= 0 else math.sqrt(max(0.0, radius * radius - beyond * beyond))


def capsule_samples(z_from, z_to, radius=CAPSULE_RADIUS, half=CAPSULE_LENGTH / 2):
    straight = half - radius
    zs = {z_from, z_to}
    for step in range(25):
        angle = step / 24 * math.pi / 2
        zs.add(straight + radius * math.sin(angle))
        zs.add(-straight - radius * math.sin(angle))
    for step in range(1, 12):
        zs.add(-straight + 2 * straight * step / 12)
    return sorted(z for z in zs if z_from - 1e-9 <= z <= z_to + 1e-9)


def capsule_half_mesh(name, upper):
    """One hollow half of the capsule: an outer shell, a thin lip at the seam (z = 0), an inner shell. `upper` is the
    +Z half. The tip pole sits at the far end."""
    half = CAPSULE_LENGTH / 2
    inner_half, inner_radius = half - SHELL, CAPSULE_RADIUS - SHELL
    if upper:
        outer = [(capsule_radius_at(z), z) for z in reversed(capsule_samples(0.0, half))]
        inner = [(capsule_radius_at(z, inner_radius, inner_half), z) for z in capsule_samples(0.0, inner_half)]
    else:
        outer = [(capsule_radius_at(z), z) for z in capsule_samples(-half, 0.0)]
        inner = [(capsule_radius_at(z, inner_radius, inner_half), z)
                 for z in reversed(capsule_samples(-inner_half, 0.0))]
    outer[0] = (0.0, outer[0][1])
    inner[-1] = (0.0, inner[-1][1])
    # The lip: a rounded rim between the outer and the inner shell at the seam.
    seam_z = 0.0
    lip = []
    for step in range(1, 8):
        a = math.pi * step / 8
        r = CAPSULE_RADIUS - SHELL / 2 + (SHELL / 2) * math.cos(a)
        lip.append((r, seam_z + (SHELL * 0.25) * math.sin(a) * (-1 if upper else 1)))
    profile = outer + lip + inner
    bm = bmesh.new()
    lathe(bm, profile)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return to_mesh(bm, name)


def sphere_mesh(name, radius, u=96, v=48):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=radius)
    return to_mesh(bm, name)


def heart_field(x, y, z):
    """Taubin's heart: negative inside. x across, y depth, z up."""
    return (x * x + 2.25 * y * y + z * z - 1) ** 3 - x * x * z ** 3 - 0.1125 * y * y * z ** 3


def heart_mesh(name, u=192, v=128, depth=1.0):
    """The heart surface by casting rays out of a point inside it and finding where each leaves (first crossing)."""
    centre = Vector((0, 0, 0.15))

    def exit_point(d):
        lo, hi, t = 0.0, None, 0.0
        while t < 2.5:
            t += 0.01
            p = centre + d * t
            if heart_field(p.x, p.y / depth, p.z) > 0:
                hi = t
                break
            lo = t
        for _ in range(30):
            mid = (lo + hi) / 2
            p = centre + d * mid
            if heart_field(p.x, p.y / depth, p.z) > 0:
                hi = mid
            else:
                lo = mid
        return centre + d * ((lo + hi) / 2)

    bm = bmesh.new()
    rings = []
    for j in range(1, v):
        theta = math.pi * j / v
        ring = []
        for i in range(u):
            phi = 2 * math.pi * i / u
            d = Vector((math.sin(theta) * math.cos(phi), math.sin(theta) * math.sin(phi), math.cos(theta)))
            ring.append(bm.verts.new(exit_point(d)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(u):
            bm.faces.new((a[i], b[i], b[(i + 1) % u], a[(i + 1) % u]))
    # Close the two poles on the surface itself: straight up into the cleft, straight down to the tip.
    for ring, sign in ((rings[0], 1), (rings[-1], -1)):
        pv = bm.verts.new(exit_point(Vector((0, 0, sign))))
        for i in range(u):
            if sign > 0:
                bm.faces.new((pv, ring[(i + 1) % u], ring[i]))
            else:
                bm.faces.new((pv, ring[i], ring[(i + 1) % u]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return to_mesh(bm, name)


def sparkle_mesh(name, tall=1.0, wide=0.66, power=3.8, bulge=0.14, steps=512):
    """A four-point sparkle (✦): an astroid-like outline (concave sides, sharp points, the vertical pair longer) and a
    low four-sided dome on both faces so the facets catch the light."""
    bm = bmesh.new()
    outline = []
    for i in range(steps):
        t = 2 * math.pi * i / steps
        c, s = math.cos(t), math.sin(t)
        x = wide * math.copysign(abs(c) ** power, c)
        z = tall * math.copysign(abs(s) ** power, s)
        outline.append(bm.verts.new((x, 0, z)))
    front = bm.verts.new((0, -bulge, 0))
    back = bm.verts.new((0, bulge, 0))
    for i in range(steps):
        a, b = outline[i], outline[(i + 1) % steps]
        bm.faces.new((front, a, b))
        bm.faces.new((back, b, a))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = to_mesh(bm, name)
    for poly in mesh.polygons:
        poly.use_smooth = False
    return mesh


def star_mesh(name, tips, valley=0.12, sharpness=3.2, bulge=0.12, steps=720):
    """An n-point sparkle: `tips` are the point lengths going round from the top (e.g. long and short in turn), the
    sides between them concave (r = valley + (tip - valley) * u^sharpness, u = 1 at a point, 0 half way), and a low
    dome on both faces so the facets catch the light."""
    n = len(tips)
    bm = bmesh.new()
    outline = []
    for i in range(steps):
        t = i / steps * n
        k = int(t) % n
        f = t - int(t)
        u = abs(2 * f - 1)
        tip = tips[k] if f < 0.5 else tips[(k + 1) % n]
        r = valley + (tip - valley) * u ** sharpness
        a = math.pi / 2 - 2 * math.pi * i / steps
        outline.append(bm.verts.new((r * math.cos(a), 0, r * math.sin(a))))
    front = bm.verts.new((0, -bulge, 0))
    back = bm.verts.new((0, bulge, 0))
    for i in range(steps):
        a, b = outline[i], outline[(i + 1) % steps]
        bm.faces.new((front, a, b))
        bm.faces.new((back, b, a))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = to_mesh(bm, name)
    for poly in mesh.polygons:
        poly.use_smooth = False
    return mesh


def metaballs(scene, name, elements, resolution=0.02, threshold=0.6):
    """One metaball object from (kind, location, radius, size) elements: soft, inflated shapes (the bubble, the moon)
    whose parts melt into each other."""
    data = bpy.data.metaballs.new(PREFIX + name.lower())
    data.render_resolution = resolution
    data.resolution = resolution * 2
    data.threshold = threshold
    for kind, location, radius, size in elements:
        element = data.elements.new(type=kind)
        element.co = location
        element.radius = radius
        if size:
            element.size_x, element.size_y, element.size_z = size
    return link(scene, name, data)


def sweep_mesh(name, path, across, through, segments=48):
    """A tube along `path` (points) whose cross-section is an ellipse: `across` wide along the path's side axis (+Y
    here) and `through` thick along its normal. The ends are closed with a pole."""
    bm = bmesh.new()
    rings = []
    for i, p in enumerate(path):
        prev_p, next_p = path[max(i - 1, 0)], path[min(i + 1, len(path) - 1)]
        tangent = (next_p - prev_p).normalized()
        side = Vector((0, 1, 0))
        normal = side.cross(tangent).normalized()
        rings.append([bm.verts.new(p + normal * (through * math.cos(f)) + side * (across * math.sin(f)))
                      for f in (2 * math.pi * k / segments for k in range(segments))])
    for a, b in zip(rings, rings[1:]):
        for k in range(segments):
            bm.faces.new((a[k], a[(k + 1) % segments], b[(k + 1) % segments], b[k]))
    for ring, p, sign in ((rings[0], path[0], -1), (rings[-1], path[-1], 1)):
        pole = bm.verts.new(p)
        for k in range(segments):
            face = (ring[k], ring[(k + 1) % segments], pole)
            bm.faces.new(face if sign > 0 else face[::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return to_mesh(bm, name)


def torus_mesh(name, major, minor, segments=96, sides=32):
    """A ring around Z (the ear cushions)."""
    profile = [(major + minor * math.cos(a), minor * math.sin(a))
               for a in (2 * math.pi * k / sides for k in range(sides))]
    bm = bmesh.new()
    lathe(bm, profile, segments=segments, closed=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return to_mesh(bm, name)


def rounded_box(scene, name, size, radius, segments=5):
    """A box with rounded edges (bevel modifier), its origin at the centre."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    obj = link(scene, name, to_mesh(bm, name.lower()))
    bevel = obj.modifiers.new('Round', 'BEVEL')
    bevel.width = radius
    bevel.segments = segments
    bevel.limit_method = 'NONE'
    return obj


def hourglass_radius(z, inner=False):
    """The hourglass glass: two round bulbs, a narrow neck at z = 0, ends at z = ±1 under the caps."""
    s = min(abs(z), 1.0)
    r = 0.08 + 0.58 * math.sin(math.pi * 0.78 * s) ** 0.85
    return max(0.035, r - 0.03) if inner else r


def hourglass_glass_mesh(name):
    zs = [-1 + 2 * i / 160 for i in range(161)]
    outer = [(hourglass_radius(z), z) for z in zs]
    inner = [(hourglass_radius(z, True), z) for z in reversed(zs)]
    bm = bmesh.new()
    lathe(bm, outer + inner, segments=96, closed=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return to_mesh(bm, name)


def sand_mesh(name, upper):
    """The sand: in the lower bulb a pile with a little cone where the stream lands, in the upper bulb what is left,
    with a funnel dip in its surface."""
    shrink = 0.012
    if upper:
        zs = [0.03 + (0.42 - 0.03) * i / 40 for i in range(41)]
        profile = [(0.0, 0.03)] + [(hourglass_radius(z, True) - shrink, z) for z in zs] + [(0.0, 0.30)]
    else:
        zs = [-0.97 + (0.97 - 0.60) * i / 40 for i in range(41)]
        profile = [(0.0, -0.97)] + [(hourglass_radius(z, True) - shrink, z) for z in zs]
        top_r = profile[-1][0]
        profile += [(top_r * (1 - i / 10), -0.60 + 0.20 * (i / 10) ** 1.4) for i in range(1, 10)] + [(0.0, -0.40)]
    bm = bmesh.new()
    lathe(bm, profile, segments=96)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return to_mesh(bm, name)


def disc_mesh(name, radius, height):
    """A short rounded cylinder (the hourglass caps)."""
    rounding = height * 0.45
    profile = [(0.0, -height / 2)]
    for step in range(9):
        a = math.pi / 2 * step / 8
        profile.append((radius - rounding + rounding * math.sin(a), -height / 2 + rounding - rounding * math.cos(a)))
    for step in range(9):
        a = math.pi / 2 * step / 8
        profile.append((radius - rounding + rounding * math.cos(a), height / 2 - rounding + rounding * math.sin(a)))
    profile.append((0.0, height / 2))
    bm = bmesh.new()
    lathe(bm, profile, segments=96)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return to_mesh(bm, name)


# ── Light ──

def world(scene, top=VIOLET_300, bottom=VIOLET_950, strength=1.0):
    """A soft vertical gradient: light lavender above, the card's dark violet below — what the glass reflects."""
    w = bpy.data.worlds.new(PREFIX + 'world')
    w.use_nodes = True
    nodes, links = w.node_tree.nodes, w.node_tree.links
    background = next(n for n in nodes if n.type == 'BACKGROUND')
    coords = nodes.new('ShaderNodeTexCoord')
    split = nodes.new('ShaderNodeSeparateXYZ')
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.35
    ramp.color_ramp.elements[0].color = (*bottom, 1)
    ramp.color_ramp.elements[1].position = 0.85
    ramp.color_ramp.elements[1].color = (*top, 1)
    remap = nodes.new('ShaderNodeMapRange')
    remap.inputs['From Min'].default_value = -1
    remap.inputs['From Max'].default_value = 1
    links.new(coords.outputs['Generated'], split.inputs['Vector'])
    links.new(split.outputs['Z'], remap.inputs['Value'])
    links.new(remap.outputs['Result'], ramp.inputs['Fac'])
    links.new(ramp.outputs['Color'], background.inputs['Color'])
    background.inputs['Strength'].default_value = strength
    scene.world = w


def area(scene, name, location, energy, size, color=WHITE, target=(0, 0, 0), shape='RECTANGLE', size_y=None):
    light = bpy.data.lights.new(PREFIX + name, 'AREA')
    light.energy = energy
    light.shape = shape
    light.size = size
    if size_y:
        light.size_y = size_y
    light.color = color
    obj = link(scene, name, light)
    obj.location = location
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()
    return obj


def point(scene, name, location, energy, color, radius=0.1):
    light = bpy.data.lights.new(PREFIX + name, 'POINT')
    light.energy = energy
    light.color = color
    light.shadow_soft_size = radius
    obj = link(scene, name, light)
    obj.location = location
    return obj


def studio(scene, key=900, rim=700):
    """Key softbox upper left (the long highlight on the glass), a lavender rim from behind right (the bright edge
    against the dark card), a weak fill from below."""
    world(scene)
    area(scene, 'Key', (-3.2, -4.2, 3.6), key, 2.0, WHITE, shape='ELLIPSE', size_y=3.6)
    area(scene, 'Rim', (3.4, 3.0, 1.6), rim, 2.5, VIOLET_300)
    area(scene, 'Fill', (1.5, -4.0, -3.5), key * 0.12, 4.0, VIOLET_400)


def camera(scene, distance=8.5, lens=85):
    data = bpy.data.cameras.new(PREFIX + 'camera')
    data.lens = lens
    data.clip_start = 0.1
    data.clip_end = 100
    cam = link(scene, 'Camera', data)
    cam.location = (0, -distance, 0)
    cam.rotation_euler = Euler((math.radians(90), 0, 0))
    scene.camera = cam
    return cam


def setup_render(scene, samples):
    try:
        scene.render.engine = 'CYCLES'
    except TypeError as error:
        raise SystemExit(f'Cycles is needed: {error}')
    scene.render.resolution_x = RENDER_PX
    scene.render.resolution_y = RENDER_PX
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.cycles.film_transparent_glass = False
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 16
    scene.cycles.transmission_bounces = 16
    scene.cycles.glossy_bounces = 8
    scene.cycles.transparent_max_bounces = 16
    scene.cycles.caustics_reflective = False
    scene.cycles.caustics_refractive = False
    scene.cycles.blur_glossy = 1.0
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
    scene.view_settings.exposure = 0
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for kind in ('METAL', 'OPTIX', 'CUDA', 'HIP', 'ONEAPI'):
            try:
                prefs.compute_device_type = kind
            except TypeError:
                continue
            prefs.get_devices()
            gpus = [d for d in prefs.devices if d.type != 'CPU']
            if gpus:
                for device in prefs.devices:
                    device.use = True
                scene.cycles.device = 'GPU'
                break
    except (KeyError, AttributeError):
        pass
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.color_depth = '16'


# ── The pieces ──

def capsule_materials(frost=0.0):
    """`frost` 0…1 dims the frosted half: a lavender-leaning, clearer glass with a weaker rim, so a half that faces the
    key light reads as glass instead of a white lump."""
    light = tuple(a + (b - a) * 0.4 * frost for a, b in zip(LIGHT_HALF, VIOLET_300))
    frosted = principled('frosted half', light, roughness=0.5 - 0.24 * frost, transmission=0.82 + 0.14 * frost,
                         ior=1.45, coat=1.0, coat_roughness=0.03)
    fresnel_glow(frosted, LIGHT_HALF, 0.55 - 0.3 * frost)
    tinted = principled('violet half', VIOLET_400, roughness=0.18, transmission=1.0, ior=1.45, coat=1.0,
                        coat_roughness=0.03)
    fresnel_glow(tinted, TINT_HALF, 0.6)
    return frosted, tinted


# Light motes drifting out of the opened capsule (x, z in the root's frame, radius, strength).
MOTES = ((-0.62, 0.42, 0.060, 10), (-0.40, 0.80, 0.050, 9), (-0.82, 0.86, 0.036, 8), (-0.18, 1.02, 0.032, 7))


def capsule(scene, rotation, open_amount=0.0, glow=1.0, frost=0.0):
    """The closed (or opened) capsule around the origin. The lower half is frosted white, the upper half violet."""
    frosted, tinted = capsule_materials(frost)
    root = link(scene, 'Capsule', None)
    lower = link(scene, 'Lower', capsule_half_mesh('lower half', upper=False))
    lower.data.materials.append(frosted)
    upper = link(scene, 'Upper', capsule_half_mesh('upper half', upper=True))
    upper.data.materials.append(tinted)
    lower.parent = root
    upper.parent = root
    # A hair of a gap at the seam: reads as the thin seam line, and keeps the two glass volumes apart.
    lower.location.z = -0.012
    upper.location.z = 0.012
    # The light inside: a small bright core and a wider soft one.
    core = glow_ball(scene, 'Core', 0.16, WHITE, 60 * glow, 3.0)
    halo = glow_ball(scene, 'Halo', CAPSULE_RADIUS * 0.92, GLOW, 7 * glow, 2.0)
    core.parent = root
    halo.parent = root
    point(scene, 'Inner light', (0, 0, 0), 60 * glow, GLOW, 0.1).parent = root
    if open_amount:
        # Lift the upper half well off the seam and tip it back, hinged on one side of the rim, so the opening is
        # unmistakable; a wide flat glow fills the gap and a few motes of light drift out of it.
        hinge = Vector((-CAPSULE_RADIUS, 0, 0))
        tilt = math.radians(42) * open_amount
        lift = (2 * CAPSULE_RADIUS * math.sin(tilt) + 0.12) * open_amount
        upper.location = hinge + Vector((0.0, 0.0, lift)) - Euler((0, tilt, 0)).to_matrix() @ hinge
        upper.rotation_euler = (0, tilt, 0)
        core.location = (0.0, 0, -0.04)
        halo.location = (0.0, 0, 0.0)
        # White only in the gap itself (white at half alpha reads grey on the dark card); lavender light around it.
        gap = glow_sprite(scene, 'Gap glow', 1.0, LIGHT_HALF, 2.5 * glow, opacity=0.95, power=3.0)
        gap.scale = (CAPSULE_RADIUS * 0.95, CAPSULE_RADIUS * 0.95, 0.24)
        gap.location = (-0.06, 0, 0.20)
        gap.rotation_euler = (0, tilt * 0.5, 0)
        gap.parent = root
        wide = glow_sprite(scene, 'Gap haze', 1.0, GLOW, 1.0, opacity=0.5, power=2.2)
        wide.scale = (CAPSULE_RADIUS * 2.0, CAPSULE_RADIUS * 2.0, 0.70)
        wide.location = (-0.20, 0, 0.34)
        wide.rotation_euler = (0, tilt * 0.5, 0)
        wide.parent = root
        point(scene, 'Gap light', (-0.08, 0, 0.26), 60 * glow, GLOW, 0.2).parent = root
        for i, (x, z, r, strength) in enumerate(MOTES):
            mote = glow_sprite(scene, f'Mote {i}', r, LIGHT_HALF, strength / 8, opacity=1.0, power=1.2)
            mote.location = (x, -0.05, z)
            mote.parent = root
    root.rotation_euler = rotation
    return root


def sparkle_material(name, core=9.0, tip=0.9, white_to=0.42):
    """Light itself: hot white in the middle, softer lavender light towards the points (by distance from the
    centre, so it suits any star drawn at unit size)."""
    mat = principled(name, WHITE, roughness=0.2, emission=WHITE, strength=1.0)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    coords = nodes.new('ShaderNodeTexCoord')
    length = nodes.new('ShaderNodeVectorMath')
    length.operation = 'LENGTH'
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.03
    ramp.color_ramp.elements[0].color = (*WHITE, 1)
    ramp.color_ramp.elements[1].position = white_to
    ramp.color_ramp.elements[1].color = (*VIOLET_400, 1)
    links.new(coords.outputs['Object'], length.inputs[0])
    links.new(length.outputs['Value'], ramp.inputs['Fac'])
    links.new(ramp.outputs['Color'], bsdf.inputs['Emission Color'])
    links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    strength = nodes.new('ShaderNodeMapRange')
    strength.inputs['From Min'].default_value = 0.04
    strength.inputs['From Max'].default_value = white_to + 0.03
    strength.inputs['To Min'].default_value = core
    strength.inputs['To Max'].default_value = tip
    links.new(length.outputs['Value'], strength.inputs['Value'])
    links.new(strength.outputs['Result'], bsdf.inputs['Emission Strength'])
    return mat


def build(scene, name):
    clear(scene)
    camera(scene)
    if name == 'capsule-closed-a':
        studio(scene)
        capsule(scene, Euler((math.radians(12), math.radians(38), math.radians(-18))))
    elif name == 'capsule-closed-b':
        # Turned toward the viewer the frosted half faces the key light head on: a weaker key, a dimmer, clearer
        # frosted half and a fainter light inside keep it at capsule A's brightness.
        studio(scene, key=620)
        capsule(scene, Euler((math.radians(-48), math.radians(-24), math.radians(28))), glow=0.16, frost=1.0)
    elif name == 'capsule-open':
        studio(scene)
        capsule(scene, Euler((math.radians(18), math.radians(-34), math.radians(-10))), open_amount=1.0, glow=1.5)
    elif name == 'heart':
        # Its own light: one wide soft key (a broad sheen on the left lobe, no small blobs) and two thin strips for
        # the bright rims. Small round highlights on both lobes read as eyes, so none here.
        world(scene)
        area(scene, 'Key', (-4.5, -3.0, 4.2), 1500, 6.0, WHITE, shape='ELLIPSE', size_y=3.0)
        area(scene, 'Rim', (3.6, 2.6, 1.0), 900, 0.35, VIOLET_300, shape='RECTANGLE', size_y=5.0)
        area(scene, 'Rim left', (-3.8, 2.4, 0.4), 500, 0.35, VIOLET_300, shape='RECTANGLE', size_y=5.0)
        mat = principled('heart', TINT_HALF, roughness=0.06, transmission=1.0, ior=1.45, coat=1.0,
                         coat_roughness=0.02)
        fresnel_glow(mat, VIOLET_300, 0.9, power=3.0)
        heart = link(scene, 'Heart', heart_mesh('heart', depth=0.85))
        heart.data.materials.append(mat)
        # The implicit heart's tip is a true cusp that crumples into ripples: smooth it (and the cleft) a little.
        smooth = heart.modifiers.new('Smooth', 'SMOOTH')
        smooth.factor = 0.8
        smooth.iterations = 12
        heart.scale = (1.05, 1.05, 1.05)
        heart.rotation_euler = Euler((math.radians(4), math.radians(-12), math.radians(-24)))
        inner = glow_ball(scene, 'Heart glow', 0.75, GLOW, 2.2, 1.6)
        inner.location = (0, 0, 0.12)
        inner.parent = heart
    elif name == 'sparkle':
        world(scene, strength=0.6)
        area(scene, 'Key', (-2.5, -4.0, 3.0), 300, 2.0, WHITE)
        sparkle = link(scene, 'Sparkle', sparkle_mesh('sparkle'))
        sparkle.data.materials.append(sparkle_material('sparkle'))
    elif name == 'sparkle-eight':
        # Eight points, the four long ones upright and the four short ones on the diagonals.
        world(scene, strength=0.6)
        area(scene, 'Key', (-2.5, -4.0, 3.0), 300, 2.0, WHITE)
        star = link(scene, 'Sparkle', star_mesh('sparkle eight', (1.0, 0.5) * 4, valley=0.2, sharpness=2.4))
        star.data.materials.append(sparkle_material('sparkle eight'))
    elif name == 'sparkle-six':
        # Six even, short points: a small twinkle, rounder and more lavender than the four-point one.
        world(scene, strength=0.6)
        area(scene, 'Key', (-2.5, -4.0, 3.0), 300, 2.0, WHITE)
        star = link(scene, 'Sparkle', star_mesh('sparkle six', (0.78,) * 6, valley=0.26, sharpness=2.1, bulge=0.1))
        star.data.materials.append(sparkle_material('sparkle six', core=5.0, white_to=0.24))
        star.rotation_euler = Euler((0, math.radians(8), 0))
    elif name == 'headset':
        # Over-ear headset: a violet glass band, lavender glass ear cups, frosted cushions facing in, a soft light in
        # each cup.
        studio(scene)
        band_mat = principled('band', VIOLET_400, roughness=0.16, transmission=1.0, ior=1.45, coat=1.0,
                              coat_roughness=0.03)
        fresnel_glow(band_mat, TINT_HALF, 0.6)
        cup_mat = principled('cup', VIOLET_400, roughness=0.12, transmission=1.0, ior=1.45, coat=1.0,
                             coat_roughness=0.02)
        fresnel_glow(cup_mat, TINT_HALF, 0.7, power=2.6)
        cushion_mat, _ = capsule_materials(frost=0.6)
        root = link(scene, 'Headset', None)
        path = [Vector((1.0 * math.cos(a), 0, 0.12 + 1.0 * math.sin(a)))
                for a in (math.radians(-8 + 196 * i / 120) for i in range(121))]
        band = link(scene, 'Band', sweep_mesh('band', path, 0.15, 0.065))
        band.data.materials.append(band_mat)
        band.parent = root
        for sign in (1, -1):
            cup = link(scene, f'Cup {sign}', disc_mesh(f'cup {sign}', 0.42, 0.30))
            cup.data.materials.append(cup_mat)
            cup.rotation_euler = (0, math.radians(90), 0)
            cup.location = (sign * 1.0, 0, -0.3)
            cup.parent = root
            cushion = link(scene, f'Cushion {sign}', torus_mesh(f'cushion {sign}', 0.29, 0.12))
            cushion.data.materials.append(cushion_mat)
            cushion.rotation_euler = (0, math.radians(90), 0)
            cushion.location = (sign * 0.80, 0, -0.3)
            cushion.parent = root
            glow = glow_ball(scene, f'Cup glow {sign}', 0.36, GLOW, 2.4, 1.8)
            glow.location = (sign * 1.0, 0, -0.3)
            glow.parent = root
        root.rotation_euler = Euler((math.radians(14), math.radians(-6), math.radians(-32)))
    elif name == 'laptop':
        # A small glass laptop seen three-quarters from the side and a little above: a body with real thickness,
        # frosted keys and trackpad, a hinge bar, and the lid stood up past upright with a bezel round a soft violet
        # screen.
        studio(scene, key=800)
        body = principled('laptop body', VIOLET_300, roughness=0.12, transmission=1.0, ior=1.45, coat=1.0,
                          coat_roughness=0.03)
        fresnel_glow(body, TINT_HALF, 0.7, power=2.6)
        keys_mat, _ = capsule_materials(frost=0.5)
        hinge_mat = principled('hinge', VIOLET_400, roughness=0.16, transmission=1.0, ior=1.45, coat=1.0,
                               coat_roughness=0.03)
        fresnel_glow(hinge_mat, TINT_HALF, 0.6)
        bezel_mat = principled('bezel', VIOLET_950, roughness=0.08, coat=1.0, coat_roughness=0.02)
        width, depth, thick = 1.7, 1.15, 0.11
        root = link(scene, 'Laptop', None)
        base = rounded_box(scene, 'Base', (width, depth, thick), 0.045)
        base.data.materials.append(body)
        base.parent = root
        # Keys: a 12 x 4 grid and a space bar, then the trackpad, all frosted glass just proud of the deck.
        bm = bmesh.new()
        top = thick / 2
        cols, rows, pitch_x, pitch_y = 12, 4, 0.112, 0.105
        key_w, key_d, key_h = 0.09, 0.083, 0.024

        def key(cx, cy, w, d):
            made = bmesh.ops.create_cube(bm, size=1.0)
            for v in made['verts']:
                v.co = Vector((cx + v.co.x * w, cy + v.co.y * d, top + key_h / 2 + v.co.z * key_h))

        x0 = -(cols - 1) * pitch_x / 2
        for r in range(rows):
            for c in range(cols):
                key(x0 + c * pitch_x, 0.40 - r * pitch_y, key_w, key_d)
        key(0, 0.40 - rows * pitch_y, pitch_x * 5 + key_w, key_d)
        key(0, -0.36, 0.56, 0.26)   # trackpad
        keys = link(scene, 'Keys', to_mesh(bm, 'keys'))
        bevel = keys.modifiers.new('Round', 'BEVEL')
        bevel.width = 0.008
        bevel.segments = 2
        keys.data.materials.append(keys_mat)
        keys.parent = root
        hinge_bar = link(scene, 'Hinge bar', disc_mesh('hinge bar', 0.05, width * 0.72))
        hinge_bar.data.materials.append(hinge_mat)
        hinge_bar.rotation_euler = (0, math.radians(90), 0)
        hinge_bar.location = (0, depth / 2 - 0.01, top + 0.01)
        hinge_bar.parent = root
        hinge = link(scene, 'Hinge', None)
        hinge.location = (0, depth / 2 - 0.01, top + 0.01)
        hinge.parent = root
        lid = rounded_box(scene, 'Lid', (width, depth - 0.03, 0.06), 0.03)
        lid.data.materials.append(body)
        lid.location = (0, -(depth - 0.03) / 2, 0.035)
        lid.parent = hinge

        def panel(name, w, d, z, mat):
            bm = bmesh.new()
            bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.5)
            for v in bm.verts:
                v.co = Vector((v.co.x * w, v.co.y * d, 0))
            obj = link(scene, name, to_mesh(bm, name.lower()))
            obj.data.materials.append(mat)
            obj.location = (0, -(depth - 0.03) / 2, z)
            obj.rotation_euler = (math.radians(180), 0, 0)
            obj.parent = hinge
            return obj

        screen_mat = principled('screen', VIOLET_950, roughness=0.3, emission=GLOW, strength=0.9)
        nodes, links = screen_mat.node_tree.nodes, screen_mat.node_tree.links
        bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
        coords = nodes.new('ShaderNodeTexCoord')
        length = nodes.new('ShaderNodeVectorMath')
        length.operation = 'LENGTH'
        ramp = nodes.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].position = 0.0
        ramp.color_ramp.elements[0].color = (*TINT_HALF, 1)
        ramp.color_ramp.elements[1].position = 0.85
        ramp.color_ramp.elements[1].color = (*VIOLET_400, 1)
        links.new(coords.outputs['Object'], length.inputs[0])
        links.new(length.outputs['Value'], ramp.inputs['Fac'])
        links.new(ramp.outputs['Color'], bsdf.inputs['Emission Color'])
        panel('Bezel', width - 0.08, depth - 0.11, 0.0035, bezel_mat)
        panel('Screen', width - 0.22, depth - 0.25, 0.0015, screen_mat)
        hinge.rotation_euler = (math.radians(-106), 0, 0)
        root.rotation_euler = Euler((math.radians(24), 0, math.radians(-38)))
        root.location = (0, 0, -0.3)
    elif name == 'hourglass':
        # Clear glass bulbs between two violet glass caps; the sand is light itself.
        studio(scene)
        glass = principled('hourglass glass', TINT_HALF, roughness=0.04, transmission=1.0, ior=1.45, coat=1.0,
                           coat_roughness=0.02)
        fresnel_glow(glass, VIOLET_300, 1.2, power=2.2)
        cap = principled('hourglass cap', VIOLET_400, roughness=0.16, transmission=1.0, ior=1.45, coat=1.0,
                         coat_roughness=0.03)
        fresnel_glow(cap, TINT_HALF, 0.6)
        sand = principled('sand', TINT_HALF, roughness=0.8, emission=GLOW, strength=1.5)
        sand_hot = principled('sand hot', WHITE, roughness=0.8, emission=LIGHT_HALF, strength=4.0)
        root = link(scene, 'Hourglass', None)
        body = link(scene, 'Glass', hourglass_glass_mesh('hourglass glass'))
        body.data.materials.append(glass)
        parts = [body]
        for sign in (1, -1):
            c = link(scene, f'Cap {sign}', disc_mesh(f'cap {sign}', 0.70, 0.20))
            c.data.materials.append(cap)
            c.location = (0, 0, sign * 1.09)
            parts.append(c)
        lower = link(scene, 'Sand low', sand_mesh('sand low', upper=False))
        lower.data.materials.append(sand)
        upper = link(scene, 'Sand high', sand_mesh('sand high', upper=True))
        upper.data.materials.append(sand)
        stream = link(scene, 'Stream', disc_mesh('stream', 0.016, 0.44))
        stream.data.materials.append(sand_hot)
        stream.location = (0, 0, -0.18)
        parts += [lower, upper, stream]
        for part in parts:
            part.parent = root
        glow = glow_ball(scene, 'Sand glow', 0.6, GLOW, 3.0, 1.8)
        glow.location = (0, 0, -0.62)
        glow.parent = root
        # A faint light in the upper bulb too, so its glass reads up to the cap instead of vanishing on the dark card.
        upper_glow = glow_ball(scene, 'Upper glow', 0.5, GLOW, 1.6, 1.6)
        upper_glow.location = (0, 0, 0.62)
        upper_glow.parent = root
        root.scale = (1.18, 1.18, 1.18)
        root.rotation_euler = Euler((math.radians(10), math.radians(-14), math.radians(4)))
    elif name == 'moon':
        # A plump glass crescent (balls along an arc, thickest in the middle) and one small sparkle in its curve.
        studio(scene)
        mat = principled('moon', TINT_HALF, roughness=0.06, transmission=1.0, ior=1.45, coat=1.0,
                         coat_roughness=0.02)
        fresnel_glow(mat, VIOLET_300, 0.9, power=3.0)
        elements = []
        count = 64
        for i in range(count):
            t = i / (count - 1)
            a = math.radians(66 + 228 * t)
            width = 0.15 + 0.30 * math.sin(math.pi * t) ** 1.2
            elements.append(('BALL', (0.95 * math.cos(a) + 0.18 * math.sin(math.pi * t) * math.cos(a), 0,
                                      0.95 * math.sin(a) + 0.18 * math.sin(math.pi * t) * math.sin(a)),
                             width, None))
        moon = metaballs(scene, 'Moon', elements, resolution=0.016, threshold=1.0)
        moon.data.materials.append(mat)
        moon.scale = (1.0, 0.72, 1.0)
        glow = glow_ball(scene, 'Moon glow', 0.7, GLOW, 2.0, 1.6)
        glow.location = (-0.85, 0, 0)
        glow.parent = moon
        star = link(scene, 'Star', sparkle_mesh('moon star'))
        star.data.materials.append(sparkle_material('moon star'))
        star.scale = (0.3, 0.3, 0.3)
        star.location = (0.62, -0.2, 0.42)
        moon.rotation_euler = Euler((0, math.radians(-16), 0))
    elif name == 'hearts':
        # Three small glass hearts in a bunch, three tints of the brand lavender (the level-up accent).
        world(scene)
        area(scene, 'Key', (-4.5, -3.0, 4.2), 1500, 6.0, WHITE, shape='ELLIPSE', size_y=3.0)
        area(scene, 'Rim', (3.6, 2.6, 1.0), 900, 0.35, VIOLET_300, shape='RECTANGLE', size_y=5.0)
        area(scene, 'Rim left', (-3.8, 2.4, 0.4), 500, 0.35, VIOLET_300, shape='RECTANGLE', size_y=5.0)
        mesh = heart_mesh('hearts', u=160, v=96, depth=0.85)
        for i, (tint, scale, location, rotation, glow) in enumerate((
                (TINT_HALF, 0.78, (-0.32, 0.0, -0.18), (4, -10, -20), 2.0),
                (VIOLET_300, 0.52, (0.74, 0.35, 0.52), (2, 14, 22), 1.6),
                (LIGHT_HALF, 0.36, (0.56, -0.3, -0.70), (0, 8, 12), 1.4))):
            mat = principled(f'heart {i}', tint, roughness=0.06, transmission=1.0, ior=1.45, coat=1.0,
                             coat_roughness=0.02)
            fresnel_glow(mat, VIOLET_300, 0.9, power=3.0)
            heart = link(scene, f'Heart {i}', mesh)
            if not mesh.materials:
                mesh.materials.append(mat)
            # One mesh, three tints: each heart carries its own material on the object.
            heart.material_slots[0].link = 'OBJECT'
            heart.material_slots[0].material = mat
            smooth = heart.modifiers.new('Smooth', 'SMOOTH')
            smooth.factor = 0.8
            smooth.iterations = 12
            heart.scale = (scale, scale, scale)
            heart.location = location
            heart.rotation_euler = Euler(tuple(math.radians(v) for v in rotation))
            inner = glow_ball(scene, f'Heart glow {i}', 0.75, GLOW, glow, 1.6)
            inner.location = (0, 0, 0.12)
            inner.parent = heart
    elif name == 'orb':
        studio(scene, key=900, rim=900)
        mat = principled('orb', VIOLET_300, roughness=0.05, transmission=1.0, ior=1.45, coat=1.0)
        fresnel_glow(mat, VIOLET_300, 1.1, power=2.0)
        orb = link(scene, 'Orb', sphere_mesh('orb', 0.9))
        orb.data.materials.append(mat)
        glow_ball(scene, 'Orb glow', 0.8, GLOW, 3.0, 1.6)


# name: (sizes, bloom strength, blur sigma as a fraction of the content's long side, padding)
ASSETS = {
    'capsule-closed-a': ((512, 256), 1.0, 0.0, 0.05),
    'capsule-closed-b': ((512, 256), 1.0, 0.0, 0.05),
    'capsule-open': ((512, 256), 1.4, 0.0, 0.06),
    'heart': ((512, 256), 0.9, 0.0, 0.05),
    'sparkle': ((512, 256), 1.8, 0.0, 0.10),
    'orb': ((256,), 0.6, 0.035, 0.14),
    'headset': ((512, 256), 0.9, 0.0, 0.05),
    'laptop': ((512, 256), 1.0, 0.0, 0.05),
    'hourglass': ((512, 256), 1.1, 0.0, 0.05),
    'moon': ((512, 256), 0.9, 0.0, 0.05),
    'hearts': ((512, 256), 0.9, 0.0, 0.05),
    'sparkle-eight': ((512, 256), 1.8, 0.0, 0.10),
    'sparkle-six': ((512, 256), 1.8, 0.0, 0.10),
}


# ── Post: glow, optional blur, trim, scale, WebP ──

def box_blur(channel, radius, axis):
    if radius < 1:
        return channel
    pad = [(0, 0)] * channel.ndim
    pad[axis] = (radius + 1, radius)
    padded = np.pad(channel, pad, mode='constant')
    total = np.cumsum(padded, axis=axis)
    size = channel.shape[axis]
    upper = np.take(total, np.arange(2 * radius + 1, 2 * radius + 1 + size), axis=axis)
    lower = np.take(total, np.arange(0, size), axis=axis)
    return (upper - lower) / (2 * radius + 1)


def gaussian(channel, sigma):
    radius = max(1, int(round(sigma * 0.93)))
    for _ in range(3):
        channel = box_blur(box_blur(channel, radius, 0), radius, 1)
    return channel


def blur_all(premult, alpha, sigma):
    return (np.stack([gaussian(premult[..., c], sigma) for c in range(3)], axis=2),
            gaussian(alpha[..., 0], sigma)[..., None])


def load_linear(path):
    image = bpy.data.images.load(path, check_existing=False)
    width, height = image.size
    rgba = np.array(image.pixels[:], dtype=np.float32).reshape(height, width, 4)
    bpy.data.images.remove(image)
    return rgba


def resize(rgba, width, height):
    """Area-average downscale (premultiplied), in numpy: Blender's Image.scale is bilinear and aliases."""
    h, w = rgba.shape[:2]
    out = np.zeros((height, width, 4), dtype=np.float32)
    ys = np.linspace(0, h, height + 1)
    xs = np.linspace(0, w, width + 1)
    # Integral image for box averages.
    integral = np.zeros((h + 1, w + 1, 4), dtype=np.float64)
    integral[1:, 1:] = np.cumsum(np.cumsum(rgba, axis=0), axis=1)

    def sample(yy, xx):
        y0, x0 = np.floor(yy).astype(int), np.floor(xx).astype(int)
        y1, x1 = np.minimum(y0 + 1, h), np.minimum(x0 + 1, w)
        fy, fx = (yy - y0)[:, None, None], (xx - x0)[None, :, None]
        a = integral[y0][:, x0]
        b = integral[y0][:, x1]
        c = integral[y1][:, x0]
        d = integral[y1][:, x1]
        return a * (1 - fy) * (1 - fx) + b * (1 - fy) * fx + c * fy * (1 - fx) + d * fy * fx

    s = sample(ys, xs)
    area_ = (np.diff(ys)[:, None, None] * np.diff(xs)[None, :, None])
    out = (s[1:, 1:] - s[1:, :-1] - s[:-1, 1:] + s[:-1, :-1]) / area_
    return out.astype(np.float32)


def post(scene, png, out_dir, name):
    sizes, bloom, blur, pad = ASSETS[name]
    rgba = load_linear(png)
    rgb, alpha = rgba[..., :3], rgba[..., 3:4]
    premult = rgb * alpha
    luminance = premult @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    bright = np.clip((luminance - 0.85) / 0.15, 0, 1)[..., None] * premult
    unit = RENDER_PX / 1200
    glow = 0.45 * np.stack([gaussian(bright[..., c], 8 * unit) for c in range(3)], axis=2)
    glow += 0.25 * np.stack([gaussian(bright[..., c], 30 * unit) for c in range(3)], axis=2)
    glow *= bloom
    premult = premult + glow * (1 - 0.5 * alpha)
    alpha = np.clip(alpha + np.clip(glow.max(axis=2, keepdims=True) * 1.1, 0, 1) * (1 - alpha), 0, 1)
    premult = np.minimum(premult, alpha)
    # Trim to the content (alpha over 1%), then a square-ish margin.
    ys, xs = np.nonzero(alpha[..., 0] > 0.01)
    top, bottom, left, right = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    if blur:
        sigma = blur * max(bottom - top, right - left)
        margin = int(sigma * 3)
        premult = np.pad(premult, ((margin, margin), (margin, margin), (0, 0)))
        alpha = np.pad(alpha, ((margin, margin), (margin, margin), (0, 0)))
        premult, alpha = blur_all(premult, alpha, sigma)
        ys, xs = np.nonzero(alpha[..., 0] > 0.01)
        top, bottom, left, right = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    long_side = max(bottom - top, right - left)
    margin = int(long_side * pad)
    premult = np.pad(premult, ((margin, margin), (margin, margin), (0, 0)))
    alpha = np.pad(alpha, ((margin, margin), (margin, margin), (0, 0)))
    top, bottom, left, right = top, bottom + 2 * margin, left, right + 2 * margin
    crop = np.concatenate([premult, alpha], axis=2)[top:bottom, left:right]
    # Images store rows bottom-up: keep that, it is only flipped on save by Blender itself.
    written = []
    for size in sizes:
        h, w = crop.shape[:2]
        scale = size / max(h, w)
        tw, th = max(1, round(w * scale)), max(1, round(h * scale))
        small = resize(crop, tw, th)
        a = np.clip(small[..., 3:4], 0, 1)
        straight = np.where(a > 1e-4, small[..., :3] / np.maximum(a, 1e-4), 0)
        linear = np.clip(straight, 0, 1)
        srgb = np.where(linear <= 0.0031308, linear * 12.92, 1.055 * np.power(linear, 1 / 2.4) - 0.055)
        result = np.concatenate([srgb, a], axis=2).astype(np.float32)
        filename = f'{name}.webp' if size == sizes[0] else f'{name}@{size}.webp'
        path = os.path.join(out_dir, filename)
        image = bpy.data.images.new(PREFIX + 'out', tw, th, alpha=True)
        image.colorspace_settings.name = 'sRGB'
        image.alpha_mode = 'STRAIGHT'
        image.pixels.foreach_set(result.ravel())
        settings = scene.render.image_settings
        settings.file_format = 'WEBP'
        settings.color_mode = 'RGBA'
        settings.quality = int(os.environ.get('RECORD_FLOATERS_QUALITY', '86'))
        image.save_render(path, scene=scene)
        bpy.data.images.remove(image)
        written.append((filename, tw, th, os.path.getsize(path)))
    settings = scene.render.image_settings
    settings.file_format = 'PNG'
    settings.color_depth = '16'
    return written


def output_folder():
    if '--' in sys.argv and sys.argv.index('--') + 1 < len(sys.argv):
        return sys.argv[sys.argv.index('--') + 1]
    if os.environ.get('RECORD_FLOATERS_OUT'):
        return os.environ['RECORD_FLOATERS_OUT']
    here = globals().get('__file__')
    if not here:
        raise SystemExit('Pass the output folder: blender -b -P render-record-floaters.py -- <folder>')
    return os.path.join(os.path.dirname(os.path.abspath(here)), '..', 'src', 'assets', 'records', 'floaters')


def main():
    out = os.path.abspath(output_folder())
    raw = os.environ.get('RECORD_FLOATERS_RAW') or os.path.join(tempfile.gettempdir(), 'record-floaters-raw')
    os.makedirs(raw, exist_ok=True)
    samples = int(os.environ.get('RECORD_FLOATERS_SAMPLES', '384'))
    only = [n.strip() for n in os.environ.get('RECORD_FLOATERS_ONLY', '').split(',') if n.strip()]
    scene = fresh_scene()
    setup_render(scene, samples)
    for name in ASSETS:
        if only and name not in only:
            continue
        build(scene, name)
        png = os.path.join(raw, f'{name}.png')
        scene.render.filepath = png
        bpy.ops.render.render(write_still=True, scene=scene.name)
        for filename, w, h, size in post(scene, png, out, name):
            print(f'[record-floaters] {filename} {w}x{h} {size / 1024:.1f}KB')


if __name__ == '__main__':
    main()
