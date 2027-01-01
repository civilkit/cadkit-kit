import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorkerKernel, type WorkerKernel } from '@ck/kernel-client/node';
import { zip } from './fixture';
import { DRAWN_ONLY, openFcstd } from './result';

const shape = (name: string) => readFileSync(`${process.cwd()}/packages/fcstd/corpus/shapes/drawn_${name}.brp`, 'utf8');
/** A document with one script object that left this shape. */
const file = (name: string, brp = shape(name)) => zip({ 'Document.xml': `<Document><Objects><Object type="Part::FeaturePython" name="Thing"/></Objects><ObjectData><Object name="Thing"><Properties><Property name="Shape" type="Part::PropertyPartShape"><Part file="Thing.Shape.brp"/></Property></Properties></Object></ObjectData></Document>`, 'Thing.Shape.brp': brp });
let k: WorkerKernel;
beforeAll(async () => { k = await createWorkerKernel(process.env.CK_WASM!, { timeoutMs: 60000 }); });
afterAll(async () => { await k.close(); });

describe('script objects drawn from the solid they left', () => {
  // each is compared with the stored solid by the importer: "rebuilt" means that it is the same
  for (const [name, types] of [['nut', ['sketch', 'revolve', 'sketch', 'extrude']], ['socket', ['sketch', 'revolve', 'plane', 'sketch', 'extrude', 'sketch', 'revolve']], ['dome', ['sketch', 'revolve', 'plane', 'sketch', 'extrude', 'sketch', 'revolve']], ['steps', ['sketch', 'extrude', 'plane', 'sketch', 'extrude']]] as Array<[string, string[]]>) {
    it(name, async () => {
      const r = await openFcstd(k as never, file(name), 'a');
      expect([r.kind, r.reason, r.steps.map((s) => s.state)]).toEqual(['full', DRAWN_ONLY, ['rebuilt']]);
      expect((r.part.features as Array<{ type: string }>).map((f) => f.type)).toEqual(types);
    }, 60000);
  }
});
