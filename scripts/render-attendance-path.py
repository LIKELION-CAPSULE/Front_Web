"""Render the home attendance path: a start spot (day 0) and 14 pads on one long lavender road.

Builds everything in its own scene (`AttendancePath14`) and never touches the other scenes of the open file.
Writes, into the output folder:
  - attendance-path-road.webp  the road, transparent background, height 1000
  - pads.json                  where each spot's top face centre lands in the image (% of width/height), from the
                               camera projection, plus the pad ellipse width (% of width)
  - attendance-path-road.png   the raw render before the glow pass (for checking)

Run it either way:
  blender -b -P scripts/render-attendance-path.py -- <output folder>
  (in a running Blender) exec(compile(open(p).read(), p, 'exec'), {'__file__': p, '__name__': '__main__'})
The output folder defaults to src/assets/attendance/path next to this script, or $ATTENDANCE_PATH_OUT.
Set $ATTENDANCE_PATH_SAMPLES for a quick low-sample preview.

Never runs in the application. The look follows the 7-day art it replaces (2026-11): glossy lavender road with a
raised lip on both edges, white coin pads with a glowing inlaid ring and a faint star, small light dots between pads,
a gold-rimmed pad for the rewards (day 7 the middle one, day 14 the last and larger one).
"""
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Euler, Vector

SCENE = 'AttendancePath14'

# ── Layout (1 Blender unit = 100 px in the image) ──
PX_PER_BU = 100
HEIGHT_PX = 1000
DAYS = 14
STEP = 2.15            # spot to spot along x (215 px, as the 7-day art's first pads)
LEFT_MARGIN = 3.0      # image left edge to the start spot
RIGHT_MARGIN = 3.3     # day 14 to the image right edge (room for its larger pad and the capsule)
WIDTH_PX = round((LEFT_MARGIN + DAYS * STEP + RIGHT_MARGIN) * PX_PER_BU)
WAVE = 0.9             # depth swing of the road (BU): rewards (day 7, 14) sit on the far crests
WAVE_LENGTH = 7 * STEP
ELEVATION = 35.0       # camera looks down 35°: pads read as 1.75:1 ellipses like the old art
PADS_MEAN_V = 0.655    # where the pads' tops sit on average, from the top of the image

ROAD_WIDTH = 2.3
ROAD_THICK = 0.26
LIP_HEIGHT = 0.06
LIP_WIDTH = 0.08
ROAD_START = -1.35     # before the start spot
ROAD_END = DAYS * STEP + 1.45

PAD_R = 0.72
PAD_H = 0.32
MID_REWARD_R = 0.76
LAST_REWARD_R = 0.96
LAST_REWARD_H = 0.34
START_R = 0.56
START_H = 0.07


def depth_at(x):
    return WAVE * math.cos(2 * math.pi * x / WAVE_LENGTH)


def slope_at(x):
    return -WAVE * 2 * math.pi / WAVE_LENGTH * math.sin(2 * math.pi * x / WAVE_LENGTH)


# ── Scene ──

def fresh_scene():
    old = bpy.data.scenes.get(SCENE)
    if old:
        for obj in list(old.collection.all_objects):
            bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.scenes.remove(old)
    for block in (bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras, bpy.data.worlds):
        for item in list(block):
            if item.name.startswith('AP14 ') and item.users == 0:
                block.remove(item)
    scene = bpy.data.scenes.new(SCENE)
    if bpy.context.window:
        bpy.context.window.scene = scene
    return scene


def link(scene, name, data):
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    return obj


# ── Materials ──

