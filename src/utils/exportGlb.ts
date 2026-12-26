import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { CadMetadataManifest, SpacecraftSpec } from '../types/spacecraft';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Exports the active 3D spacecraft assembly as a real binary glTF 2.0 (.glb)
 * file suitable for Blender, FreeCAD, or Unreal/Unity import.
 */
export async function exportVesselGlb(
  object: THREE.Object3D,
  vessel: SpacecraftSpec
): Promise<{ fileName: string; byteLength: number }> {
  const exporter = new GLTFExporter();
  const safeName = `${vessel.designation}_${vessel.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
  const fileName = `${safeName}.glb`;

  // Clone gently and filter out non-exportable invisible helpers / additive planes if needed
  const result = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      object,
      (res) => {
        if (res instanceof ArrayBuffer) {
          resolve(res);
        } else {
          reject(new Error('Expected binary GLB ArrayBuffer output.'));
        }
      },
      (err) => reject(err instanceof Error ? err : new Error('GLB export failed.')),
      { binary: true, onlyVisible: true }
    );
  });

  const blob = new Blob([result], { type: 'model/gltf-binary' });
  triggerDownload(blob, fileName);
  return { fileName, byteLength: result.byteLength };
}

/**
 * Exports a matching FreeCAD/Blender CAD metadata manifest JSON alongside the GLB.
 */
export function exportCadManifestJson(vessel: SpacecraftSpec): string {
  const safeName = `${vessel.designation}_${vessel.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
  const fileName = `${safeName}_cad_metadata.json`;
  const manifest: CadMetadataManifest = {
    schemaVersion: '1.2',
    vesselDesignation: vessel.designation,
    vesselName: vessel.name,
    sourceTool: 'Aegis Yard Parametric Studio',
    exportedAt: new Date().toISOString(),
    units: 'meters',
    upAxis: 'Y',
    nominalDimensionsM: { ...vessel.dimensionsM },
    revision: vessel.status,
    author: 'Aegis Yard',
    parts: vessel.components.map((c) => ({
      nodeName: c.cadNodeName,
      material: c.material,
      massKg: c.massKg,
      subsystem: c.subsystem,
    })),
  };

  const blob = new Blob([JSON.stringify(manifest, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerDownload(blob, fileName);
  return fileName;
}
