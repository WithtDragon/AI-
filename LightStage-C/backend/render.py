"""LightStage C · optional Blender 4.x batch renderer for the AMBRE test asset.

    blender -b --python-exit-code 1 -P backend/render.py -- scene.json --out renders --glb
    python backend/render.py scene.json --check

The JSON reader, camera math and procedural mesh checks use only the standard library.
The Blender-specific code is entered only for a real background render.
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
import re
import sys
from collections import Counter
from math import cos, sin, pi, radians


UNIT = 0.03  # metres per display unit
HEIGHT = 3.55
SCHEMA = "lightstage.studio/1"
PARTS = ("glass", "cap", "liquid", "label")


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


def numeric(obj, key, lo=None, hi=None):
    value = obj.get(key)
    require(type(value) in (int, float) and math.isfinite(value), f"Expected number: {key}")
    require((lo is None or value >= lo) and (hi is None or value <= hi),
            f"Out of range: {key}={value}")
    return value


def color(value):
    require(isinstance(value, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", value),
            f"Expected #RRGGBB: {value!r}")
    def linear(c):
        c = int(c, 16) / 255
        return c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
    return (*(linear(value[i:i+2]) for i in (1, 3, 5)), 1.0)


def read_scene(path):
    data = json.loads(path.read_text(encoding="utf-8-sig"))
    require(isinstance(data, dict) and data.get("schema") == SCHEMA,
            "Expected a lightstage.studio/1 scene file exported by C")
    for k in ("width", "height"):
        require(type(numeric(data, k, 1, 16384)) is int, f"Expected integer: {k}")
    require(type(data.get("transparent")) is bool, "Expected boolean: transparent")
    numeric(data, "exposure", -32, 32)
    for k in ("parts", "camera", "material", "environment"):
        require(isinstance(data.get(k), dict), f"Missing object: {k}")
    for k in PARTS:
        require(type(data["parts"].get(k)) is bool, f"Expected boolean: parts.{k}")
    cam = data["camera"]
    for k in ("yaw", "pitch", "panX", "panY"):
        numeric(cam, k)
    numeric(cam, "zoom", .01, 100)
    numeric(cam, "focal", 1, 2000)
    mat, env = data["material"], data["environment"]
    for k in ("liquid", "cap"):
        color(mat.get(k))
    numeric(mat, "roughness", 0, 1)
    for k in ("top", "bottom", "floor", "glow"):
        color(env.get(k))
    for k in ("brightness", "reflection", "glowX"):
        numeric(env, k)
    lights = data.get("lights")
    require(isinstance(lights, list) and len(lights) <= 64, "Missing or excessive lights")
    ids = set()
    for light in lights:
        require(isinstance(light, dict) and isinstance(light.get("id"), str),
                "Every light needs an id")
        require(light["id"] not in ids, "Duplicate light id")
        ids.add(light["id"])
        color(light.get("color"))
        require(type(light.get("on")) is bool, "Expected boolean: light.on")
        numeric(light, "power", 0, 10000)
        numeric(light, "size", .01, 5000)
        numeric(light, "azimuth")
        numeric(light, "elevation")
    return data


def direction(azimuth, elevation):
    """Front-end (x, y, z) mapped to Blender (x, -z, y)."""
    a, b = radians(azimuth), radians(elevation)
    return sin(a) * cos(b), -cos(a) * cos(b), sin(b)


def view(cfg):
    cam = cfg["camera"]
    aspect = cfg["width"] / cfg["height"]
    fraction = .68 * min(1., aspect / .80)
    distance = HEIGHT * UNIT * 70. / (24. * fraction * cam["zoom"])
    return {"eye": direction(cam["yaw"], cam["pitch"]), "distance": distance,
            "shift_x": -cam["panX"] * aspect, "shift_y": .02 - cam["panY"]}


def rect_loop(z, w, d, r, steps=12):
    # CCW rounded rectangle in Blender XY. Keep the straight spans between arcs.
    ring = []
    for j, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for i in range(steps + 1):
            a = pi / 2 * (j + i / steps)
            ring.append(((sx * (w - r) + r * cos(a)) * UNIT,
                         (sy * (d - r) + r * sin(a)) * UNIT, z * UNIT))
    return ring


def circle_loop(z, radius, ribs=0, depth=0.):
    n = ribs * 6 if ribs else 128
    ring = []
    for i in range(n):
        a = 2 * pi * i / n
        r = (radius - depth * (.5 + .5 * cos(ribs * a))) * UNIT
        ring.append((r * cos(a), r * sin(a), z * UNIT))
    return ring


def loft(rings):
    n = len(rings[0])
    require(all(len(row) == n for row in rings), "Ring vertex counts differ")
    verts = [v for ring in rings for v in ring]
    faces = [tuple(reversed(range(n)))]
    for j in range(len(rings) - 1):
        for i in range(n):
            a, b = n * j + i, n * j + (i + 1) % n
            faces.append((a, b, b + n, a + n))
    faces.append(tuple(range(len(verts) - n, len(verts))))
    return verts, faces


def geometry():
    # Outside up to the shoulder, then down the inside to the heavy glass base.
    glass = [
        (0., .970, .400, .095), (.006, 1., .43, .12),
        (.025, 1.028, .458, .148), (.05, 1.044, .474, .164),
        (.08, 1.05, .48, .17), (.105, 1.05, .48, .17),
        (2.35, 1.05, .48, .17), (2.37, 1.05, .48, .17),
    ]
    for i in range(1, 9):
        a = pi * i / 16
        w = .88 + .17 * cos(a)
        glass.append((2.37 + .17 * sin(a), w, w - .57, .085 + .085 * cos(a)))
    glass += [
        (2.54, .855, .285, .083), (2.54, .225, .209, .196),
        (2.54, .195, .18, .175), (2.46, .195, .18, .175),
        (2.46, .848, .278, .085), (2.45, .887, .317, .095),
        (2.425, .923, .353, .106), (2.39, .944, .374, .116),
        (2.35, .95, .38, .12), (.308, .95, .38, .12),
        (.26, .94, .37, .113), (.218, .91, .34, .108),
        (.198, .875, .305, .095), (.19, .834, .264, .085),
    ]
    juice = [
        (.194, .833, .263, .085), (.202, .873, .303, .095),
        (.222, .908, .338, .108), (.264, .938, .368, .113),
        (.31, .947, .377, .12), (2.182, .947, .377, .12),
        (2.193, .945, .375, .119), (2.19, .925, .355, .116),
        (2.19, .914, .344, .112),
    ]
    yield "Glass shell", "glass", "glass", loft([rect_loop(*p) for p in glass])
    yield "Amber perfume", "liquid", "liquid", loft([rect_loop(*p) for p in juice])
    neck = [(2.54, .283), (2.545, .301), (2.56, .31), (2.58, .31),
            (2.775, .31), (2.79, .305), (2.803, .288), (2.81, .276)]
    yield "Gold collar", "cap", "gold", loft([circle_loop(*p) for p in neck])
    cap = [(2.81, .485, 0.), (2.818, .51, .004), (2.84, .525, .011),
           (2.86, .525, .011), (3.50, .525, .011), (3.52, .525, .011),
           (3.54, .515, .004), (3.55, .492, 0.)]
    yield "Fluted cap", "cap", "cap", loft([circle_loop(z, r, 108, d) for z, r, d in cap])
    trim = [(2.824, .519), (2.828, .526), (2.858, .526), (2.862, .524)]
    yield "Gold trim", "cap", "gold", loft([circle_loop(*p) for p in trim])


def check_mesh(name, mesh):
    verts, faces = mesh
    edges = Counter()
    for face in faces:
        for i, a in enumerate(face):
            b = face[(i + 1) % len(face)]
            require(math.dist(verts[a], verts[b]) > 1e-9, f"Degenerate edge in {name}")
            edges[a, b] += 1
    require(all(n == 1 and edges[b, a] == 1 for (a, b), n in edges.items()),
            f"Mesh is not closed and consistently oriented: {name}")


def surface(name, tint, rough=.24, metal=0., transmission=0., ior=1.5, emit=0.):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    rgba = color(tint)
    mat.diffuse_color = rgba
    for key, value in [
        ("Base Color", rgba), ("Roughness", rough), ("Metallic", metal),
        ("Transmission Weight", transmission), ("IOR", ior),
        ("Emission Color", rgba), ("Emission Strength", emit),
    ]:
        bsdf.inputs[key].default_value = value
    return mat


def add_mesh(name, verts, faces, material, collection):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.materials.append(material)
    data.update()
    for poly in data.polygons:
        poly.use_smooth = len(poly.vertices) == 4
    obj = bpy.data.objects.new(name, data)
    collection.objects.link(obj)
    return obj


def make_product(scene, cfg, models):
    material = cfg["material"]
    textures = {
        "glass": surface("Glass · clear", "#fbfdff", material["roughness"], 0., 1., 1.49),
        "liquid": surface("Perfume · amber", material["liquid"], .025, 0., .88, 1.36),
        "gold": surface("Brushed gold", "#dfa454", .19, .91),
        "cap": surface("Satin cap", material["cap"], .27, .5),
        "letter": surface("Pale gold foil", "#ffe4a9", .24, .65, emit=.36),
    }
    product = bpy.data.collections.new("AMBRE · Editable parts")
    scene.collection.children.link(product)

    def mark(obj, part):
        obj["part_id"] = part
        obj.hide_render = obj.hide_viewport = not cfg["parts"][part]

    for name, part, material, (verts, faces) in models:
        obj = add_mesh(name, verts, faces, textures[material], product)
        mark(obj, part)

    # Type remains editable in the .blend master and is converted for the optional GLB.
    for line, z, width in (("AMBRE", 1.60, 1.42), ("N° 07", 1.24, .54),
                            ("EAU DE PARFUM", .58, .89)):
        curve = bpy.data.curves.new("Foil " + line, type="FONT")
        curve.body = line
        curve.align_x = "CENTER"
        curve.align_y = "CENTER"
        curve.space_character = 1.25
        curve.size = .01
        curve.extrude = .000008
        curve.materials.append(textures["letter"])
        label = bpy.data.objects.new(line, curve)
        product.objects.link(label)
        label.rotation_euler[0] = pi / 2
        label.location = (0, -.481 * UNIT, z * UNIT)
        bpy.context.view_layer.update()
        curve.size *= width * UNIT / max(label.dimensions.x, 1e-7)
        mark(label, "label")
    return product


def camera_and_lights(scene, cfg):
    from mathutils import Vector
    info = view(cfg)
    target = Vector((0., 0., HEIGHT * UNIT / 2.))
    cam_data = bpy.data.cameras.new("Studio camera")
    cam_data.lens = cfg["camera"]["focal"]
    cam_data.sensor_fit = "VERTICAL"
    cam_data.sensor_height = 24.
    cam_data.shift_x, cam_data.shift_y = info["shift_x"], info["shift_y"]
    cam_data.clip_start = .001
    cam_data.clip_end = 200.
    camera = bpy.data.objects.new("Studio camera", cam_data)
    scene.collection.objects.link(camera)
    camera.location = target + Vector(info["eye"]) * info["distance"]
    camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = camera

    for item in cfg["lights"]:
        data = bpy.data.lights.new(item["id"], "AREA")
        data.shape = "RECTANGLE"
        data.size_y = item["size"] / 100.
        data.size = data.size_y * (.22 if item["id"] == "rim" else .58)
        data.color = color(item["color"])[:3]
        data.energy = .28 * item["power"]
        lamp = bpy.data.objects.new("Light · " + item["id"], data)
        scene.collection.objects.link(lamp)
        lamp.hide_render = lamp.hide_viewport = not item["on"]
        pos = Vector(direction(item["azimuth"], item["elevation"]))
        lamp.location = target + pos * 1.15
        lamp.rotation_euler = (target - lamp.location).to_track_quat("-Z", "Y").to_euler()


def make_studio(scene, cfg):
    env = cfg["environment"]
    world = bpy.data.worlds.new("Studio ambience")
    scene.world = world
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Strength"].default_value = max(0., env["brightness"]) * .38
    bg.inputs["Color"].default_value = color(env["bottom"])
    if cfg["transparent"]:
        return

    # A seamless sweep with a colour gradient and a soft bright patch on the wall.
    # Coordinates are local to the backdrop so it can follow a horizontal camera orbit.
    zmax, half = .70, .95
    points = [(-1., 0.), (.135, 0.), (.18, 0.)]
    for i in range(1, 25):
        angle = pi / 2 * i / 24
        points.append((.18 + .16 * sin(angle), .16 - .16 * cos(angle)))
    points.extend([(.34, .18), (.34, zmax)])
    verts = [(x, y, z - .00001) for y, z in points for x in (-half, half)]
    faces = [(i, i+1, i+3, i+2) for i in range(0, len(verts) - 2, 2)]
    strength = max(0., env["brightness"])
    reflection = min(1., max(0., env["reflection"]))
    material = surface("Sweep · studio", env["floor"], .57 - .505 * reflection,
                       .12 + .63 * reflection)
    tree = material.node_tree
    nodes, link = tree.nodes, tree.links.new
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    tex = nodes.new("ShaderNodeTexCoord")
    tex.location = (-1400, 80)
    separate = nodes.new("ShaderNodeSeparateXYZ")
    separate.location = (-1190, 220)
    link(tex.outputs["Generated"], separate.inputs[0])
    grad = nodes.new("ShaderNodeValToRGB")
    grad.location = (-975, 330)
    ramp = grad.color_ramp
    ramp.interpolation = "EASE"
    ramp.elements[0].color = color(env["floor"])
    ramp.elements[1].color = color(env["top"])
    ramp.elements[1].position = .40
    ramp.elements.new(.07).color = color(env["bottom"])
    link(separate.outputs["Z"], grad.inputs[0])

    distance = nodes.new("ShaderNodeVectorMath")
    distance.operation = "DISTANCE"
    distance.location = (-975, -110)
    distance.inputs[1].default_value = (.5 + (env["glowX"] - .5) * .28, 1., .125)
    link(tex.outputs["Generated"], distance.inputs[0])
    falloff = nodes.new("ShaderNodeMapRange")
    falloff.location = (-760, -110)
    falloff.interpolation_type = "SMOOTHERSTEP"
    falloff.clamp = True
    for key, value in (("From Min", .0), ("From Max", .19), ("To Min", .62), ("To Max", .0)):
        falloff.inputs[key].default_value = value
    link(distance.outputs["Value"], falloff.inputs["Value"])
    mix = nodes.new("ShaderNodeMixRGB")
    mix.location = (-440, 220)
    link(falloff.outputs[0], mix.inputs[0])
    link(grad.outputs["Color"], mix.inputs[1])
    mix.inputs[2].default_value = color(env["glow"])
    link(mix.outputs[0], bsdf.inputs["Base Color"])
    link(mix.outputs[0], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = strength * .60
    sweep = add_mesh("Studio sweep", verts, faces, material, scene.collection)
    sweep.rotation_euler.z = radians(cfg["camera"]["yaw"])
    if scene.camera.location.z < 0:
        sweep.hide_render = True


def export_glb(product, path):
    bpy.ops.object.select_all(action="DESELECT")
    visible = [obj for obj in product.objects if not obj.hide_render]
    require(visible, "No visible product parts to export")
    text = [obj for obj in visible if obj.type == "FONT"]
    if text:
        for obj in text:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = text[0]
        bpy.ops.object.convert(target="MESH")
    for obj in product.objects:
        if not obj.hide_render:
            obj.select_set(True)
    status = bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB",
                                       use_selection=True, export_yup=True, export_extras=True)
    require("FINISHED" in status and path.is_file(), "GLB export failed")


def run(cfg, models, args):
    global bpy
    import bpy
    require(bpy.app.background, "Use Blender background mode (-b)")
    require(bpy.app.version >= (4, 0, 0), "Blender 4.x or newer required")
    out = args.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    paths = [out / "master.blend", out / "product.png"]
    if args.glb:
        paths.append(out / "product.glb")
    if any(p.exists() for p in paths):
        # Keep previous takes, using a fresh subdirectory when needed.
        index = 2
        while (out / f"take-{index:03d}").exists():
            index += 1
        out = out / f"take-{index:03d}"
        out.mkdir()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "LightStage C"
    scene["studio_schema"] = SCHEMA
    scene["project_name"] = str(cfg.get("name", "AMBRE"))
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.length_unit = "MILLIMETERS"
    scene.render.engine = "CYCLES"
    scene.cycles.samples = args.samples
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 16
    scene.cycles.transmission_bounces = 12
    scene.cycles.transparent_max_bounces = 12
    scene.render.resolution_x = cfg["width"]
    scene.render.resolution_y = cfg["height"]
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = cfg["transparent"]
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA" if cfg["transparent"] else "RGB"
    scene.render.image_settings.color_depth = "16"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = cfg["exposure"]
    scene.render.filepath = str(out / "product.png")
    product = make_product(scene, cfg, models)
    camera_and_lights(scene, cfg)
    make_studio(scene, cfg)
    bpy.context.view_layer.update()
    status = bpy.ops.wm.save_as_mainfile(filepath=str(out / "master.blend"))
    require("FINISHED" in status, "Could not save master.blend")
    status = bpy.ops.render.render(write_still=True)
    require("FINISHED" in status and (out / "product.png").exists(), "Render failed")
    if args.glb:
        export_glb(product, out / "product.glb")
    print("LightStage C saved:", out, flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("scene", type=Path)
    parser.add_argument("--out", type=Path, default=Path("renders"))
    parser.add_argument("--samples", type=int, default=64)
    parser.add_argument("--glb", action="store_true")
    parser.add_argument("--check", action="store_true")
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    args = parser.parse_args(argv)
    require(1 <= args.samples <= 16384, "--samples must be 1 to 16384")
    cfg = read_scene(args.scene)
    models = list(geometry())
    for name, _, _, mesh in models:
        check_mesh(name, mesh)
    print(f"Scene {cfg['width']}x{cfg['height']}, {len(cfg['lights'])} lights, "
          f"{len(models)} closed mesh parts, camera distance {view(cfg)['distance']:.3f} m",
          flush=True)
    if not args.check:
        run(cfg, models, args)


if __name__ == "__main__":
    main()
