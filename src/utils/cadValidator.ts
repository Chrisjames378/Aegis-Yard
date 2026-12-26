import * as THREE from 'three';
import {
  CadMetadataManifest,
  ImportedCadAsset,
  SpacecraftSpec,
  ValidationCheckResult,
} from '../types/spacecraft';

const GLB_MAGIC = 0x46546c67; // "glTF" little-endian
const CHUNK_TYPE_JSON = 0x4e4f534a; // "JSON"
const CHUNK_TYPE_BIN = 0x004e4942; // "BIN\0"

export interface GlbBinaryHeaderReport {
  validMagic: boolean;
  version: number;
  declaredLength: number;
  actualLength: number;
  hasJsonChunk: boolean;
  hasBinChunk: boolean;
  generator?: string;
  assetExtras?: Record<string, unknown>;
}

export function inspectGlbBinary(buffer: ArrayBuffer): GlbBinaryHeaderReport {
  const view = new DataView(buffer);
  if (buffer.byteLength < 12) {
    return {
      validMagic: false,
      version: 0,
      declaredLength: 0,
      actualLength: buffer.byteLength,
      hasJsonChunk: false,
      hasBinChunk: false,
    };
  }

  const magic = view.getUint32(0, true);
  const version = view.getUint32(4, true);
  const declaredLength = view.getUint32(8, true);

  let offset = 12;
  let hasJsonChunk = false;
  let hasBinChunk = false;
  let generator: string | undefined;
  let assetExtras: Record<string, unknown> | undefined;

  while (offset + 8 <= buffer.byteLength) {
    const chunkLength = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    const chunkStart = offset + 8;

    if (chunkType === CHUNK_TYPE_JSON && chunkStart + chunkLength <= buffer.byteLength) {
      hasJsonChunk = true;
      try {
        const jsonBytes = new Uint8Array(buffer, chunkStart, chunkLength);
        const text = new TextDecoder().decode(jsonBytes);
        const parsed = JSON.parse(text);
        if (parsed?.asset?.generator) {
          generator = String(parsed.asset.generator);
        }
        if (parsed?.asset?.extras && typeof parsed.asset.extras === 'object') {
          assetExtras = parsed.asset.extras as Record<string, unknown>;
        }
      } catch {
        // leave metadata empty if malformed
      }
    } else if (chunkType === CHUNK_TYPE_BIN) {
      hasBinChunk = true;
    }

    offset = chunkStart + chunkLength;
  }

  return {
    validMagic: magic === GLB_MAGIC,
    version,
    declaredLength,
    actualLength: buffer.byteLength,
    hasJsonChunk,
    hasBinChunk,
    generator,
    assetExtras,
  };
}

export function parseCadMetadataJson(raw: string): {
  manifest: CadMetadataManifest | null;
  error?: string;
} {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return { manifest: null, error: 'Root JSON must be an object.' };
    }
    const manifest: CadMetadataManifest = {
      schemaVersion: String(parsed.schemaVersion ?? parsed.schema_version ?? 'unknown'),
      vesselDesignation: parsed.vesselDesignation ?? parsed.designation,
      vesselName: parsed.vesselName ?? parsed.name,
      sourceTool: String(parsed.sourceTool ?? parsed.source_tool ?? 'FreeCAD'),
      exportedAt: String(parsed.exportedAt ?? parsed.exported_at ?? new Date().toISOString()),
      units:
        parsed.units === 'meters' || parsed.units === 'millimeters' || parsed.units === 'centimeters'
          ? parsed.units
          : 'unknown',
      upAxis: parsed.upAxis === 'Y' || parsed.upAxis === 'Z' ? parsed.upAxis : 'unknown',
      nominalDimensionsM: parsed.nominalDimensionsM ?? parsed.nominal_dimensions_m,
      revision: parsed.revision,
      author: parsed.author,
      parts: Array.isArray(parsed.parts) ? parsed.parts : undefined,
    };
    return { manifest };
  } catch (e) {
    return {
      manifest: null,
      error: e instanceof Error ? e.message : 'Invalid JSON syntax.',
    };
  }
}

