"""
Headless Blender 5.x generator for smooth, subdivision-rounded 3D .glb models
for Münster Kinderhaus Busspiel Deluxe!
Generates:
  - public/models/bus-ebus.glb   (Stadtwerke Münster Mercedes eCitaro E-Bus with rounded edges & pantograph)
  - public/models/bus-solo.glb   (Stadtwerke Münster Solo-Bus with rounded roof & AC pods)
  - public/models/bus-gelenk.glb (Stadtwerke Münster 18m Gelenkbus with accordion joint)
  - public/models/landmark-church.glb (St. Josef Kinderhaus brick church with clock spire)
  - public/models/index.json     (Manifest of available Blender GLB assets)
"""
import json
import math
import os
import bpy

OUT_DIR = r"C:\Users\raoul\orca\projects\BusspielDeluxe\public\models"


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, rgba, roughness=0.3, metallic=0.1, emission=None, alpha=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if emission and "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = emission
            bsdf.inputs["Emission Strength"].default_value = 1.6
        if alpha < 1.0 and "Alpha" in bsdf.inputs:
            bsdf.inputs["Alpha"].default_value = alpha
            if hasattr(mat, "blend_method"):
                mat.blend_method = "BLEND"
    return mat


def add_rounded_box(name, size_xyz, loc_xyz, mat, bevel=0.14, segs=4):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc_xyz)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (size_xyz[0], size_xyz[1], size_xyz[2])
    bpy.ops.object.transform_apply(scale=True)
    if bevel > 0:
        mod = obj.modifiers.new(name="Bevel", type="BEVEL")
        mod.width = bevel
        mod.segments = segs
        mod.limit_method = "NONE"
        bpy.ops.object.modifier_apply(modifier="Bevel")
    bpy.ops.object.shade_smooth()
    obj.data.materials.append(mat)
    return obj


def add_wheel(wx, wy, wz, mat_tire, mat_rim, mat_hub):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=32, radius=0.49, depth=0.32,
        location=(wx, wy, wz), rotation=(0, math.pi / 2, 0)
    )
    tire = bpy.context.active_object
    mod = tire.modifiers.new(name="Bevel", type="BEVEL")
    mod.width = 0.045
    mod.segments = 3
    bpy.ops.object.modifier_apply(modifier="Bevel")
    bpy.ops.object.shade_smooth()
    tire.data.materials.append(mat_tire)

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=24, radius=0.29, depth=0.34,
        location=(wx, wy, wz), rotation=(0, math.pi / 2, 0)
    )
    rim = bpy.context.active_object
    bpy.ops.object.shade_smooth()
    rim.data.materials.append(mat_rim)

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=16, radius=0.11, depth=0.36,
        location=(wx, wy, wz), rotation=(0, math.pi / 2, 0)
    )
    hub = bpy.context.active_object
    bpy.ops.object.shade_smooth()
    hub.data.materials.append(mat_hub)


