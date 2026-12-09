"""Verify foreign-key joins with duplicate plates and missing exported vehicles."""
import csv, importlib.util, pathlib, shutil, tempfile, sys
sys.dont_write_bytecode=True
root=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('archive',root/'scripts/import-order-archive.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
folder=pathlib.Path('/workspace/scratch/15bdd2c2fb8c/upload')
with tempfile.TemporaryDirectory() as t:
    t=pathlib.Path(t)
    for name in ['Pasted text(20261115-162110).txt','Pasted text (2).txt','Pasted text(20261115-162305).txt','Pasted text (2)(1).txt']:
        shutil.copyfile(folder/name,t/name)
    def set_vehicle(vid):
        with (t/'Pasted text (2).txt').open(encoding='utf-8-sig',newline='') as f:
            reader=csv.DictReader(f,delimiter='\t');fields=reader.fieldnames;rows=list(reader)
        for r in rows:
            if r['orderregelId']=='59838':r['voertuigid']=str(vid);r['kenteken']='T-572-ZX'
        with (t/'Pasted text (2).txt').open('w',encoding='utf-8',newline='') as f:
            w=csv.DictWriter(f,fieldnames=fields,delimiter='\t');w.writeheader();w.writerows(rows)
    def target():return next(l['order'] for g in m.build(t)['groups'] for l in g['lines'] if l['id']=='59838')
    set_vehicle(4722)
    r=target();assert r['vehicleData']['voertuigid']==4722
    assert r['vehicleData']['kenteken']=='T-572-ZX'
    set_vehicle(4721)
    assert target()['vehicleData']['voertuigid']==4721
    set_vehicle(999999)
    assert 'vehicleData' not in target(), 'A plate match must not substitute a missing foreign key'
print('PASS: duplicate plates resolved strictly by vehicle ID; missing IDs never matched by plate.')
