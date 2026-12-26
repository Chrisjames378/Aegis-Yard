import { SpacecraftSpec } from '../types/spacecraft';
import { HARDPOINT_KINDS } from './hardpoints';

function pyStr(value: string): string {
  return JSON.stringify(value);
}

/**
 * Generates a ready-to-run FreeCAD Python macro populated with the active vessel's
 * live parametric hull dimensions, components, colors, and attached modular hardpoints.
 */
export function generateFreeCadScript(vessel: SpacecraftSpec): string {
  const L = Number(vessel.dimensionsM.length.toFixed(2));
  const B = Number(vessel.dimensionsM.beam.toFixed(2));
  const H = Number(vessel.dimensionsM.height.toFixed(2));
  const hpList = vessel.hardpoints ?? [];

  const componentLines = vessel.components
    .map((c) => {
      const dx = Math.max(0.4, c.dimensionsM.x).toFixed(2);
      const dy = Math.max(0.4, c.dimensionsM.y).toFixed(2);
      const dz = Math.max(0.4, c.dimensionsM.z).toFixed(2);
      const px = c.positionM.x.toFixed(2);
      const py = c.positionM.y.toFixed(2);
      const pz = c.positionM.z.toFixed(2);
      return `    (${pyStr(c.cadNodeName)}, ${px}, ${py}, ${pz}, ${dx}, ${dy}, ${dz}, ${pyStr(c.subsystem)}, ${c.massKg}, ${pyStr(c.material)}),`;
    })
    .join('\n');

  const hpLines = hpList
    .map((hp) => {
      const spec = HARDPOINT_KINDS[hp.kind];
      return `    (${pyStr(`HP_${hp.slot.toUpperCase()}_${hp.kind.toUpperCase()}`)}, ${pyStr(hp.slot)}, ${pyStr(hp.kind)}, ${hp.massTonnes.toFixed(1)}, ${hp.thrustKnDelta}, ${pyStr(spec?.accentHex ?? vessel.accentHex)}),`;
    })
    .join('\n');

  return `# Aegis Yard — Live Generated FreeCAD Macro
# Vessel: ${vessel.designation} ${vessel.name} (${vessel.archetype})
# Nominal Envelope: ${L} m x ${B} m x ${H} m (Exported in meters, Y-up manifest)
# Hardpoint Modules: ${hpList.length}
# Usage in FreeCAD: Macro -> Macros... -> Execute

import json
import os
import FreeCAD as App
import Part
import Mesh

DOC_NAME = ${pyStr(`${vessel.designation}_${vessel.name.replace(/\s+/g, '_')}`)}
OUTPUT_DIR = os.path.expanduser("~/AegisYardExports")
os.makedirs(OUTPUT_DIR, exist_ok=True)

if App.ActiveDocument and App.ActiveDocument.Name == DOC_NAME:
    App.closeDocument(DOC_NAME)
doc = App.newDocument(DOC_NAME)

# Primary Hull Envelope (FreeCAD uses mm internally: 1 m = 1000 mm)
M = 1000.0
hull_len = ${L} * M
hull_beam = ${B} * M
hull_height = ${H} * M

hull = doc.addObject("Part::Box", "ASM_PRIMARY_HULL")
hull.Length = hull_len
hull.Width = hull_beam
hull.Height = hull_height
hull.Placement.Base = App.Vector(-hull_len * 0.5, -hull_beam * 0.5, -hull_height * 0.5)

COMPONENTS = [
    # (node_name, x_m, y_m, z_m, dx_m, dy_m, dz_m, subsystem, mass_kg, material)
${componentLines}
]

manifest_parts = []
for node, x, y, z, dx, dy, dz, sub, mass_kg, mat in COMPONENTS:
    obj = doc.addObject("Part::Box", node)
    obj.Length = dx * M
    obj.Width = dz * M
    obj.Height = dy * M
    # Map Aegis Y-up -> FreeCAD Z-up
    obj.Placement.Base = App.Vector((x - dx * 0.5) * M, (z - dz * 0.5) * M, (y - dy * 0.5) * M)
    manifest_parts.append({
        "nodeName": node,
        "subsystem": sub,
        "massKg": mass_kg,
        "material": mat,
    })

# Attached Modular Hardpoints (${hpList.length})
SLOT_COORDS = {
    "dorsal_fwd": (${(L * 0.24).toFixed(2)}, ${(H * 0.42).toFixed(2)}, 0.0),
    "dorsal_aft": (${(-L * 0.2).toFixed(2)}, ${(H * 0.42).toFixed(2)}, 0.0),
    "ventral_mid": (0.0, ${(-H * 0.45).toFixed(2)}, 0.0),
    "port_wing": (0.0, 0.0, ${(-B * 0.52).toFixed(2)}),
    "stbd_wing": (0.0, 0.0, ${(B * 0.52).toFixed(2)}),
    "aft_aux": (${(-L * 0.46).toFixed(2)}, 0.0, 0.0),
}

HARDPOINTS = [
    # (node_name, slot, kind, mass_t, thrust_kn, accent_hex)
${hpLines || '    # No extra hardpoints currently attached'}
]

for node, slot, kind, mass_t, thrust_kn, accent in HARDPOINTS:
    sx, sy, sz = SLOT_COORDS.get(slot, (0.0, 0.0, 0.0))
    hp = doc.addObject("Part::Box", node)
    hp.Length = 4.2 * M
    hp.Width = 2.6 * M
    hp.Height = 2.4 * M
    hp.Placement.Base = App.Vector((sx - 2.1) * M, (sz - 1.3) * M, (sy - 1.2) * M)
    manifest_parts.append({
        "nodeName": node,
        "subsystem": "Propulsion" if kind == "nacelle" else "Power" if kind == "reactor" else "Cargo",
        "massKg": int(mass_t * 1000),
        "material": f"Modular {kind}",
    })

doc.recompute()

# Export STEP, STL & Aegis Metadata JSON
step_path = os.path.join(OUTPUT_DIR, f"{DOC_NAME}.step")
stl_path = os.path.join(OUTPUT_DIR, f"{DOC_NAME}.stl")
json_path = os.path.join(OUTPUT_DIR, f"{DOC_NAME}.aegis.json")

Part.export(doc.Objects, step_path)
Mesh.export(doc.Objects, stl_path)

manifest = {
    "schemaVersion": "1.2",
    "vesselDesignation": ${pyStr(vessel.designation)},
    "vesselName": ${pyStr(vessel.name)},
    "sourceTool": "FreeCAD Live Macro (Aegis Yard)",
    "units": "meters",
    "upAxis": "Y",
    "hullHex": ${pyStr(vessel.hullHex)},
    "accentHex": ${pyStr(vessel.accentHex)},
    "nominalDimensionsM": {"length": ${L}, "beam": ${B}, "height": ${H}},
    "propulsion": {
        "totalThrustKn": ${vessel.propulsion.totalThrustKn},
        "ispSec": ${vessel.propulsion.ispSec},
        "deltaVKms": ${vessel.propulsion.deltaVKms},
    },
    "parts": manifest_parts,
}
with open(json_path, "w", encoding="utf-8") as f:
    json.dump(manifest, f, indent=2)

print(f"Aegis Yard export complete: {stl_path} & {json_path}")
`;
}

