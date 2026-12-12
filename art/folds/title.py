"""Render the animated letter faces, bevels and sides for the ASCII title."""
import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np

out, font_path = map(Path, sys.argv[sys.argv.index("--") + 1:])
out.mkdir(exist_ok=True, parents=True)
loop = json.loads((Path(__file__).resolve().parents[2] / "src/lib/folds.json").read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "BLENDER_WORKBENCH"
scene.display.shading.light = "FLAT"
scene.display.shading.color_type = "MATERIAL"
scene.display.shading.show_shadows = False
scene.display.shading.show_specular_highlight = False
scene.display.render_aa = "FXAA"
scene.render.film_transparent = True
scene.render.resolution_percentage = 100
scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "Standard"
scene.render.fps = loop["fps"]
scene.frame_end = loop["frames"]
font = bpy.data.fonts.load(str(font_path))

def mask(name, color):
    material = bpy.data.materials.new(name)
    material.diffuse_color = (*color, 1)
    return material

front = mask("Face", (1, 0, 0))
bevel = mask("Bevel", (0, 1, 0))
sides = [mask(f"Side {i}", (0, 0, (.25 + .75*i/15)**2.2)) for i in range(16)]

letters = []
cursor = 0
for char in "Pod Guts":
    if char == " ":
        split = cursor + .13
        cursor += .26
        continue
    curve = bpy.data.curves.new(char, "FONT")
    curve.body = char
    curve.font = font
    curve.extrude = .115
    curve.bevel_depth = .010
    curve.bevel_resolution = 3
    curve.resolution_u = 16
    obj = bpy.data.objects.new(char, curve)
    scene.collection.objects.link(obj)
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    for material in [front, bevel, *sides]:
        obj.data.materials.append(material)
    for poly in obj.data.polygons:
        nx, ny, nz = poly.normal
        if nz > .998:
            poly.material_index = 0
        elif nz > .16:
            poly.material_index = 1
        else:
            shade = max(0, min(15, round(7.5 + 6*nx + 4*ny)))
            poly.material_index = 2 + shade
    points = np.array([tuple(v.co) for v in obj.data.vertices])
    left, right = points[:,0].min(), points[:,0].max()
    width = right - left
    # A local pivot lets each letter turn through the wave on its own baseline.
    points[:,0] -= (left + right)/2
    points[:,1] -= .28
    obj.data.vertices.foreach_set("co", points.astype(np.float32).ravel())
    obj.data.update()
    obj.location.x = cursor + width/2
    cursor += width + .065
    letters.append(obj)

camera = bpy.data.objects.new("Orthographic title camera", bpy.data.cameras.new("Camera"))
scene.collection.objects.link(camera)
scene.camera = camera
camera.data.type = "ORTHO"
margin = .19
width = cursor - .065 + 2*margin
camera.data.ortho_scale = width
camera.location = ((cursor-.065)/2, -.040, 8)
scene.render.resolution_x = 1120
scene.render.resolution_y = math.ceil(1.17 / width * scene.render.resolution_x)
split_px = round((split + margin) / width * scene.render.resolution_x)
(out / "title-layout.json").write_text(json.dumps({"split": split_px}))

for frame in range(loop["frames"]):
    phase = math.tau * frame / loop["frames"]
    for index, obj in enumerate(letters):
        wave = 2*phase - .72*index
        pitch = -12 + 17*math.sin(wave + .8)
        yaw = -9 + 34*math.sin(wave)
        roll = 5.5*math.sin(wave - .6)
        obj.rotation_euler = tuple(map(math.radians, (pitch, yaw, roll)))
        obj.scale.z = 1 + .30*math.sin(wave + .4)
        obj.location.y = .084*math.sin(wave + .3) + .019*math.sin(phase - .5*index)
    scene.render.filepath = str(out / f"letters-{frame:03d}.png")
    bpy.ops.render.render(write_still=True)
