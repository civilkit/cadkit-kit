import sand3d as s3d
import math

# A two-link arm on a base: two hinges, three colours. Open it in CadKit, then drive the hinges in the Motion timeline.
BASE_W = 80
LINK1 = 120
LINK2 = 90
LINK_W = 16
LINK_T = 10


def arm():
    base = s3d.group(
        "base",
        s3d.material(s3d.extrude("plate", s3d.rect(BASE_W, 60), 12), "painted_metal", color="#2e3036"),
        s3d.material(s3d.at(s3d.extrude("post", s3d.circle(30), 60), z=12), "painted_metal", color="#2e3036"),
    )
    j1 = s3d.local(base, 0, 0, 62)
    link1 = s3d.group(
        "lower_link",
        s3d.material(s3d.at(s3d.extrude("beam", s3d.rect(LINK1, LINK_W), LINK_T, both=True), x=LINK1 / 2 - 8), "aluminium", color="#d9822b"),
    )
    link1 = s3d.at(link1, on=j1)
    s3d.joint("shoulder", link1, j1, kind="revolute", axis="+Y", range=(-20, 80))
    j2 = s3d.local(link1, LINK1 - 8, 0, 0)
    link2 = s3d.group(
        "upper_link",
        s3d.material(s3d.at(s3d.extrude("beam", s3d.rect(LINK2, LINK_W), LINK_T, both=True), x=LINK2 / 2 - 8), "aluminium", color="#2b7fd9"),
    )
    link2 = s3d.at(link2, on=j2)
    s3d.joint("elbow", link2, j2, kind="revolute", axis="+Y", range=(-90, 90))
    return s3d.assembly("two_link_arm", base, link1, link2)
