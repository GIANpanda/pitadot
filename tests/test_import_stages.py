from io import BytesIO
from pathlib import Path
import json

import pytest
from PIL import Image
from scripts.import_stages import build_plan, inspect_png, write_pack, StageImportError


def png(colors):
    im = Image.new('RGBA', (len(colors), 2), (0,0,0,0))
    for x, rgba in enumerate(colors):
        im.putpixel((x, 0), rgba)
    buf = BytesIO()
    im.save(buf, format='PNG')
    return buf.getvalue()


def test_png_alpha_and_colors():
    data = png([(255,0,0,255),(0,0,0,0),(0,0,255,255)])
    a = inspect_png(data)
    assert a.colors == 2 and a.stones == 2 and a.width == 3
    with pytest.raises(StageImportError, match='半透明'):
        inspect_png(png([(255,0,0,100),(0,0,0,0)]))


def test_name_assignment_and_stable_identity(tmp_path):
    one = png([(255,0,0,255),(0,0,0,0)])
    two = png([(0,255,0,255),(0,0,0,0)])
    files = [{'id':'A','name':'かわいい絵.png','createdTime':'2026-01-01'},
             {'id':'B','name':'魚.png','createdTime':'2026-01-02'}]
    records, files_out, rename, messages = build_plan(files, {'stages':[]},
       lambda file_id: {'A':one,'B':two}[file_id], reset=False,settings={})
    assert [r['filename'] for r in records] == ['stage001.png','stage002.png']
    assert rename == [('A','stage001.png'),('B','stage002.png')]
    assert len(files_out) == 2
    (tmp_path/'docs').mkdir()
    (tmp_path/'data').mkdir()
    write_pack(tmp_path,records,files_out,reset=False,version=1)
    pack = json.loads((tmp_path/'docs/stages.json').read_text())
    assert pack['mode']=='replace' and len(pack['stages'])==2
    # Re-run after naming: same file IDs must keep same numbers.
    files[0]['name']='stage001.png';files[1]['name']='stage002.png'
    records2, contents2, renames2, _ = build_plan(files,{'stages':records},
      lambda fid:{'A':one,'B':two}[fid],reset=False,settings={})
    assert [r['number'] for r in records2]==[1,2]
    assert not renames2


def test_duplicate_and_recovery():
    red=png([(255,0,0,255),(0,0,0,0)])
    files=[{'id':'A','name':'stage001.png','createdTime':'2026-01-01'},
           {'id':'B','name':'stage002.png','createdTime':'2026-01-02'}]
    with pytest.raises(StageImportError,match='重複'):
        build_plan(files,{'stages':[]},lambda _:red,reset=False,settings={})
    records,_,renames,_=build_plan(files[:1],{'stages':[]},lambda _:red,reset=False,settings={})
    assert records[0]['number']==1 and renames==[]


def test_updated_file_keeps_number_and_replaces_png():
    data1=png([(255,0,0,255),(0,0,0,0)])
    data2=png([(0,0,255,255),(0,0,0,0)])
    originals=[{'id':'A','name':'いぬ.png','createdTime':'2026-01-01','md5Checksum':'first'}]
    first, _, _, _=build_plan(originals, {'stages':[]},lambda _:data1,reset=False,settings={})
    new=[{'id':'A','name':'stage001.png','createdTime':'2026-01-01','md5Checksum':'second'}]
    records, contents, renames, _=build_plan(new,{'stages':first},lambda _:data2,reset=False,settings={})
    assert len(records)==1 and records[0]['number']==1
    assert contents['stage001.png']==data2
    assert renames==[]
    assert records[0]['original_name']=='いぬ.png'


def test_unchanged_md5_skips_download():
    data=png([(255,0,0,255),(0,0,0,0)])
    remote={'id':'A','name':'stage001.png','md5Checksum':'same'}
    reg,_,_,_=build_plan([remote],{'stages':[]},lambda _:data,reset=False,settings={})
    assert reg[0]['drive_md5']=='same'
    def forbidden(_):
        raise AssertionError('unchanged file should not be downloaded')
    current,contents,renames,_=build_plan([remote],{'stages':reg},forbidden,reset=False,settings={})
    assert current==reg and not contents and not renames


def test_dont_modify_existing_registry_on_failed_file():
    data=png([(255,0,0,255),(0,0,0,0)])
    old,_,_,_=build_plan([{'id':'A','name':'stage001.png'}],{'stages':[]},lambda _:data,reset=False,settings={})
    before=json.dumps(old,sort_keys=True)
    with pytest.raises(StageImportError, match='半透明'):
        build_plan([{'id':'B','name':'bad.png'}],{'stages':old},
                   lambda _:png([(255,0,0,55),(0,0,0,0)]),reset=False,settings={})
    assert json.dumps(old,sort_keys=True)==before
