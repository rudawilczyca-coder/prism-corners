// Meshopt-compresses the raw Blender export. Unlike `gltf-transform meshopt`, positions stay float32, so every
// node keeps an identity transform and its geometry can be handed straight to an InstancedMesh.
// Usage (from app/): node art/props/compress.mjs <in.glb> <out.glb>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { quantize, reorder, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const [src, out] = process.argv.slice(2);
await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(src);
await doc.transform(weld(), reorder({ encoder: MeshoptEncoder }), quantize({ pattern: /^(NORMAL|COLOR_\d+)$/ }));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(out, doc);
for (const n of doc.getRoot().listNodes()) {
  const t = n.getTranslation(), s = n.getScale();
  if (t.some((v) => v !== 0) || s.some((v) => v !== 1)) throw new Error('node ' + n.getName() + ' lost its identity transform');
}
console.log('nodes', doc.getRoot().listNodes().length, 'identity transforms: yes');
