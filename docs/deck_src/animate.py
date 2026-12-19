"""Add an auto-playing fade-in build to slide 1: shapes named 'animN ...' appear in order N."""
import re, sys, zipfile, shutil, os
src = sys.argv[1]; tmp = src + ".tmp"
z = zipfile.ZipFile(src); xml = z.read("ppt/slides/slide1.xml").decode()
shapes = re.findall(r'<p:cNvPr id="(\d+)" name="anim(\d+)[^"]*"', xml)
groups = {}
for spid, n in shapes: groups.setdefault(int(n), []).append(spid)
text_ids = set(re.findall(r'<p:sp>\s*<p:nvSpPr>\s*<p:cNvPr id="(\d+)" name="anim', xml))
ids = iter(range(3, 1000))
STEP = 650
def effect(spid, node):
    a, b, c = next(ids), next(ids), next(ids)
    grp = ' grpId="0"' if spid in text_ids else ''
    return (f'<p:par><p:cTn id="{a}" presetID="10" presetClass="entr" presetSubtype="0" fill="hold"{grp} nodeType="{node}">'
            f'<p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>'
            f'<p:set><p:cBhvr><p:cTn id="{b}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>'
            f'<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr>'
            f'<p:to><p:strVal val="visible"/></p:to></p:set>'
            f'<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="{c}" dur="550"/><p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cBhvr></p:animEffect>'
            f'</p:childTnLst></p:cTn></p:par>')
outer_id = next(ids)
inner = []
for k, n in enumerate(sorted(groups)):
    pid = next(ids)
    effs = "".join(effect(sp, "afterEffect" if j == 0 else "withEffect") for j, sp in enumerate(groups[n]))
    inner.append(f'<p:par><p:cTn id="{pid}" fill="hold"><p:stCondLst><p:cond delay="{k * STEP + (300 if k else 200)}"/></p:stCondLst><p:childTnLst>{effs}</p:childTnLst></p:cTn></p:par>')
bld = "".join(f'<p:bldP spid="{sp}" grpId="0"/>' for sp in sorted(text_ids, key=int))
timing = ('<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>'
          '<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>'
          f'<p:par><p:cTn id="{outer_id}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/><p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond></p:stCondLst>'
          f'<p:childTnLst>{"".join(inner)}</p:childTnLst></p:cTn></p:par>'
          '</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>'
          '<p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>'
          f'</p:childTnLst></p:cTn></p:par></p:tnLst>{"<p:bldLst>" + bld + "</p:bldLst>" if bld else ""}</p:timing>')
assert "<p:timing" not in xml
xml = xml.replace("<p:extLst>", timing + "<p:extLst>", 1) if "</p:clrMapOvr><p:extLst>" in xml or re.search(r"</p:cSld>.*<p:extLst>", xml, re.S) else xml.replace("</p:sld>", timing + "</p:sld>")
with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as out:
    for item in z.infolist():
        data = xml.encode() if item.filename == "ppt/slides/slide1.xml" else z.read(item.filename)
        out.writestr(item, data)
z.close(); shutil.move(tmp, src)
print("animated groups:", {n: len(v) for n, v in sorted(groups.items())})
