"""Build the Page Guts terminal. Run with Blender -b -P scene.py -- /tmp/frames."""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

out = Path(sys.argv[sys.argv.index("--") + 1])
out.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def material(name, color):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    surface = mat.node_tree.nodes.get("Principled BSDF")
    surface.inputs["Base Color"].default_value = (*color, 1)
    surface.inputs["Roughness"].default_value = .72
    return mat


shell = material("Injection-moulded shell", (.73, .73, .71))
ceramic = material("Ceramic highlights", (.94, .94, .92))
steel = material("Bare aluminium", (.36, .37, .35))
graphite = material("Charcoal plastic", (.085, .087, .083))
rubber = material("Rubber", (.022, .023, .021))
screen = material("CRT glass", (.047, .047, .043))
red = material("Vermilion insulation", (1.0, .075, .009))
silver = material("Conductors", (.58, .57, .54))

def box(name, loc, size, mat, radius=.03, parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if radius:
        bevel = obj.modifiers.new("Moulded edges", "BEVEL")
        bevel.width = radius
        bevel.segments = 4
        obj.modifiers.new("Face normals", "WEIGHTED_NORMAL")
    obj.data.materials.append(mat)
    obj.parent = parent
    obj.location = loc
    return obj

def cable(name, points, radius, mat, parent=None):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.resolution_u = 18
    curve.bevel_depth = radius
    curve.bevel_resolution = 4
    spline = curve.splines.new("BEZIER")
    spline.bezier_points.add(len(points) - 1)
    for point, co in zip(spline.bezier_points, points):
        point.co = co
        point.handle_left_type = point.handle_right_type = "AUTO"
    obj = bpy.data.objects.new(name, curve)
    scene.collection.objects.link(obj)
    obj.parent = parent
    obj.data.materials.append(mat)
    return obj

def post(name, loc, radius, length, mat, axis="Z", parent=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=radius, depth=length)
    obj = bpy.context.object
    obj.name = name
    obj.parent = parent
    obj.location = loc
    obj.rotation_euler = {"X": (0, math.pi/2, 0), "Y": (math.pi/2, 0, 0), "Z": (0, 0, 0)}[axis]
    obj.data.materials.append(mat)
    return obj

# The front moulding stays on the chassis when the service door swings out.
box("Front moulding", (0,-.96,1.87), (3.04,.46,3.42), shell,.18)
box("CRT bezel", (0,-1.19,2.18), (2.55,.19,2.14), graphite,.14)
box("Glass surround", (0,-1.286,2.18), (2.32,.11,1.91), rubber,.075)
box("Tube face", (0,-1.34,2.18), (2.18,.105,1.74), screen,.095)

# Two angular chevrons and a slash are phosphor strokes on the glass.
for name, a, b in [("left upper",(-.62,2.16),(-.30,2.42)),("left lower",(-.62,2.16),(-.30,1.90)),
                   ("slash",(-.12,1.80),(.14,2.54)),("right upper",(.63,2.16),(.31,2.42)),
                   ("right lower",(.63,2.16),(.31,1.90))]:
    x1,z1 = a
    x2,z2 = b
    stroke = box(name,((x1+x2)/2,-1.41,(z1+z2)/2),(math.hypot(x2-x1,z2-z1),.028,.102),red,.012)
    stroke.rotation_euler.y = -math.atan2(z2-z1,x2-x1)

box("Floppy recess",(.55,-1.211,.70),(1.17,.062,.18),graphite,.04)
box("Floppy slot",(.50,-1.245,.72),(.94,.032,.046),rubber,.015)
box("Eject", (1.1,-1.242,.51),(.12,.026,.055),steel,.012)
for i in range(6):
    box("Speaker slot",(-1.13+i*.105,-1.2,.70),(.043,.04,.35),graphite,.018)
box("Power lamp",(-1.16,-1.215,.40),(.14,.04,.075),red,.018)
box("Foot plinth",(0,.04,.19),(2.77,2.48,.28),graphite,.10)
box("Chassis floor",(0,.07,.38),(2.91,2.16,.18),shell,.06)
box("Back moulding",(0,1.10,1.91),(2.96,.18,3.20),shell,.09)
box("Left case wall",(-1.42,.08,1.92),(.15,2.10,3.20),shell,.07)
box("Top deck",(0,.08,3.45),(3.03,2.17,.25),shell,.10)
for i in range(10):
    box("Top cooling slot",(.23,.92-i*.085,3.577),(1.83,.039,.015),graphite,.01)

# Horizontal cards, pinned ICs, heat fins and the three rising cable looms.
for level,z in enumerate([.63,1.24,1.88]):
    box("Logic board",(.47,.12,z),(1.79,1.79,.105),graphite,.025)
    box("Card edge",(1.36,.12,z),(.066,1.80,.072),silver,.01)
    for j in range(11):
        box("Edge fingers",(1.39,-.62+j*.14,z+.043),(.08,.055,.026),ceramic,.004)
    for x,y in [(1.02,-.39),(.68,.29),(1.07,.62)]:
        box("Integrated circuit",(x,y,z+.095),(.31,.38,.11),rubber,.018)
        for pin in range(4):
            box("Chip lead",(x,y-.14+pin*.09,z+.054),(.40,.029,.025),silver,.004)
for i in range(6):
    box("Cooling fin",(.12+i*.12,.45,2.29),(.052,.74,.57),steel,.012)
for i in range(3):
    stagger = i*.17
    points=[(1.08,-.63+stagger,.72),(1.50,-.54+stagger,.88),
            (1.57,-.26+stagger,1.40),(1.55,.19+stagger,1.73),
            (1.42,.40+stagger,2.25),(.99,.59+stagger,2.58),(.68,.55+stagger,2.84)]
    cable("Power loom", points,.067, red)
for j in range(3):
    post("Capacitor",(.80,-.50+j*.34,2.13),.105,.32,steel)
    post("Capacitor lid",(.80,-.50+j*.34,2.302),.094,.026,ceramic)

# The outside has a stamped grille. Opening the door reveals its orange fan.
door=bpy.data.objects.new("Service door hinge",None)
scene.collection.objects.link(door)
door.location = (1.46,1.00,1.89)
box("Access panel",(.02,-.91,0),(.17,1.95,3.06),shell,.075,door)
for i in range(11):
    box("Stamped louvre",(.109,-.89,.91-i*.134),(.024,1.36,.054),graphite,.014,door)
for y in [-1.72,-.13]:
    for z in [-1.32,1.32]:
        post("Panel fastener",(.12,y,z),.052,.03,graphite,"X",door)
box("Fan mounting plate",(-.09,-.92,.12),(.17,1.44,1.43),graphite,.085,door)
post("Fan well",(-.206,-.92,.12),.599,.10,rubber,"X",door)
for i in range(7):
    angle=i*math.tau/7
    blade=box("Fan blade",(-.277,-.92+.33*math.cos(angle),.12+.33*math.sin(angle)),(.095,.45,.174),red,.075,door)
    blade.rotation_euler.x=angle+.56
post("Fan hub",(-.34,-.92,.12),.173,.10,steel,"X",door)
for j in range(4):
    box("Panel rib",(-.10,-.90,-.85-j*.12),(.10,1.38,.038),steel,.01,door)
bpy.context.preferences.edit.keyframe_new_interpolation_type = "LINEAR"
for frame,angle in [(1,0),(9,113)]:
    door.rotation_euler.z=math.radians(angle)
    door.keyframe_insert(data_path="rotation_euler",frame=frame)

# A slightly raked separate keyboard with stepped rows, spacebar and coiled lead.
box("Keyboard lower shell",(0,-2.08,.18),(3.00,1.08,.23),graphite,.09)
bed=box("Keyboard top",(0,-2.08,.31),(3.09,1.10,.21),shell,.09)
bed.rotation_euler.x=math.radians(5)
for row in range(4):
    y=-1.72-row*.218
    for col in range(12):
        if row==3 and 3<=col<=8:
            continue
        box("Keycap",(-1.31+col*.235,y,.467-row*.018),(.197,.177,.102),ceramic if row else steel,.034)
box("Space bar",(-.02,-2.375,.413),(1.37,.174,.095),ceramic,.035)
cable("Keyboard cord",[(-1.28,-1.68,.27),(-1.70,-1.58,.13),(-1.75,-1.08,.16),(-1.38,-.62,.29)],.045,graphite)

cam_data=bpy.data.cameras.new("Axonometric lens")
cam=bpy.data.objects.new("Camera",cam_data)
scene.collection.objects.link(cam)
view=Vector((7.9,-12.8,6.35)).normalized()
target=Vector((.48,-.38,1.68))
cam.location=target+view*14
cam.rotation_euler=(-view).to_track_quat("-Z","Y").to_euler()
cam_data.type="ORTHO"
cam_data.ortho_scale=7.50
scene.camera=cam

scene.render.engine="CYCLES"
scene.cycles.samples=10
scene.cycles.use_denoising=True
def light(name,loc,power,size):
    data=bpy.data.lights.new(name,"AREA")
    data.energy=power
    data.shape="DISK"
    data.size=size
    obj=bpy.data.objects.new(name,data)
    scene.collection.objects.link(obj)
    obj.location=loc
    obj.rotation_euler=(Vector((0,0,1.5))-obj.location).to_track_quat("-Z","Y").to_euler()
light("Large softbox",(-4,-6,9),650,6)
light("Service light",(6,-2,5),380,4)
light("Rim",(2,5,7),450,4)
world=bpy.data.worlds.new("Paper studio")
scene.world=world
world.color=(.34,.34,.34)
scene.view_settings.view_transform="Standard"
scene.render.film_transparent=True
scene.render.resolution_x=980
scene.render.resolution_y=770
scene.render.resolution_percentage=100
scene.render.image_settings.color_mode="RGBA"
scene.frame_start=1
scene.frame_end=9
scene.frame_set(9)
scene.render.filepath="//frame-"
for area in bpy.context.screen.areas:
    if area.type == "VIEW_3D":
        area.spaces.active.region_3d.view_perspective = "CAMERA"
        area.spaces.active.shading.color_type = "MATERIAL"
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(Path(__file__).resolve().parent/"terminal.blend"),compress=True)
for frame in [9,1,2,3,4,5,6,7,8]:
    scene.frame_set(frame)
    scene.render.filepath=str(out/f"frame-{frame}.png")
    bpy.ops.render.render(write_still=True)
