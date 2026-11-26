import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { getBounds } from '@gltf-transform/core';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(process.argv[2]);
const r = doc.getRoot();
console.log('ext', r.listExtensionsUsed().map(e=>e.extensionName).join(','), 'materials', r.listMaterials().map(m=>m.getName()).join(','), 'textures', r.listTextures().length);
for (const n of r.listNodes()) {
  const m = n.getMesh(); if (!m) continue;
  const p = m.listPrimitives()[0];
  const b = getBounds(n);
  const f = (a)=>a.map(v=>v.toFixed(2)).join(' ');
  const c = p.getAttribute('COLOR_0');
  console.log(n.getName().padEnd(20), 'T', JSON.stringify(n.getTranslation().map(v=>+v.toFixed(3))), 'min', f(b.min), 'max', f(b.max), 'attrs', p.listSemantics().join('/'), c ? c.getType()+':'+c.getComponentType() : 'NOCOLOR', p.getMaterial().getName(), JSON.stringify(n.getExtras()));
}
