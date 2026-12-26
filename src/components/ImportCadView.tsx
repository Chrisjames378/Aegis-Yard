import React, { useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  FileBox,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  CadMetadataManifest,
  ImportedCadAsset,
  ImportedTransformOptions,
  SpacecraftSpec,
} from '../types/spacecraft';
import {
  BLENDER_CONVERT_SCRIPT,
  FREECAD_EXPORT_MACRO,
  inspectGlbBinary,
  parseCadMetadataJson,
  validateImportedObject,
} from '../utils/cadValidator';
import { createProceduralTextures } from '../three/proceduralTextures';
import { buildSpacecraftMesh } from '../three/buildSpacecraftMesh';
import { generateBlenderScript, generateFreeCadScript } from '../utils/cadScriptGenerator';

interface ImportCadViewProps {
  activeVessel: SpacecraftSpec;
  importedAsset: ImportedCadAsset | null;
  onModelImported: (object: THREE.Object3D, asset: ImportedCadAsset) => void;
  onOpenInViewport: () => void;
}

export const ImportCadView: React.FC<ImportCadViewProps> = ({
  activeVessel,
  importedAsset,
  onModelImported,
  onOpenInViewport,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const metaInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [manifest, setManifest] = useState<CadMetadataManifest | null>(null);
  const [copiedScript, setCopiedScript] = useState<'freecad' | 'blender' | null>(null);
  const [activeScriptTab, setActiveScriptTab] = useState<'freecad' | 'blender'>('freecad');
  const [scriptSource, setScriptSource] = useState<'live' | 'generic'>('live');
  const [transformOpts, setTransformOpts] = useState<ImportedTransformOptions>({
    scaleFactor: 1,
    convertZUpToYUp: false,
  });

  const activeScriptText =
    activeScriptTab === 'freecad'
      ? scriptSource === 'live'
        ? generateFreeCadScript(activeVessel)
        : FREECAD_EXPORT_MACRO
      : scriptSource === 'live'
      ? generateBlenderScript(activeVessel)
      : BLENDER_CONVERT_SCRIPT;

  const applyTransform = (obj: THREE.Object3D) => {
    obj.scale.setScalar(transformOpts.scaleFactor);
    if (transformOpts.convertZUpToYUp) {
      obj.rotation.x = -Math.PI / 2;
    }
    obj.updateMatrixWorld(true);
  };

  const downloadSampleManifest = () => {
    const sample: CadMetadataManifest = {
      schemaVersion: '1.2',
      vesselDesignation: activeVessel.designation,
      vesselName: activeVessel.name,
      sourceTool: 'FreeCAD 1.0',
      exportedAt: new Date().toISOString(),
      units: 'meters',
      upAxis: 'Y',
      nominalDimensionsM: { ...activeVessel.dimensionsM },
      parts: activeVessel.components.map((c) => ({
        nodeName: c.cadNodeName,
        material: c.material,
        massKg: c.massKg,
        subsystem: c.subsystem,
      })),
    };
    downloadTextFile(
      `${activeVessel.designation}_${activeVessel.name.toLowerCase()}.aegis.json`,
      JSON.stringify(sample, null, 2)
    );
  };

  const handleMetaFile = async (file: File) => {
    const text = await file.text();
    const res = parseCadMetadataJson(text);
    if (res.error || !res.manifest) {
      setError(`Metadata JSON error: ${res.error}`);
      return;
    }
    setError(null);
    setManifest(res.manifest);
  };

  const processModelFile = async (file: File) => {
    setError(null);
    setLoading(true);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      const buffer = await file.arrayBuffer();

      if (ext === 'glb' || ext === 'gltf') {
        const glbReport = ext === 'glb' ? inspectGlbBinary(buffer) : undefined;
        const loader = new GLTFLoader();
        const gltf = await new Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>(
          (resolve, reject) => {
            if (ext === 'glb') {
              loader.parse(buffer, '', (g) => resolve(g), reject);
            } else {
              const text = new TextDecoder().decode(buffer);
              loader.parse(text, '', (g) => resolve(g), reject);
            }
          }
        );

        applyTransform(gltf.scene);
        const asset = validateImportedObject({
          fileName: file.name,
          fileType: ext,
          fileSizeBytes: file.size,
          object: gltf.scene,
          glbReport,
          animationNames: gltf.animations.map((a) => a.name || 'Unnamed Clip'),
          manifest,
          activeVessel,
        });
        onModelImported(gltf.scene, asset);
      } else if (ext === 'stl') {
        const loader = new STLLoader();
        const geo = loader.parse(buffer);
        geo.computeVertexNormals();
        const mat = new THREE.MeshStandardMaterial({
          color: 0xc8d1dc,
          metalness: 0.65,
          roughness: 0.35,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = file.name.replace(/\.stl$/i, '');
        const group = new THREE.Group();
        group.name = mesh.name;
        group.add(mesh);

        applyTransform(group);
        const asset = validateImportedObject({
          fileName: file.name,
          fileType: 'stl',
          fileSizeBytes: file.size,
          object: group,
          manifest,
          activeVessel,
        });
        onModelImported(group, asset);
      } else if (ext === 'obj') {
        const loader = new OBJLoader();
        const text = new TextDecoder().decode(buffer);
        const obj = loader.parse(text);
        applyTransform(obj);
        const asset = validateImportedObject({
          fileName: file.name,
          fileType: 'obj',
          fileSizeBytes: file.size,
          object: obj,
          manifest,
          activeVessel,
        });
        onModelImported(obj, asset);
      } else {
        throw new Error(
          `Unsupported format ".${ext}". Export from FreeCAD -> Blender as .glb, .gltf, .stl, or .obj.`
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to parse CAD file.');
    } finally {
      setLoading(false);
    }
  };

  // Builds a real binary GLB from the active vessel with embedded Aegis CAD metadata
  // and immediately feeds it back through our binary parser & GLTFLoader!
  const runRoundTripGlbTest = async (downloadToo = false) => {
    setError(null);
    setLoading(true);
    try {
      const textures = createProceduralTextures(1);
      const assembly = buildSpacecraftMesh(activeVessel, textures);
      // Remove contact shadow plane so exported GLB matches hull geometry accurately
      const toExport = new THREE.Group();
      toExport.name = `${activeVessel.designation}_${activeVessel.name}_CAD`;
      assembly.root.children.forEach((child) => {
        if (child instanceof THREE.Mesh && child.geometry instanceof THREE.PlaneGeometry) return;
        toExport.add(child.clone(true));
      });

      const embeddedManifest: CadMetadataManifest = {
        schemaVersion: '1.2',
        vesselDesignation: activeVessel.designation,
        vesselName: activeVessel.name,
        sourceTool: 'Aegis Yard GLB Round-Trip Exporter',
        exportedAt: new Date().toISOString(),
        units: 'meters',
        upAxis: 'Y',
        nominalDimensionsM: { ...activeVessel.dimensionsM },
        parts: activeVessel.components.map((c) => ({
          nodeName: c.cadNodeName,
          material: c.material,
          massKg: c.massKg,
          subsystem: c.subsystem,
        })),
      };
      toExport.userData.aegis_cad = embeddedManifest;

      const exporter = new GLTFExporter();
      const glbBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
        exporter.parse(
          toExport,
          (result) => {
            if (result instanceof ArrayBuffer) resolve(result);
            else reject(new Error('Expected binary GLB output.'));
          },
          reject,
          { binary: true, includeCustomExtensions: false }
        );
      });

      assembly.dispose();
      textures.dispose();

      if (downloadToo) {
        const blob = new Blob([glbBuffer], { type: 'model/gltf-binary' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${activeVessel.designation}_${activeVessel.name.toLowerCase()}.glb`;
        a.click();
        URL.revokeObjectURL(url);
      }

      const glbReport = inspectGlbBinary(glbBuffer);
      const loader = new GLTFLoader();
      const gltf = await new Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>(
        (resolve, reject) => {
          loader.parse(glbBuffer, '', (g) => resolve(g), reject);
        }
      );

      const asset = validateImportedObject({
        fileName: `${activeVessel.designation}_${activeVessel.name.toLowerCase()}.glb`,
        fileType: 'glb',
        fileSizeBytes: glbBuffer.byteLength,
        object: gltf.scene,
        glbReport,
        animationNames: gltf.animations.map((a) => a.name),
        manifest: embeddedManifest,
        activeVessel,
      });

      setManifest(embeddedManifest);
      onModelImported(gltf.scene, asset);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to run GLB round-trip test.');
    } finally {
      setLoading(false);
    }
  };

  const downloadTextFile = (name: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyScript = async (which: 'freecad' | 'blender') => {
    await navigator.clipboard.writeText(activeScriptText);
    setCopiedScript(which);
    window.setTimeout(() => setCopiedScript(null), 1800);
  };

  const statusIcon = (status: 'pass' | 'warn' | 'fail') => {
    if (status === 'pass') return <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />;
    if (status === 'warn') return <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />;
    return <XCircle className="h-4 w-4 text-rose-400 shrink-0" />;
  };

  return (
    <div className="h-full overflow-y-auto bg-[#080C12] px-6 py-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <p className="font-mono text-xs text-sky-400">FreeCAD → Blender → GLB Pipeline</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-100">
              Import & Validate Spacecraft Assemblies
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Drop real `.glb`, `.gltf`, `.stl`, or `.obj` assemblies to validate binary chunks, normals, meter scaling, and FreeCAD metadata before opening in the 3D viewport.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => runRoundTripGlbTest(false)}
              disabled={loading}
              className="border border-sky-500/60 bg-sky-500/15 px-3.5 py-2 text-xs font-medium text-sky-200 hover:bg-sky-500/25 disabled:opacity-50 whitespace-nowrap"
            >
              Test Real GLB Export & Reload
            </button>
            <button
              onClick={() => runRoundTripGlbTest(true)}
              disabled={loading}
              className="flex items-center gap-1.5 border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Download .GLB
            </button>
          </div>
        </div>

        {error && (
          <div className="border border-rose-500/50 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        {/* 3-Step Guided FreeCAD Workflow & Import Normalization */}
        <div className="grid grid-cols-1 gap-4 border border-slate-800 bg-[#0D1420] p-4 text-xs sm:grid-cols-4">
          <div>
            <div className="font-mono text-[10px] text-sky-400">01. FreeCAD Export</div>
            <p className="mt-1 text-slate-300">Run macro to output `.step`, `.stl`, and `.aegis.json` metadata manifest.</p>
          </div>
          <div>
            <div className="font-mono text-[10px] text-sky-400">02. Blender to GLB</div>
            <p className="mt-1 text-slate-300">Convert STL to meter-scaled Y-up glTF 2.0 binary with embedded extras.</p>
          </div>
          <div>
            <div className="font-mono text-[10px] text-sky-400">03. Scale Normalization</div>
            <div className="mt-1.5 flex items-center gap-1.5">
              <select
                value={transformOpts.scaleFactor}
                onChange={(e) =>
                  setTransformOpts((prev) => ({
                    ...prev,
                    scaleFactor: Number(e.target.value) as ImportedTransformOptions['scaleFactor'],
                  }))
                }
                className="border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[10px] text-slate-200"
              >
                <option value={1}>1:1 (Meters)</option>
                <option value={0.01}>×0.01 (cm → m)</option>
                <option value={0.001}>×0.001 (mm → m)</option>
              </select>
              <button
                type="button"
                onClick={() =>
                  setTransformOpts((prev) => ({
                    ...prev,
                    convertZUpToYUp: !prev.convertZUpToYUp,
                  }))
                }
                className={`border px-2 py-1 font-mono text-[10px] whitespace-nowrap ${
                  transformOpts.convertZUpToYUp
                    ? 'border-sky-500 bg-sky-500/20 text-sky-200'
                    : 'border-slate-700 bg-slate-950 text-slate-400'
                }`}
              >
                Z-Up → Y-Up
              </button>
            </div>
          </div>
          <div className="flex flex-col justify-between">
            <div className="font-mono text-[10px] text-sky-400">Sample Metadata</div>
            <button
              type="button"
              onClick={downloadSampleManifest}
              className="mt-1.5 flex items-center justify-center gap-1.5 border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="h-3 w-3" />
              Download .aegis.json
            </button>
          </div>
        </div>

        {/* Dropzone + Optional Manifest */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const file = e.dataTransfer.files[0];
              if (file) {
                if (file.name.endsWith('.json')) void handleMetaFile(file);
                else void processModelFile(file);
              }
            }}
            className={`lg:col-span-2 flex flex-col items-center justify-center border border-dashed p-10 text-center transition-colors ${
              dragging
                ? 'border-sky-400 bg-sky-500/10'
                : 'border-slate-700 bg-[#0D1420] hover:border-slate-500'
            }`}
          >
            <FileBox className="h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-100">
              {loading ? 'Parsing and validating assembly...' : 'Drop FreeCAD / Blender assembly here'}
            </p>
            <p className="mt-1 font-mono text-xs text-slate-400">
              Supports .glb, .gltf, .stl, .obj · Optional .aegis.json metadata manifest
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2.5">
              <button
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 bg-sky-500 px-4 py-2 text-xs font-medium text-slate-950 hover:bg-sky-400 whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" />
                Select 3D Model
              </button>
              <button
                onClick={() => metaInputRef.current?.click()}
                className="border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
              >
                Attach Metadata JSON
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".glb,.gltf,.stl,.obj"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void processModelFile(f);
              }}
            />
            <input
              ref={metaInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleMetaFile(f);
              }}
            />
          </div>

          <div className="border border-slate-800 bg-[#0D1420] p-5 text-xs">
            <h2 className="text-sm font-semibold text-slate-100">Attached Metadata Manifest</h2>
            {manifest ? (
              <dl className="mt-3 space-y-2 font-mono tabular-nums">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Source Tool</dt>
                  <dd className="text-slate-200">{manifest.sourceTool}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Schema</dt>
                  <dd className="text-slate-200">{manifest.schemaVersion}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Units / Up</dt>
                  <dd className="text-emerald-400">
                    {manifest.units} / {manifest.upAxis}-up
                  </dd>
                </div>
                {manifest.nominalDimensionsM && (
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Nominal L×B×H</dt>
                    <dd className="text-slate-200">
                      {manifest.nominalDimensionsM.length.toFixed(1)}×
                      {manifest.nominalDimensionsM.beam.toFixed(1)}×
                      {manifest.nominalDimensionsM.height.toFixed(1)} m
                    </dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt className="text-slate-500">Parts Indexed</dt>
                  <dd className="text-slate-200">{manifest.parts?.length ?? 0}</dd>
                </div>
              </dl>
            ) : (
              <p className="mt-3 text-slate-400 leading-relaxed">
                No manifest attached yet. FreeCAD’s export macro outputs a `.aegis.json` file alongside `.step`/`.stl`, which automatically checks nominal dimensions and part mass against the imported GLB.
              </p>
            )}
          </div>
        </div>

        {/* Live Validation Report */}
        {importedAsset && (
          <section className="border border-slate-800 bg-[#0D1420] p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <p className="font-mono text-xs text-slate-400">
                  Imported {importedAsset.importedAt} · {(importedAsset.fileSizeBytes / 1024).toFixed(1)} KB
                </p>
                <h2 className="mt-0.5 text-lg font-semibold text-slate-100">
                  Validation Report: {importedAsset.fileName}
                </h2>
              </div>
              <div className="flex items-center gap-2.5">
                <span
                  className={`font-mono text-xs font-medium ${
                    importedAsset.overallStatus === 'pass'
                      ? 'text-emerald-400'
                      : importedAsset.overallStatus === 'warn'
                      ? 'text-amber-400'
                      : 'text-rose-400'
                  }`}
                >
                  Overall: {importedAsset.overallStatus.toUpperCase()}
                </span>
                <button
                  onClick={() =>
                    downloadTextFile(
                      `${importedAsset.fileName}.validation.json`,
                      JSON.stringify(importedAsset, null, 2)
                    )
                  }
                  className="border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                >
                  Export Report
                </button>
                <button
                  onClick={onOpenInViewport}
                  className="bg-sky-500 px-3.5 py-1.5 text-xs font-medium text-slate-950 hover:bg-sky-400 whitespace-nowrap"
                >
                  Inspect in 3D Viewport
                </button>
              </div>
            </div>

            {/* Key Geometry Metrics */}
            <div className="grid grid-cols-2 gap-4 border-b border-slate-800 py-4 font-mono tabular-nums sm:grid-cols-4">
              <div>
                <div className="text-[10px] text-slate-500">Measured Envelope (L×B×H)</div>
                <div className="mt-1 text-sm text-slate-100">
                  {importedAsset.measuredDimensionsM.length.toFixed(2)} ×{' '}
                  {importedAsset.measuredDimensionsM.beam.toFixed(2)} ×{' '}
                  {importedAsset.measuredDimensionsM.height.toFixed(2)} m
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Meshes / Materials</div>
                <div className="mt-1 text-sm text-slate-100">
                  {importedAsset.meshCount} / {importedAsset.materialCount}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Triangles / Vertices</div>
                <div className="mt-1 text-sm text-slate-100">
                  {importedAsset.triangleCount.toLocaleString()} /{' '}
                  {importedAsset.vertexCount.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Animations</div>
                <div className="mt-1 text-sm text-slate-100">
                  {importedAsset.hasAnimations ? importedAsset.animationNames.length : 0} clips
                </div>
              </div>
            </div>

            {/* Validation Checks List */}
            <div className="divide-y divide-slate-800/80">
              {importedAsset.checks.map((chk) => (
                <div key={chk.id} className="flex items-start justify-between gap-4 py-3 text-xs">
                  <div className="flex items-start gap-2.5">
                    {statusIcon(chk.status)}
                    <div>
                      <div className="font-medium text-slate-100">
                        {chk.label}{' '}
                        <span className="ml-2 font-mono text-[10px] text-slate-500">
                          {chk.category}
                        </span>
                      </div>
                      <p className="mt-0.5 text-slate-400">{chk.detail}</p>
                    </div>
                  </div>
                  <div className="font-mono text-[11px] text-slate-300 tabular-nums whitespace-nowrap">
                    {chk.value}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* FreeCAD & Blender Conversion Scripts */}
        <section className="border border-slate-800 bg-[#0D1420] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-1 p-1 bg-slate-900">
              <button
                onClick={() => setActiveScriptTab('freecad')}
                className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                  activeScriptTab === 'freecad'
                    ? 'bg-slate-800 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                FreeCAD Export Macro (.py)
              </button>
              <button
                onClick={() => setActiveScriptTab('blender')}
                className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                  activeScriptTab === 'blender'
                    ? 'bg-slate-800 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Blender Conversion Script (.py)
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex border border-slate-700 bg-slate-950 text-[10px] font-mono">
                <button
                  onClick={() => setScriptSource('live')}
                  className={`px-2 py-1 whitespace-nowrap ${
                    scriptSource === 'live' ? 'bg-sky-500/20 text-sky-200' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Live ({activeVessel.designation})
                </button>
                <button
                  onClick={() => setScriptSource('generic')}
                  className={`px-2 py-1 whitespace-nowrap ${
                    scriptSource === 'generic' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Generic
                </button>
              </div>
              <button
                onClick={() => void copyScript(activeScriptTab)}
                className="flex items-center gap-1.5 border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap"
              >
                <Copy className="h-3.5 w-3.5" />
                {copiedScript === activeScriptTab ? 'Copied' : 'Copy'}
              </button>
              <button
                onClick={() => {
                  const slug = `${activeVessel.designation}_${activeVessel.name.replace(/\s+/g, '_')}`;
                  const fname =
                    activeScriptTab === 'freecad'
                      ? scriptSource === 'live'
                        ? `freecad_${slug}.py`
                        : 'export_freecad_assembly.py'
                      : scriptSource === 'live'
                      ? `blender_${slug}.py`
                      : 'blender_cad_to_glb.py';
                  downloadTextFile(fname, activeScriptText);
                }}
                className="flex items-center gap-1.5 border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </button>
            </div>
          </div>

          <p className="mt-3 font-mono text-[11px] text-slate-400 tabular-nums">
            {scriptSource === 'live'
              ? `Synced to ${activeVessel.designation} ${activeVessel.name} (${activeVessel.dimensionsM.length.toFixed(1)}×${activeVessel.dimensionsM.beam.toFixed(1)}×${activeVessel.dimensionsM.height.toFixed(1)} m, ${activeVessel.components.length} components, ${(activeVessel.hardpoints ?? []).length} hardpoints)`
              : 'Generic reusable FreeCAD/Blender automation template'}
          </p>

          <pre className="mt-2 max-h-72 overflow-auto bg-[#070A10] p-4 font-mono text-[11px] leading-relaxed text-slate-300 border border-slate-800/80">
            {activeScriptText}
          </pre>
        </section>
      </div>
    </div>
  );
};
