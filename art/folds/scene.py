"""Build the looping relief, save its editable Blender scene, and render square source frames.

blender -b -P scene.py -- /tmp/pod-guts-folds [--proof]
"""
import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
out = Path(args[0])
out.mkdir(exist_ok=True, parents=True)
fps = 120
frames = 8 * fps
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "BLENDER_WORKBENCH"
scene.display.shading.light = "STUDIO"
scene.display.shading.studio_light = "paint.sl"
scene.display.shading.color_type = "MATERIAL"
scene.display.shading.show_specular_highlight = True
scene.display.shading.show_shadows = False
scene.display.shading.show_cavity = False
scene.display.shading.background_type = "WORLD"
scene.display.render_aa = "FXAA"
scene.world = bpy.data.worlds.new("Night")
scene.world.color = (.002, .003, .005)
scene.view_settings.view_transform = "Standard"
scene.render.film_transparent = True

def material(name, rgb, metal, rough):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*rgb, 1)
    m.metallic = metal
    m.roughness = rough
    return m

materials = [
    material("Pewter", (.48,.52,.57), .26,.30),
    material("Smoked silver", (.26,.32,.38), .19,.36),
    material("Tarnished gold", (.54,.32,.15), .20,.31),
    material("Midnight", (.09,.12,.18), .10,.48),
    material("Soft nickel", (.34,.37,.40), .25,.34),
]

def sheet(name, layer, count, profile):
    # Each ribbon has a shallow crest, giving the studio light a reciprocal pair of edges.
    run = 104
    us, xs, crests, faces, slots = [], [], [], [], []
    for lane in range(count):
        start = len(xs)
        for j in range(run+1):
            for offset, crest in [(-.40,0),(-.08,.030),(.22,.021),(.40,0)]:
                us.append(-1+2*(lane+.5+offset)/count)
                xs.append(-12+24*j/run)
                crests.append(crest)
        for j in range(run):
            for k in range(3):
                a = start + 4*j + k
                faces.append((a,a+4,a+5,a+1))
                slots.append(profile(lane,k))
    x, u, ridge = np.array(xs), np.array(us), np.array(crests)
    def pose(t):
        st, ct = np.sin(t), np.cos(t)
        if layer == 0:
            # A wide fan rolls across the camera, narrows to a waist, and opens again.
            theta = .55*x + .72 + .64*np.sin(.39*x-t)
            width = 2.75 + .48*np.cos(.32*x + .55*ct)
            mid = 1.02*np.sin(.52*x + .55*st) + .49*np.sin(.91*x - .48*ct)
            px = x + 1.02*u*np.sin(.50*x+.78*ct)
            py = -.5 + .92*np.cos(.48*x-.35*ct) + width*u*np.sin(theta)
            pz = mid + width*u*np.cos(theta) + .95*(u*u-.30)*np.sin(.71*x+.88*st)
        else:
            theta = -.39*x + 1.9 + .61*np.cos(.34*x+t)
            width = 2.24 + .50*np.cos(.37*x-.50*st)
            px = x + .88*u*np.cos(.40*x-.70*st)
            py = 3.5 + .64*np.sin(.55*x+.42*ct) + width*u*np.sin(theta)
            pz = .74 -1.72*np.sin(.49*x-.65+.62*ct) + width*u*np.cos(theta) + .58*u*u*np.sin(.82*x-.4*st)
        return np.stack((px, py-ridge*np.cos(theta), pz+ridge*np.sin(theta)),axis=-1)
    samples = np.array([pose(i*math.tau/16) for i in range(16)])
    harmonics = np.fft.rfft(samples,axis=0)/len(samples)
    basis = harmonics[0].real
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(basis.tolist(), [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    for mat in materials:
        mesh.materials.append(mat)
    mesh.polygons.foreach_set("material_index", np.array(slots,dtype=np.int32))
    obj.shape_key_add(name="Rest")
    for n in range(1,4):
        for fun,delta in [("cos",2*harmonics[n].real),("sin",-2*harmonics[n].imag)]:
            key = obj.shape_key_add(name=f"{fun} {n}")
            key.data.foreach_set("co", np.asarray(basis+delta,dtype=np.float32).ravel())
            key.slider_min = -1
            key.driver_add("value").driver.expression = f"{fun}((frame-1)*{n}*2*pi/{frames})"
    return obj

def foreground(lane,facet):
    if lane in (10,11,12) or lane==38:
        return 2
    return 0 if facet!=2 and lane%9 else 4

sheet("Fold / near", 0, 51, foreground)
sheet("Fold / far", 1, 43, lambda lane,k: 1 if (lane%7==0 or k==0) else 3)
camera_data = bpy.data.cameras.new("Gallery camera")
camera = bpy.data.objects.new("Gallery camera",camera_data)
scene.collection.objects.link(camera)
camera.location = (.45,-17,5.1)
camera.rotation_euler = (Vector((0,0,.32))-camera.location).to_track_quat("-Z","Y").to_euler()
camera_data.type = "ORTHO"
camera_data.ortho_scale = 14.0
scene.camera = camera
scene.frame_start = 1
scene.frame_end = frames
scene.render.fps = fps
scene.render.resolution_x = 768
scene.render.resolution_y = 768
scene.render.resolution_percentage = 100
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.compression = 12
scene.render.filepath = "//folds-"
for area in bpy.context.screen.areas:
    if area.type == "VIEW_3D":
        area.spaces.active.region_3d.view_perspective = "CAMERA"
        area.spaces.active.shading.color_type = "MATERIAL"
scene.frame_set(1)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(Path(__file__).resolve().with_name("folds.blend")),compress=True)
(out / "loop.json").write_text(json.dumps({"frames": frames, "fps": fps}))
for frame in (range(1, frames+1, frames//4) if "--proof" in args else range(1,frames+1)):
    scene.frame_set(frame)
    scene.render.filepath = str(out / f"fold-{frame:03d}.png")
    bpy.ops.render.render(write_still=True)
