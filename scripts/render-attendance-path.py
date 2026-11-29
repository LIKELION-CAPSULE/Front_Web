"""Render the home attendance path: a start spot (day 0) and 14 pads on one long lavender road.

Builds everything in its own scene (`AttendancePath14`) and never touches the other scenes of the open file.
Writes, into the output folder:
  - attendance-path-road.webp  the road, transparent background, height 1000
  - pads.json                  where each spot's top face centre lands in the image (% of width/height), from the
                               camera projection, plus the pad ellipse width (% of width)
  - attendance-path-road.png   the raw render before the glow pass (for checking; not committed)

Run it either way:
  blender -b -P scripts/render-attendance-path.py -- <output folder>
  (in a running Blender) exec(compile(open(p).read(), p, 'exec'), {'__file__': p, '__name__': '__main__'})
The output folder defaults to src/assets/attendance/path next to this script, or $ATTENDANCE_PATH_OUT.
Set $ATTENDANCE_PATH_SAMPLES for a quick low-sample preview, $ATTENDANCE_PATH_LAYOUT_ONLY=1 to write pads.json only,
and $ATTENDANCE_PATH_VARIANT=B for the road deepening from day 1 to day 14 (not used: the user chose A, 2026-11-29).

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
# The road's colour: 'A' one lavender with a thin light line along both top edges; 'B' the same line, and the road
# deepening a little from day 1 towards day 14 (lighter lavender to a deeper violet). No other new colours.
VARIANT = os.environ.get('ATTENDANCE_PATH_VARIANT', 'A').upper()

# ── Layout (1 Blender unit = 100 px in the image) ──
PX_PER_BU = 100
HEIGHT_PX = 1000
DAYS = 14
MID = 7                # the middle reward: the top of the first hill
ELEVATION = 35.0       # camera looks down 35°: pads read as 1.75:1 ellipses like the old art
SIN_ELEVATION = math.sin(math.radians(ELEVATION))
STEP = 2.15            # spot to spot along the road (215 px on the level, as the 7-day art's first pads)
DESCENT_ANGLE = 58     # the short dip from day 7 down to day 8 (degrees below level, on the ground)
TURN_RADIUS = 1.4      # the crest and the foot: wider than half the road, so it never folds
# Where each spot's top sits, from the top of the image: two hills climbing from lower left to upper right like the
# 7-day art (its days 1–7 ran from 75% up to 31%). Each climb steepens on the way up and rounds off at its top, so the
# road can dip gently to the next hill.
LOW_FIRST = 0.78       # day 0
LOW_SECOND = 0.60      # day 8: a short dip after day 7, not back to the bottom
TOP = 0.35             # days 7 and 14: room above for the reward capsule
LEFT_MARGIN = 3.0      # image left edge to the start spot
RIGHT_MARGIN = 3.2     # day 14 to the image right edge (its larger pad, the road's end)

ROAD_WIDTH = 2.3
ROAD_THICK = 0.26
LIP_HEIGHT = 0.06
LIP_WIDTH = 0.08

PAD_R = 0.72
PAD_H = 0.32
MID_REWARD_R = 0.76
LAST_REWARD_R = 0.96
LAST_REWARD_H = 0.34
START_R = 0.56
START_H = 0.07


def ease(t):
    return 0.5 * t ** 1.5 + 0.5 * t * t * (3 - 2 * t)


def designed_v(day):
    if day <= MID:
        return LOW_FIRST - (LOW_FIRST - TOP) * ease(day / MID)
    return LOW_SECOND - (LOW_SECOND - TOP) * ease((day - MID - 1) / (DAYS - MID - 1))


def climb(first_day, last_day):
    """(x, depth) of one hill's spots from its foot, equal steps along the road. Farther away is higher up."""
    spots = []
    for day in range(first_day, last_day + 1):
        depth = (designed_v(first_day) - designed_v(day)) * (HEIGHT_PX / PX_PER_BU) / SIN_ELEVATION
        if spots:
            rise = depth - spots[-1][1]
            spots.append((spots[-1][0] + math.sqrt(max(STEP ** 2 - rise ** 2, 1.2 ** 2)), depth))
        else:
            spots.append((0.0, depth))
    return spots


def heading(a, b):
    return math.atan2(b[1] - a[1], b[0] - a[0])


