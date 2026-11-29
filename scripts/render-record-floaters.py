"""Render the floaters behind the connection record card (오늘 함께한 통화의 기념 카드): a small set of glass pieces in
the brand colours, each on a transparent background.

Writes, into the output folder (default src/assets/records/floaters next to this script, or $RECORD_FLOATERS_OUT):
  capsule-closed-a.webp / @256   closed glass capsule, frosted white half + violet half (1:1, seam in the middle),
                                 a soft light inside; tilted to the upper right
  capsule-closed-b.webp / @256   the same capsule turned toward the viewer, the seam reads as an ellipse
  capsule-open.webp / @256       the capsule opened: the upper half lifted and tilted, light spilling from the gap
  heart.webp / @256              glossy lavender glass heart with bright rims
  sparkle.webp / @256            four-point sparkle, white to lavender light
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

def capsule_materials():
    frosted = principled('frosted half', LIGHT_HALF, roughness=0.5, transmission=0.82, ior=1.45, coat=1.0,
                         coat_roughness=0.03)
    fresnel_glow(frosted, LIGHT_HALF, 0.55)
    tinted = principled('violet half', VIOLET_400, roughness=0.18, transmission=1.0, ior=1.45, coat=1.0,
                        coat_roughness=0.03)
    fresnel_glow(tinted, TINT_HALF, 0.6)
    return frosted, tinted


def capsule(scene, rotation, open_amount=0.0, glow=1.0):
    """The closed (or opened) capsule around the origin. The lower half is frosted white, the upper half violet."""
    frosted, tinted = capsule_materials()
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
        # Lift the upper half off the seam and tip it back, hinged on one side of the rim.
        hinge = Vector((-CAPSULE_RADIUS, 0, 0))
        tilt = math.radians(40) * open_amount
        upper.location = hinge + Vector((0.0, 0.0, 0.40 * open_amount)) - Euler((0, tilt, 0)).to_matrix() @ hinge
        upper.rotation_euler = (0, tilt, 0)
        core.location = (0.0, 0, 0.02)
        halo.location = (0.0, 0, 0.0)
    root.rotation_euler = rotation
    return root


def build(scene, name):
    clear(scene)
    camera(scene)
    if name == 'capsule-closed-a':
        studio(scene)
        capsule(scene, Euler((math.radians(12), math.radians(38), math.radians(-18))))
    elif name == 'capsule-closed-b':
        studio(scene)
        capsule(scene, Euler((math.radians(-48), math.radians(-24), math.radians(28))), glow=0.32)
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
        mat = principled('sparkle', WHITE, roughness=0.2, emission=WHITE, strength=1.0)
        sparkle = link(scene, 'Sparkle', sparkle_mesh('sparkle'))
        sparkle.data.materials.append(mat)
        # Lavender towards the tips: colour by distance from the centre.
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
        coords = nodes.new('ShaderNodeTexCoord')
        length = nodes.new('ShaderNodeVectorMath')
        length.operation = 'LENGTH'
        ramp = nodes.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].position = 0.08
        ramp.color_ramp.elements[0].color = (*WHITE, 1)
        ramp.color_ramp.elements[0].position = 0.03
        ramp.color_ramp.elements[1].position = 0.42
        ramp.color_ramp.elements[1].color = (*VIOLET_400, 1)
        links.new(coords.outputs['Object'], length.inputs[0])
        links.new(length.outputs['Value'], ramp.inputs['Fac'])
        links.new(ramp.outputs['Color'], bsdf.inputs['Emission Color'])
        links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
        # Hot white in the middle, softer lavender light towards the points.
        strength = nodes.new('ShaderNodeMapRange')
        strength.inputs['From Min'].default_value = 0.04
        strength.inputs['From Max'].default_value = 0.45
        strength.inputs['To Min'].default_value = 9.0
        strength.inputs['To Max'].default_value = 0.9
        links.new(length.outputs['Value'], strength.inputs['Value'])
        links.new(strength.outputs['Result'], bsdf.inputs['Emission Strength'])
        sparkle.rotation_euler = Euler((0, 0, math.radians(0)))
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
