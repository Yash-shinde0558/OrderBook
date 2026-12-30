"""Six painted rooms for six materials. blender -b --factory-startup -P studio/rooms.py -- <mode> <out> [scale%] [samples] [rooms]
modes: preview (stills), bake (one light-baked picture and one mesh for each room)
Units are metres. x runs along the row of rooms, y into them, z up. The front is open, like a stage."""
import bpy, math, os, random, sys
from mathutils import Vector
A = sys.argv[sys.argv.index('--') + 1:]; MODE = A[0]; OUT = os.path.abspath(A[1]); SCALE = int(A[2]) if len(A) > 2 else 60; SPP = int(A[3]) if len(A) > 3 else 48
HERE = os.path.dirname(os.path.abspath(__file__)); os.makedirs(OUT, exist_ok=True)
W, D, H, T = 13.0, 8.6, 7.0, 0.34          # room width, depth, height, wall thickness
PX, PY0, PY1, PZ = 4.9, 1.4, 4.0, .95      # the table where the orders stand: half width, front, back, top
# wall, floor, table, lettering, lacquer (the buyers' tokens)
ROOMS = [
    ('Salt',   '#6cc0f2', '#3f9fe0', '#d3ecfb', '#3c97da', '#f2492c'),
    ('Cork',   '#b9a2ea', '#a188de', '#e6dcfb', '#9477d6', '#3b1a86'),
    ('Marble', '#7d1f4b', '#6a163d', '#c98aa6', '#94305f', '#dfe35a'),
    ('Wool',   '#f58a78', '#ee7260', '#fcd3c8', '#e2604d', '#1c3fae'),
    ('Indigo', '#ffb300', '#f59a00', '#ffdf8a', '#ee9300', '#fff3e0'),
    ('Copper', '#07866d', '#066f5b', '#7fd0bc', '#056350', '#ffb9c0'),
]
ONLY = [int(x) for x in A[4].split(',')] if len(A) > 4 else range(6)
lin = lambda h: tuple((c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4) for c in (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)))
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
random.seed(4)

def mat(name, col, rough=.85, **kw):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*lin(col), 1); b.inputs['Roughness'].default_value = rough
    for k, v in kw.items(): b.inputs[k.replace('_', ' ')].default_value = v
    return m
def painted(name, col):
    """Paint on plaster: the faintest unevenness, so large walls do not look like flat colour."""
    m = mat(name, col, .9); t = m.node_tree; b = t.nodes['Principled BSDF']; c = t.nodes.new('ShaderNodeTexCoord')
    n = t.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 1.3; n.inputs['Detail'].default_value = 8; t.links.new(c.outputs['Object'], n.inputs['Vector'])
    r = t.nodes.new('ShaderNodeMapRange'); r.inputs[3].default_value = .93; r.inputs[4].default_value = 1.05; t.links.new(n.outputs[0], r.inputs[0])
    h = t.nodes.new('ShaderNodeHueSaturation'); h.inputs['Color'].default_value = (*lin(col), 1); t.links.new(r.outputs[0], h.inputs['Value']); t.links.new(h.outputs[0], b.inputs['Base Color'])
    f = t.nodes.new('ShaderNodeTexNoise'); f.inputs['Scale'].default_value = 34; f.inputs['Detail'].default_value = 5; t.links.new(c.outputs['Object'], f.inputs['Vector'])
    u = t.nodes.new('ShaderNodeBump'); u.inputs['Strength'].default_value = .11; u.inputs['Distance'].default_value = .02; t.links.new(f.outputs[0], u.inputs['Height']); t.links.new(u.outputs[0], b.inputs['Normal'])
    return m
def add(o, m=None, col=None):
    if o.name not in sc.collection.all_objects: sc.collection.objects.link(o)
    if m: o.data.materials.clear(); o.data.materials.append(m)
    if col is not None: col.append(o)
    return o