def principled(name, color, roughness=0.35, metallic=0.0, coat=0.0, coat_roughness=0.05, emission=None, strength=0.0, subsurface=0.0):
    mat = bpy.data.materials.new('AP14 ' + name)
    mat.use_nodes = True
    node = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    node.inputs['Base Color'].default_value = (*color, 1)
    node.inputs['Roughness'].default_value = roughness
    node.inputs['Metallic'].default_value = metallic
    node.inputs['Coat Weight'].default_value = coat
    node.inputs['Coat Roughness'].default_value = coat_roughness
    if subsurface:
        node.inputs['Subsurface Weight'].default_value = subsurface
        node.inputs['Subsurface Radius'].default_value = (0.2, 0.15, 0.35)
        node.inputs['Subsurface Scale'].default_value = 0.08
    if emission:
        node.inputs['Emission Color'].default_value = (*emission, 1)
        node.inputs['Emission Strength'].default_value = strength
    return mat


def materials():
    return {
        'road': principled('road', (0.45, 0.43, 0.74), roughness=0.32, coat=0.55, coat_roughness=0.06, subsurface=0.12),
        'pad': principled('pad', (0.78, 0.77, 0.86), roughness=0.38, coat=0.35, coat_roughness=0.1),
        'start': principled('start', (0.62, 0.58, 0.93), roughness=0.36, coat=0.4, coat_roughness=0.08),
        'glow': principled('glow', (1, 1, 1), roughness=0.3, emission=(0.93, 0.93, 1.0), strength=9.0),
        'soft': principled('soft glow', (1, 1, 1), roughness=0.3, emission=(0.88, 0.86, 1.0), strength=2.2),
        'gold': principled('gold', (0.86, 0.60, 0.30), roughness=0.22, metallic=1.0),
    }


# ── Geometry helpers ──

def smooth_by_angle(bm, degrees=35):
    limit = math.radians(degrees)
    for face in bm.faces:
        face.smooth = True
    for edge in bm.edges:
        edge.smooth = not (edge.is_manifold and edge.calc_face_angle(0) > limit) and edge.is_manifold


def to_mesh(bm, name):
    mesh = bpy.data.meshes.new('AP14 ' + name)
    bm.to_mesh(mesh)
    bm.free()
    return mesh


def rounded_profile(corners, radius, steps=6):
    """Polygon corners (u, z) with every corner rounded by a quadratic curve."""
    out = []
    count = len(corners)
    for index, (point, r) in enumerate(zip(corners, radius)):
        prev = Vector(corners[index - 1])
        nxt = Vector(corners[(index + 1) % count])
        here = Vector(point)
        a = here + (prev - here).normalized() * min(r, (prev - here).length / 2.01)
        b = here + (nxt - here).normalized() * min(r, (nxt - here).length / 2.01)
        for step in range(steps + 1):
            t = step / steps
            out.append((1 - t) ** 2 * a + 2 * (1 - t) * t * here + t ** 2 * b)
    return out


def road_mesh():
    half = ROAD_WIDTH / 2
    top = ROAD_THICK
    lip = top + LIP_HEIGHT
    corners = [
        (-half, 0), (half, 0), (half, lip), (half - LIP_WIDTH, lip), (half - LIP_WIDTH - 0.07, top),
        (-half + LIP_WIDTH + 0.07, top), (-half + LIP_WIDTH, lip), (-half, lip),
    ]
    radius = [0.05, 0.05, 0.035, 0.03, 0.06, 0.06, 0.03, 0.035]
    profile = rounded_profile(corners, radius)
    bm = bmesh.new()
    rings = []
    samples = int((ROAD_END - ROAD_START) / 0.05) + 1
    for index in range(samples):
        x = ROAD_START + (ROAD_END - ROAD_START) * index / (samples - 1)
        tangent = Vector((1, slope_at(x), 0)).normalized()
        across = Vector((-tangent.y, tangent.x, 0))  # +u is the far edge
        centre = Vector((x, depth_at(x), 0))
        rings.append([bm.verts.new(centre + across * p.x + Vector((0, 0, p.y))) for p in profile])
    for a, b in zip(rings, rings[1:]):
        n = len(a)
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    caps = [bm.faces.new(list(reversed(rings[0]))), bm.faces.new(rings[-1])]
    bm.normal_update()
    cap_edges = [edge for face in caps for edge in face.edges]
    bmesh.ops.bevel(bm, geom=cap_edges, offset=0.035, segments=3, profile=0.5, affect='EDGES', clamp_overlap=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    smooth_by_angle(bm, 40)
    return to_mesh(bm, 'road')


def coin_mesh(radius, height, bevel):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=128, radius1=radius, radius2=radius, depth=height)
    bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, height / 2))
    top = [e for e in bm.edges if all(abs(v.co.z - height) < 1e-5 for v in e.verts)]
    bmesh.ops.bevel(bm, geom=top, offset=bevel, segments=6, profile=0.5, affect='EDGES', clamp_overlap=True)
    smooth_by_angle(bm, 30)
    return to_mesh(bm, f'coin {round(radius * 1000)}')


