/** Short sample programs to load into the code editor and change. Each one builds a single part and runs clean in the kernel (samples.kernel.test.ts). */
export interface PySample { id: string; title: string; code: string }

const H = 'import sand3d as s3d\n\n';

export const PY_SAMPLES: PySample[] = [
  {
    id: 'plate-hole', title: 'Plate with a hole',
    code: H + `# a plate with a round hole through it
# change a size and press Run (Ctrl/Cmd+Enter): only what changed is rebuilt
plate = s3d.box("Plate", 60, 40, 6)
hole = s3d.at(s3d.cylinder("Hole", 12, 20), z=-5)   # the first number of a cylinder is its diameter
s3d.cut(plate, hole)
`,
  },
  {
    id: 'vase-turned', title: 'Vase (turned)',
    code: H + `# a vase turned from its outline: points are (radius, height)
profile = s3d.poly([(0, 0), (30, 0), (38, 40), (22, 80), (26, 100), (0, 100)])
s3d.revolve("Vase", profile)
`,
  },
  {
    id: 'row-of-posts', title: 'Row of posts',
    code: H + `# a base with a row of posts, made by a loop
count = 5       # try 3 or 8
gap = 20
base = s3d.box("Base", count * gap + 10, 20, 5)
parts = [base]
for i in range(count):
    post = s3d.at(s3d.cylinder("Post", 8, 25), x=10 + i * gap - (count * gap + 10) / 2 + gap / 2, z=5)
    parts.append(post)
s3d.join(*parts)
`,
  },
  {
    id: 'loft-vase', title: 'Loft (square to round to oval)',
    code: H + `# a solid lofted through three outlines, each placed at a height
s3d.loft("Loft",
         s3d.at(s3d.rect(40, 40), z=0),
         s3d.at(s3d.circle(30), z=30),
         s3d.at(s3d.ellipse(50, 20), z=60))
`,
  },
  {
    id: 'twisted-loft', title: 'Twisted tower',
    code: H + `# the same outline at each height, turned a little more each time (rz is the turn in degrees)
s3d.loft("Tower",
         s3d.at(s3d.rect(40, 20), z=0, rz=0),
         s3d.at(s3d.rect(40, 20), z=25, rz=30),
         s3d.at(s3d.rect(40, 20), z=50, rz=60),
         s3d.at(s3d.rect(40, 20), z=75, rz=90))
`,
  },
  {
    id: 'text-label', title: 'Text label',
    code: H + `# raised lettering on a small plate
plate = s3d.box("Plate", 70, 30, 3)
label = s3d.at(s3d.extrude("Label", s3d.text("HELLO", 12), 2), z=3)
s3d.join(plate, label)
`,
  },
];