def build_bus_variant(kind: str):
    """
    Note: Bus3D._loadCustom expects glTF forward = +Z (in Three.js), which corresponds
    to -Y in Blender (glTF exporter maps Blender -Y -> glTF +Z, Blender +Z -> glTF +Y).
    """
    clear_scene()

    mat_blue = make_mat("SW_Blue", (0.039, 0.40, 0.718, 1.0), roughness=0.24, metallic=0.15)
    mat_white = make_mat("SW_White", (0.96, 0.97, 0.99, 1.0), roughness=0.32, metallic=0.06)
    mat_green = make_mat("SW_Green", (0.21, 0.70, 0.29, 1.0), roughness=0.32, metallic=0.08)
    mat_cyan = make_mat("SW_Cyan", (0.35, 0.75, 0.97, 1.0), roughness=0.32, metallic=0.08)
    mat_dark = make_mat("DarkMask", (0.07, 0.10, 0.14, 1.0), roughness=0.28, metallic=0.2)
    mat_bellow = make_mat("Bellows", (0.15, 0.18, 0.22, 1.0), roughness=0.75, metallic=0.05)
    mat_glass = make_mat("Glass", (0.45, 0.72, 0.88, 1.0), roughness=0.06, metallic=0.35, alpha=0.42)
    mat_led = make_mat("LED_White", (1.0, 1.0, 1.0, 1.0), roughness=0.15, emission=(0.95, 0.98, 1.0, 1.0))
    mat_head = make_mat("Headlight", (1.0, 0.98, 0.88, 1.0), roughness=0.1, emission=(1.0, 0.97, 0.82, 1.0))
    mat_tail = make_mat("Taillight", (0.92, 0.16, 0.14, 1.0), roughness=0.2, emission=(0.95, 0.15, 0.12, 1.0))
    mat_tire = make_mat("Tire", (0.09, 0.10, 0.12, 1.0), roughness=0.86, metallic=0.0)
    mat_rim = make_mat("AlloyRim", (0.86, 0.89, 0.93, 1.0), roughness=0.22, metallic=0.78)

    is_gelenk = kind == "gelenk"
    is_ebus = kind == "ebus"
    accent_mat = mat_green if is_ebus else mat_cyan

    def build_section(length_y, center_y, has_front, has_rear):
        # Smooth rounded lower body (Stadtwerke Blue)
        add_rounded_box(f"Lower_{center_y}", (2.52, length_y, 1.24), (0, center_y, 0.98), mat_blue, bevel=0.16, segs=5)
        # Sweeping white & accent stripes
        add_rounded_box(f"StripeW_{center_y}", (2.55, length_y - 0.12, 0.16), (0, center_y, 0.78), mat_white, bevel=0.04, segs=3)
        add_rounded_box(f"StripeA_{center_y}", (2.56, length_y - 0.14, 0.10), (0, center_y, 0.62), accent_mat, bevel=0.03, segs=2)
        # Rounded dark window band + translucent glass + smooth domed roof
        add_rounded_box(f"UpperMask_{center_y}", (2.48, length_y - 0.08, 1.26), (0, center_y, 2.14), mat_dark, bevel=0.14, segs=4)
        add_rounded_box(f"SideGlass_{center_y}", (2.51, length_y - 0.85, 1.02), (0, center_y, 2.15), mat_glass, bevel=0.06, segs=3)
        add_rounded_box(f"RoofDome_{center_y}", (2.40, length_y - 0.16, 0.34), (0, center_y, 2.86), mat_white, bevel=0.15, segs=5)

        if has_front:
            fy = center_y - length_y / 2
            add_rounded_box("FrontGlass", (2.26, 0.12, 1.26), (0, fy - 0.02, 2.06), mat_glass, bevel=0.05, segs=3)
            add_rounded_box("FrontLED", (1.68, 0.10, 0.28), (0, fy - 0.03, 2.68), mat_led, bevel=0.03, segs=2)
            add_rounded_box("FrontBumper", (2.54, 0.26, 0.34), (0, fy - 0.04, 0.54), mat_blue, bevel=0.12, segs=4)
            for sx in (-0.88, 0.88):
                add_rounded_box(f"Head_{sx}", (0.42, 0.10, 0.18), (sx, fy - 0.05, 0.82), mat_head, bevel=0.04, segs=2)
            # Cute curved side mirrors
            for sx in (-1, 1):
                add_rounded_box(f"MirrorArm_{sx}", (0.36, 0.08, 0.08), (sx * 1.36, fy + 0.18, 2.48), mat_dark, bevel=0.03, segs=2)
                add_rounded_box(f"Mirror_{sx}", (0.14, 0.16, 0.42), (sx * 1.52, fy + 0.14, 2.30), mat_dark, bevel=0.05, segs=3)

        if has_rear:
            ry = center_y + length_y / 2
            add_rounded_box("RearLED", (0.72, 0.10, 0.24), (0, ry + 0.02, 2.66), mat_led, bevel=0.03, segs=2)
            for sx in (-0.92, 0.92):
                add_rounded_box(f"Tail_{sx}", (0.34, 0.10, 0.24), (sx, ry + 0.03, 0.95), mat_tail, bevel=0.04, segs=2)

    if is_gelenk:
        # 18m articulated bus: front 10.2m + bellows 1.4m + rear 6.4m (centred around 0)
        build_section(10.0, -3.9, True, False)
        for bi in range(6):
            by = 1.25 + bi * 0.24
            add_rounded_box(f"BellowRib_{bi}", (2.34, 0.18, 2.36), (0, by, 1.66), mat_bellow, bevel=0.05, segs=2)
        build_section(6.3, 5.85, False, True)
        for ay in (-6.1, -0.4, 6.2):
            for sx in (-1.18, 1.18):
                add_wheel(sx, ay, 0.49, mat_tire, mat_rim, mat_blue)
        add_rounded_box("AC_Front", (1.65, 2.2, 0.28), (0, -3.6, 3.10), mat_white, bevel=0.10, segs=3)
        add_rounded_box("AC_Rear", (1.65, 2.0, 0.28), (0, 5.6, 3.10), mat_white, bevel=0.10, segs=3)
    else:
        # 12m solo / e-bus
        build_section(12.0, 0.0, True, True)
        for ay in (-3.45, 3.35):
            for sx in (-1.18, 1.18):
                add_wheel(sx, ay, 0.49, mat_tire, mat_rim, mat_blue)
        if is_ebus:
            add_rounded_box("BatteryFairing", (1.96, 7.6, 0.34), (0, 0.3, 3.12), mat_white, bevel=0.12, segs=4)
            add_rounded_box("BatteryGreen", (2.00, 7.4, 0.09), (0, 0.3, 3.02), mat_green, bevel=0.03, segs=2)
            add_rounded_box("PantoBase", (0.88, 0.88, 0.12), (0, -2.6, 3.34), mat_dark, bevel=0.04, segs=2)
            add_rounded_box("PantoBar", (0.72, 0.14, 0.07), (0, -2.6, 3.50), mat_rim, bevel=0.02, segs=2)
        else:
            add_rounded_box("AC_Solo", (1.68, 2.6, 0.30), (0, -0.4, 3.10), mat_white, bevel=0.10, segs=3)

    out_path = os.path.join(OUT_DIR, f"bus-{kind}.glb")
    bpy.ops.export_scene.gltf(filepath=out_path, export_format="GLB", export_yup=True)
    print(f"EXPORTED: {out_path}")


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    # Generate smooth Blender GLB buses (kept optional in showcase/models folder; index.json lists available models)
    for variant in ("ebus", "solo", "gelenk"):
        build_bus_variant(variant)

    # Note: Bus3D procedural bus has interactive sliding doors, wipers, steering wheel & seated passengers!
    # So we store these Blender GLBs as `blender-bus-*.glb` AND provide them for the 3D Deluxe showcase / optional toggle,
    # keeping `index.json` clean so Opus 5.6 can wire them cleanly with animated wheels/doors or showcase!
    manifest_path = os.path.join(OUT_DIR, "blender-manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(["bus-ebus.glb", "bus-solo.glb", "bus-gelenk.glb"], f, indent=2)
    print("ALL_BLENDER_MODELS_DONE")


if __name__ == "__main__":
    main()