def torus_mesh(major, minor, segments=160, sides=16):
    bm = bmesh.new()
    loops = []
    for i in range(segments):
        a = 2 * math.pi * i / segments
        loops.append([
            bm.verts.new((
                (major + minor * math.cos(b)) * math.cos(a),
                (major + minor * math.cos(b)) * math.sin(a),
                minor * math.sin(b),
            ))
            for b in (2 * math.pi * j / sides for j in range(sides))
        ])
    for i in range(segments):
        a, b = loops[i], loops[(i + 1) % segments]
        for j in range(sides):
            bm.faces.new((a[j], b[j], b[(j + 1) % sides], a[(j + 1) % sides]))
    for face in bm.faces:
        face.smooth = True
    return to_mesh(bm, f'ring {round(major * 1000)}')


def star_mesh(outer, inner, height):
    bm = bmesh.new()
    points = []
    for i in range(10):
        a = math.pi / 2 + math.pi * i / 5 + 0.35
        r = outer if i % 2 == 0 else inner
        points.append(bm.verts.new((r * math.cos(a), r * math.sin(a), 0)))
    face = bm.faces.new(points)
    result = bmesh.ops.extrude_face_region(bm, geom=[face])
    moved = [g for g in result['geom'] if isinstance(g, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=moved, vec=(0, 0, height))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    smooth_by_angle(bm, 30)
    return to_mesh(bm, 'star')


def sphere_mesh(radius):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=12, radius=radius)
    for face in bm.faces:
        face.smooth = True
    return to_mesh(bm, 'dot')


# ── Build ──

def spot_x(day):
    return day * STEP


def build(scene, mats):
    road = link(scene, 'Road', road_mesh())
    road.data.materials.append(mats['road'])
    top = ROAD_THICK
    tops = []

    def place(obj, x, z, yaw=0.0):
        obj.location = (x, depth_at(x), z)
        obj.rotation_euler = (0, 0, yaw)

    # Day 0: a low, plain start plate with a soft (not glowing) ring.
    start = link(scene, 'Start', coin_mesh(START_R, START_H, 0.03))
    start.data.materials.append(mats['start'])
    place(start, spot_x(0), top)
    ring = link(scene, 'Start ring', torus_mesh(START_R * 0.72, 0.02))
    ring.data.materials.append(mats['soft'])
    place(ring, spot_x(0), top + START_H - 0.006)
    tops.append({'day': 0, 'centre': Vector((spot_x(0), depth_at(spot_x(0)), top + START_H)), 'radius': START_R})

    coins = {}
    for day in range(1, DAYS + 1):
        x = spot_x(day)
        last = day == DAYS
        mid = day == DAYS // 2
        radius = LAST_REWARD_R if last else MID_REWARD_R if mid else PAD_R
        height = LAST_REWARD_H if last else PAD_H
        key = (radius, height)
        if key not in coins:
            coins[key] = coin_mesh(radius, height, 0.075 if last else 0.065)
        pad = link(scene, f'Pad {day:02d}', coins[key])
        if not pad.data.materials:
            pad.data.materials.append(mats['pad'])
        place(pad, x, top)
        surface = top + height
        if last or mid:
            gold = link(scene, f'Pad {day:02d} gold', torus_mesh(radius * 0.86, 0.024 if last else 0.021))
            gold.data.materials.append(mats['gold'])
            place(gold, x, surface - 0.004)
        else:
            glow = link(scene, f'Pad {day:02d} ring', torus_mesh(radius * 0.82, 0.03))
            glow.data.materials.append(mats['glow'])
            place(glow, x, surface - 0.012)
        star = link(scene, f'Pad {day:02d} star', star_mesh(radius * 0.3, radius * 0.13, 0.012))
        star.data.materials.append(mats['pad'])
        place(star, x, surface - 0.002, yaw=0.25 * day)
        tops.append({'day': day, 'centre': Vector((x, depth_at(x), surface)), 'radius': radius})

    # A small light between every two spots, on the road's centre line.
    dot_mesh = sphere_mesh(0.05)
    for day in range(DAYS):
        x = (spot_x(day) + spot_x(day + 1)) / 2 + (0.08 if day == 0 else 0)
        dot = link(scene, f'Dot {day:02d}', dot_mesh)
        if not dot.data.materials:
            dot.data.materials.append(mats['glow'])
        place(dot, x, top + 0.05)
    return tops


