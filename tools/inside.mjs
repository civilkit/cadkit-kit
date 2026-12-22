// Is `p` a path below `root`? Works with either path separator (the build scripts run on Windows too).
import * as nodePath from 'node:path';

export function inside(root, p, path = nodePath) {
  const r = path.relative(root, p);
  return r !== '' && r !== '..' && !r.startsWith('..' + path.sep) && !path.isAbsolute(r);
}
