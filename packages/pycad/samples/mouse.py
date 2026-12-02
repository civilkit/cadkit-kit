import sand3d as s3d

# An ergonomic mouse as a Sand3D program: a lofted dome split into a base and a hollow top shell, button
# split lines, a scroll wheel in its pocket, a DPI button and two side buttons. mm, Z up, nose at y = -L.
L, W, H = 120, 66, 40
SPLIT = 12          # height of the parting line between base and top shell
GAP = 0.3           # the gap of the parting line
WALL = 2
GROOVE = 0.8        # depth and width of the button split lines
STATIONS = [(0, 0.55, 0.30), (0.07, 0.80, 0.55), (0.25, 0.97, 0.85), (0.45, 1.0, 1.0), (0.72, 0.93, 0.80), (0.93, 0.76, 0.45), (1.0, 0.55, 0.24)]

def hull(name, grow=0):
    # the whole egg, laid along -y: the half under the table is split away by the caller
    secs = [s3d.station(-grow + (L + 2 * grow) * u, W * w + 2 * grow, 2 * (H * h + grow), n=2.4) for u, w, h in STATIONS]
    return s3d.transform(s3d.loft(name, *secs), rx=90)

def level(z):
    return s3d.Frame((0, 0, z))

def base():
    b = s3d.fillet(hull('lower_body'), 3)                      # the flat faces of nose and tail, rounded
    b = s3d.split(b, level(0), keep='above')                   # the table
    b = s3d.split(b, level(SPLIT), keep='below')               # the parting line
    s3d.material(b, 'rubber', color='#1b1c1f', roughness=0.6)
    return b

def top_shell():
    t = s3d.shell(hull('top_shell'), WALL)
    # button split lines: slits through the wall, then the inner part of the wall put back, so they are grooves
    t = s3d.cut(t, s3d.at(s3d.box('split_mid', GROOVE, 60, 60), y=-L + 28))
    t = s3d.cut(t, s3d.at(s3d.box('split_cross', 80, GROOVE, 60), y=-L + 58))
    t = s3d.join(t, s3d.shell(hull('under_skin', -GROOVE), WALL - GROOVE))
    t = s3d.split(t, level(SPLIT + GAP), keep='above')
    t = s3d.cut(t, s3d.at(s3d.box('wheel_pocket', 9, 27, 60), y=-L + 24))
    t = s3d.cut(t, s3d.at(s3d.extrude('dpi_pocket', s3d.slot(12.6, 6.6), 60), y=-L + 48))
    for k, y in enumerate([-66, -42]):
        t = s3d.cut(t, s3d.at(s3d.box(f'side_pocket_{k}', 14, 20.6, 9.6), x=-31, y=y, z=17.7))
    s3d.material(t, 'glossy_plastic', color='#c4121c', roughness=0.12)
    return t

def wheel():
    r, hw = 11.5, 3.6
    prof = [(3, -hw), (r - 1, -hw), (r, -hw + 1)]
    for i in range(3):
        z = -hw + 1 + i * 1.8
        prof += [(r, z + 0.9), (r - 0.7, z + 0.9), (r - 0.7, z + 1.8 if i < 2 else z + 1.6), (r, z + 1.8 if i < 2 else z + 1.6)]
    prof += [(r - 1, hw), (3, hw)]
    w = s3d.revolve('scroll_wheel', s3d.poly(prof))
    s3d.material(w, 'aluminium', color='#c9ccd0', roughness=0.3)
    w = s3d.transform(w, ry=90)                                # onto its side: the axle along x
    return s3d.at(w, y=-L + 24, z=21.5)

def dpi_button():
    b = s3d.intersect(hull('dpi_button', 0.8), s3d.at(s3d.extrude('dpi_column', s3d.slot(12, 6), 30), y=-L + 48, z=24))
    s3d.material(b, 'plastic', color='#2b2d31', roughness=0.4)
    return b

def side_button(k, y):
    b = s3d.intersect(hull(f'side_button_{k}', 0.8), s3d.at(s3d.box(f'side_block_{k}', 14, 20, 9), x=-31, y=y, z=18))
    s3d.material(b, 'plastic', color='#2b2d31', roughness=0.4)
    return b

mouse = s3d.assembly('ergonomic_mouse', base(), top_shell(), wheel(), dpi_button(), side_button(0, -66), side_button(1, -42))