def lights(scene):
    world = bpy.data.worlds.new('AP14 world')
    world.use_nodes = True
    background = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
    background.inputs['Color'].default_value = (0.55, 0.54, 0.70, 1)
    background.inputs['Strength'].default_value = 0.7
    scene.world = world
    centre = Vector(((ROAD_START + ROAD_END) / 2, 0, 0))

    def area(name, offset, energy, size, color=(1, 1, 1)):
        light = bpy.data.lights.new('AP14 ' + name, 'AREA')
        light.energy = energy
        light.size = size
        light.color = color
        obj = link(scene, name, light)
        obj.location = centre + Vector(offset)
        obj.rotation_euler = (centre - obj.location).to_track_quat('-Z', 'Y').to_euler()
        return obj

    area('Key', (-8, -14, 18), 3400, 14)
    area('Fill', (14, -10, 6), 700, 22, (0.85, 0.85, 1.0))
    area('Back', (0, 14, 10), 700, 30, (0.9, 0.88, 1.0))


def camera(scene, tops):
    cam_data = bpy.data.cameras.new('AP14 camera')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = WIDTH_PX / PX_PER_BU
    cam_data.clip_start = 0.1
    cam_data.clip_end = 400
    cam = link(scene, 'Camera', cam_data)
    scene.camera = cam
    cam.rotation_euler = Euler((math.radians(90 - ELEVATION), 0, 0))
    forward = cam.rotation_euler.to_matrix() @ Vector((0, 0, -1))
    up = cam.rotation_euler.to_matrix() @ Vector((0, 1, 0))
    centre_x = -LEFT_MARGIN + WIDTH_PX / PX_PER_BU / 2
    target = Vector((centre_x, 0, 0))
    cam.location = target - forward * 60
    bpy.context.view_layer.update() if bpy.context.scene == scene else scene.view_layers[0].update()
    mean_v = sum(1 - world_to_camera_view(scene, cam, t['centre']).y for t in tops) / len(tops)
    # Move the camera so the pads' tops sit at PADS_MEAN_V on average.
    cam.location += up * (PADS_MEAN_V - mean_v) * (HEIGHT_PX / PX_PER_BU)
    scene.view_layers[0].update()
    return cam


def setup_render(scene, samples):
    try:
        scene.render.engine = 'CYCLES'
    except TypeError as error:
        raise SystemExit(f'Cycles is needed: {error}')
    scene.render.resolution_x = WIDTH_PX
    scene.render.resolution_y = HEIGHT_PX
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 8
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


def pad_positions(scene, cam, tops):
    def project(point):
        v = world_to_camera_view(scene, cam, point)
        return v.x * 100, (1 - v.y) * 100

    spots = []
    for t in tops:
        x, y = project(t['centre'])
        left, _ = project(t['centre'] - Vector((t['radius'], 0, 0)))
        right, _ = project(t['centre'] + Vector((t['radius'], 0, 0)))
        spots.append({'day': t['day'], 'x': round(x, 3), 'y': round(y, 3), 'w': round(right - left, 3)})
    return {
        'width': WIDTH_PX,
        'height': HEIGHT_PX,
        'start': spots[0],
        'pads': spots[1:],
    }