def box(x0, x1, y0, y1, z0, z1, m, col, bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)); o = bpy.context.object; o.scale = (x1 - x0, y1 - y0, z1 - z0); bpy.ops.object.transform_apply(scale=True)
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 4; bpy.ops.object.modifier_apply(modifier='b'); bpy.ops.object.shade_smooth_by_angle(angle=.6)
    return add(o, m, col)
def cyl(x, y, z0, z1, r, m, col, seg=96, bevel=.03, rot=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=seg, radius=r, depth=z1 - z0, location=(x, y, (z0 + z1) / 2)); o = bpy.context.object
    if rot: o.rotation_euler = rot; bpy.ops.object.transform_apply(rotation=True)
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 3; b.angle_limit = .6; bpy.ops.object.modifier_apply(modifier='b')
    bpy.ops.object.shade_smooth_by_angle(angle=.6); return add(o, m, col)
def ball(x, y, z, r, m, col, sub=5): bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=r, location=(x, y, z)); o = bpy.context.object; bpy.ops.object.shade_smooth(); lay(o); return add(o, m, col)
def rough_up(o, strength, size, seed=0, kind='CLOUDS'):
    t = bpy.data.textures.new('t', kind); t.noise_scale = size
    if kind == 'VORONOI': t.distance_metric = 'DISTANCE'
    d = o.modifiers.new('d', 'DISPLACE'); d.texture = t; d.strength = strength; d.texture_coords = 'GLOBAL'; bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='d'); return o
def slices(o, n):
    """Cuts the long faces of a cone into even ones. Long ones cast stripes of shadow on themselves."""
    import bmesh
    b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.subdivide_edges(b, edges=[e for e in b.edges if abs(e.verts[0].co.z - e.verts[1].co.z) > .01], cuts=n, use_grid_fill=True); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(o.data); b.free()
def lay(o):
    """Unrolls a plain cone or ball. Done before the surface is made rough: afterwards folds would lie on top of each other."""
    bpy.context.view_layer.update(); vs = [o.matrix_world @ v.co for v in o.data.vertices]; mx = sum(v.x for v in vs) / len(vs); my = sum(v.y for v in vs) / len(vs); z0 = min(v.z for v in vs); rad = (max(v.x for v in vs) - min(v.x for v in vs)) / 2
    uv = o.data.uv_layers.active or o.data.uv_layers.new()
    for f in o.data.polygons:   # a face across the seam stays in one piece instead of being pulled over the whole sheet
        first = None
        for k in f.loop_indices:
            v = vs[o.data.loops[k].vertex_index]; a = math.atan2(v.x - mx, -(v.y - my)); first = a if first is None else first
            if a - first > math.pi: a -= 2 * math.pi
            if first - a > math.pi: a += 2 * math.pi
            uv.data[k].uv = (a * rad * .8, (v.z - z0) * 1.15)
def cut(o, shape, x, z, s, y0=None):
    """Cuts an opening through a dividing wall, seen along x."""
    y = (D * .5) if y0 is None else y0
    parts = []
    if shape in ('arch', 'round'):
        bpy.ops.mesh.primitive_cylinder_add(vertices=128, radius=s, depth=2, location=(x, y, z), rotation=(0, math.pi / 2, 0)); parts.append(bpy.context.object)
    if shape in ('arch', 'door'):
        top = z if shape == 'arch' else z + s; bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, (top + 0.0) / 2 - .5)); q = bpy.context.object; q.scale = (2, 2 * s, top + 1); parts.append(q)
    if shape == 'steps':
        for k in range(5): bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, (z - k * .9) / 2 - .5)); q = bpy.context.object; q.scale = (2, 2 * (s * .32 + k * s * .17), max(.1, z - k * .9 + 1)); parts.append(q)
    for q in parts:
        b = o.modifiers.new('c', 'BOOLEAN'); b.object = q; b.operation = 'DIFFERENCE'; b.solver = 'EXACT'; bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='c'); bpy.data.objects.remove(q)
    first = o.data.materials[0]   # the cut leaves an empty slot
    for k, slot in enumerate(o.data.materials):
        if slot is None: o.data.materials[k] = first

