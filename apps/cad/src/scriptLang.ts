// Which language a program in the code editor is written in, so one editor runs them all.
//  ts        the app's own script language (the kit script)
//  sand3d    Python CAD in the Sand3D style (import sand3d ...)
//  build123d Python CAD in the build123d style (not supported yet: said plainly, never run as something else)
import { looksLikePyCad } from '@kit/pycad';

export type ScriptLang = 'ts' | 'sand3d' | 'build123d';

const BUILD123D = /^\s*(?:from\s+build123d(?:\.\w+)*\s+import|import\s+build123d)\b/m;

/** The language of `text`, by what it imports (Python: `sand3d`, `build123d`); anything else is the app's own script. */
export function detectScriptLang(text: string): ScriptLang {
  if (BUILD123D.test(text)) return 'build123d';
  return looksLikePyCad(text) ? 'sand3d' : 'ts';
}

/** Display name of a language. */
export const LANG_LABEL: Record<ScriptLang, string> = { ts: 'Script', sand3d: 'Python (Sand3D)', build123d: 'Python (build123d)' };

/** A sensible file extension and accept list for Open / Save. */
export const LANG_EXT: Record<ScriptLang, string> = { ts: '.script.js', sand3d: '.py', build123d: '.py' };