# ── Glow pass: the bright rings and dots bleed light, as in the old art ──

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


def glow_pass(png_path, webp_path):
    image = bpy.data.images.load(png_path, check_existing=False)
    width, height = image.size
    rgba = np.array(image.pixels[:], dtype=np.float32).reshape(height, width, 4)
    bpy.data.images.remove(image)
    # A 16-bit PNG loads as scene-linear floats: glow in linear, then back to sRGB for the 8-bit WebP.
    rgb, alpha = rgba[..., :3], rgba[..., 3:4]
    premult = rgb * alpha
    luminance = premult @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    bright = np.clip((luminance - 0.9) / 0.1, 0, 1)[..., None] * premult
    glow = 0.4 * np.stack([gaussian(bright[..., c], 5) for c in range(3)], axis=2)
    glow += 0.22 * np.stack([gaussian(bright[..., c], 16) for c in range(3)], axis=2)
    out_premult = np.clip(premult + glow * (1 - 0.5 * alpha), 0, None)
    glow_alpha = np.clip(glow.max(axis=2, keepdims=True) * 1.1, 0, 1)
    out_alpha = np.clip(alpha + glow_alpha * (1 - alpha), 0, 1)
    out_rgb = np.where(out_alpha > 1e-4, out_premult / np.maximum(out_alpha, 1e-4), 0)
    linear = np.clip(out_rgb, 0, 1)
    srgb = np.where(linear <= 0.0031308, linear * 12.92, 1.055 * np.power(linear, 1 / 2.4) - 0.055)
    result = np.concatenate([srgb, out_alpha], axis=2).astype(np.float32)
    output = bpy.data.images.new('AP14 glow', width, height, alpha=True)
    output.pixels.foreach_set(result.ravel())
    output.filepath_raw = webp_path
    output.file_format = 'WEBP'
    scene = bpy.data.scenes[SCENE]
    settings = scene.render.image_settings
    settings.file_format = 'WEBP'
    settings.color_mode = 'RGBA'
    settings.quality = 90
    output.save_render(webp_path, scene=scene)
    bpy.data.images.remove(output)
    settings.file_format = 'PNG'
    settings.color_depth = '16'


def output_folder():
    if '--' in sys.argv and sys.argv.index('--') + 1 < len(sys.argv):
        return sys.argv[sys.argv.index('--') + 1]
    if os.environ.get('ATTENDANCE_PATH_OUT'):
        return os.environ['ATTENDANCE_PATH_OUT']
    here = globals().get('__file__')
    if not here:
        raise SystemExit('Pass the output folder: blender -b -P render-attendance-path.py -- <folder>')
    return os.path.join(os.path.dirname(os.path.abspath(here)), '..', 'src', 'assets', 'attendance', 'path')


def main():
    out = os.path.abspath(output_folder())
    os.makedirs(out, exist_ok=True)
    samples = int(os.environ.get('ATTENDANCE_PATH_SAMPLES', '256'))
    scene = fresh_scene()
    tops = build(scene, materials())
    lights(scene)
    cam = camera(scene, tops)
    setup_render(scene, samples)
    data = pad_positions(scene, cam, tops)
    with open(os.path.join(out, 'pads.json'), 'w') as handle:
        json.dump(data, handle, indent=2)
        handle.write('\n')
    png = os.path.join(out, 'attendance-path-road.png')
    scene.render.filepath = png
    if bpy.context.window:
        bpy.ops.render.render(write_still=True, scene=scene.name)
    else:
        bpy.context.window_manager  # background: render the scene directly
        bpy.ops.render.render(write_still=True, scene=scene.name)
    glow_pass(png, os.path.join(out, 'attendance-path-road.webp'))
    print(f'Rendered {WIDTH_PX}×{HEIGHT_PX} into {out}')
    return data


if __name__ == '__main__':
    main()