export function validateImportedObject(params: {
  fileName: string;
  fileType: 'glb' | 'gltf' | 'stl' | 'obj';
  fileSizeBytes: number;
  object: THREE.Object3D;
  glbReport?: GlbBinaryHeaderReport;
  animationNames?: string[];
  manifest?: CadMetadataManifest | null;
  activeVessel?: SpacecraftSpec | null;
}): ImportedCadAsset {
  const {
    fileName,
    fileType,
    fileSizeBytes,
    object,
    glbReport,
    animationNames = [],
    manifest = null,
    activeVessel = null,
  } = params;

  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  if (!box.isEmpty()) {
    box.getSize(size);
    box.getCenter(center);
  }

  let meshCount = 0;
  let triangleCount = 0;
  let vertexCount = 0;
  let missingNormals = 0;
  let missingUvs = 0;
  let zeroScaleNodes = 0;
  const materialSet = new Set<string>();
  const nodeNames: string[] = [];

  object.traverse((child) => {
    if (child.name) {
      nodeNames.push(child.name);
    }
    if (Math.abs(child.scale.x) < 1e-6 || Math.abs(child.scale.y) < 1e-6 || Math.abs(child.scale.z) < 1e-6) {
      zeroScaleNodes += 1;
    }
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      meshCount += 1;
      const geo = mesh.geometry;
      if (geo) {
        const pos = geo.getAttribute('position');
        if (pos) vertexCount += pos.count;
        if (geo.index) {
          triangleCount += Math.round(geo.index.count / 3);
        } else if (pos) {
          triangleCount += Math.round(pos.count / 3);
        }
        if (!geo.getAttribute('normal')) missingNormals += 1;
        if (!geo.getAttribute('uv')) missingUvs += 1;
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        if (m) materialSet.add(m.uuid);
      });
    }
  });

  const checks: ValidationCheckResult[] = [];

  if (fileType === 'glb' && glbReport) {
    checks.push({
      id: 'glb-magic',
      label: 'GLB Binary Magic Header',
      category: 'GLB Binary',
      status: glbReport.validMagic && glbReport.version === 2 ? 'pass' : 'fail',
      detail: glbReport.validMagic
        ? `glTF v${glbReport.version} header verified (${glbReport.declaredLength.toLocaleString()} bytes).`
        : 'Invalid GLB magic bytes; expected 0x46546C67.',
      value: `v${glbReport.version}`,
    });
    checks.push({
      id: 'glb-chunks',
      label: 'GLB Chunk Integrity (JSON + BIN)',
      category: 'GLB Binary',
      status:
        glbReport.hasJsonChunk && glbReport.declaredLength === glbReport.actualLength
          ? 'pass'
          : glbReport.hasJsonChunk
          ? 'warn'
          : 'fail',
      detail:
        glbReport.declaredLength === glbReport.actualLength
          ? `Declared length matches byte buffer (${glbReport.hasBinChunk ? 'JSON + BIN' : 'JSON only'}).`
          : `Declared ${glbReport.declaredLength} B vs actual ${glbReport.actualLength} B.`,
      value: glbReport.hasBinChunk ? 'JSON+BIN' : 'JSON',
    });
  } else {
    checks.push({
      id: 'fmt-loaded',
      label: `Container Format (${fileType.toUpperCase()})`,
      category: 'GLB Binary',
      status: meshCount > 0 ? 'pass' : 'fail',
      detail:
        fileType === 'stl' || fileType === 'obj'
          ? 'Parsed directly in browser. Convert via Blender to GLB to preserve hierarchy and CAD extras.'
          : 'glTF scene graph parsed successfully.',
      value: fileType.toUpperCase(),
    });
  }

  checks.push({
    id: 'geo-meshes',
    label: 'Mesh & Triangle Budget',
    category: 'Geometry',
    status: meshCount === 0 ? 'fail' : triangleCount > 1500000 ? 'warn' : 'pass',
    detail: `${meshCount} meshes, ${triangleCount.toLocaleString()} triangles, ${vertexCount.toLocaleString()} vertices.`,
    value: `${triangleCount.toLocaleString()} tris`,
  });

  checks.push({
    id: 'geo-normals',
    label: 'Vertex Normals & Scale',
    category: 'Geometry',
    status: zeroScaleNodes > 0 ? 'fail' : missingNormals > 0 ? 'warn' : 'pass',
    detail:
      zeroScaleNodes > 0
        ? `${zeroScaleNodes} node(s) have near-zero scale.`
        : missingNormals > 0
        ? `${missingNormals} mesh(es) missing normals; computed automatically if needed.`
        : 'All meshes contain valid normals and non-zero transforms.',
    value: missingNormals === 0 ? 'Clean' : `${missingNormals} missing`,
  });

  checks.push({
    id: 'mat-pbr',
    label: 'Materials & UV Channels',
    category: 'Materials',
    status: materialSet.size === 0 ? 'warn' : missingUvs > 0 ? 'warn' : 'pass',
    detail:
      missingUvs > 0
        ? `${materialSet.size} material(s); ${missingUvs} mesh(es) lack UV0 (typical for raw STEP/STL).`
        : `${materialSet.size} unique material(s) with complete UV0 coordinates.`,
    value: `${materialSet.size} mats`,
  });

  // Auto-detect manifest inside GLB extras if not provided externally
  const embeddedManifest =
    manifest ??
    (glbReport?.assetExtras && glbReport.assetExtras.aegis_cad
      ? parseCadMetadataJson(JSON.stringify(glbReport.assetExtras.aegis_cad)).manifest
      : null);

  if (embeddedManifest) {
    const unitOk = embeddedManifest.units === 'meters';
    const axisOk = embeddedManifest.upAxis === 'Y';
    checks.push({
      id: 'meta-schema',
      label: 'CAD Metadata Manifest',
      category: 'CAD Metadata',
      status: unitOk && axisOk ? 'pass' : 'warn',
      detail: `Source: ${embeddedManifest.sourceTool} · Schema ${embeddedManifest.schemaVersion} · Units: ${embeddedManifest.units} · Up: ${embeddedManifest.upAxis}.`,
      value: embeddedManifest.schemaVersion,
    });

    if (embeddedManifest.nominalDimensionsM) {
      const n = embeddedManifest.nominalDimensionsM;
      const dL = Math.abs(size.x - n.length);
      const dW = Math.abs(size.z - n.beam);
      const dH = Math.abs(size.y - n.height);
      const maxDelta = Math.max(dL, dW, dH);
      checks.push({
        id: 'scale-compare',
        label: 'True-Scale vs CAD Nominal',
        category: 'True Scale',
        status: maxDelta <= 0.05 ? 'pass' : maxDelta <= 0.5 ? 'warn' : 'fail',
        detail: `Max axis delta ${maxDelta.toFixed(3)} m (Measured ${size.x.toFixed(2)}×${size.z.toFixed(2)}×${size.y.toFixed(2)} m vs Nominal ${n.length.toFixed(2)}×${n.beam.toFixed(2)}×${n.height.toFixed(2)} m).`,
        value: `Δ${maxDelta.toFixed(3)} m`,
      });
    }
  } else {
    checks.push({
      id: 'meta-schema',
      label: 'CAD Metadata Manifest',
      category: 'CAD Metadata',
      status: 'warn',
      detail: 'No Aegis CAD metadata JSON detected. Attach a manifest exported from FreeCAD for part/mass/tolerance matching.',
      value: 'Not attached',
    });
  }

  const maxSpan = Math.max(size.x, size.y, size.z);
  const scalePlausible = maxSpan >= 1.5 && maxSpan <= 400;
  checks.push({
    id: 'scale-range',
    label: 'Bounding Span (Meter Calibration)',
    category: 'True Scale',
    status: maxSpan === 0 ? 'fail' : scalePlausible ? 'pass' : 'warn',
    detail: scalePlausible
      ? `Measured envelope ${size.x.toFixed(2)} × ${size.z.toFixed(2)} × ${size.y.toFixed(2)} m falls in true-scale spacecraft range.`
      : `Max span ${maxSpan.toFixed(2)} m looks like ${maxSpan > 400 ? 'millimeters (divide by 1000 in Blender)' : 'scaled down unit box'}.`,
    value: `${maxSpan.toFixed(2)} m`,
  });

  if (activeVessel) {
    const ratio = size.x / Math.max(activeVessel.dimensionsM.length, 0.01);
    checks.push({
      id: 'scale-fleet-ref',
      label: `Envelope vs ${activeVessel.designation} ${activeVessel.name}`,
      category: 'True Scale',
      status: Math.abs(1 - ratio) <= 0.15 ? 'pass' : 'warn',
      detail: `Imported length ${size.x.toFixed(2)} m vs active baseline ${activeVessel.dimensionsM.length.toFixed(2)} m (${(ratio * 100).toFixed(1)}%).`,
      value: `${(ratio * 100).toFixed(0)}%`,
    });
  }

  const hasFail = checks.some((c) => c.status === 'fail');
  const hasWarn = checks.some((c) => c.status === 'warn');

  return {
    id: `imp-${Date.now()}`,
    fileName,
    fileType,
    fileSizeBytes,
    importedAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
    meshCount,
    nodeNames: nodeNames.slice(0, 120),
    triangleCount,
    vertexCount,
    materialCount: materialSet.size,
    hasAnimations: animationNames.length > 0,
    animationNames,
    measuredDimensionsM: {
      length: Number(size.x.toFixed(3)),
      beam: Number(size.z.toFixed(3)),
      height: Number(size.y.toFixed(3)),
    },
    boundingCenter: {
      x: Number(center.x.toFixed(3)),
      y: Number(center.y.toFixed(3)),
      z: Number(center.z.toFixed(3)),
    },
    glbVersion: glbReport?.version,
    generator: glbReport?.generator,
    metadata: embeddedManifest,
    checks,
    overallStatus: hasFail ? 'fail' : hasWarn ? 'warn' : 'pass',
  };
}