def material_of(name):
    """The materials themselves, for the large piece in each room."""
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']; N = t.nodes.new; L = t.links.new; c = N('ShaderNodeTexCoord').outputs['Object']
    def noise(s, d=6, r=.55, vec=c): n = N('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = s; n.inputs['Detail'].default_value = d; n.inputs['Roughness'].default_value = r; L(vec, n.inputs['Vector']); return n
    def vor(s, feat='F1'): v = N('ShaderNodeTexVoronoi'); v.feature = feat; v.inputs['Scale'].default_value = s; L(c, v.inputs['Vector']); return v
    def ramp(src, *stops):
        r = N('ShaderNodeValToRGB'); e = r.color_ramp.elements
        while len(e) < len(stops): e.new(.5)
        for q, (p, h) in zip(e, stops): q.position = p; q.color = (*lin(h), 1)
        L(src, r.inputs[0]); return r.outputs[0]
    def bump(src, st, di=.02): u = N('ShaderNodeBump'); u.inputs['Strength'].default_value = st; u.inputs['Distance'].default_value = di; L(src, u.inputs['Height']); L(u.outputs[0], b.inputs['Normal'])
    I = b.inputs
    if name == 'Salt':
        v = vor(9); L(ramp(v.outputs['Color'], (0, '#eaf4fb'), (1, '#ffffff')), I['Base Color']); I['Roughness'].default_value = .28; I['Subsurface Weight'].default_value = .35; I['Subsurface Radius'].default_value = (.2, .2, .22); bump(v.outputs['Distance'], .9, .05)
    if name == 'Cork':
        v = vor(26); w = vor(70); mx = N('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs[0].default_value = .35; L(ramp(v.outputs['Color'], (0, '#7a4a22'), (.35, '#b98048'), (1, '#dcaa6e')), mx.inputs[6]); L(ramp(w.outputs['Color'], (0, '#5c3416'), (1, '#d9a769')), mx.inputs[7]); L(mx.outputs[2], I['Base Color']); I['Roughness'].default_value = .92; bump(v.outputs['Distance'], .55, .02)
    if name == 'Marble':
        n = noise(1.1, 12, .62); w = N('ShaderNodeTexWave'); w.inputs['Scale'].default_value = .55; w.inputs['Distortion'].default_value = 9; w.inputs['Detail'].default_value = 6; w.inputs['Detail Scale'].default_value = 1.4; L(c, w.inputs['Vector'])
        L(ramp(w.outputs[0], (0, '#5d6a66'), (.07, '#b7c0ba'), (.22, '#eef0ea'), (1, '#fbfaf5')), I['Base Color']); I['Roughness'].default_value = .16; I['Coat Weight'].default_value = .5; I['Subsurface Weight'].default_value = .12
    if name == 'Wool':
        n = noise(14, 10, .7); L(ramp(n.outputs[0], (.2, '#d9c8a8'), (.75, '#fff6e2')), I['Base Color']); I['Roughness'].default_value = 1; I['Sheen Weight'].default_value = .9; I['Sheen Roughness'].default_value = .45; bump(vor(34).outputs['Distance'], 1, .06)
    if name == 'Indigo':
        n = noise(22, 12, .75); L(ramp(n.outputs[0], (.25, '#120a6e'), (.7, '#2a1bd0')), I['Base Color']); I['Roughness'].default_value = 1; I['Sheen Weight'].default_value = .5; I['Sheen Tint'].default_value = (*lin('#5a4bff'), 1); bump(n.outputs[0], .8, .03)
    if name == 'Copper':
        n = noise(2.2, 9, .6); L(ramp(n.outputs[0], (.3, '#c4622f'), (.62, '#f0925c')), I['Base Color']); I['Metallic'].default_value = 1; q = noise(5, 12, .8); r = N('ShaderNodeMapRange'); r.inputs[3].default_value = .16; r.inputs[4].default_value = .42; L(q.outputs[0], r.inputs[0]); L(r.outputs[0], I['Roughness'])
    return m

ROOM = {}
for i, (name, wall, floor, table, letter, lacquer) in enumerate(ROOMS):
    col = []; x = i * W; cx = x + W / 2
    mw, mf, mt, ml, mk = painted(name + 'wall', wall), painted(name + 'floor', floor), painted(name + 'table', table), painted(name + 'letter', letter), mat(name + 'lacquer', lacquer, .18, Coat_Weight=1, Coat_Roughness=.04)
    raw = material_of(name)
    box(x, x + W, -3.2, D, -.3, 0, mf, col); box(x, x + W, D, D + .3, 0, H, mw, col)
    # the name, painted on the wall
    f = bpy.data.fonts.load(f'{HERE}/fonts/{name}.ttf'); bpy.ops.object.text_add(location=(cx, D - .012, 3.05), rotation=(math.pi / 2, 0, 0)); o = bpy.context.object; o.data.body = name; o.data.font = f; o.data.size = 4.7; o.data.align_x = 'CENTER'; o.data.fill_mode = 'FRONT'; bpy.ops.object.convert(target='MESH'); add(bpy.context.object, ml, col)
    # the table
    box(cx - PX, cx + PX, PY0, PY1, 0, PZ, mt, col, bevel=.05)
    def cone(x, y, r, h, small, big, grain):
        bpy.ops.mesh.primitive_cone_add(vertices=150, radius1=r, radius2=.03, depth=h, end_fill_type='NOTHING', location=(x, y, h / 2)); o = bpy.context.object; slices(o, round(math.hypot(r, h) / (6.283 * r / 150) * .8)); lay(o); rough_up(o, small, grain); rough_up(o, big, r * .7); bpy.ops.object.shade_smooth(); return add(o, raw, col)
    if name == 'Salt':
        cone(cx + 4.0, 6.5, 2.7, 3.3, .1, .32, .2)
        for k in range(16): a = random.uniform(3.2, 6.2); q = random.uniform(2.3, 3.1); z = random.uniform(.18, .5); px, py = cx + 4.0 + q * math.cos(a), 6.5 + .8 * q * math.sin(a); box(px - z / 2, px + z / 2, py - z / 2, py + z / 2, 0, z, raw, col, .03)
        cyl(cx - 4.9, 7.0, 0, 4.4, .85, mt, col)
    if name == 'Cork':
        for dx, y, q, h in [(-5.0, 6.7, 1.05, 3.6), (-3.3, 7.2, .8, 2.3), (-3.9, 5.6, .62, 1.35)]: cyl(cx + dx, y, 0, h, q, raw, col)
        for k in range(5): box(cx + 2.6 + k * .76, cx + 3.36 + k * .76, 5.8, 8.3, 0, .55 * (k + 1), mt, col, .03)
        ball(cx + 5.95, 7.0, 2.75 + .85, .85, raw, col)
    if name == 'Marble':
        for k, w2 in enumerate([3.3, 2.75, 2.2, 1.6]): box(cx + 4.2 - w2 / 2 + (.16 if k % 2 else -.12), cx + 4.2 + w2 / 2, 5.6, 7.9, k * .62, k * .62 + .62, raw, col, .04)
        ball(cx + 4.2, 6.75, 2.48 + .85, .85, raw, col); cyl(cx - 4.6, 6.9, 0, 5.9, .68, raw, col); cyl(cx - 4.6, 6.9, 5.9, 6.25, .98, raw, col); cyl(cx - 4.6, 6.9, 0, .42, .98, raw, col)
    if name == 'Wool':
        for dx, y, q, z in [(-4.4, 6.4, 1.7, 1.6), (-2.2, 7.3, 1.05, 1.0), (-4.0, 6.9, 1.0, 3.85)]: o = ball(cx + dx, y, z, q, raw, col, 6); rough_up(o, .1, .13, kind='VORONOI'); rough_up(o, .14, .8)
        cyl(cx + 4.3, 7.6, 2.4, 2.9, 2.0, mt, col, rot=(math.pi / 2, 0, 0)); box(cx + 3.0, cx + 5.6, 6.6, 8.2, 0, .62, mt, col, .04)
    if name == 'Indigo':
        cone(cx + 4.0, 6.5, 2.1, 4.0, .05, .16, .1); cone(cx + 1.9, 7.3, 1.05, 1.9, .04, .1, .1); cone(cx + 5.6, 4.9, .7, 1.2, .03, .07, .1)
        cyl(cx - 4.7, 7.0, 0, 3.1, 1.05, mt, col); ball(cx - 4.7, 7.0, 3.1 + 1.0, 1.0, mk, col)
    if name == 'Copper':
        for k in range(9): bpy.ops.mesh.primitive_torus_add(major_radius=1.55 - .03 * (k % 2), minor_radius=.2, major_segments=160, minor_segments=24, location=(cx - 4.4, 6.5, .2 + k * .385)); bpy.ops.object.shade_smooth(); add(bpy.context.object, raw, col)
        for k, (dx, w2, h, lean) in enumerate([(3.6, 2.3, 4.3, .16), (5.0, 1.7, 3.2, .2), (2.5, 1.2, 2.2, .24)]):
            o = box(cx + dx - w2 / 2, cx + dx + w2 / 2, 0, .07, 0, h, raw, col, .012); o.location = (cx + dx, D - .35 - math.sin(lean) * h / 2 - .35 * k, h / 2 * math.cos(lean)); o.rotation_euler = (-lean, 0, 0)
    ROOM[i] = col
# Dividing walls. Each opening shows the next colour, and the sun throws its shape on the back wall.
OPEN = [('round', 3.7, 1.75), ('arch', 3.3, 1.55), ('steps', 5.6, 3.0), ('round', 4.1, 1.45), ('arch', 3.9, 1.35)]
for i in range(7):
    x = i * W; own = min(i, 5); m = painted(f'side{i}', ROOMS[own][1]); col = []
    o = box(x - T / 2, x + T / 2, -.6, D, 0, H, m, col)
    if 0 < i < 6: cut(o, OPEN[i - 1][0], x, OPEN[i - 1][1], OPEN[i - 1][2], 3.9)
    if 0 < i < 6:   # the left face belongs to the room on its left
        o.data.materials.append(painted(f'side{i}l', ROOMS[i - 1][1]))
        for p in o.data.polygons:
            if p.normal.x < -.5: p.material_index = 1
    ROOM[own] += col

if MODE == 'preview':
    for i, (name, *_rest) in enumerate(ROOMS):
        cx = i * W + W / 2; raw = bpy.data.materials[name]; lac = bpy.data.materials[name + 'lacquer']
        for side in (-1, 1):
            for lvl in range(9):
                y = PY0 + .34
                for q in range(random.randint(1, 5)):
                    h = random.choice([.2, .3, .45, .7, 1.0, 1.5]) * (1.15 - lvl * .05); x = cx + side * (.62 + lvl * .47)
                    if y > PY1 - .2: break
                    if side > 0: box(x - .19, x + .19, y - .19, y + .19, PZ, PZ + h, raw, None, .03)
                    else:
                        n = max(1, round(h / .075))
                        for k in range(n): cyl(x + random.uniform(-.008, .008), y + random.uniform(-.008, .008), PZ + k * .075, PZ + k * .075 + .068, .185, lac, None, 40, .016)
                    y += .45
sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 3.2; sun.angle = math.radians(1.1); sun.color = (1, .93, .80); so = bpy.data.objects.new('sun', sun); sc.collection.objects.link(so); so.rotation_euler = Vector((.60, .92, -.82)).to_track_quat('-Z', 'Y').to_euler()
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.86, .93, 1, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .72
r = sc.render; r.engine = 'CYCLES'; c = sc.cycles; c.samples = SPP; c.use_denoising = True; c.max_bounces = 8; c.use_adaptive_sampling = True; c.adaptive_threshold = .03
p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices(); [setattr(d, 'use', True) for d in p.devices]; c.device = 'GPU'
views = [v.name for v in type(sc.view_settings).bl_rna.properties['view_transform'].enum_items] if hasattr(type(sc.view_settings).bl_rna.properties['view_transform'], 'enum_items') else []
sc.view_settings.view_transform = 'Khronos PBR Neutral'
if MODE == 'preview':
    r.resolution_x, r.resolution_y, r.resolution_percentage = 1600, 900, SCALE
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co; cam.lens = 35
    def shoot(n, pos, look, lens=35): co.location = pos; co.rotation_euler = (Vector(look) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler(); cam.lens = lens; r.filepath = f'{OUT}/{n}.png'; bpy.ops.render.render(write_still=True); print('SHOT', n, flush=True)
    for i in ONLY: shoot(ROOMS[i][0].lower(), (i * W + W / 2, -11.2, 3.5), (i * W + W / 2, 4, 3.0), 31)
    if len(list(ONLY)) == 6: shoot('row', (W * 1.5 + W / 2, -34, 4.5), (W * 1.5 + W / 2, 4, 3.2), 30)

def select(objs, active=None):
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in objs]; bpy.context.view_layer.objects.active = active or objs[0]
def wrap(o):
    """Cuts a pile or a ball open at the back, where nobody looks."""
    import bmesh
    b = bmesh.new(); b.from_mesh(o.data); xs = [v.co for v in b.verts]; my = (min(v.y for v in xs) + max(v.y for v in xs)) / 2; rad = (max(v.x for v in xs) - min(v.x for v in xs)) / 2
    bmesh.ops.delete(b, geom=[f for f in b.faces if f.calc_center_median().y > my + rad * .62], context='FACES'); b.to_mesh(o.data); b.free()
def lighten(o, target):
    n = len(o.data.polygons)
    if n > target: d = o.modifiers.new('dec', 'DECIMATE'); d.ratio = target / n; bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='dec')
def drop_unseen(o):
    """Faces the camera can never see would only waste the picture."""
    import bmesh
    b = bmesh.new(); b.from_mesh(o.data); b.transform(o.matrix_world); o.matrix_world.identity(); gone = []
    for f in b.faces:
        n, c = f.normal, f.calc_center_median()
        if (n.z < -.95 and c.z < .02) or (n.z > .95 and c.z > H - .02) or (n.y > .95) or (n.z < -.95 and c.z < -.2) or c.y > D + .02 or (c.z < -.01 and n.y > -.5): gone.append(f)
    bmesh.ops.delete(b, geom=gone, context='FACES'); b.to_mesh(o.data); b.free()
def save(img, path, gain):
    """Linear light to an ordinary picture, with a little dither so that smooth walls do not band."""
    import numpy as np
    a = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32); img.pixels.foreach_get(a); a = a.reshape(img.size[1], img.size[0], 4)[..., :3] * gain; a = np.clip(a, 0, 1); a = np.where(a <= .0031308, a * 12.92, 1.055 * np.power(np.maximum(a, 1e-8), 1 / 2.4) - .055)
    a = np.clip(a * 255 + np.random.default_rng(1).uniform(-.5, .5, a.shape), 0, 255) / 255; o = bpy.data.images.new('out', img.size[0], img.size[1]); q = np.ones((img.size[1], img.size[0], 4), dtype=np.float32); q[..., :3] = a; o.colorspace_settings.name = 'Non-Color'; o.pixels.foreach_set(q.ravel()); o.filepath_raw = path; o.file_format = 'PNG'; o.save()
