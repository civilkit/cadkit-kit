import sand3d as s3d

# A plate with a ring, an oval boss and a rounded block (a box trimmed by a cylinder).
plate = s3d.box("plate", 90, 60, 8)
ring = s3d.at(s3d.torus("ring", 34, 8), x=-22, y=0, z=4)
s3d.join(plate, ring)
oval = s3d.at(s3d.extrude("oval", s3d.ellipse(36, 22), 14), x=22, y=-10, z=8)
s3d.join(plate, oval)
block = s3d.intersect(s3d.at(s3d.box("block", 24, 24, 16), x=22, y=18, z=8), s3d.at(s3d.cylinder("round", 30, 16), x=22, y=18, z=8))
s3d.join(plate, block)