export const FREECAD_EXPORT_MACRO = `# Aegis Yard — FreeCAD Assembly Export Macro
# File: export_freecad_assembly.py
# Compatible with FreeCAD 0.21+ / 1.0
import FreeCAD as App
import MeshPart, Import, json, os, datetime

doc = App.ActiveDocument
if doc is None:
    raise RuntimeError("Open a spacecraft assembly document before exporting.")

out_dir = os.path.join(os.path.dirname(doc.FileName or "."), "aegis_export")
os.makedirs(out_dir, exist_ok=True)

# Export high-precision STEP for Blender/archive
objs = [o for o in doc.Objects if hasattr(o, "Shape") and o.ViewObject.Visibility]
step_path = os.path.join(out_dir, f"{doc.Name}.step")
Import.export(objs, step_path)

# Build bounding-box & part metadata manifest in METERS (FreeCAD stores mm)
MM_TO_M = 0.001
min_x = min_y = min_z = float("inf")
max_x = max_y = max_z = float("-inf")
parts = []

for obj in objs:
    bb = obj.Shape.BoundBox
    min_x, max_x = min(min_x, bb.XMin), max(max_x, bb.XMax)
    min_y, max_y = min(min_y, bb.YMin), max(max_y, bb.YMax)
    min_z, max_z = min(min_z, bb.ZMin), max(max_z, bb.ZMax)
    parts.append({
        "nodeName": obj.Name,
        "material": getattr(obj, "Material", "Al-Li 2195"),
        "massKg": round(obj.Shape.Volume * 2.7e-6, 1),  # Al-Li baseline
        "subsystem": getattr(obj, "Subsystem", "Structure")
    })

manifest = {
    "schemaVersion": "1.2",
    "vesselDesignation": doc.Name[:5].upper(),
    "vesselName": doc.Label or doc.Name,
    "sourceTool": f"FreeCAD {App.Version()[0]}.{App.Version()[1]}",
    "exportedAt": datetime.datetime.utcnow().isoformat() + "Z",
    "units": "meters",
    "upAxis": "Y",
    "nominalDimensionsM": {
        "length": round((max_x - min_x) * MM_TO_M, 4),
        "beam": round((max_y - min_y) * MM_TO_M, 4),
        "height": round((max_z - min_z) * MM_TO_M, 4)
    },
    "parts": parts
}

manifest_path = os.path.join(out_dir, f"{doc.Name}.aegis.json")
with open(manifest_path, "w", encoding="utf-8") as f:
    json.dump(manifest, f, indent=2)

# Export millimeter-accurate STL backup
stl_path = os.path.join(out_dir, f"{doc.Name}.stl")
MeshPart.export(objs, stl_path)
App.Console.PrintMessage(f"[Aegis Yard] Exported STEP + STL + metadata to {out_dir}\\n")
`;

