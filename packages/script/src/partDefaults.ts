import { emptyPart, type PartDoc } from '@ck/part-model';

/** An existing document with the empty part's missing fields filled in (name, features, seq ...), for building it on a scratch tag.
 *  The empty part's `bodyRules` marker (the join-by-default rules of NEW documents) is never added: a document that does not carry it is an older one and must build with the rules it was made under.
 *  Use `emptyPart()` itself, not this, for a document that is new. */
export function withPartDefaults(name: string, doc: Record<string, unknown>): PartDoc {
  const { bodyRules: _marker, ...base } = emptyPart(name) as unknown as Record<string, unknown>;
  return { ...base, ...doc } as unknown as PartDoc;
}