GAIN = .62   # keep in step with src/scene/rooms.ts
if MODE == 'bake':
    SIZE = SCALE if SCALE > 200 else 2048
    c.samples = SPP; r.bake.margin = 6; r.bake.use_pass_glossy = False
    try: r.bake.use_denoising = True
    except Exception: pass
    for i in ONLY:
        name = ROOMS[i][0]; shiny = {name + 'lacquer'} | ({'Copper'} if name == 'Copper' else set())
        live = [o for o in ROOM[i] if o.data.materials[0].name in shiny]; still = [o for o in ROOM[i] if o not in live]
        for o in still + live: lighten(o, 14000 if o.name.startswith('Cone') else 5200)
        for o in still: drop_unseen(o)
        table = [o for o in still if o.data.materials[0].name == name + 'table']
        for o in still:   # more picture for what is near and looked at
            select([o])
            if o.name.startswith(('Cone', 'Icosphere')): wrap(o); continue
            bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=1.05, island_margin=.0); bpy.ops.object.mode_set(mode='OBJECT')
        select(still); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
        for o in still:
            k = 1.7 if o in table else .55 if o.data.materials[0].name == name + 'floor' else 1.0
            if k != 1:
                for u in o.data.uv_layers.active.data: u.uv *= k
        select(still); bpy.ops.object.join(); o = bpy.context.object; o.name = name.lower()
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(margin=.0022, rotate=True); bpy.ops.object.mode_set(mode='OBJECT')
        img = bpy.data.images.new(name + 'bake', SIZE, SIZE, float_buffer=True); img.colorspace_settings.name = 'Linear Rec.709'
        for m in {m for m in o.data.materials if m}: n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = img; m.node_tree.nodes.active = n
        select([o]); bpy.ops.object.bake(type='COMBINED', pass_filter={'EMIT', 'DIRECT', 'INDIRECT', 'COLOR', 'DIFFUSE', 'TRANSMISSION'}); save(img, f'{OUT}/{name.lower()}.png', GAIN)
        plain = bpy.data.materials.new('baked'); o.data.materials.clear(); o.data.materials.append(plain)
        for q in live: q.name = ('lacquer' if q.data.materials[0].name.endswith('lacquer') else 'raw') + '_' + q.name; q.data.materials.clear(); [q.data.uv_layers.remove(u) for u in list(q.data.uv_layers)]
        for q in [o] + live: select([q]); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); q.data.transform(__import__('mathutils').Matrix.Translation((-(i * W + W / 2), 0, 0)))
        select([o] + live); bpy.ops.export_scene.gltf(filepath=f'{OUT}/{name.lower()}.glb', use_selection=True, export_yup=True, export_materials='NONE', export_normals=True); print('BAKED', name, len(o.data.polygons), flush=True)
        for q in [o] + live: q.data.transform(__import__('mathutils').Matrix.Translation((i * W + W / 2, 0, 0)))   # the neighbours still need its light
        # it is only seen by later rooms, so give it back its colour
        em = plain.node_tree if plain.use_nodes else None