export const BLENDER_CONVERT_SCRIPT = `# Aegis Yard — Blender Headless CAD -> GLB Conversion Script
# File: blender_cad_to_glb.py
# Usage: blender --background --python blender_cad_to_glb.py -- input.stl input.aegis.json output.glb
import bpy, json, sys

argv = sys.argv[sys.argv.index("--") + 1:]
in_mesh, in_meta, out_glb = argv[0], argv[1], argv[2]

bpy.ops.wm.read_factory_settings(use_empty=True)

if in_mesh.lower().endswith(".stl"):
    bpy.ops.wm.stl_import(filepath=in_mesh, global_scale=0.001)  # mm -> meters
elif in_mesh.lower().endswith(".obj"):
    bpy.ops.wm.obj_import(filepath=in_mesh)

# Normalize orientation: Z-up CAD -> Y-up glTF & apply transforms
for obj in bpy.context.scene.objects:
    if obj.type == "MESH":
        obj.rotation_euler[0] -= 1.57079632679
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

# Attach Aegis CAD metadata into glTF asset.extras
with open(in_meta, "r", encoding="utf-8") as f:
    meta = json.load(f)
bpy.context.scene["aegis_cad"] = meta

bpy.ops.export_scene.gltf(
    filepath=out_glb,
    export_format="GLB",
    export_yup=True,
    export_apply=True,
    export_extras=True,
    export_normals=True,
    export_materials="EXPORT"
)
print(f"[Aegis Yard] Wrote validated GLB: {out_glb}")
`;