def arc(start, from_heading, to_heading, radius, step=0.02):
    """Points along a circular arc turning from one heading to another, and where it ends."""
    turn = to_heading - from_heading
    count = max(2, int(abs(turn) * radius / step))
    sign = 1 if turn > 0 else -1
    x, y = start
    points = []
    for i in range(1, count + 1):
        h = from_heading + turn * i / count
        h0 = from_heading + turn * (i - 1) / count
        # Exact chord of the arc between h0 and h.
        x += sign * radius * (math.sin(h) - math.sin(h0))
        y += sign * radius * (math.cos(h0) - math.cos(h))
        points.append((x, y))
    return points


def descent(top, top_heading, foot_heading, drop):
    """From the hilltop down to the next foot: over the crest, a short slope, into the foot. Never tighter than
    TURN_RADIUS, so the road never folds over itself."""
    slope = -math.radians(DESCENT_ANGLE)
    crest = arc(top, top_heading, slope, TURN_RADIUS)
    # The foot's arc, measured from the origin, to know how long the straight part must be.
    foot = arc((0.0, 0.0), slope, foot_heading, TURN_RADIUS)
    fall = top[1] - drop  # the foot's depth
    straight = (crest[-1][1] + foot[-1][1] - fall) / math.sin(-slope)
    start = (crest[-1][0] + straight * math.cos(slope), crest[-1][1] + straight * math.sin(slope))
    line = [crest[-1], start]
    foot = [(start[0] + x, start[1] + y) for x, y in foot]
    return crest + line + foot


def ground_spots():
    """(x, depth) of days 0–14 on the ground, and the road between days 7 and 8."""
    first = climb(0, MID)
    second = climb(MID + 1, DAYS)
    top = first[-1]
    drop = top[1] - (designed_v(0) - designed_v(MID + 1)) * (HEIGHT_PX / PX_PER_BU) / SIN_ELEVATION
    way_down = descent(top, heading(first[-2], top), heading(second[0], second[1]), drop)
    foot = way_down[-1]
    second = [(foot[0] + x, foot[1] + d - second[0][1]) for x, d in second]
    return first + second, way_down


SPOTS, WAY_DOWN = ground_spots()
IMAGE_LEFT = SPOTS[0][0] - LEFT_MARGIN
IMAGE_RIGHT = SPOTS[-1][0] + RIGHT_MARGIN
WIDTH_PX = round((IMAGE_RIGHT - IMAGE_LEFT) * PX_PER_BU)


def catmull_rom(points, per_segment=48):
    """A centripetal Catmull-Rom curve through `points` (2D), as a dense polyline."""
    pts = [Vector(p) for p in points]
    pts = [pts[0] * 2 - pts[1]] + pts + [pts[-1] * 2 - pts[-2]]
    out = []
    for i in range(1, len(pts) - 2):
        p0, p1, p2, p3 = pts[i - 1], pts[i], pts[i + 1], pts[i + 2]
        t0 = 0.0
        t1 = t0 + (p1 - p0).length ** 0.5
        t2 = t1 + (p2 - p1).length ** 0.5
        t3 = t2 + (p3 - p2).length ** 0.5
        for step in range(per_segment):
            t = t1 + (t2 - t1) * step / per_segment
            a1 = p0 * ((t1 - t) / (t1 - t0)) + p1 * ((t - t0) / (t1 - t0))
            a2 = p1 * ((t2 - t) / (t2 - t1)) + p2 * ((t - t1) / (t2 - t1))
            a3 = p2 * ((t3 - t) / (t3 - t2)) + p3 * ((t - t2) / (t3 - t2))
            b1 = a1 * ((t2 - t) / (t2 - t0)) + a2 * ((t - t0) / (t2 - t0))
            b2 = a2 * ((t3 - t) / (t3 - t1)) + a3 * ((t - t1) / (t3 - t1))
            out.append(b1 * ((t2 - t) / (t2 - t1)) + b2 * ((t - t1) / (t2 - t1)))
    out.append(pts[-2])
    return out


def centre_line():
    """The road's centre line through every spot, evenly sampled: two climbs joined by the way down."""
    first, second = SPOTS[:MID + 1], SPOTS[MID + 1:]
    lead = Vector(first[0]) - (Vector(first[1]) - Vector(first[0])).normalized() * 1.4
    tail = Vector(second[-1]) + (Vector(second[-1]) - Vector(second[-2])).normalized() * 1.35
    line = [lead] + catmull_rom(first) + [Vector(p) for p in WAY_DOWN[1:-1]] + catmull_rom(second) + [tail]
    lengths = [0.0]
    for a, b in zip(line, line[1:]):
        lengths.append(lengths[-1] + (b - a).length)
    total, even, j = lengths[-1], [], 0
    count = int(total / 0.04) + 1
    for i in range(count):
        target = total * i / (count - 1)
        while j < len(lengths) - 2 and lengths[j + 1] < target:
            j += 1
        span = lengths[j + 1] - lengths[j] or 1
        even.append(line[j].lerp(line[j + 1], (target - lengths[j]) / span))
    return even