if MODE == 'tiles':
    """The six materials as small pictures, for the blocks of the orders."""
    for (name, *_x) in ROOMS:
        bpy.ops.mesh.primitive_plane_add(size=1.3, location=(0, -60, 0)); o = bpy.context.object; o.data.materials.append(bpy.data.materials[name]); t = bpy.data.materials[name].node_tree
        for kind, args in (('color', dict(type='DIFFUSE', pass_filter={'COLOR'})), ('normal', dict(type='NORMAL')), ('rough', dict(type='ROUGHNESS'))):
            img = bpy.data.images.new(f'{name}{kind}', 512, 512, float_buffer=True); img.colorspace_settings.name = 'Linear Rec.709' if kind == 'color' else 'Non-Color'; n = t.nodes.new('ShaderNodeTexImage'); n.image = img; t.nodes.active = n
            metal = t.nodes['Principled BSDF'].inputs['Metallic'].default_value
            if kind == 'color': t.nodes['Principled BSDF'].inputs['Metallic'].default_value = 0
            c.samples = 16; select([o]); bpy.ops.object.bake(margin=0, **args); t.nodes['Principled BSDF'].inputs['Metallic'].default_value = metal
            if kind == 'color': save(img, f'{OUT}/tile-{name.lower()}-color.png', 1.0)
            else: img.filepath_raw = f'{OUT}/tile-{name.lower()}-{kind}.png'; img.file_format = 'PNG'; img.save()
        bpy.data.objects.remove(o); print('TILE', name, flush=True)
