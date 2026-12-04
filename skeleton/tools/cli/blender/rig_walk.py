"""Rig a drawn model and bake a walk cycle (HauntKit T15, ADR-030).

Run by `hk drawing animate`, headless:
    blender -b --factory-startup --python-exit-code 1 -P rig_walk.py -- in.json out.bin [out.blend]

in.json  {"positions": [x, y, z, ...] (glTF: metres, +Y up, front +Z),
          "triangles": [a, b, c, ...], "bones": [{"name", "head", "tail", "parent"}],
          "clip": "walk" | "zombie", "frames": 24, "heightM": 1.7}
out.bin  little-endian float32: frames x vertices x (x, y, z), glTF coordinates.
out.blend (optional) the rigged, keyed scene, for an artist to refine.

The armature is weighted with Blender's automatic (heat) weights. Where heat leaves
vertices without weights, weights by distance to each bone are used instead, and the
script says so on stdout. Nothing is read from or written to the network.
"""

import json
import math
import struct
import sys

import bpy


def to_blender(p):
    """glTF (x, y up, z front) to Blender (x, y back, z up)."""
    return (p[0], -p[2], p[1])


def to_gltf(p):
    return (p[0], p[2], -p[1])


def main():
    argv = sys.argv[sys.argv.index("--") + 1:]
    spec_path, out_path = argv[0], argv[1]
    blend_path = argv[2] if len(argv) > 2 else None
    with open(spec_path, "r", encoding="utf-8") as f:
        spec = json.load(f)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    flat = spec["positions"]
    verts = [to_blender(flat[i:i + 3]) for i in range(0, len(flat), 3)]
    tris = spec["triangles"]
    faces = [tuple(tris[i:i + 3]) for i in range(0, len(tris), 3)]
    mesh = bpy.data.meshes.new("drawing")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    body = bpy.data.objects.new("drawing", mesh)
    scene.collection.objects.link(body)

    armature = bpy.data.armatures.new("rig")
    rig = bpy.data.objects.new("rig", armature)
    scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    for b in spec["bones"]:
        bone = armature.edit_bones.new(b["name"])
        bone.head = to_blender(b["head"])
        bone.tail = to_blender(b["tail"])
        bone.roll = 0.0
    for b in spec["bones"]:
        if b.get("parent"):
            armature.edit_bones[b["name"]].parent = armature.edit_bones[b["parent"]]
    bpy.ops.object.mode_set(mode="OBJECT")

    # Heat weights first; distance weights where heat fails (thin strokes, open shapes).
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    method = "heat"
    try:
        bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    except RuntimeError:
        method = "distance"
    unweighted = [v.index for v in mesh.vertices if sum(g.weight for g in v.groups) <= 1e-6]
    if method == "distance" or len(unweighted) > 0.02 * len(mesh.vertices):
        method = "distance"
        if not any(m.type == "ARMATURE" for m in body.modifiers):
            mod = body.modifiers.new("rig", "ARMATURE")
            mod.object = rig
            body.parent = rig
        for g in list(body.vertex_groups):
            body.vertex_groups.remove(g)
        segments = []
        for b in spec["bones"]:
            group = body.vertex_groups.new(name=b["name"])
            segments.append((group, to_blender(b["head"]), to_blender(b["tail"])))
        for v in mesh.vertices:
            weights = []
            for group, h, t in segments:
                d = [t[i] - h[i] for i in range(3)]
                length2 = sum(x * x for x in d) or 1e-12
                s = max(0.0, min(1.0, sum((v.co[i] - h[i]) * d[i] for i in range(3)) / length2))
                q = [h[i] + s * d[i] for i in range(3)]
                dist = math.sqrt(sum((v.co[i] - q[i]) ** 2 for i in range(3)))
                weights.append((group, 1.0 / (dist + 1e-3) ** 4))
            weights.sort(key=lambda w: -w[1])
            top = weights[:2]
            total = sum(w for _, w in top)
            for group, w in top:
                group.add([v.index], w / total, "REPLACE")
    print(f"weights: {method} ({len(unweighted)} of {len(mesh.vertices)} without heat weights)")

    # The cycle, keyed on the pose bones (radians; rotations about each bone's own axes).
    frames = int(spec["frames"])
    height = float(spec["heightM"])
    clip = spec["clip"]
    scene.frame_start = 0
    scene.frame_end = frames - 1
    pose = rig.pose.bones
    for pb in pose:
        pb.rotation_mode = "XYZ"
    for f in range(frames):
        a = 2.0 * math.pi * f / frames
        if clip == "zombie":
            legs = (0.30 * math.sin(a), -0.20 * math.sin(a) + 0.08)
            spine = (0.14 + 0.04 * math.sin(2 * a), 0.0, 0.10 * math.sin(a))
            arms = (0.15 * math.sin(2 * a), 0.0, 1.0)
            bob = 0.010 * height * (1 + math.cos(2 * a)) / 2
        else:
            legs = (0.45 * math.sin(a), -0.45 * math.sin(a))
            spine = (0.03, 0.0, 0.05 * math.sin(a))
            arms = (0.0, 0.0, 0.30 * math.sin(a))
            bob = 0.012 * height * (1 + math.cos(2 * a)) / 2
        if "leg.L" in pose:
            pose["leg.L"].rotation_euler = (legs[0], 0.0, 0.0)
            pose["leg.R"].rotation_euler = (legs[1], 0.0, 0.0)
        pose["spine"].rotation_euler = spine
        if "arm.L" in pose:
            # Forward for both arms: their local z axes point opposite ways.
            pose["arm.L"].rotation_euler = (arms[0], arms[1], arms[2])
            pose["arm.R"].rotation_euler = (arms[0], arms[1], -arms[2])
        pose["hips"].location = (0.0, bob, 0.0)
        for pb in pose:
            pb.keyframe_insert("rotation_euler", frame=f)
        pose["hips"].keyframe_insert("location", frame=f)

    # Bake: every frame's deformed positions, in the order the vertices came in.
    with open(out_path, "wb") as out:
        for f in range(frames):
            scene.frame_set(f)
            depsgraph = bpy.context.evaluated_depsgraph_get()
            evaluated = body.evaluated_get(depsgraph)
            deformed = evaluated.to_mesh()
            world = body.matrix_world
            for v in deformed.vertices:
                p = to_gltf(world @ v.co)
                out.write(struct.pack("<3f", *p))
            evaluated.to_mesh_clear()
    if blend_path:
        bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)
    print(f"baked: {frames} frames x {len(mesh.vertices)} vertices ({clip})")


try:
    main()
except Exception as e:  # noqa: BLE001 - the caller reads the message and the exit code
    print(f"error: {e}", file=sys.stderr)
    sys.exit(1)
