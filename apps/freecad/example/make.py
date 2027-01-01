"""The example of the page: corpus model 80 (made with our own script, packages/fcstd/corpus) with its hole drawn on the base plane, so that the
hole goes through whatever the thickness is. The stored solids stay as FreeCAD wrote them: the shape is the same.
  python3 -I apps/freecad/example/make.py"""
import os, re, zipfile
here = os.path.dirname(os.path.abspath(__file__))
src = zipfile.ZipFile(here + '/../../../packages/fcstd/corpus/generated/80_spreadsheet_params.FCStd')

def change(doc, obj, prop, find, put):
    a = doc.index('<Object name="%s"' % obj, doc.index('<ObjectData'))
    p = doc.index('<Property name="%s"' % prop, a)
    e = doc.index('</Property>', p)
    new, n = re.subn(find, put, doc[p:e], flags=re.S)
    assert n == 1, (obj, prop, n)
    return doc[:p] + new + doc[e:]

doc = src.read('Document.xml').decode()
doc = change(doc, 'HoleSketch', 'AttachmentSupport', r'<LinkSubList count="1">.*?</LinkSubList>', '<LinkSubList count="0"></LinkSubList>')
doc = change(doc, 'HoleSketch', 'MapMode', r'value="5"', 'value="0"')
doc = change(doc, 'HoleSketch', 'Placement', r'Pz="[^"]*"', 'Pz="0.0000000000000000"')
doc = change(doc, 'Pocket', 'Reversed', r'value="false"', 'value="true"')
doc = change(doc, 'Params', 'Label', r'value="Params"', 'value="Sizes of the plate"')
doc = doc.replace('Params.', '&lt;&lt;Sizes of the plate&gt;&gt;.')
with zipfile.ZipFile(here + '/plate.FCStd', 'w', zipfile.ZIP_DEFLATED) as out:
    for i in src.infolist():
        info = zipfile.ZipInfo(i.filename, (2026, 1, 1, 0, 0, 0)); info.compress_type = zipfile.ZIP_DEFLATED
        out.writestr(info, doc if i.filename == 'Document.xml' else src.read(i))