/**
 * Generates a ready-to-run Blender Python conversion script calibrated for the active vessel's
 * live dimensions, hull colors, plasma accents, and meter-scale Y-up glTF 2.0 binary output.
 */
export function generateBlenderScript(vessel: SpacecraftSpec): string {
  const L = Number(vessel.dimensionsM.length.toFixed(2));
  const B = Number(vessel.dimensionsM.beam.toFixed(2));
  const H = Number(vessel.dimensionsM.height.toFixed(2));
  const fileSlug = `${vessel.designation}_${vessel.name.replace(/\s+/g, '_')}`;

  return `# Aegis Yard — Live Generated Blender GLB Conversion Script
# Vessel: ${vessel.designation} ${vessel.name}
# Target Envelope: ${L} m x ${B} m x ${H} m (glTF 2.0 Y-up, meters)
# Run headless: blender --background --python convert_${fileSlug.toLowerCase()}.py

import bpy
import json
import os
from math import radians

INPUT_STL = os.path.expanduser("~/AegisYardExports/${fileSlug}.stl")
MANIFEST_JSON = os.path.expanduser("~/AegisYardExports/${fileSlug}.aegis.json")
OUTPUT_GLB = os.path.expanduser("~/AegisYardExports/${fileSlug}.glb")

def hex_to_rgba(hx):
    hx = hx.lstrip('#')
    return (
        int(hx[0:2], 16) / 255.0,
        int(hx[2:4], 16) / 255.0,
        int(hx[4:6], 16) / 255.0,
        1.0,
    )

# Clear default scene
bpy.ops.wm.read_factory_settings(use_empty=True)

# Import FreeCAD STL (convert mm -> meters)
if hasattr(bpy.ops.wm, "stl_import"):
    bpy.ops.wm.stl_import(filepath=INPUT_STL, global_scale=0.001)
else:
    bpy.ops.import_mesh.stl(filepath=INPUT_STL, global_scale=0.001)

# Create PBR Hull & Plasma Accent Materials matching Aegis Yard live tune settings
hull_mat = bpy.data.materials.new(name="Aegis_Hull_PBR")
hull_mat.use_nodes = True
bsdf = hull_mat.node_tree.nodes.get("Principled BSDF")
if bsdf:
    bsdf.inputs["Base Color"].default_value = hex_to_rgba(${pyStr(vessel.hullHex)})
    bsdf.inputs["Metallic"].default_value = 0.68
    bsdf.inputs["Roughness"].default_value = 0.44

accent_mat = bpy.data.materials.new(name="Aegis_Plasma_Accent")
accent_mat.use_nodes = True
absdf = accent_mat.node_tree.nodes.get("Principled BSDF")
if absdf:
    col = hex_to_rgba(${pyStr(vessel.accentHex)})
    absdf.inputs["Base Color"].default_value = col
    if "Emission Color" in absdf.inputs:
        absdf.inputs["Emission Color"].default_value = col
    if "Emission Strength" in absdf.inputs:
        absdf.inputs["Emission Strength"].default_value = 3.2

for obj in bpy.context.scene.objects:
    if obj.type == 'MESH':
        obj.rotation_euler[0] += radians(-90)  # Z-up -> Y-up
        if len(obj.data.materials) == 0:
            obj.data.materials.append(hull_mat)
        obj["vessel_designation"] = ${pyStr(vessel.designation)}

# Embed Aegis CAD metadata into scene custom properties
if os.path.exists(MANIFEST_JSON):
    with open(MANIFEST_JSON, "r", encoding="utf-8") as f:
        bpy.context.scene["aegis_cad"] = json.dumps(json.load(f))

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

bpy.ops.export_scene.gltf(
    filepath=OUTPUT_GLB,
    export_format='GLB',
    export_yup=True,
    export_extras=True,
    export_apply=True,
    export_materials='EXPORT',
)

print(f"Exported validated GLB for ${vessel.designation} ${vessel.name}: {OUTPUT_GLB}")
`;
}

export function triggerTextDownload(fileName: string, content: string, mime = 'text/x-python;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}