def arc_position(line, point):
    """How far along `line` the vertex nearest `point` is."""
    best = min(range(len(line)), key=lambda i: (line[i] - Vector(point)).length_squared)
    return best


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


def progress_colour(mat, start, end):
    """Base colour from `start` at day 0 to `end` at day 14, by the road's x (it only ever runs to the right)."""
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    geometry = nodes.new('ShaderNodeNewGeometry')
    split = nodes.new('ShaderNodeSeparateXYZ')
    remap = nodes.new('ShaderNodeMapRange')
    remap.inputs['From Min'].default_value = SPOTS[0][0]
    remap.inputs['From Max'].default_value = SPOTS[-1][0]
    mix = nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.inputs['A'].default_value = (*start, 1)
    mix.inputs['B'].default_value = (*end, 1)
    links.new(geometry.outputs['Position'], split.inputs['Vector'])
    links.new(split.outputs['X'], remap.inputs['Value'])
    links.new(remap.outputs['Result'], mix.inputs['Factor'])
    links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])
    return mat


def materials():
    road = principled('road', (0.40, 0.37, 0.80), roughness=0.32, coat=0.55, coat_roughness=0.06, subsurface=0.12)
    if VARIANT == 'B':
        progress_colour(road, (0.47, 0.44, 0.85), (0.32, 0.27, 0.79))
    return {
        'road': road,
        'edge': principled('edge', (0.95, 0.94, 1.0), roughness=0.3, emission=(0.86, 0.84, 1.0), strength=1.4),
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
    line = centre_line()
    for index, point in enumerate(line):
        ahead = line[min(index + 1, len(line) - 1)] - line[max(index - 1, 0)]
        tangent = Vector((ahead.x, ahead.y, 0)).normalized()
        across = Vector((-tangent.y, tangent.x, 0))  # +u is the far edge
        centre = Vector((point.x, point.y, 0))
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


def edge_lines_mesh(radius=0.02, sides=10):
    """A thin tube along the top of each raised edge: the light line on the road's rims."""
    half = ROAD_WIDTH / 2
    lip = ROAD_THICK + LIP_HEIGHT
    line = centre_line()
    bm = bmesh.new()
    for side in (-1, 1):
        u = side * (half - LIP_WIDTH * 0.55)
        rings = []
        for index, point in enumerate(line):
            ahead = line[min(index + 1, len(line) - 1)] - line[max(index - 1, 0)]
            tangent = Vector((ahead.x, ahead.y, 0)).normalized()
            across = Vector((-tangent.y, tangent.x, 0))
            centre = Vector((point.x, point.y, lip - radius * 0.35)) + across * u
            rings.append([
                bm.verts.new(centre + across * (radius * math.cos(a)) + Vector((0, 0, radius * math.sin(a))))
                for a in (2 * math.pi * j / sides for j in range(sides))
            ])
        for a, b in zip(rings, rings[1:]):
            for j in range(sides):
                bm.faces.new((a[j], a[(j + 1) % sides], b[(j + 1) % sides], b[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for face in bm.faces:
        face.smooth = True
    return to_mesh(bm, 'edge lines')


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

def build(scene, mats):
    road = link(scene, 'Road', road_mesh())
    road.data.materials.append(mats['road'])
    edges = link(scene, 'Road edges', edge_lines_mesh())
    edges.data.materials.append(mats['edge'])
    top = ROAD_THICK
    tops = []

    def place(obj, spot, z, yaw=0.0):
        obj.location = (spot[0], spot[1], z)
        obj.rotation_euler = (0, 0, yaw)

    # Day 0: a low, plain start plate with a soft (not glowing) ring.
    start = link(scene, 'Start', coin_mesh(START_R, START_H, 0.03))
    start.data.materials.append(mats['start'])
    place(start, SPOTS[0], top)
    ring = link(scene, 'Start ring', torus_mesh(START_R * 0.72, 0.02))
    ring.data.materials.append(mats['soft'])
    place(ring, SPOTS[0], top + START_H - 0.006)
    tops.append({'day': 0, 'centre': Vector((*SPOTS[0], top + START_H)), 'radius': START_R})

    coins = {}
    for day in range(1, DAYS + 1):
        x = SPOTS[day]
        last = day == DAYS
        mid = day == MID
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
        tops.append({'day': day, 'centre': Vector((*x, surface)), 'radius': radius})

    # Small lights on the road's centre line: one between every two spots, a few down the slope after day 7.
    dot_mesh = sphere_mesh(0.05)
    line = centre_line()
    marks = [arc_position(line, spot) for spot in SPOTS]
    for day in range(DAYS):
        a, b = marks[day], marks[day + 1]
        count = max(1, round((b - a) * 0.04 / STEP))
        for n in range(count):
            point = line[round(a + (b - a) * (n + 0.5) / count)]
            dot = link(scene, f'Dot {day:02d}-{n}', dot_mesh)
            if not dot.data.materials:
                dot.data.materials.append(mats['glow'])
            place(dot, point, top + 0.05)
    return tops


def lights(scene):
    world = bpy.data.worlds.new('AP14 world')
    world.use_nodes = True
    background = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
    background.inputs['Color'].default_value = (0.42, 0.38, 0.80, 1)
    background.inputs['Strength'].default_value = 0.32
    scene.world = world
    centre = Vector(((IMAGE_LEFT + IMAGE_RIGHT) / 2, SPOTS[MID][1] / 2, 0))

    def area(name, offset, energy, size, color=(1, 1, 1)):
        light = bpy.data.lights.new('AP14 ' + name, 'AREA')
        light.energy = energy
        light.size = size
        light.color = color
        obj = link(scene, name, light)
        obj.location = centre + Vector(offset)
        obj.rotation_euler = (centre - obj.location).to_track_quat('-Z', 'Y').to_euler()
        return obj

    # From above and a little front-left: tops lit, the road's thickness facing the camera stays darker.
    area('Key', (-5, -3, 24), 4200, 14)
    # Behind and above at the camera's mirror angle: the soft sheen on the pads' tops and the glossy road.
    area('Sheen', (0, 21, 15), 1600, 24, (0.95, 0.94, 1.0))
    area('Fill', (14, -12, 5), 120, 22, (0.85, 0.85, 1.0))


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
    target = Vector(((IMAGE_LEFT + IMAGE_RIGHT) / 2, 0, 0))
    cam.location = target - forward * 60
    # Move the camera so the spots sit where they were designed (`designed_v`), on average.
    wanted = sum(designed_v(day) for day in range(DAYS + 1)) / (DAYS + 1)
    for _ in range(2):
        scene.view_layers[0].update()
        mean_v = sum(1 - world_to_camera_view(scene, cam, t['centre']).y for t in tops) / len(tops)
        cam.location += up * (wanted - mean_v) * (HEIGHT_PX / PX_PER_BU)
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
    """Each spot's top centre and pad width in % of the image; `via`: where the walk to a spot passes on the road
    when it is longer than a step (the dip after day 7), so 채린 follows the road instead of floating over it."""
    def project(point):
        v = world_to_camera_view(scene, cam, point)
        return v.x * 100, (1 - v.y) * 100

    line = centre_line()
    marks = [arc_position(line, spot) for spot in SPOTS]
    spots = []
    for index, t in enumerate(tops):
        x, y = project(t['centre'])
        left, _ = project(t['centre'] - Vector((t['radius'], 0, 0)))
        right, _ = project(t['centre'] + Vector((t['radius'], 0, 0)))
        spot = {'day': t['day'], 'x': round(x, 3), 'y': round(y, 3), 'w': round(right - left, 3)}
        if index:
            a, b = marks[index - 1], marks[index]
            length = (b - a) * 0.04
            if length > 1.5 * STEP:
                count = max(2, round(length / (STEP / 2)))
                surface = ROAD_THICK + 0.02
                via = []
                for n in range(1, count):
                    point = line[round(a + (b - a) * n / count)]
                    vx, vy = project(Vector((point.x, point.y, surface)))
                    via.append({'x': round(vx, 3), 'y': round(vy, 3)})
                spot['via'] = via
        spots.append(spot)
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
    if os.environ.get('ATTENDANCE_PATH_LAYOUT_ONLY'):
        print(f'Wrote pads.json ({WIDTH_PX}×{HEIGHT_PX}) into {out}')
        return data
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
